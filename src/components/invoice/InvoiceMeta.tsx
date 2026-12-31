import React from 'react';
import { Invoice, BusinessSettings } from '../../types/erp';
import { formatDueDateDisplay, isNoDueDate, NO_DUE_DATE_VALUE } from '../../utils/paymentTerms';

interface InvoiceMetaProps {
  invoice: Invoice;
  business: BusinessSettings;
  documentLabel?: 'ORIGINAL INVOICE' | 'UPDATED INVOICE';
  creditNoteReference?: string;
}

export const InvoiceMeta: React.FC<InvoiceMetaProps> = ({
  invoice,
  business,
  documentLabel,
  creditNoteReference,
}) => {
  const displayDate = invoice.date || invoice.issueDate || new Date().toISOString().split('T')[0];
  const noDueDate = isNoDueDate(invoice.dueDate);
  const displayDueDate = formatDueDateDisplay(invoice.dueDate);
  const computedDiffDays = (() => {
    if (noDueDate) return null;
    const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(displayDate);
    const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(displayDueDate);
    if (!m1 || !m2) return null;
    const d1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
    const d2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
    return Math.round((d2 - d1) / 86400000);
  })();
  const paymentTerms = noDueDate
    ? NO_DUE_DATE_VALUE
    : computedDiffDays !== null && computedDiffDays >= 0 && computedDiffDays !== 30
    ? `Payment due within ${computedDiffDays} ${computedDiffDays === 1 ? 'day' : 'days'} from invoice date.`
    : business.paymentTerms || 'Strictly 30 days from invoice date.';
  const cnList = creditNoteReference
    ? [creditNoteReference]
    : Array.isArray(invoice.creditNoteNumbers)
    ? invoice.creditNoteNumbers
    : [];

  return (
    <div className="text-right flex flex-col items-end">
      {/* Document Edition Badge (Original vs Updated) */}
      {documentLabel && (
        <div className="mb-2">
          <span
            className={`inline-block px-3 py-1 rounded-full text-[10px] font-mono uppercase font-bold tracking-widest border ${
              documentLabel === 'UPDATED INVOICE'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                : 'bg-amber-50 text-amber-900 border-amber-400'
            }`}
          >
            {documentLabel === 'UPDATED INVOICE'
              ? 'UPDATED INVOICE (POST-CREDIT)'
              : 'ORIGINAL INVOICE (PRE-CREDIT)'}
          </span>
        </div>
      )}

      {/* Large Luxury INVOICE Title */}
      <div className="relative inline-block mb-3">
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-[#23170F] tracking-widest uppercase">
          {documentLabel === 'UPDATED INVOICE' ? 'UPDATED INVOICE' : 'INVOICE'}
        </h2>
        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#C98A5B] to-[#8C5329] mt-1" />
      </div>

      {/* Meta Grid */}
      <div className="space-y-1.5 text-xs text-[#3E2C22] max-w-xs">
        <div className="flex items-center justify-end gap-3">
          <span className="font-serif text-[11px] uppercase tracking-wider text-[#8C5329] font-medium">
            Invoice No:
          </span>
          <span className="font-mono font-bold text-sm sm:text-base text-[#23170F] tabular-nums">
            {invoice.invoiceNumber || 'INV-0001'}
          </span>
        </div>

        {documentLabel === 'UPDATED INVOICE' && cnList.length > 0 && (
          <div className="flex items-center justify-end gap-3">
            <span className="font-serif text-[11px] uppercase tracking-wider text-rose-800 font-semibold">
              Credit Ref:
            </span>
            <span className="font-mono font-bold text-xs text-rose-800 tabular-nums">
              {cnList.join(', ')}
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <span className="font-serif text-[11px] uppercase tracking-wider text-[#8C5329]">
            Invoice Date:
          </span>
          <span className="font-mono text-xs text-[#23170F] tabular-nums">
            {displayDate}
          </span>
        </div>

        <div className="flex items-center justify-end gap-3">
          <span className="font-serif text-[11px] uppercase tracking-wider text-[#8C5329]">
            Due Date:
          </span>
          <span className="font-mono text-xs text-[#23170F] font-semibold tabular-nums">
            {displayDueDate}
          </span>
        </div>

        <div className="pt-1 border-t border-[#C98A5B]/30 flex flex-col items-end text-[11px] text-[#6E5B4F]">
          <span className="font-serif text-[10px] uppercase tracking-wider text-[#8C5329]">
            Payment Terms:
          </span>
          <span className="text-[11px] text-[#3E2C22] text-right font-medium max-w-[220px] leading-tight mt-0.5">
            {paymentTerms}
          </span>
        </div>
      </div>
    </div>
  );
};
