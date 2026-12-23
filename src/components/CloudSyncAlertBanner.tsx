import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { useERP } from '../context/ERPContext';

/**
 * Only renders when an actual Cloud Save error occurs.
 * Zero visual noise during normal synced operation; gives users immediate
 * visibility and a 1-click Retry Save button if a cloud write ever fails.
 */
export const CloudSyncAlertBanner: React.FC = () => {
  const { cloudSyncError, pendingRetryCount, retryCloudSync, dismissCloudSyncError } = useERP();
  const [retrying, setRetrying] = useState(false);

  if (!cloudSyncError) return null;

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryCloudSync();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-[60] bg-[#23140C] text-white border border-red-500/70 rounded-2xl shadow-2xl p-3.5 sm:p-4 flex items-start gap-3"
    >
      <div className="w-8 h-8 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0 mt-0.5">
        <AlertTriangle className="w-4 h-4 text-red-400" />
      </div>
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="text-xs font-bold text-red-200 tracking-wide uppercase">
            Cloud Save Attention
          </div>
          <button
            type="button"
            onClick={dismissCloudSyncError}
            className="text-stone-400 hover:text-white p-0.5 rounded cursor-pointer"
            aria-label="Dismiss cloud save alert"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-stone-200 leading-relaxed">{cloudSyncError}</p>
        {pendingRetryCount > 0 && (
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Retrying...' : 'Retry Save Now'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
