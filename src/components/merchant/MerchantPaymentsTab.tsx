import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Upload,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  CreditCard,
  Copy,
  Check,
  Eye,
  X,
  Download,
  Building2,
  ShieldCheck,
  Trash2,
  Loader2,
  Receipt,
} from 'lucide-react';
import {
  CompanySettings,
  Invoice,
  MerchantPaymentSubmission,
  PaymentMethod,
  User,
} from '../../types/erp';
import {
  PaymentProofAttachment,
  loadPaymentProof,
  preparePaymentProofFile,
} from '../../utils/paymentProofStorage';

interface MerchantPaymentsTabProps {
  currentUser: User | null;
  customerDisplayName: string;
  currentBranch: string;
  currencySymbol: string;
  company: CompanySettings;
  merchantInvoices: Invoice[];
  submissions: MerchantPaymentSubmission[];
  preselectedInvoiceId?: string | null;
  onClearPreselectedInvoice?: () => void;
  onSubmitPayment: (data: {
    invoiceId?: string;
    invoiceNumber?: string;
    invoiceTotalSnapshot?: number;
    invoiceBalanceSnapshot?: number;
    paymentType: 'FULL' | 'PARTIAL' | 'ON_ACCOUNT';
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber: string;
    notes?: string;
    merchantId?: string;
    merchantName?: string;
    merchantStoreName?: string;
    merchantEmail?: string;
    customerId?: string;
    customerName?: string;
    branch?: string;
    proof?: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      dataUrl: string;
    } | null;
  }) => Promise<MerchantPaymentSubmission>;
}

export const MerchantPaymentsTab: React.FC<MerchantPaymentsTabProps> = ({
  currentUser,
  customerDisplayName,
  currentBranch,
  currencySymbol,
  company,
  merchantInvoices,
  submissions,
  preselectedInvoiceId,
  onClearPreselectedInvoice,
  onSubmitPayment,
}) => {
  const openInvoices = useMemo(
    () =>
      merchantInvoices
        .filter((inv) => (Number(inv.balanceDue) || 0) > 0.01 && inv.status !== 'Paid')
        .sort((a, b) => new Date(b.issueDate || b.date || 0).getTime() - new Date(a.issueDate || a.date || 0).getTime()),
    [merchantInvoices]
  );

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(() => {
    if (preselectedInvoiceId) return preselectedInvoiceId;
    return openInvoices[0]?.id || 'ON_ACCOUNT';
  });
  const [paymentType, setPaymentType] = useState<'FULL' | 'PARTIAL' | 'ON_ACCOUNT'>(() =>
    preselectedInvoiceId || openInvoices.length > 0 ? 'FULL' : 'ON_ACCOUNT'
  );
  const [amountInput, setAmountInput] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer / EFT');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [proofFile, setProofFile] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
  } | null>(null);
  const [proofBusy, setProofBusy] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedBank, setCopiedBank] = useState<boolean>(false);

  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [viewingProofSub, setViewingProofSub] = useState<MerchantPaymentSubmission | null>(null);
  const [loadedProof, setLoadedProof] = useState<PaymentProofAttachment | null>(null);
  const [loadingProof, setLoadingProof] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedInvoice = useMemo(
    () => (selectedInvoiceId !== 'ON_ACCOUNT' ? merchantInvoices.find((i) => i.id === selectedInvoiceId) || null : null),
    [selectedInvoiceId, merchantInvoices]
  );

  // React to preselected invoice clicked from the Invoices tab
  useEffect(() => {
    if (preselectedInvoiceId) {
      const inv = merchantInvoices.find((i) => i.id === preselectedInvoiceId);
      if (inv) {
        setSelectedInvoiceId(inv.id);
        setPaymentType('FULL');
        setAmountInput((Number(inv.balanceDue) || 0).toFixed(2));
        setReferenceNumber((prev) => prev || inv.invoiceNumber);
      }
      onClearPreselectedInvoice?.();
    }
  }, [preselectedInvoiceId, merchantInvoices, onClearPreselectedInvoice]);

  // Keep Full Balance amount synced when switching invoice or selecting Full Balance
  useEffect(() => {
    if (selectedInvoiceId === 'ON_ACCOUNT') {
      setPaymentType('ON_ACCOUNT');
      return;
    }
    if (selectedInvoice && paymentType === 'FULL') {
      setAmountInput((Number(selectedInvoice.balanceDue) || 0).toFixed(2));
    }
  }, [selectedInvoiceId, selectedInvoice, paymentType]);

  const formatMoney = (val: number) =>
    `${currencySymbol} ${(Number(val) || 0).toLocaleString('en-ZA', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const totalBalanceDue = useMemo(
    () => merchantInvoices.reduce((sum, inv) => sum + Math.max(0, Number(inv.balanceDue) || 0), 0),
    [merchantInvoices]
  );

  const pendingSubmissions = useMemo(
    () => submissions.filter((s) => s.status === 'PENDING'),
    [submissions]
  );
  const pendingTotalAmount = useMemo(
    () => pendingSubmissions.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
    [pendingSubmissions]
  );
  const approvedCount = useMemo(
    () => submissions.filter((s) => s.status === 'APPROVED').length,
    [submissions]
  );

  const filteredSubmissions = useMemo(() => {
    if (historyFilter === 'ALL') return submissions;
    return submissions.filter((s) => s.status === historyFilter);
  }, [submissions, historyFilter]);

  const parsedAmount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const projectedRemainingAfterApproval = selectedInvoice
    ? Math.max(0, Math.round(((Number(selectedInvoice.balanceDue) || 0) - parsedAmount) * 100) / 100)
    : null;

  const handleSelectProofFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setProofBusy(true);
    try {
      const prepared = await preparePaymentProofFile(file);
      setProofFile(prepared);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not attach proof of payment file.');
    } finally {
      setProofBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyBankingDetails = async () => {
    const bankText = [
      `${company.tradingName || company.companyName || 'Savouré Artisanal Bakery'} — EFT Banking Details`,
      `Bank: ${company.bankName || 'First National Bank (FNB)'}`,
      `Account Name: ${company.accountHolder || company.companyName || 'Savoure Artisanal Bakery (Pty) Ltd'}`,
      `Account Number: ${company.accountNumber || '62849201847'}`,
      `Branch Code: ${company.branchCode || '250655'}`,
      `Reference: ${selectedInvoice?.invoiceNumber || customerDisplayName}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(bankText);
      setCopiedBank(true);
      window.setTimeout(() => setCopiedBank(false), 2500);
    } catch {
      setCopiedBank(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Please enter a payment amount greater than R0.00.');
      return;
    }
    if (!referenceNumber.trim()) {
      setErrorMsg('Please enter your EFT / payment reference number so Accounts can verify your payment.');
      return;
    }
    if (!proofFile) {
      setErrorMsg('Please attach your Proof of Payment (bank PDF or payment screenshot/photo) before submitting.');
      return;
    }

    const effectiveType: 'FULL' | 'PARTIAL' | 'ON_ACCOUNT' =
      selectedInvoiceId === 'ON_ACCOUNT'
        ? 'ON_ACCOUNT'
        : selectedInvoice && parsedAmount + 0.01 >= (Number(selectedInvoice.balanceDue) || 0)
          ? 'FULL'
          : 'PARTIAL';

    setSubmitting(true);
    try {
      const created = await onSubmitPayment({
        invoiceId: selectedInvoice?.id || '',
        invoiceNumber: selectedInvoice?.invoiceNumber || '',
        invoiceTotalSnapshot: selectedInvoice ? Number(selectedInvoice.grandTotal) || 0 : undefined,
        invoiceBalanceSnapshot: selectedInvoice ? Number(selectedInvoice.balanceDue) || 0 : undefined,
        paymentType: effectiveType,
        amount: parsedAmount,
        paymentDate,
        paymentMethod,
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim(),
        merchantId: currentUser?.id,
        merchantName: currentUser?.name || customerDisplayName,
        merchantStoreName: customerDisplayName,
        merchantEmail: currentUser?.email,
        customerId: selectedInvoice?.customerId || currentUser?.customerId,
        customerName: selectedInvoice?.customerName || customerDisplayName,
        branch: currentBranch,
        proof: proofFile,
      });

      setSuccessMsg(
        `Submission ${created.submissionNumber} received for ${formatMoney(created.amount)} (${effectiveType === 'PARTIAL' ? 'Partial Payment' : effectiveType === 'FULL' ? 'Full Payment' : 'On-Account'}). Your invoice balance will update once Savouré Accounts verifies and accepts your Proof of Payment.`
      );
      setProofFile(null);
      setReferenceNumber('');
      setNotes('');
      if (effectiveType === 'PARTIAL') {
        setAmountInput('');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit payment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenProofModal = async (sub: MerchantPaymentSubmission) => {
    setViewingProofSub(sub);
    setLoadedProof(null);
    setLoadingProof(true);
    try {
      const proof = await loadPaymentProof(sub.id);
      setLoadedProof(proof);
    } finally {
      setLoadingProof(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top 3-Metric Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Current Account Balance Due
          </div>
          <div className="font-serif text-2xl font-bold text-[#23140C] mt-1 tabular-nums">
            {formatMoney(totalBalanceDue)}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {openInvoices.length} open invoice{openInvoices.length === 1 ? '' : 's'} remaining
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Pending Admin Verification
          </div>
          <div className="font-serif text-2xl font-bold text-amber-950 mt-1 tabular-nums">
            {formatMoney(pendingTotalAmount)}
          </div>
          <div className="text-xs text-amber-900 mt-1">
            {pendingSubmissions.length} submission{pendingSubmissions.length === 1 ? '' : 's'} · Not yet deducted from invoices
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Verified &amp; Credited POPs
          </div>
          <div className="font-serif text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
            {approvedCount}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            Approved by Savouré Accounts
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace: Submit Payment Form + EFT Banking Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Submit Payment & Proof of Payment Form (8 cols) */}
        <section className="lg:col-span-8 bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-stone-200 bg-[#FAF7F2]">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9D4D32]">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Submit Payment &amp; Proof of Payment (POP)</span>
            </div>
            <h2 className="font-serif text-xl font-bold text-[#23140C] mt-0.5">
              Upload Full or Partial Payment Proof
            </h2>
            <p className="text-xs text-stone-600 mt-1">
              Submit a full settlement or partial payment toward any invoice. Your invoice balance stays unchanged until Savouré Accounts verifies your POP and approves it.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Step 1: Select Invoice */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#23140C]">
                1. Which Invoice Are You Paying?
              </label>
              <select
                value={selectedInvoiceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedInvoiceId(nextId);
                  if (nextId === 'ON_ACCOUNT') {
                    setPaymentType('ON_ACCOUNT');
                  } else {
                    const inv = merchantInvoices.find((i) => i.id === nextId);
                    if (inv) {
                      setPaymentType('FULL');
                      setAmountInput((Number(inv.balanceDue) || 0).toFixed(2));
                      setReferenceNumber(inv.invoiceNumber);
                    }
                  }
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-stone-300 text-xs sm:text-sm font-medium text-[#23140C] focus:outline-hidden focus:border-[#B86643]"
              >
                {openInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — Balance Due: {formatMoney(inv.balanceDue)} (Total {formatMoney(inv.grandTotal)} · {inv.status})
                  </option>
                ))}
                <option value="ON_ACCOUNT">On-Account / Multiple Invoices Payment</option>
              </select>
            </div>

            {/* Step 2: Payment Type (Full vs Partial) & Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#23140C]">
                  2. Payment Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!selectedInvoice}
                    onClick={() => {
                      setPaymentType('FULL');
                      if (selectedInvoice) {
                        setAmountInput((Number(selectedInvoice.balanceDue) || 0).toFixed(2));
                      }
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      paymentType === 'FULL'
                        ? 'bg-[#23140C] text-white border-[#23140C]'
                        : 'bg-white text-[#23140C] border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    Full Balance
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentType(selectedInvoice ? 'PARTIAL' : 'ON_ACCOUNT');
                      if (selectedInvoice && parsedAmount >= (Number(selectedInvoice.balanceDue) || 0)) {
                        setAmountInput('');
                      }
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentType === 'PARTIAL' || paymentType === 'ON_ACCOUNT'
                        ? 'bg-[#23140C] text-white border-[#23140C]'
                        : 'bg-white text-[#23140C] border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {selectedInvoice ? 'Partial Payment' : 'On-Account'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#23140C]">
                  Amount Paid ({currencySymbol}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    const val = Number(e.target.value) || 0;
                    if (selectedInvoice) {
                      setPaymentType(val + 0.01 >= (Number(selectedInvoice.balanceDue) || 0) ? 'FULL' : 'PARTIAL');
                    }
                  }}
                  placeholder="0.00"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-sm font-mono font-bold text-[#23140C] tabular-nums focus:outline-hidden focus:border-[#B86643]"
                />
                {selectedInvoice && parsedAmount > 0 && projectedRemainingAfterApproval !== null && (
                  <p className="text-[11px] text-stone-600 tabular-nums">
                    Current balance {formatMoney(selectedInvoice.balanceDue)} → Est. after Admin approval:{' '}
                    <strong className={projectedRemainingAfterApproval <= 0.01 ? 'text-emerald-700' : 'text-amber-800'}>
                      {formatMoney(projectedRemainingAfterApproval)}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            {/* Step 3: Payment Date, Method & Bank Reference */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#23140C]">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs font-medium text-[#23140C] focus:outline-hidden focus:border-[#B86643]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#23140C]">Payment Method *</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs font-medium text-[#23140C] focus:outline-hidden focus:border-[#B86643]"
                >
                  <option value="Bank Transfer / EFT">Bank Transfer / EFT</option>
                  <option value="Cash">Cash Deposit / Cash</option>
                  <option value="Credit/Debit Card">Credit / Debit Card</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#23140C]">Bank / Payment Reference *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. INV-2026-0012 / EFT Ref"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs font-mono text-[#23140C] focus:outline-hidden focus:border-[#B86643]"
                />
              </div>
            </div>

            {/* Step 4: Upload Proof of Payment (POP) */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#23140C]">
                3. Attach Proof of Payment (POP) *
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleSelectProofFile}
                className="hidden"
              />

              {!proofFile ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={proofBusy}
                  className="w-full border-2 border-dashed border-stone-300 hover:border-[#B86643] bg-[#FAF7F2] hover:bg-[#F5EFE6] rounded-2xl p-6 text-center transition-colors cursor-pointer flex flex-col items-center justify-center gap-2"
                >
                  {proofBusy ? (
                    <Loader2 className="w-6 h-6 text-[#B86643] animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6 text-[#B86643]" />
                  )}
                  <div className="text-xs sm:text-sm font-semibold text-[#23140C]">
                    {proofBusy ? 'Processing Proof of Payment...' : 'Tap to Upload Proof of Payment (Photo, Screenshot, or PDF)'}
                  </div>
                  <div className="text-[11px] text-stone-500">
                    Accepts JPG, PNG, WebP (auto-optimized) or PDF up to 550 KB
                  </div>
                </button>
              ) : (
                <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {proofFile.mimeType.startsWith('image/') ? (
                      <img
                        src={proofFile.dataUrl}
                        alt="Proof of Payment preview"
                        className="w-12 h-12 rounded-xl object-cover border border-stone-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-white border border-stone-200 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-[#B86643]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#23140C] truncate">
                        {proofFile.fileName}
                      </div>
                      <div className="text-[11px] text-emerald-800 font-medium tabular-nums">
                        Ready to attach · {(proofFile.sizeBytes / 1024).toFixed(0)} KB
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProofFile(null)}
                    className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-stone-200 hover:border-rose-300 text-stone-500 hover:text-rose-600 flex items-center justify-center cursor-pointer shrink-0"
                    title="Remove file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Optional Notes */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#23140C]">
                Notes for Savouré Accounts (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Partial payment — remaining balance will settle Friday..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-xs text-[#23140C] focus:outline-hidden focus:border-[#B86643]"
              />
            </div>

            {/* Clear Non-Deduction Verification Notice */}
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Verification Policy:</strong> Submitting this form logs your payment as <strong>Pending Approval</strong>. It will <strong>not</strong> be deducted from your invoice balance until Savouré Accounts reviews your Proof of Payment and accepts it.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || proofBusy}
              className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-[#23140C] hover:bg-[#3A2215] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-[#E5A983]" />}
              <span>{submitting ? 'Submitting Payment & POP...' : 'Submit Payment for Approval'}</span>
            </button>
          </form>
        </section>

        {/* Right: Savouré EFT Banking Details Card (4 cols) */}
        <aside className="lg:col-span-4 bg-[#23140C] text-white rounded-2xl p-5 sm:p-6 space-y-4 border border-[#3B2317]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E5A983]">
                Official EFT Remittance Details
              </div>
              <h3 className="font-serif text-lg font-bold mt-0.5">
                {company.tradingName || company.companyName || 'Savouré Artisanal Bakery'}
              </h3>
            </div>
            <Building2 className="w-5 h-5 text-[#E5A983] shrink-0" />
          </div>

          <div className="space-y-2.5 text-xs border-y border-white/10 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#C8B7AC]">Bank Name</span>
              <span className="font-semibold text-white text-right">
                {company.bankName || 'First National Bank (FNB)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#C8B7AC]">Account Holder</span>
              <span className="font-semibold text-white text-right">
                {company.accountHolder || company.companyName || 'Savoure Artisanal Bakery'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#C8B7AC]">Account Number</span>
              <span className="font-mono font-bold text-[#F5D2BA] tabular-nums">
                {company.accountNumber || '62849201847'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#C8B7AC]">Branch Code</span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {company.branchCode || '250655'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#C8B7AC]">Suggested Reference</span>
              <span className="font-mono font-semibold text-[#E5A983] text-right truncate max-w-[170px]">
                {selectedInvoice?.invoiceNumber || customerDisplayName}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyBankingDetails}
            className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copiedBank ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-[#E5A983]" />}
            <span>{copiedBank ? 'Banking Details Copied' : 'Copy EFT Banking Details'}</span>
          </button>

          <p className="text-[11px] text-[#C8B7AC] leading-relaxed">
            Use your Invoice Number or Store Name as your beneficiary reference when paying via EFT, then attach your POP on this screen for rapid approval.
          </p>
        </aside>
      </div>

      {/* My Payment Submissions History */}
      <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF7F2]">
          <div>
            <h3 className="font-serif text-lg font-bold text-[#23140C]">
              My Payment &amp; POP Submissions
            </h3>
            <p className="text-xs text-stone-500">
              Live status of every full or partial payment you have submitted to Savouré Accounts
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'PENDING', label: `Pending (${pendingSubmissions.length})` },
                { id: 'APPROVED', label: 'Approved' },
                { id: 'REJECTED', label: 'Declined' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  historyFilter === tab.id
                    ? 'bg-[#23140C] text-white'
                    : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredSubmissions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Receipt className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="text-sm font-semibold text-[#23140C]">No payment submissions yet</p>
            <p className="text-xs text-stone-500">
              Submitted full or partial payments and their uploaded proofs of payment will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200">
            {filteredSubmissions.map((sub) => (
              <div
                key={sub.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF7F2]/50 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#23140C]">
                      {sub.submissionNumber}
                    </span>
                    <span className="text-stone-300">·</span>
                    <span className="text-xs font-semibold text-[#9D4D32]">
                      {sub.invoiceNumber || 'On-Account Payment'}
                    </span>
                    <span className="text-stone-300">·</span>
                    <span className="text-[11px] font-semibold text-stone-600">
                      {sub.paymentType === 'PARTIAL'
                        ? 'Partial Payment'
                        : sub.paymentType === 'FULL'
                          ? 'Full Settlement'
                          : 'On-Account'}
                    </span>
                  </div>

                  <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Date: {sub.paymentDate}</span>
                    <span>Method: {sub.paymentMethod}</span>
                    <span className="font-mono">Ref: {sub.referenceNumber}</span>
                  </div>

                  {sub.status === 'PENDING' && (
                    <div className="text-xs text-amber-800 font-medium flex items-center gap-1.5 pt-0.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Pending Admin verification — invoice balance not yet deducted</span>
                    </div>
                  )}

                  {sub.status === 'APPROVED' && (
                    <div className="text-xs text-emerald-800 font-medium flex items-center gap-1.5 pt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Approved &amp; credited ({sub.linkedPaymentNumber || 'Recorded'})
                        {sub.approvedAmount && Math.abs(sub.approvedAmount - sub.amount) > 0.01
                          ? ` · Verified amount: ${formatMoney(sub.approvedAmount)}`
                          : ''}
                        {sub.reviewNotes ? ` · ${sub.reviewNotes}` : ''}
                      </span>
                    </div>
                  )}

                  {sub.status === 'REJECTED' && (
                    <div className="text-xs text-rose-700 font-medium flex items-center gap-1.5 pt-0.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Declined: {sub.reviewNotes || 'Please re-upload a clear Proof of Payment.'}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="sm:text-right">
                    <div className="font-serif text-lg font-bold text-[#23140C] tabular-nums">
                      {formatMoney(sub.amount)}
                    </div>
                    <div
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        sub.status === 'APPROVED'
                          ? 'text-emerald-700'
                          : sub.status === 'REJECTED'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {sub.status === 'PENDING'
                        ? 'Pending Approval'
                        : sub.status === 'APPROVED'
                          ? 'Approved'
                          : 'Declined'}
                    </div>
                  </div>

                  {sub.hasProof && (
                    <button
                      type="button"
                      onClick={() => handleOpenProofModal(sub)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF7F2] border border-stone-300 text-xs font-semibold text-[#23140C] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#B86643]" />
                      <span>View POP</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Proof of Payment Preview Modal */}
      {viewingProofSub && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-[#FAF7F2]">
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-[#9D4D32]">
                  {viewingProofSub.submissionNumber} · {viewingProofSub.invoiceNumber || 'On-Account'}
                </div>
                <div className="font-serif text-base font-bold text-[#23140C] truncate">
                  Proof of Payment — {formatMoney(viewingProofSub.amount)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofSub(null)}
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-stone-200 flex items-center justify-center text-stone-600 hover:text-[#23140C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-stone-50 min-h-[260px]">
              {loadingProof ? (
                <div className="flex items-center gap-2 text-xs text-stone-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#B86643]" />
                  <span>Loading Proof of Payment...</span>
                </div>
              ) : !loadedProof ? (
                <p className="text-xs text-stone-500">Proof of payment file could not be loaded.</p>
              ) : loadedProof.mimeType.startsWith('image/') ? (
                <img
                  src={loadedProof.dataUrl}
                  alt={loadedProof.fileName}
                  className="max-h-[60vh] w-auto rounded-xl border border-stone-200 shadow-xs"
                />
              ) : (
                <div className="w-full space-y-3 text-center">
                  <iframe
                    src={loadedProof.dataUrl}
                    title={loadedProof.fileName}
                    className="w-full h-[55vh] rounded-xl border border-stone-200 bg-white"
                  />
                </div>
              )}
            </div>

            {loadedProof && (
              <div className="px-5 py-3.5 border-t border-stone-200 bg-white flex items-center justify-between gap-3">
                <span className="text-xs text-stone-500 truncate">{loadedProof.fileName}</span>
                <a
                  href={loadedProof.dataUrl}
                  download={loadedProof.fileName}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-[#23140C] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#E5A983]" />
                  <span>Download POP</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
