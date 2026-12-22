import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Download,
  Search,
  CreditCard,
  AlertCircle,
  FileText,
  X,
  Loader2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { MerchantPaymentSubmission } from '../types/erp';
import { PaymentProofAttachment, loadPaymentProof } from '../utils/paymentProofStorage';

interface MerchantPaymentApprovalsViewProps {
  initialStatusFilter?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
}

export const MerchantPaymentApprovalsView: React.FC<MerchantPaymentApprovalsViewProps> = ({
  initialStatusFilter = 'PENDING',
}) => {
  const {
    company,
    invoices,
    merchantPaymentSubmissions,
    approveMerchantPaymentSubmission,
    rejectMerchantPaymentSubmission,
    refreshData,
    syncStatus,
  } = useERP();

  const currencySymbol = company?.currency || 'R';
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>(
    initialStatusFilter
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Proof viewer modal
  const [viewingProofSub, setViewingProofSub] = useState<MerchantPaymentSubmission | null>(null);
  const [loadedProof, setLoadedProof] = useState<PaymentProofAttachment | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);

  // Approve modal state
  const [approveTarget, setApproveTarget] = useState<MerchantPaymentSubmission | null>(null);
  const [approveAmountInput, setApproveAmountInput] = useState<string>('');
  const [approveNotes, setApproveNotes] = useState<string>('');
  const [actionBusy, setActionBusy] = useState(false);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<MerchantPaymentSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const formatMoney = (val: number) =>
    `${currencySymbol} ${(Number(val) || 0).toLocaleString('en-ZA', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const sortedSubmissions = useMemo(
    () =>
      [...(merchantPaymentSubmissions || [])].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      ),
    [merchantPaymentSubmissions]
  );

  const metrics = useMemo(() => {
    const pending = sortedSubmissions.filter((s) => s.status === 'PENDING');
    const approved = sortedSubmissions.filter((s) => s.status === 'APPROVED');
    const rejected = sortedSubmissions.filter((s) => s.status === 'REJECTED');
    const pendingPartial = pending.filter((s) => s.paymentType === 'PARTIAL');
    return {
      pendingCount: pending.length,
      pendingTotal: pending.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
      approvedCount: approved.length,
      approvedTotal: approved.reduce((sum, s) => sum + (Number(s.approvedAmount ?? s.amount) || 0), 0),
      rejectedCount: rejected.length,
      pendingPartialCount: pendingPartial.length,
    };
  }, [sortedSubmissions]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedSubmissions.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (s.submissionNumber || '').toLowerCase().includes(q) ||
        (s.merchantStoreName || '').toLowerCase().includes(q) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        (s.invoiceNumber || '').toLowerCase().includes(q) ||
        (s.referenceNumber || '').toLowerCase().includes(q) ||
        (s.paymentMethod || '').toLowerCase().includes(q)
      );
    });
  }, [sortedSubmissions, statusFilter, searchQuery]);

  const findLiveInvoice = (sub: MerchantPaymentSubmission) => {
    if (sub.invoiceId) {
      const byId = invoices.find((i) => i.id === sub.invoiceId);
      if (byId) return byId;
    }
    if (sub.invoiceNumber) {
      return invoices.find((i) => i.invoiceNumber === sub.invoiceNumber) || null;
    }
    return null;
  };

  const handleOpenProof = async (sub: MerchantPaymentSubmission) => {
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

  const openApproveModal = (sub: MerchantPaymentSubmission) => {
    setApproveTarget(sub);
    setApproveAmountInput((Number(sub.amount) || 0).toFixed(2));
    setApproveNotes('');
  };

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    const verifiedAmt = Math.round((Number(approveAmountInput) || 0) * 100) / 100;
    if (!Number.isFinite(verifiedAmt) || verifiedAmt <= 0) {
      setBanner({ type: 'error', text: 'Please enter a valid verified bank amount greater than R0.00.' });
      return;
    }

    setActionBusy(true);
    setBanner(null);
    try {
      const { payment } = await approveMerchantPaymentSubmission(approveTarget.id, {
        approvedAmount: verifiedAmt,
        reviewNotes: approveNotes.trim(),
      });
      setBanner({
        type: 'success',
        text: `Accepted ${approveTarget.submissionNumber} (${formatMoney(verifiedAmt)}). Official payment ${payment.paymentNumber} recorded and deducted from ${approveTarget.invoiceNumber || 'merchant account'}.`,
      });
      setApproveTarget(null);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to accept payment submission.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setBanner({ type: 'error', text: 'Please enter a short reason before declining the POP submission.' });
      return;
    }

    setActionBusy(true);
    setBanner(null);
    try {
      await rejectMerchantPaymentSubmission(rejectTarget.id, rejectReason.trim());
      setBanner({
        type: 'success',
        text: `Declined ${rejectTarget.submissionNumber}. Invoice balance remains unchanged and the merchant has been notified.`,
      });
      setRejectTarget(null);
      setRejectReason('');
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to decline submission.' });
    } finally {
      setActionBusy(false);
    }
  };

  const approveTargetInvoice = approveTarget ? findLiveInvoice(approveTarget) : null;
  const approveAmountParsed = Math.round((Number(approveAmountInput) || 0) * 100) / 100;
  const approveProjectedBalance = approveTargetInvoice
    ? Math.max(0, Math.round(((Number(approveTargetInvoice.balanceDue) || 0) - approveAmountParsed) * 100) / 100)
    : null;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Executive Header */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Accounts Verification Queue</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1E0F07] tracking-tight">
              Merchant Payment Approvals &amp; POP
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 max-w-2xl">
              Review full and partial payments uploaded by merchants with their Proof of Payment. Invoice totals remain untouched until you verify bank receipt and click Accept.
            </p>
          </div>

          <button
            type="button"
            onClick={() => refreshData()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#FBF7F1] border border-stone-300 text-xs font-semibold text-[#1E0F07] inline-flex items-center gap-2 self-start cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#8D5037] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>Sync Live Queue</span>
          </button>
        </div>

        {/* KPI Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
              Pending Approval
            </div>
            <div className="font-serif text-2xl font-bold text-amber-950 mt-1 tabular-nums">
              {metrics.pendingCount}
            </div>
            <div className="text-xs font-mono font-semibold text-amber-900 mt-0.5 tabular-nums">
              {formatMoney(metrics.pendingTotal)} awaiting check
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-[#FBF7F1] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8D5037]">
              Partial Payments Pending
            </div>
            <div className="font-serif text-2xl font-bold text-[#1E0F07] mt-1 tabular-nums">
              {metrics.pendingPartialCount}
            </div>
            <div className="text-xs text-stone-500 mt-0.5">
              Part-settlements in queue
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              Approved &amp; Deducted
            </div>
            <div className="font-serif text-2xl font-bold text-emerald-950 mt-1 tabular-nums">
              {metrics.approvedCount}
            </div>
            <div className="text-xs font-mono font-semibold text-emerald-800 mt-0.5 tabular-nums">
              {formatMoney(metrics.approvedTotal)} credited
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Declined POPs
            </div>
            <div className="font-serif text-2xl font-bold text-rose-800 mt-1 tabular-nums">
              {metrics.rejectedCount}
            </div>
            <div className="text-xs text-stone-500 mt-0.5">
              Returned to merchant
            </div>
          </div>
        </div>

        {banner && (
          <div
            className={`mt-4 px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FBF7F1]">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'PENDING', label: `Pending Approval (${metrics.pendingCount})` },
                { id: 'APPROVED', label: `Approved (${metrics.approvedCount})` },
                { id: 'REJECTED', label: `Declined (${metrics.rejectedCount})` },
                { id: 'ALL', label: `All (${sortedSubmissions.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#1E0F07] text-white'
                    : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search store, invoice #, POP #, ref..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
            />
          </div>
        </div>

        {/* Submissions List */}
        {filteredList.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CreditCard className="w-9 h-9 text-stone-300 mx-auto" />
            <p className="text-sm font-semibold text-[#1E0F07]">
              {statusFilter === 'PENDING'
                ? 'All caught up — no pending merchant payments to review'
                : 'No payment submissions match this filter'}
            </p>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              When merchants upload a full or partial payment with Proof of Payment from their portal, it appears here immediately for verification before deducting from their invoice.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200">
            {filteredList.map((sub) => {
              const liveInv = findLiveInvoice(sub);
              const isPending = sub.status === 'PENDING';
              const liveBalance = liveInv ? Number(liveInv.balanceDue) || 0 : null;
              const projectedRemaining =
                liveBalance !== null ? Math.max(0, Math.round((liveBalance - sub.amount) * 100) / 100) : null;

              return (
                <div
                  key={sub.id}
                  className="p-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FBF7F1]/50 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#8D5037]">
                        {sub.submissionNumber}
                      </span>
                      <span className="text-stone-300">·</span>
                      <span className="font-serif text-base font-bold text-[#1E0F07]">
                        {sub.merchantStoreName}
                      </span>
                      <span className="text-stone-300">·</span>
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          sub.paymentType === 'PARTIAL'
                            ? 'text-amber-700'
                            : sub.paymentType === 'FULL'
                              ? 'text-emerald-700'
                              : 'text-stone-600'
                        }`}
                      >
                        {sub.paymentType === 'PARTIAL'
                          ? 'Partial Payment'
                          : sub.paymentType === 'FULL'
                            ? 'Full Settlement'
                            : 'On-Account'}
                      </span>
                    </div>

                    <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                      <span>
                        Invoice:{' '}
                        <strong className="font-mono text-[#1E0F07]">
                          {sub.invoiceNumber || 'On-Account'}
                        </strong>
                      </span>
                      <span>
                        Payment Date: <strong>{sub.paymentDate}</strong>
                      </span>
                      <span>
                        Method: <strong>{sub.paymentMethod}</strong>
                      </span>
                      <span>
                        Bank Ref: <strong className="font-mono text-[#1E0F07]">{sub.referenceNumber}</strong>
                      </span>
                    </div>

                    {liveInv && isPending && (
                      <div className="text-xs text-stone-600 bg-[#FAF7F2] border border-stone-200/80 rounded-xl px-3 py-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                        <span>
                          Current Invoice Balance: <strong className="text-[#1E0F07]">{formatMoney(liveBalance || 0)}</strong>
                        </span>
                        <span className="text-stone-400">→</span>
                        <span>
                          After Accepting:{' '}
                          <strong className={projectedRemaining === 0 ? 'text-emerald-700' : 'text-amber-800'}>
                            {formatMoney(projectedRemaining || 0)}{' '}
                            ({projectedRemaining === 0 ? 'Paid in Full' : 'Partial'})
                          </strong>
                        </span>
                      </div>
                    )}

                    {sub.notes && (
                      <div className="text-xs text-stone-600">
                        <strong className="text-stone-700">Merchant Note:</strong> {sub.notes}
                      </div>
                    )}

                    {sub.status === 'APPROVED' && (
                      <div className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Accepted by {sub.reviewedBy || 'Admin'} · Recorded as{' '}
                          <strong className="font-mono">{sub.linkedPaymentNumber}</strong>
                          {sub.approvedAmount && Math.abs(sub.approvedAmount - sub.amount) > 0.01
                            ? ` (Verified ${formatMoney(sub.approvedAmount)})`
                            : ''}
                          {sub.reviewNotes ? ` · ${sub.reviewNotes}` : ''}
                        </span>
                      </div>
                    )}

                    {sub.status === 'REJECTED' && (
                      <div className="text-xs text-rose-700 font-medium flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Declined by {sub.reviewedBy || 'Admin'}: {sub.reviewNotes}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Right Zone: Amount + Action Buttons */}
                  <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center lg:items-end xl:items-center gap-3 shrink-0">
                    <div className="sm:text-right">
                      <div className="font-serif text-xl font-bold text-[#1E0F07] tabular-nums">
                        {formatMoney(sub.amount)}
                      </div>
                      <div
                        className={`text-[10px] font-bold uppercase tracking-wider flex items-center sm:justify-end gap-1 ${
                          sub.status === 'PENDING'
                            ? 'text-amber-700'
                            : sub.status === 'APPROVED'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {sub.status === 'PENDING' && <Clock className="w-3 h-3" />}
                        <span>
                          {sub.status === 'PENDING'
                            ? 'Not Yet Deducted'
                            : sub.status === 'APPROVED'
                              ? 'Deducted & Paid'
                              : 'Declined'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sub.hasProof && (
                        <button
                          type="button"
                          onClick={() => handleOpenProof(sub)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FBF7F1] border border-stone-300 text-xs font-semibold text-[#1E0F07] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#8D5037]" />
                          <span>View POP</span>
                        </button>
                      )}

                      {isPending && (
                        <>
                          <button
                            type="button"
                            onClick={() => openApproveModal(sub)}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Accept &amp; Deduct</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(sub);
                              setRejectReason('');
                            }}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Proof of Payment Lightbox Modal */}
      {viewingProofSub && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-[#FBF7F1]">
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-[#8D5037]">
                  {viewingProofSub.submissionNumber} · {viewingProofSub.merchantStoreName}
                </div>
                <div className="font-serif text-base font-bold text-[#1E0F07] truncate">
                  Proof of Payment — {formatMoney(viewingProofSub.amount)} ({viewingProofSub.invoiceNumber || 'On-Account'})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofSub(null)}
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-stone-200 flex items-center justify-center text-stone-600 hover:text-[#1E0F07] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-stone-100 min-h-[280px]">
              {loadingProof ? (
                <div className="flex items-center gap-2 text-xs text-stone-600">
                  <Loader2 className="w-4 h-4 animate-spin text-[#8D5037]" />
                  <span>Loading Proof of Payment from cloud storage...</span>
                </div>
              ) : !loadedProof ? (
                <div className="text-center space-y-2 text-xs text-stone-500">
                  <FileText className="w-8 h-8 text-stone-300 mx-auto" />
                  <p>Proof of Payment attachment could not be loaded.</p>
                </div>
              ) : loadedProof.mimeType.startsWith('image/') ? (
                <img
                  src={loadedProof.dataUrl}
                  alt={loadedProof.fileName}
                  className="max-h-[62vh] w-auto rounded-xl border border-stone-200 shadow-sm bg-white"
                />
              ) : (
                <iframe
                  src={loadedProof.dataUrl}
                  title={loadedProof.fileName}
                  className="w-full h-[58vh] rounded-xl border border-stone-200 bg-white"
                />
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-stone-500 truncate">
                Ref: <strong className="font-mono text-[#1E0F07]">{viewingProofSub.referenceNumber}</strong>
                {loadedProof ? ` · ${loadedProof.fileName}` : ''}
              </div>
              <div className="flex items-center gap-2">
                {loadedProof && (
                  <a
                    href={loadedProof.dataUrl}
                    download={loadedProof.fileName}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#1E0F07] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#8D5037]" />
                    <span>Download POP</span>
                  </a>
                )}
                {viewingProofSub.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => {
                      const sub = viewingProofSub;
                      setViewingProofSub(null);
                      openApproveModal(sub);
                    }}
                    className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Accept &amp; Deduct Now</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Accept & Deduct Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmApprove}
            className="bg-white rounded-2xl border border-stone-200 max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-stone-200 bg-[#FBF7F1] flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Accept Payment &amp; Deduct From Invoice
                </div>
                <h3 className="font-serif text-lg font-bold text-[#1E0F07]">
                  {approveTarget.merchantStoreName} · {approveTarget.submissionNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-stone-200 flex items-center justify-center text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-stone-50 border border-stone-200 p-3.5 text-xs space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-stone-500">Linked Invoice:</span>
                  <strong className="font-mono text-[#1E0F07]">
                    {approveTarget.invoiceNumber || 'On-Account'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Merchant Submitted Amount:</span>
                  <strong className="font-mono text-[#1E0F07]">{formatMoney(approveTarget.amount)}</strong>
                </div>
                {approveTargetInvoice && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Current Invoice Balance Due:</span>
                      <strong className="font-mono text-[#1E0F07]">
                        {formatMoney(approveTargetInvoice.balanceDue)}
                      </strong>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-stone-200">
                      <span className="text-stone-700 font-semibold">New Balance After Acceptance:</span>
                      <strong className="font-mono text-emerald-700">
                        {formatMoney(approveProjectedBalance || 0)}
                      </strong>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1E0F07]">
                  Verified Cleared Bank Amount ({currencySymbol}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={approveAmountInput}
                  onChange={(e) => setApproveAmountInput(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 font-mono text-sm font-bold text-[#1E0F07] tabular-nums focus:outline-hidden focus:border-emerald-600"
                />
                <p className="text-[11px] text-stone-500">
                  Defaults to the merchant’s submitted amount. Adjust only if the bank deposit differed.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1E0F07]">
                  Approval Note (Optional — visible to merchant)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={approveNotes}
                  onChange={(e) => setApproveNotes(e.target.value)}
                  placeholder="e.g. Cleared in FNB statement — thank you"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 text-xs text-[#1E0F07] focus:outline-hidden focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-stone-200 bg-[#FBF7F1] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{actionBusy ? 'Recording Payment...' : 'Confirm & Deduct From Invoice'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Decline Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReject}
            className="bg-white rounded-2xl border border-stone-200 max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-stone-200 bg-rose-50 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  Decline Proof of Payment
                </div>
                <h3 className="font-serif text-lg font-bold text-[#1E0F07]">
                  {rejectTarget.merchantStoreName} · {rejectTarget.submissionNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-rose-200 flex items-center justify-center text-rose-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-stone-600">
                Declining keeps the invoice balance completely untouched and notifies the merchant’s Accounts Team to upload a valid Proof of Payment.
              </p>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1E0F07]">
                  Reason for Declining *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={350}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Payment has not reflected yet / POP screenshot is cropped — please upload full bank PDF"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs text-[#1E0F07] focus:outline-hidden focus:border-rose-500"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-stone-200 bg-[#FBF7F1] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                <span>{actionBusy ? 'Declining...' : 'Decline Submission'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
