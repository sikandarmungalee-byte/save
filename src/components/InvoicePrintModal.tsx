import React, { useMemo, useState } from 'react';
import { Invoice as InvoiceType } from '../types/erp';
import { Invoice as LuxuryInvoice } from './invoice/Invoice';
import { useERP } from '../context/ERPContext';
import { Printer, X, FileText, RotateCcw } from 'lucide-react';

interface InvoicePrintModalProps {
  invoice: InvoiceType | null;
  onClose: () => void;
  readOnlyStatus?: boolean;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  onClose,
  readOnlyStatus = false,
}) => {
  const { currentUser, updateInvoice, creditNotes } = useERP();
  const canEditStatus = !readOnlyStatus && currentUser?.role !== 'merchant';
  const [viewMode, setViewMode] = useState<'updated' | 'original'>('updated');
  const [statusError, setStatusError] = useState<string | null>(null);

  const linkedCreditNotes = useMemo(() => {
    if (!invoice) return [];
    return (creditNotes || []).filter(
      (cn) => cn.status !== 'Voided' && (cn.invoiceId === invoice.id || cn.invoiceNumber === invoice.invoiceNumber)
    );
  }, [creditNotes, invoice]);

  const hasCreditAdjustments =
    Boolean(invoice && ((Number(invoice.creditApplied) || 0) > 0 || linkedCreditNotes.length > 0));

  const originalInvoiceToRender = useMemo(() => {
    if (!invoice) return null;
    // Earliest snapshot preserves the exact pre-credit original invoice
    const withSnapshot = [...linkedCreditNotes]
      .reverse()
      .find((cn) => cn.originalInvoiceSnapshot);
    if (withSnapshot?.originalInvoiceSnapshot) {
      return withSnapshot.originalInvoiceSnapshot;
    }
    return {
      ...invoice,
      creditApplied: 0,
      balanceDue: Math.max(0, invoice.grandTotal - (Number(invoice.amountPaid) || 0)),
      status:
        invoice.grandTotal - (Number(invoice.amountPaid) || 0) <= 0.01
          ? ('Paid' as const)
          : (Number(invoice.amountPaid) || 0) > 0
          ? ('Partial' as const)
          : ('Sent' as const),
    };
  }, [invoice, linkedCreditNotes]);

  if (!invoice) return null;

  const activeInvoice =
    hasCreditAdjustments && viewMode === 'original' && originalInvoiceToRender
      ? originalInvoiceToRender
      : invoice;

  const activeDocumentLabel = hasCreditAdjustments
    ? viewMode === 'original'
      ? ('ORIGINAL INVOICE' as const)
      : ('UPDATED INVOICE' as const)
    : undefined;

  const cnRefString = linkedCreditNotes.map((c) => c.creditNoteNumber).join(', ');

  const handlePrint = () => {
    window.print();
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!canEditStatus) return;
    setStatusError(null);
    const creditAmt = Number(invoice.creditApplied) || 0;
    let updatePayload: Partial<InvoiceType> = { status: newStatus as any };
    if (newStatus === 'Paid') {
      updatePayload.amountPaid = Math.max(0, invoice.grandTotal - creditAmt);
      updatePayload.balanceDue = 0;
    } else if (newStatus === 'Sent' || newStatus === 'Draft') {
      if (invoice.status === 'Paid') {
        updatePayload.amountPaid = 0;
        updatePayload.balanceDue = Math.max(0, invoice.grandTotal - creditAmt);
      }
    }
    try {
      await updateInvoice(invoice.id, updatePayload);
      invoice.status = newStatus as any;
    } catch (err: any) {
      setStatusError(err?.message || 'Failed to update invoice status');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#171311] border border-[#2C211B] rounded-2xl shadow-2xl flex flex-col my-auto max-h-[95vh] overflow-hidden">
        {/* Modal Top Bar (hidden during print) */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#2C211B] flex flex-wrap items-center justify-between gap-3 no-print shrink-0 bg-[#171311]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-serif font-bold text-white text-base">
              Tax Invoice: <span className="font-mono text-[#DE9E74]">{invoice.invoiceNumber}</span>
            </span>
            {canEditStatus && (
              <select
                value={invoice.status}
                onChange={(e) => handleStatusChange(e.target.value)}
                className={`text-[10px] px-2.5 py-1 rounded-lg font-mono font-bold uppercase tracking-wider cursor-pointer border transition-all focus:outline-hidden ${
                  invoice.status === 'Paid'
                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                    : invoice.status === 'Partial'
                    ? 'bg-amber-950/60 text-amber-300 border-amber-800'
                    : 'bg-[#221B17] text-[#DE9E74] border border-[#3A2D25]'
                }`}
                title="Update Invoice Status"
              >
                <option value="Draft" className="bg-[#171311] text-white">Draft</option>
                <option value="Sent" className="bg-[#171311] text-white">Sent</option>
                <option value="Partial" className="bg-[#171311] text-white">Partial</option>
                <option value="Paid" className="bg-[#171311] text-white">Paid</option>
                <option value="Overdue" className="bg-[#171311] text-white">Overdue</option>
                <option value="Cancelled" className="bg-[#171311] text-white">Cancelled</option>
              </select>
            )}

            {hasCreditAdjustments && (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#120F0D] border border-[#2C211B]">
                <button
                  type="button"
                  onClick={() => setViewMode('updated')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    viewMode === 'updated'
                      ? 'bg-emerald-600 text-white'
                      : 'text-[#A69385] hover:text-white'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Updated Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('original')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    viewMode === 'original'
                      ? 'bg-[#C98A5B] text-[#120F0D]'
                      : 'text-[#A69385] hover:text-white'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  <span>Original Invoice</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>
                {hasCreditAdjustments
                  ? viewMode === 'original'
                    ? 'Print Original Invoice'
                    : 'Print Updated Invoice'
                  : 'Print / Save PDF'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-[#8A776B] hover:text-white hover:bg-[#221B17] transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {statusError && (
          <div className="px-6 py-2 bg-rose-950/60 text-rose-200 text-xs border-b border-rose-800/50 no-print">
            {statusError}
          </div>
        )}

        {/* Printable Invoice Container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#120F0D]">
          <div className="print-container max-w-3xl mx-auto">
            <LuxuryInvoice
              invoice={activeInvoice}
              documentLabel={activeDocumentLabel}
              creditNoteReference={cnRefString || undefined}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
