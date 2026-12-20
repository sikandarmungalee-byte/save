import React, { useState, useMemo, useEffect } from 'react';
import { useERP } from '../context/ERPContext';
import {
  CreditNote,
  CreditNoteItem,
  CreditNoteReason,
  CreditNoteSettlementMethod,
  CreditNoteSourceType,
  Invoice,
} from '../types/erp';
import { Invoice as LuxuryInvoice } from './invoice/Invoice';
import {
  RotateCcw,
  Plus,
  Search,
  Printer,
  Trash2,
  X,
  FileText,
  Store,
  Receipt,
  PackageCheck,
  Landmark,
  CheckCircle2,
  Ban,
  ArrowUpRight,
  AlertCircle,
  Wallet,
  Building2,
} from 'lucide-react';

export interface CreditNotesViewProps {
  initialFilter?: 'ALL' | 'CREDIT_NOTE' | 'REFUND' | 'APPLIED' | 'RESTOCKED' | 'VOIDED';
  initialOpenCreate?: boolean;
  initialInvoiceId?: string;
  initialMerchantOrderId?: string;
  onNavigateToModule?: (moduleId: string, subcategoryId?: string) => void;
}

const REASONS: CreditNoteReason[] = [
  'Returned Goods',
  'Damaged / Spoiled',
  'Pricing Error',
  'Short Delivery',
  'Order Cancellation',
  'Goodwill Discount',
  'POS Return',
  'Other',
];

const SETTLEMENT_METHODS: CreditNoteSettlementMethod[] = [
  'Apply to Invoice Balance',
  'Account Credit',
  'Bank Transfer / EFT Refund',
  'Cash Refund',
  'Card Refund',
];

interface DraftLineItem {
  id: string;
  productId?: string;
  sku: string;
  description: string;
  packSize: string;
  maxQty?: number;
  quantity: number;
  unitPrice: number;
  vatRate: number;
}

export const CreditNotesView: React.FC<CreditNotesViewProps> = ({
  initialFilter = 'ALL',
  initialOpenCreate = false,
  initialInvoiceId,
  initialMerchantOrderId,
  onNavigateToModule,
}) => {
  const {
    creditNotes,
    invoices,
    merchantOrders,
    posTransactions,
    customers,
    products,
    company,
    createCreditNote,
    voidCreditNote,
    deleteCreditNote,
  } = useERP();

  const currency = company?.currency || 'R';
  const defaultVatRate = Number(company?.vatRate) || 0;

  const [filterTab, setFilterTab] = useState<string>(initialFilter);
  const [search, setSearch] = useState('');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(
    Boolean(initialOpenCreate || initialInvoiceId || initialMerchantOrderId)
  );
  const [selectedForPrint, setSelectedForPrint] = useState<CreditNote | null>(null);
  const [printDocTab, setPrintDocTab] = useState<
    'credit-note' | 'original-invoice' | 'updated-invoice' | 'full-pack'
  >('credit-note');
  const [voidTarget, setVoidTarget] = useState<CreditNote | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CreditNote | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolveCreditNoteInvoices = (
    cn: CreditNote
  ): { originalInvoice: Invoice | null; updatedInvoice: Invoice | null } => {
    const liveInv =
      (cn.invoiceId ? invoices.find((i) => i.id === cn.invoiceId) : undefined) ||
      (cn.invoiceNumber ? invoices.find((i) => i.invoiceNumber === cn.invoiceNumber) : undefined);

    if (cn.originalInvoiceSnapshot || cn.updatedInvoiceSnapshot) {
      const orig = cn.originalInvoiceSnapshot || liveInv || null;
      const upd =
        cn.updatedInvoiceSnapshot ||
        (liveInv
          ? {
              ...liveInv,
              creditApplied: Math.max(Number(liveInv.creditApplied) || 0, Number(cn.grandTotal) || 0),
              balanceDue: Math.max(
                0,
                liveInv.grandTotal -
                  (Number(liveInv.amountPaid) || 0) -
                  Math.max(Number(liveInv.creditApplied) || 0, Number(cn.grandTotal) || 0)
              ),
            }
          : null);
      return { originalInvoice: orig, updatedInvoice: upd };
    }

    if (!liveInv) {
      return { originalInvoice: null, updatedInvoice: null };
    }

    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const prevCredit = Math.max(0, round2((Number(liveInv.creditApplied) || 0) - (Number(cn.grandTotal) || 0)));
    const origBalance = Math.max(0, round2(liveInv.grandTotal - (Number(liveInv.amountPaid) || 0) - prevCredit));
    const originalInvoice: Invoice = {
      ...liveInv,
      creditApplied: prevCredit,
      balanceDue: origBalance,
      status:
        origBalance <= 0.01
          ? 'Paid'
          : (Number(liveInv.amountPaid) || 0) + prevCredit > 0
          ? 'Partial'
          : 'Sent',
    };

    const updatedCredit = Math.max(Number(liveInv.creditApplied) || 0, round2(prevCredit + (Number(cn.grandTotal) || 0)));
    const updatedBalance = Math.max(0, round2(liveInv.grandTotal - (Number(liveInv.amountPaid) || 0) - updatedCredit));
    const updatedInvoice: Invoice = {
      ...liveInv,
      creditApplied: updatedCredit,
      creditNoteNumbers: Array.from(new Set([...(liveInv.creditNoteNumbers || []), cn.creditNoteNumber])),
      balanceDue: updatedBalance,
      status:
        updatedBalance <= 0.01
          ? 'Paid'
          : (Number(liveInv.amountPaid) || 0) + updatedCredit > 0
          ? 'Partial'
          : liveInv.status,
      notes: `${liveInv.notes ? `${liveInv.notes} | ` : ''}Updated by ${cn.creditNoteNumber} (-${currency} ${cn.grandTotal.toFixed(2)})`,
    };

    return { originalInvoice, updatedInvoice };
  };

  const openDocumentViewer = (
    cn: CreditNote,
    tab: 'credit-note' | 'original-invoice' | 'updated-invoice' | 'full-pack' = 'credit-note'
  ) => {
    setSelectedForPrint(cn);
    setPrintDocTab(tab);
  };

  // Creation Form State
  const [sourceType, setSourceType] = useState<CreditNoteSourceType>(
    initialMerchantOrderId ? 'MERCHANT_ORDER' : initialInvoiceId ? 'INVOICE' : 'INVOICE'
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(initialInvoiceId || '');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialMerchantOrderId || '');
  const [selectedPosId, setSelectedPosId] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');

  const [customerName, setCustomerName] = useState('');
  const [customerTradingName, setCustomerTradingName] = useState('');
  const [customerVat, setCustomerVat] = useState('');
  const [branchId, setBranchId] = useState<string | undefined>(undefined);
  const [branchName, setBranchName] = useState('');

  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState<CreditNoteReason>('Returned Goods');
  const [settlementMethod, setSettlementMethod] = useState<CreditNoteSettlementMethod>('Apply to Invoice Balance');
  const [refundReference, setRefundReference] = useState('');
  const [restockItems, setRestockItems] = useState<boolean>(true);
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<DraftLineItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Populate from Invoice
  const populateFromInvoice = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = invoices.find((i) => i.id === invId);
    if (!inv) {
      setDraftItems([]);
      return;
    }
    setSelectedCustomerId(inv.customerId || '');
    setCustomerName(inv.customerName || '');
    setCustomerTradingName(inv.customerTradingName || inv.customerName || '');
    setCustomerVat(inv.customerVat || '');
    setBranchId(inv.branchId);
    setBranchName(inv.branchName || '');
    setSettlementMethod(inv.balanceDue > 0.01 ? 'Apply to Invoice Balance' : 'Bank Transfer / EFT Refund');
    setRefundReference(inv.invoiceNumber);
    setDraftItems(
      (inv.items || []).map((it, idx) => ({
        id: `d_${idx}_${Date.now()}`,
        productId: it.productId,
        sku: it.sku || 'ITEM',
        description: it.description,
        packSize: it.packSize || 'Unit',
        maxQty: it.quantity,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        vatRate: it.vatRate ?? defaultVatRate,
      }))
    );
  };

  // Populate from Merchant Order
  const populateFromOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    const ord = merchantOrders.find((o) => o.id === orderId);
    if (!ord) {
      setDraftItems([]);
      return;
    }
    const linkedInv = ord.invoiceId ? invoices.find((i) => i.id === ord.invoiceId) : undefined;
    setSelectedInvoiceId(linkedInv?.id || '');
    setSelectedCustomerId(linkedInv?.customerId || ord.merchantId || '');
    setCustomerName(ord.merchantStoreName || ord.merchantName || '');
    setCustomerTradingName(ord.merchantStoreName || ord.merchantName || '');
    setCustomerVat(linkedInv?.customerVat || '');
    setBranchName(ord.branch || '');
    setSettlementMethod(
      linkedInv && linkedInv.balanceDue > 0.01 ? 'Apply to Invoice Balance' : 'Bank Transfer / EFT Refund'
    );
    setRefundReference(ord.orderNumber);
    setDraftItems(
      (ord.items || []).map((it, idx) => {
        const matchedProd = products.find((p) => p.id === it.productId || p.name === it.productName);
        return {
          id: `do_${idx}_${Date.now()}`,
          productId: it.productId,
          sku: matchedProd?.sku || 'ORD',
          description: it.productName,
          packSize: it.packSize || matchedProd?.packSize || 'Unit',
          maxQty: it.quantity,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          vatRate: matchedProd?.vatApplicable === false ? 0 : defaultVatRate,
        };
      })
    );
  };

  // Populate from POS Receipt
  const populateFromPos = (posId: string) => {
    setSelectedPosId(posId);
    const tx = posTransactions.find((t) => t.id === posId);
    if (!tx) {
      setDraftItems([]);
      return;
    }
    setSelectedInvoiceId(tx.invoiceId || '');
    setSelectedCustomerId(tx.customerId || 'cust_walk_in');
    setCustomerName(tx.customerName || 'Walk-in Retail Customer');
    setCustomerTradingName(tx.customerName || 'Walk-in Retail Customer');
    setBranchName(tx.branch || 'POS Retail Counter');
    setReason('POS Return');
    setSettlementMethod(
      tx.paymentMethod === 'CASH'
        ? 'Cash Refund'
        : tx.paymentMethod === 'CARD'
        ? 'Card Refund'
        : tx.paymentMethod === 'EFT'
        ? 'Bank Transfer / EFT Refund'
        : 'Apply to Invoice Balance'
    );
    setRefundReference(tx.receiptNumber);
    setDraftItems(
      (tx.items || []).map((it, idx) => ({
        id: `dp_${idx}_${Date.now()}`,
        productId: it.productId,
        sku: it.sku || 'POS',
        description: it.productName,
        packSize: it.packSize || 'Unit',
        maxQty: it.quantity,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        vatRate: it.vatApplicable === false ? 0 : defaultVatRate,
      }))
    );
  };

  // Populate from Standalone Customer
  const populateFromCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const cust = customers.find((c) => c.id === custId);
    if (!cust) return;
    setCustomerName(cust.registeredName);
    setCustomerTradingName(cust.tradingName || cust.registeredName);
    setCustomerVat(cust.vatNumber || '');
    setBranchId(cust.branches?.[0]?.id);
    setBranchName(cust.branches?.[0]?.branchName || '');
  };

  // Handle initialInvoiceId / initialMerchantOrderId on mount
  useEffect(() => {
    if (initialInvoiceId) {
      setSourceType('INVOICE');
      populateFromInvoice(initialInvoiceId);
      setIsCreateOpen(true);
    } else if (initialMerchantOrderId) {
      setSourceType('MERCHANT_ORDER');
      populateFromOrder(initialMerchantOrderId);
      setIsCreateOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInvoiceId, initialMerchantOrderId]);

  const resetCreateForm = () => {
    setFormError(null);
    setSourceType('INVOICE');
    setSelectedInvoiceId('');
    setSelectedOrderId('');
    setSelectedPosId('');
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerTradingName('');
    setCustomerVat('');
    setBranchId(undefined);
    setBranchName('');
    setIssueDate(new Date().toISOString().split('T')[0]);
    setReason('Returned Goods');
    setSettlementMethod('Apply to Invoice Balance');
    setRefundReference('');
    setRestockItems(true);
    setNotes('');
    setDraftItems([]);
  };

  const openCreateModal = () => {
    resetCreateForm();
    setIsCreateOpen(true);
  };

  const handleSourceTabChange = (nextSource: CreditNoteSourceType) => {
    setSourceType(nextSource);
    setFormError(null);
    setSelectedInvoiceId('');
    setSelectedOrderId('');
    setSelectedPosId('');
    setDraftItems([]);
    if (nextSource === 'STANDALONE') {
      setSettlementMethod('Account Credit');
      setDraftItems([
        {
          id: `custom_${Date.now()}`,
          sku: 'ADJ',
          description: '',
          packSize: 'Unit',
          quantity: 1,
          unitPrice: 0,
          vatRate: defaultVatRate,
        },
      ]);
    }
  };

  const addDraftLine = (productId?: string) => {
    if (productId) {
      const prod = products.find((p) => p.id === productId);
      if (prod) {
        setDraftItems((prev) => [
          ...prev,
          {
            id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            productId: prod.id,
            sku: prod.sku,
            description: prod.name,
            packSize: prod.packSize || 'Unit',
            quantity: 1,
            unitPrice: prod.unitPrice,
            vatRate: prod.vatApplicable ? defaultVatRate : 0,
          },
        ]);
        return;
      }
    }
    setDraftItems((prev) => [
      ...prev,
      {
        id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        sku: 'ADJ',
        description: '',
        packSize: 'Unit',
        quantity: 1,
        unitPrice: 0,
        vatRate: defaultVatRate,
      },
    ]);
  };

  const updateDraftLine = (id: string, patch: Partial<DraftLineItem>) => {
    setDraftItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeDraftLine = (id: string) => {
    setDraftItems((prev) => prev.filter((it) => it.id !== id));
  };

  // Live form totals
  const formTotals = useMemo(() => {
    let subtotal = 0;
    let vatTotal = 0;
    let totalUnits = 0;
    draftItems.forEach((it) => {
      const qty = Math.max(0, Number(it.quantity) || 0);
      const price = Math.max(0, Number(it.unitPrice) || 0);
      const vr = Math.max(0, Number(it.vatRate) || 0);
      const sub = Math.round(qty * price * 100) / 100;
      const vat = Math.round(sub * (vr / 100) * 100) / 100;
      subtotal += sub;
      vatTotal += vat;
      totalUnits += qty;
    });
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      vatTotal: Math.round(vatTotal * 100) / 100,
      grandTotal: Math.round((subtotal + vatTotal) * 100) / 100,
      totalUnits,
    };
  }, [draftItems]);

  const linkedInvoiceObj = useMemo(
    () => (selectedInvoiceId ? invoices.find((i) => i.id === selectedInvoiceId) : undefined),
    [selectedInvoiceId, invoices]
  );

  // Submit new Credit Note / Refund
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerName.trim()) {
      setFormError('Please select or enter a customer name.');
      return;
    }

    const activeLines = draftItems.filter(
      (it) => (Number(it.quantity) || 0) > 0 && it.description.trim().length > 0
    );
    if (activeLines.length === 0) {
      setFormError('Add at least one line item with a description and quantity greater than 0.');
      return;
    }

    if (formTotals.grandTotal <= 0) {
      setFormError('Credit / Refund total must be greater than R 0.00.');
      return;
    }

    setIsSubmitting(true);
    try {
      const linkedOrd = selectedOrderId ? merchantOrders.find((o) => o.id === selectedOrderId) : undefined;
      const linkedPos = selectedPosId ? posTransactions.find((t) => t.id === selectedPosId) : undefined;

      const created = await createCreditNote({
        sourceType,
        issueDate,
        customerId: selectedCustomerId || linkedInvoiceObj?.customerId || '',
        customerName: customerName.trim(),
        customerTradingName: customerTradingName.trim() || customerName.trim(),
        customerVat: customerVat.trim(),
        branchId,
        branchName: branchName.trim() || undefined,
        invoiceId: linkedInvoiceObj?.id,
        invoiceNumber: linkedInvoiceObj?.invoiceNumber,
        merchantOrderId: linkedOrd?.id,
        merchantOrderNumber: linkedOrd?.orderNumber,
        posTransactionId: linkedPos?.id,
        posReceiptNumber: linkedPos?.receiptNumber,
        items: activeLines.map((it) => ({
          productId: it.productId,
          sku: it.sku,
          description: it.description.trim(),
          packSize: it.packSize,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          vatRate: Number(it.vatRate),
        })),
        reason,
        settlementMethod,
        refundReference: refundReference.trim(),
        restockItems,
        notes: notes.trim(),
      });

      setIsCreateOpen(false);
      openDocumentViewer(created, 'credit-note');
      setStatusBanner({
        type: 'success',
        text: `${created.creditNoteNumber} (${currency} ${created.grandTotal.toFixed(2)}) issued. Credit Note, Original Invoice, and Updated Invoice are ready to view or print.`,
      });
      setTimeout(() => setStatusBanner(null), 6500);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to issue credit note / refund.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // KPI Metrics (active non-voided)
  const kpis = useMemo(() => {
    const active = (creditNotes || []).filter((c) => c.status !== 'Voided');
    const totalIssued = active.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
    const appliedToInvoices = active
      .filter((c) => c.settlementMethod === 'Apply to Invoice Balance' || c.settlementMethod === 'Account Credit')
      .reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
    const directRefunds = active
      .filter((c) => c.type === 'REFUND')
      .reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
    const restockedCount = active.filter((c) => c.restocked).length;
    const restockedUnits = active
      .filter((c) => c.restocked)
      .reduce(
        (acc, c) => acc + (c.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0),
        0
      );

    return {
      activeCount: active.length,
      totalIssued,
      appliedToInvoices,
      directRefunds,
      directRefundCount: active.filter((c) => c.type === 'REFUND').length,
      restockedCount,
      restockedUnits,
    };
  }, [creditNotes]);

  // Filtered Ledger Rows
  const filteredCreditNotes = useMemo(() => {
    return (creditNotes || []).filter((cn) => {
      if (filterTab === 'CREDIT_NOTE' && (cn.type !== 'CREDIT_NOTE' || cn.status === 'Voided')) return false;
      if (filterTab === 'REFUND' && (cn.type !== 'REFUND' || cn.status === 'Voided')) return false;
      if (filterTab === 'APPLIED' && cn.status !== 'Applied') return false;
      if (filterTab === 'RESTOCKED' && (!cn.restocked || cn.status === 'Voided')) return false;
      if (filterTab === 'VOIDED' && cn.status !== 'Voided') return false;

      const q = search.toLowerCase().trim();
      if (!q) return true;
      return (
        cn.creditNoteNumber.toLowerCase().includes(q) ||
        cn.customerName.toLowerCase().includes(q) ||
        (cn.branchName && cn.branchName.toLowerCase().includes(q)) ||
        (cn.invoiceNumber && cn.invoiceNumber.toLowerCase().includes(q)) ||
        (cn.merchantOrderNumber && cn.merchantOrderNumber.toLowerCase().includes(q)) ||
        (cn.posReceiptNumber && cn.posReceiptNumber.toLowerCase().includes(q)) ||
        cn.reason.toLowerCase().includes(q) ||
        cn.settlementMethod.toLowerCase().includes(q) ||
        (cn.refundReference && cn.refundReference.toLowerCase().includes(q))
      );
    });
  }, [creditNotes, filterTab, search]);

  const handleConfirmVoid = async () => {
    if (!voidTarget) return;
    setIsSubmitting(true);
    try {
      await voidCreditNote(voidTarget.id, voidReasonInput.trim() || 'Voided by administrator');
      setStatusBanner({
        type: 'success',
        text: `${voidTarget.creditNoteNumber} has been voided. Linked invoice balance, stock quantities, and journal entry were reversed.`,
      });
      setVoidTarget(null);
      setVoidReasonInput('');
      setTimeout(() => setStatusBanner(null), 6500);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to void credit note.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      const code = deleteTarget.creditNoteNumber;
      await deleteCreditNote(deleteTarget.id);
      setStatusBanner({
        type: 'success',
        text: `${code} permanently deleted and any active invoice, stock, and GL links reversed.`,
      });
      setDeleteTarget(null);
      setTimeout(() => setStatusBanner(null), 6500);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to delete credit note.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const completedPosReceipts = useMemo(
    () => (posTransactions || []).filter((t) => t.status === 'COMPLETED'),
    [posTransactions]
  );

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6 shadow-sm no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#DE9E74] font-semibold uppercase tracking-wider mb-1">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Linked Financial Control</span>
              <span className="text-[#4A382E]">·</span>
              <span className="text-[#A69385] font-mono tabular-nums">
                Invoices · Orders · POS · Inventory · General Ledger
              </span>
            </div>
            <h1 className="text-2xl font-serif font-bold text-white tracking-tight">
              Refunds & Credit Notes
            </h1>
            <p className="text-xs text-[#C5B7AC] mt-1 max-w-2xl leading-relaxed">
              Issue SARS-compliant credit notes and cash/EFT refunds linked directly to Tax Invoices, Merchant Orders, and POS Receipts. Automatically reconciles debtor balances, restocks returned bakery goods, and posts balanced double-entry journal entries.
            </p>
          </div>

          <button
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Issue Credit Note / Refund</span>
          </button>
        </div>

        {statusBanner && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/60 border-red-700/60 text-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <button
              onClick={() => setStatusBanner(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 4 Live Cross-ERP KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Total Credits & Refunds</span>
            <RotateCcw className="w-4 h-4 text-[#CC8468]" />
          </div>
          <div className="text-xl font-bold font-mono text-[#2B150A] tabular-nums">
            {currency} {kpis.totalIssued.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-stone-500 mt-1 font-mono tabular-nums">
            {kpis.activeCount} active documents posted to GL
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Applied to AR / Invoices</span>
            <FileText className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold font-mono text-emerald-700 tabular-nums">
            {currency} {kpis.appliedToInvoices.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            Deducted from debtor balances
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Direct Refunds Paid</span>
            <Wallet className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-xl font-bold font-mono text-rose-700 tabular-nums">
            {currency} {kpis.directRefunds.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-stone-500 mt-1 font-mono tabular-nums">
            {kpis.directRefundCount} EFT / Cash / Card payouts
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Goods Restocked</span>
            <PackageCheck className="w-4 h-4 text-amber-700" />
          </div>
          <div className="text-xl font-bold font-mono text-[#2B150A] tabular-nums">
            {kpis.restockedUnits.toLocaleString('en-ZA')} Units
          </div>
          <div className="text-[11px] text-stone-500 mt-1 font-mono tabular-nums">
            Across {kpis.restockedCount} inventory returns
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between no-print">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search CN/RF #, invoice #, order #, customer, reason..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg text-[#2B150A] placeholder-stone-400 focus:outline-hidden focus:border-[#CC8468]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-stone-200 rounded-lg overflow-x-auto">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'CREDIT_NOTE', label: 'Credit Notes' },
            { id: 'REFUND', label: 'Direct Refunds' },
            { id: 'APPLIED', label: 'Applied to Invoices' },
            { id: 'RESTOCKED', label: 'Restocked Returns' },
            { id: 'VOIDED', label: 'Voided' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-[#2B150A] text-white font-semibold'
                  : 'text-stone-600 hover:text-[#2B150A] hover:bg-stone-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Ledger Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden shadow-2xs no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4 font-semibold">Document & Date</th>
                <th className="py-3 px-4 font-semibold">Customer & Branch</th>
                <th className="py-3 px-4 font-semibold">Linked Source</th>
                <th className="py-3 px-4 font-semibold">Settlement & ERP Links</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold text-center">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredCreditNotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-stone-500">
                    <div className="font-semibold text-[#2B150A] mb-1">
                      No refunds or credit notes match your current filter.
                    </div>
                    <p className="text-xs text-stone-400">
                      Issue a credit note from any Tax Invoice, Merchant Order, POS Receipt, or customer account.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCreditNotes.map((cn) => {
                  const totalQty = (cn.items || []).reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);
                  return (
                    <tr
                      key={cn.id}
                      className={`hover:bg-stone-50/80 transition-colors ${
                        cn.status === 'Voided' ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-bold text-[#391E0F]">{cn.creditNoteNumber}</div>
                        <div className="text-[11px] text-stone-500 font-mono tabular-nums mt-0.5">
                          {cn.issueDate} · {cn.type === 'REFUND' ? 'Refund' : 'Credit Note'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#2B150A] truncate max-w-[200px]">
                          {cn.customerName}
                        </div>
                        <div className="text-[11px] text-stone-500 truncate max-w-[200px]">
                          {cn.branchName || cn.customerTradingName || 'Head Office'} · {cn.reason}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-0.5 text-[11px] font-mono">
                          {cn.invoiceNumber && (
                            <button
                              type="button"
                              onClick={() => onNavigateToModule?.('invoices', 'all-invoices')}
                              className="inline-flex items-center gap-1 text-[#8C4B2E] hover:text-[#2B150A] font-semibold text-left cursor-pointer"
                            >
                              <FileText className="w-3 h-3 shrink-0" />
                              <span>{cn.invoiceNumber}</span>
                              <ArrowUpRight className="w-3 h-3 opacity-60" />
                            </button>
                          )}
                          {cn.merchantOrderNumber && (
                            <button
                              type="button"
                              onClick={() => onNavigateToModule?.('merchant-orders', 'orders-all')}
                              className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900 font-semibold text-left cursor-pointer"
                            >
                              <Store className="w-3 h-3 shrink-0" />
                              <span>{cn.merchantOrderNumber}</span>
                            </button>
                          )}
                          {cn.posReceiptNumber && (
                            <button
                              type="button"
                              onClick={() => onNavigateToModule?.('pos', 'pos-receipts')}
                              className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-semibold text-left cursor-pointer"
                            >
                              <Receipt className="w-3 h-3 shrink-0" />
                              <span>{cn.posReceiptNumber}</span>
                            </button>
                          )}
                          {!cn.invoiceNumber && !cn.merchantOrderNumber && !cn.posReceiptNumber && (
                            <span className="text-stone-400">Standalone Account Credit</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#2B150A] text-xs">{cn.settlementMethod}</div>
                        <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          {cn.restocked && (
                            <button
                              type="button"
                              onClick={() => onNavigateToModule?.('stock', 'stock-movements-history')}
                              className="text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              Stock +{totalQty}
                            </button>
                          )}
                          {cn.restocked && cn.journalEntryId && <span>·</span>}
                          {cn.journalEntryId && cn.status !== 'Voided' && (
                            <button
                              type="button"
                              onClick={() => onNavigateToModule?.('accounting', 'journal-entries')}
                              className="text-[#8C4B2E] hover:underline font-medium cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Landmark className="w-3 h-3" />
                              <span>GL Posted</span>
                            </button>
                          )}
                          {cn.refundReference && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-stone-400">Ref: {cn.refundReference}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                        <div className={cn.status === 'Voided' ? 'line-through text-stone-400' : 'text-rose-700'}>
                          -{currency} {cn.grandTotal.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                        </div>
                        {cn.vatTotal > 0 && (
                          <div className="text-[10px] text-stone-400 font-normal">
                            Incl. VAT {currency} {cn.vatTotal.toFixed(2)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                            cn.status === 'Applied'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : cn.status === 'Refunded'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : cn.status === 'Voided'
                              ? 'bg-stone-100 text-stone-500 border-stone-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {cn.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {(cn.invoiceId || cn.invoiceNumber || cn.originalInvoiceSnapshot || cn.updatedInvoiceSnapshot) && (
                            <>
                              <button
                                type="button"
                                onClick={() => openDocumentViewer(cn, 'original-invoice')}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold transition-colors cursor-pointer"
                                title="View / Print Original Invoice (Pre-Credit)"
                              >
                                Original Inv
                              </button>
                              <button
                                type="button"
                                onClick={() => openDocumentViewer(cn, 'updated-invoice')}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold transition-colors cursor-pointer"
                                title="View / Print Updated Invoice (Post-Credit)"
                              >
                                Updated Inv
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => openDocumentViewer(cn, 'credit-note')}
                            className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                            title="View / Print Credit Note & Linked Invoices"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {cn.status !== 'Voided' && (
                            <button
                              onClick={() => {
                                setVoidTarget(cn);
                                setVoidReasonInput('');
                              }}
                              className="p-1.5 rounded-lg bg-stone-100 hover:bg-amber-100 text-stone-700 hover:text-amber-800 transition-colors cursor-pointer"
                              title="Void & Reverse All ERP Effects"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            onClick={() => setDeleteTarget(cn)}
                            className="p-1.5 rounded-lg bg-stone-100 hover:bg-red-100 text-stone-600 hover:text-red-700 transition-colors cursor-pointer"
                            title="Delete Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE CREDIT NOTE / REFUND MODAL */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-[#171311] text-white px-6 py-4 flex items-center justify-between border-b border-[#2C211B]">
              <div>
                <h2 className="text-lg font-serif font-bold">Issue Linked Credit Note / Refund</h2>
                <p className="text-[11px] text-[#C5B7AC]">
                  Automatically updates linked Tax Invoices, Inventory Stock, POS Receipts, and General Ledger.
                </p>
              </div>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-[#C5B7AC] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-5">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Source Selector Tabs */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-2">
                  1. Select Source Document
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'INVOICE' as CreditNoteSourceType, label: 'Tax Invoice', icon: FileText },
                    { id: 'MERCHANT_ORDER' as CreditNoteSourceType, label: 'Merchant Order', icon: Store },
                    { id: 'POS_RECEIPT' as CreditNoteSourceType, label: 'POS Receipt', icon: Receipt },
                    { id: 'STANDALONE' as CreditNoteSourceType, label: 'Customer Account', icon: Building2 },
                  ].map((src) => {
                    const Icon = src.icon;
                    const active = sourceType === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => handleSourceTabChange(src.id)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'bg-[#2B150A] text-white border-[#2B150A]'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-[#CC8468]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-semibold">{src.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Source Dropdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-stone-50 border border-stone-200 rounded-xl p-4">
                {sourceType === 'INVOICE' && (
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Select Tax Invoice to Credit / Refund
                    </label>
                    <select
                      value={selectedInvoiceId}
                      onChange={(e) => populateFromInvoice(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                    >
                      <option value="">-- Choose Tax Invoice ({invoices.length} available) --</option>
                      {invoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} · {inv.customerName} · Total {currency} {inv.grandTotal.toFixed(2)} · Bal {currency} {inv.balanceDue.toFixed(2)} ({inv.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {sourceType === 'MERCHANT_ORDER' && (
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Select Merchant Order
                    </label>
                    <select
                      value={selectedOrderId}
                      onChange={(e) => populateFromOrder(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                    >
                      <option value="">-- Choose Merchant Order ({merchantOrders.length} available) --</option>
                      {merchantOrders.map((ord) => (
                        <option key={ord.id} value={ord.id}>
                          {ord.orderNumber} · {ord.merchantStoreName || ord.merchantName} · {currency} {(Number(ord.total) || 0).toFixed(2)} ({ord.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {sourceType === 'POS_RECEIPT' && (
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Select Completed POS Receipt
                    </label>
                    <select
                      value={selectedPosId}
                      onChange={(e) => populateFromPos(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                    >
                      <option value="">-- Choose POS Receipt ({completedPosReceipts.length} eligible) --</option>
                      {completedPosReceipts.map((tx) => (
                        <option key={tx.id} value={tx.id}>
                          {tx.receiptNumber} · {tx.customerName || 'Walk-in'} · {currency} {tx.total.toFixed(2)} ({tx.paymentMethod})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {sourceType === 'STANDALONE' && (
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Select Registered Customer (Optional)
                    </label>
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => populateFromCustomer(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                    >
                      <option value="">-- Select from Customer Directory or type below --</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.registeredName} ({c.accountCode})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer / Company Legal Name"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Branch / Store Name
                  </label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Store Outlet or Head Office"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                  />
                </div>
              </div>

              {/* Line Items Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    2. Credited / Returned Items
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) addDraftLine(e.target.value);
                      }}
                      className="px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A]"
                    >
                      <option value="">+ Add Catalog Product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} · {p.name} ({currency} {p.unitPrice.toFixed(2)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => addDraftLine()}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-stone-100 hover:bg-stone-200 text-[#2B150A] cursor-pointer"
                    >
                      + Custom Line
                    </button>
                  </div>
                </div>

                <div className="border border-stone-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-stone-50 text-stone-500 uppercase text-[10px] border-b border-stone-200">
                      <tr>
                        <th className="py-2 px-3 text-left">Description</th>
                        <th className="py-2 px-2 text-left w-24">SKU</th>
                        <th className="py-2 px-2 text-right w-20">Return Qty</th>
                        <th className="py-2 px-2 text-right w-28">Unit Price ({currency})</th>
                        <th className="py-2 px-2 text-right w-20">VAT %</th>
                        <th className="py-2 px-3 text-right w-28">Line Total</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {draftItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-stone-400">
                            Select a source document above or add a product line to begin.
                          </td>
                        </tr>
                      ) : (
                        draftItems.map((it) => {
                          const sub = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
                          const tot = sub * (1 + (Number(it.vatRate) || 0) / 100);
                          return (
                            <tr key={it.id}>
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={it.description}
                                  onChange={(e) => updateDraftLine(it.id, { description: e.target.value })}
                                  placeholder="Product or credit description"
                                  className="w-full px-2 py-1 border border-stone-200 rounded text-xs text-[#2B150A]"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={it.sku}
                                  onChange={(e) => updateDraftLine(it.id, { sku: e.target.value })}
                                  className="w-full px-2 py-1 border border-stone-200 rounded text-xs font-mono text-stone-600"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={it.quantity}
                                  onChange={(e) =>
                                    updateDraftLine(it.id, { quantity: Math.max(0, Number(e.target.value) || 0) })
                                  }
                                  className="w-full px-2 py-1 border border-stone-200 rounded text-xs text-right font-mono tabular-nums"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={it.unitPrice}
                                  onChange={(e) =>
                                    updateDraftLine(it.id, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                                  }
                                  className="w-full px-2 py-1 border border-stone-200 rounded text-xs text-right font-mono tabular-nums"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.5"
                                  value={it.vatRate}
                                  onChange={(e) =>
                                    updateDraftLine(it.id, { vatRate: Math.max(0, Number(e.target.value) || 0) })
                                  }
                                  className="w-full px-2 py-1 border border-stone-200 rounded text-xs text-right font-mono tabular-nums"
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#2B150A] tabular-nums">
                                {currency} {tot.toFixed(2)}
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeDraftLine(it.id)}
                                  className="text-stone-400 hover:text-red-600 cursor-pointer"
                                  title="Remove line"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Settlement, Reason & Restock Controls */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Reason for Credit / Refund
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as CreditNoteReason)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A]"
                  >
                    {REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Settlement Mode
                  </label>
                  <select
                    value={settlementMethod}
                    onChange={(e) => setSettlementMethod(e.target.value as CreditNoteSettlementMethod)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A]"
                  >
                    {SETTLEMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Bank / EFT / Reference #
                  </label>
                  <input
                    type="text"
                    value={refundReference}
                    onChange={(e) => setRefundReference(e.target.value)}
                    placeholder="e.g. EFT-REF-001 or Receipt #"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Internal Notes / Audit Remarks
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes printed on credit note voucher"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg text-[#2B150A]"
                  />
                </div>
              </div>

              {/* Restock Toggle */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restockItems}
                  onChange={(e) => setRestockItems(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300 accent-[#2B150A]"
                />
                <div className="text-xs">
                  <div className="font-bold text-[#2B150A]">
                    Restock returned goods back into live Inventory
                  </div>
                  <div className="text-stone-600 mt-0.5">
                    When checked, matching product stock levels and warehouse stock counts will automatically increase by{' '}
                    <span className="font-mono font-semibold">{formTotals.totalUnits} units</span> and a{' '}
                    <span className="font-mono font-semibold">RETURN</span> stock movement will be recorded. Uncheck for spoiled/damaged write-offs or pricing adjustments.
                  </div>
                </div>
              </label>

              {/* Side-by-Side Original vs Updated Invoice Preview when linked to an Invoice */}
              {linkedInvoiceObj && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                        Original Invoice (Before Credit)
                      </span>
                      <span className="font-mono font-bold text-[#2B150A]">{linkedInvoiceObj.invoiceNumber}</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Original Invoice Total:</span>
                      <span className="font-mono font-semibold text-[#2B150A]">
                        {currency} {linkedInvoiceObj.grandTotal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Previous Balance Due:</span>
                      <span className="font-mono font-bold text-amber-900">
                        {currency} {linkedInvoiceObj.balanceDue.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                        Updated Invoice (After Credit)
                      </span>
                      <span className="font-mono font-bold text-emerald-900">{linkedInvoiceObj.invoiceNumber}</span>
                    </div>
                    <div className="flex justify-between text-rose-700">
                      <span>Less This Credit / Refund:</span>
                      <span className="font-mono font-semibold">
                        -{currency} {formTotals.grandTotal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-900 font-bold">
                      <span>Updated Balance Due:</span>
                      <span className="font-mono">
                        {currency}{' '}
                        {Math.max(
                          0,
                          linkedInvoiceObj.grandTotal -
                            (Number(linkedInvoiceObj.amountPaid) || 0) -
                            ((Number(linkedInvoiceObj.creditApplied) || 0) + formTotals.grandTotal)
                        ).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Cross-ERP Impact Summary */}
              <div className="bg-[#FAF7F3] border border-[#E5D7C8] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 text-xs text-[#593E2F]">
                  <div className="font-bold text-[#2B150A] uppercase tracking-wider text-[10px]">
                    Automatic Cross-ERP Sync Impact
                  </div>
                  <div>
                    · <strong>General Ledger:</strong> Dr 4010 Sales Returns ({currency} {formTotals.subtotal.toFixed(2)})
                    {formTotals.vatTotal > 0 ? ` + Dr 2020 Output VAT (${currency} ${formTotals.vatTotal.toFixed(2)})` : ''}{' '}
                    / Cr{' '}
                    {settlementMethod === 'Cash Refund'
                      ? '1020 Petty Cash'
                      : settlementMethod === 'Bank Transfer / EFT Refund' || settlementMethod === 'Card Refund'
                      ? '1010 Bank'
                      : '1030 Accounts Receivable'}{' '}
                    ({currency} {formTotals.grandTotal.toFixed(2)})
                  </div>
                  {linkedInvoiceObj && (
                    <div>
                      · <strong>Invoice Pack Generated:</strong> Saves both the{' '}
                      <strong>Original Invoice ({linkedInvoiceObj.invoiceNumber})</strong> and the{' '}
                      <strong>Updated Invoice</strong> right alongside this Credit Note for instant viewing &amp; printing.
                    </div>
                  )}
                  <div>
                    · <strong>Inventory:</strong>{' '}
                    {restockItems
                      ? `Restocks +${formTotals.totalUnits} units & logs RETURN movement`
                      : 'No stock quantity change (write-off / price adjustment)'}
                  </div>
                </div>

                <div className="text-right shrink-0 border-t md:border-t-0 md:border-l border-[#E5D7C8] pt-3 md:pt-0 md:pl-5">
                  <div className="text-[11px] text-stone-500">
                    Subtotal: <span className="font-mono">{currency} {formTotals.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="text-[11px] text-stone-500">
                    VAT: <span className="font-mono">{currency} {formTotals.vatTotal.toFixed(2)}</span>
                  </div>
                  <div className="text-xl font-bold font-mono text-rose-700 tabular-nums mt-1">
                    -{currency} {formTotals.grandTotal.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Form Footer */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-lg bg-[#2B150A] hover:bg-[#391E0F] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Posting Across ERP...' : 'Issue & Sync Across ERP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE CREDIT NOTE + ORIGINAL INVOICE + UPDATED INVOICE PACK MODAL */}
      {selectedForPrint && (() => {
        const { originalInvoice, updatedInvoice } = resolveCreditNoteInvoices(selectedForPrint);
        const hasLinkedInvoices = Boolean(originalInvoice || updatedInvoice);
        return (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[94vh] overflow-y-auto shadow-2xl">
              <div className="sticky top-0 z-20 bg-[#171311] text-white border-b border-[#2C211B] px-5 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#DE9E74] font-mono mr-1">
                    {selectedForPrint.creditNoteNumber}
                  </span>
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#120F0D] border border-[#2C211B]">
                    <button
                      type="button"
                      onClick={() => setPrintDocTab('credit-note')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        printDocTab === 'credit-note'
                          ? 'bg-[#C98A5B] text-[#120F0D]'
                          : 'text-[#A69385] hover:text-white'
                      }`}
                    >
                      Credit Note
                    </button>
                    {originalInvoice && (
                      <button
                        type="button"
                        onClick={() => setPrintDocTab('original-invoice')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          printDocTab === 'original-invoice'
                            ? 'bg-amber-500 text-[#120F0D]'
                            : 'text-[#A69385] hover:text-white'
                        }`}
                      >
                        Original Invoice
                      </button>
                    )}
                    {updatedInvoice && (
                      <button
                        type="button"
                        onClick={() => setPrintDocTab('updated-invoice')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          printDocTab === 'updated-invoice'
                            ? 'bg-emerald-600 text-white'
                            : 'text-[#A69385] hover:text-white'
                        }`}
                      >
                        Updated Invoice
                      </button>
                    )}
                    {hasLinkedInvoices && (
                      <button
                        type="button"
                        onClick={() => setPrintDocTab('full-pack')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          printDocTab === 'full-pack'
                            ? 'bg-white text-[#120F0D]'
                            : 'text-[#A69385] hover:text-white'
                        }`}
                      >
                        All 3 Docs
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>
                      {printDocTab === 'full-pack'
                        ? 'Print All 3 Docs'
                        : printDocTab === 'original-invoice'
                        ? 'Print Original Invoice'
                        : printDocTab === 'updated-invoice'
                        ? 'Print Updated Invoice'
                        : 'Print Credit Note'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedForPrint(null)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-[#A69385] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 1. CREDIT NOTE VOUCHER */}
              {(printDocTab === 'credit-note' || printDocTab === 'full-pack') && (
                <div className="p-8 space-y-6 text-[#2B150A]">
                  <div className="flex items-start justify-between border-b-2 border-[#2B150A] pb-5">
                    <div className="space-y-1">
                      <div className="text-2xl font-serif font-bold tracking-tight">
                        {company.companyName || 'Savouré (Pty) Ltd'}
                      </div>
                      {company.tradingName && (
                        <div className="text-xs text-stone-600">{company.tradingName}</div>
                      )}
                      {company.address && <div className="text-xs text-stone-500 max-w-xs">{company.address}</div>}
                      <div className="text-[11px] text-stone-500 font-mono">
                        {company.email}
                        {company.vatNumber ? ` · VAT: ${company.vatNumber}` : ''}
                        {company.registrationNumber ? ` · Reg: ${company.registrationNumber}` : ''}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs font-bold uppercase tracking-widest text-[#8C4B2E]">
                        {selectedForPrint.type === 'REFUND' ? 'Official Refund Voucher' : 'Tax Credit Note'}
                      </div>
                      <div className="text-2xl font-mono font-bold mt-0.5">
                        {selectedForPrint.creditNoteNumber}
                      </div>
                      <div className="text-xs text-stone-500 font-mono mt-1">
                        Issue Date: {selectedForPrint.issueDate}
                      </div>
                      <div className="text-xs font-bold uppercase mt-1 text-stone-700">
                        Status: {selectedForPrint.status}
                      </div>
                    </div>
                  </div>

                  {/* Client & Reference Block */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-stone-50 border border-stone-200 rounded-xl p-4 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                        Credited To
                      </div>
                      <div className="font-bold text-sm">{selectedForPrint.customerName}</div>
                      {selectedForPrint.branchName && (
                        <div className="text-stone-600">Branch: {selectedForPrint.branchName}</div>
                      )}
                      {selectedForPrint.customerVat && (
                        <div className="text-stone-500 font-mono">Customer VAT: {selectedForPrint.customerVat}</div>
                      )}
                    </div>

                    <div className="sm:text-right space-y-0.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                        Linked ERP References
                      </div>
                      {selectedForPrint.invoiceNumber && (
                        <div className="font-mono">Tax Invoice: <strong>{selectedForPrint.invoiceNumber}</strong></div>
                      )}
                      {selectedForPrint.merchantOrderNumber && (
                        <div className="font-mono">Merchant Order: <strong>{selectedForPrint.merchantOrderNumber}</strong></div>
                      )}
                      {selectedForPrint.posReceiptNumber && (
                        <div className="font-mono">POS Receipt: <strong>{selectedForPrint.posReceiptNumber}</strong></div>
                      )}
                      <div>Settlement: <strong>{selectedForPrint.settlementMethod}</strong></div>
                      <div>Reason: <strong>{selectedForPrint.reason}</strong></div>
                      {selectedForPrint.refundReference && (
                        <div className="font-mono text-stone-600">Ref: {selectedForPrint.refundReference}</div>
                      )}
                    </div>
                  </div>

                  {/* Original vs Updated Invoice Reconciliation Strip */}
                  {originalInvoice && updatedInvoice && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                            Original Invoice ({originalInvoice.invoiceNumber})
                          </span>
                          <button
                            type="button"
                            onClick={() => setPrintDocTab('original-invoice')}
                            className="text-[10px] font-bold underline text-amber-900 cursor-pointer no-print"
                          >
                            Open Full Invoice →
                          </button>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-600">Original Total:</span>
                          <span className="font-mono font-bold">
                            {currency} {originalInvoice.grandTotal.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-600">Balance Before Credit:</span>
                          <span className="font-mono font-bold text-amber-900">
                            {currency} {originalInvoice.balanceDue.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                            Updated Invoice ({updatedInvoice.invoiceNumber})
                          </span>
                          <button
                            type="button"
                            onClick={() => setPrintDocTab('updated-invoice')}
                            className="text-[10px] font-bold underline text-emerald-900 cursor-pointer no-print"
                          >
                            Open Full Invoice →
                          </button>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-600">Total Credits Applied:</span>
                          <span className="font-mono font-bold text-rose-700">
                            -{currency} {(Number(updatedInvoice.creditApplied) || selectedForPrint.grandTotal).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-600">Updated Balance Due:</span>
                          <span className="font-mono font-bold text-emerald-800">
                            {currency} {updatedInvoice.balanceDue.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Items Table */}
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b-2 border-stone-300 text-[10px] uppercase tracking-wider text-stone-500">
                        <th className="py-2 text-left">SKU</th>
                        <th className="py-2 text-left">Item Description</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Unit Price</th>
                        <th className="py-2 text-right">VAT</th>
                        <th className="py-2 text-right">Credit Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {selectedForPrint.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 font-mono text-stone-500">{it.sku}</td>
                          <td className="py-2.5 font-medium">
                            {it.description}
                            {it.packSize ? <span className="text-stone-400 ml-1">({it.packSize})</span> : null}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">{it.quantity}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {currency} {it.unitPrice.toFixed(2)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {currency} {it.vatAmount.toFixed(2)}
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                            -{currency} {it.total.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Totals */}
                  <div className="flex justify-end">
                    <div className="w-64 space-y-1.5 text-xs border-t border-stone-200 pt-3">
                      <div className="flex justify-between">
                        <span className="text-stone-500">Subtotal (Excl. VAT)</span>
                        <span className="font-mono tabular-nums">
                          -{currency} {selectedForPrint.subtotal.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">VAT Adjustment</span>
                        <span className="font-mono tabular-nums">
                          -{currency} {selectedForPrint.vatTotal.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between text-base font-bold border-t-2 border-[#2B150A] pt-2">
                        <span>Total {selectedForPrint.type === 'REFUND' ? 'Refund' : 'Credit'}</span>
                        <span className="font-mono tabular-nums text-rose-700">
                          -{currency} {selectedForPrint.grandTotal.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {selectedForPrint.notes && (
                    <div className="text-xs text-stone-600 bg-stone-50 p-3 rounded-lg border border-stone-200">
                      <strong>Notes:</strong> {selectedForPrint.notes}
                    </div>
                  )}

                  <div className="pt-4 border-t border-stone-200 text-[10px] text-stone-500 flex flex-wrap justify-between gap-2 font-mono">
                    <span>Issued by: {selectedForPrint.createdBy}</span>
                    <span>
                      Inventory: {selectedForPrint.restocked ? 'Returned Goods Restocked' : 'No Stock Adjustment'}
                    </span>
                    <span>
                      GL Journal: {selectedForPrint.journalEntryId ? `JE-${selectedForPrint.creditNoteNumber}` : 'N/A'}
                    </span>
                  </div>
                </div>
              )}

              {/* 2. ORIGINAL INVOICE (PRE-CREDIT) */}
              {(printDocTab === 'original-invoice' || printDocTab === 'full-pack') && originalInvoice && (
                <div
                  className={`p-4 sm:p-8 bg-[#120F0D] ${
                    printDocTab === 'full-pack' ? 'border-t-4 border-[#C98A5B] break-before-page' : ''
                  }`}
                >
                  <LuxuryInvoice
                    invoice={originalInvoice}
                    documentLabel="ORIGINAL INVOICE"
                  />
                </div>
              )}

              {/* 3. UPDATED INVOICE (POST-CREDIT) */}
              {(printDocTab === 'updated-invoice' || printDocTab === 'full-pack') && updatedInvoice && (
                <div
                  className={`p-4 sm:p-8 bg-[#120F0D] ${
                    printDocTab === 'full-pack' ? 'border-t-4 border-emerald-600 break-before-page' : ''
                  }`}
                >
                  <LuxuryInvoice
                    invoice={updatedInvoice}
                    documentLabel="UPDATED INVOICE"
                    creditNoteReference={selectedForPrint.creditNoteNumber}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* INLINE VOID CONFIRMATION MODAL */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#2B150A]">
                  Void {voidTarget.creditNoteNumber}?
                </h3>
                <p className="text-xs text-stone-600 mt-1">
                  Voiding will keep the audit record but automatically reverse the invoice balance credit, undo restocked inventory quantities, and remove the linked General Ledger entry.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Void Reason (Optional)
              </label>
              <input
                type="text"
                value={voidReasonInput}
                onChange={(e) => setVoidReasonInput(e.target.value)}
                placeholder="e.g. Issued in error / duplicate"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg text-[#2B150A]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setVoidTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmVoid}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Void & Reverse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-red-50 text-red-700">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#2B150A]">
                  Permanently Delete {deleteTarget.creditNoteNumber}?
                </h3>
                <p className="text-xs text-stone-600 mt-1">
                  This removes the document permanently and reverses any active invoice credit, stock restock, and General Ledger journal entry linked to it.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
