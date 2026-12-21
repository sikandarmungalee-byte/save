import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  Smartphone,
  Laptop,
  CheckCircle2,
  AlertTriangle,
  Send,
  Trash2,
  Share,
  PlusSquare,
  ShieldCheck,
  RefreshCw,
  X,
  Lock,
  Clock,
} from 'lucide-react';
import {
  PushAudience,
  PushStatusResponse,
  AdminPushPreferences,
  ClientPushPreferences,
  detectPushEnvironment,
  getOrCreateDeviceId,
  setPushOptIn,
  registerDeviceForPush,
  syncExistingPushSubscription,
  unregisterDeviceForPush,
  fetchPushStatus,
  savePushPreferences,
  sendAdminTestPush,
  sendClientTestPush,
} from '../lib/pushClient';

const ADMIN_EVENT_OPTIONS: Array<{
  key: keyof AdminPushPreferences;
  label: string;
  description: string;
}> = [
  {
    key: 'new_order',
    label: 'New Orders',
    description: 'Wholesale orders placed in the Merchant Portal',
  },
  {
    key: 'payment_received',
    label: 'Payments',
    description: 'Customer EFT, card, or cash payments recorded',
  },
  {
    key: 'payment_failed',
    label: 'Failed & Overdue Payments',
    description: 'Payment errors, reversals, or overdue invoice alerts',
  },
  {
    key: 'client_request',
    label: 'Client Requests & Enquiries',
    description: 'Website trade enquiries, cart requests, and quotes',
  },
  {
    key: 'message',
    label: 'Messages & Reports',
    description: 'Client messages, CRM notes, and merchant reports',
  },
  {
    key: 'staff_attendance',
    label: 'Staff Clock-In & Clock-Out',
    description: 'Real-time QR worker clock-ins, clock-outs, and monthly attendance reports (SAST)',
  },
  {
    key: 'new_registration',
    label: 'New Registrations',
    description: 'New merchant or staff accounts added to the system',
  },
  {
    key: 'system_error',
    label: 'System Errors',
    description: 'Application exceptions or cloud sync errors',
  },
];

const CLIENT_EVENT_OPTIONS: Array<{
  key: keyof ClientPushPreferences;
  label: string;
  description: string;
}> = [
  {
    key: 'order_updates',
    label: 'Order Updates',
    description: 'Accepted, preparing, dispatched, and delivered status alerts',
  },
  {
    key: 'invoices',
    label: 'New Invoices',
    description: 'When a new tax invoice is issued to your account',
  },
  {
    key: 'credit_notes',
    label: 'Credit Notes & Refunds',
    description: 'When a credit note or refund is processed for you',
  },
  {
    key: 'payments',
    label: 'Payment Confirmations',
    description: 'When your payment settlement is recorded',
  },
  {
    key: 'messages',
    label: 'Messages & Updates',
    description: 'Direct updates and replies from Savouré',
  },
];

export interface PushNotificationPanelProps {
  audience: PushAudience;
  userId: string;
  userName?: string;
  userEmail?: string;
  theme?: 'light' | 'dark';
  compact?: boolean;
  restrictedStaffClient?: boolean;
}

export const PushNotificationPanel: React.FC<PushNotificationPanelProps> = ({
  audience,
  userId,
  userName,
  userEmail,
  theme = 'light',
  restrictedStaffClient = false,
}) => {
  const [env, setEnv] = useState(() => detectPushEnvironment());
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [testing, setTesting] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);
  const [includeAllAdminDevices, setIncludeAllAdminDevices] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    details?: string[];
  } | null>(null);

  const currentDeviceId = getOrCreateDeviceId();
  const isDark = theme === 'dark';

  const loadStatus = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const currentEnv = detectPushEnvironment();
      setEnv(currentEnv);
      const data = await fetchPushStatus({ userId, audience });
      if (data.isCurrentDeviceRegistered) {
        setPushOptIn(audience, userId, true);
      } else if (currentEnv.supportsPush && currentEnv.permission === 'granted') {
        // Auto-heal ONLY if this device previously opted in for THIS audience & user
        const resync = await syncExistingPushSubscription({
          userId,
          userName,
          userEmail,
          audience,
        });
        if (resync.synced) {
          const refreshed = await fetchPushStatus({ userId, audience });
          setStatus(refreshed);
          return;
        }
      }
      setStatus(data);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to load device push notification status.',
      });
    } finally {
      setLoading(false);
    }
  }, [userId, userName, userEmail, audience]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (countdownSec <= 0) return;
    const t = window.setTimeout(() => setCountdownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdownSec]);

  const handleEnableDevice = async () => {
    setRegistering(true);
    setFeedback(null);
    try {
      const res = await registerDeviceForPush({
        userId,
        userName,
        userEmail,
        audience,
      });
      setEnv(detectPushEnvironment());
      if (res.ok) {
        setFeedback({
          type: 'success',
          text: `Device registered (${res.deviceLabel || 'This device'}). Real OS push notifications are now active.`,
        });
        await loadStatus();
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Could not enable push notifications on this device.',
        });
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleRemoveDevice = async (recordId: string, deviceId: string, allowAnyAdminDevice = false) => {
    setFeedback(null);
    const isCurrent = deviceId === currentDeviceId;
    const res = await unregisterDeviceForPush({
      userId,
      audience,
      recordId,
      deviceId,
      isCurrentDevice: isCurrent,
      allowAnyAdminDevice,
    });
    if (res.ok) {
      setFeedback({
        type: 'info',
        text: isCurrent ? 'Push notifications disabled for this device.' : 'Device removed.',
      });
      await loadStatus();
    } else {
      setFeedback({
        type: 'error',
        text: res.error || 'Could not remove device.',
      });
    }
  };

  const handleTogglePreference = async (key: string, nextValue: boolean) => {
    if (!status) return;
    setSavingPrefKey(key);
    const prevPrefs = status.preferences;
    const updatedLocal = { ...prevPrefs, [key]: nextValue };
    setStatus({ ...status, preferences: updatedLocal as any });
    try {
      const saved = await savePushPreferences({
        userId,
        audience,
        preferences: { [key]: nextValue },
      });
      setStatus((curr) => (curr ? { ...curr, preferences: saved } : curr));
    } catch (err: any) {
      setStatus((curr) => (curr ? { ...curr, preferences: prevPrefs } : curr));
      setFeedback({
        type: 'error',
        text: err?.message || 'Could not save notification preference.',
      });
    } finally {
      setSavingPrefKey(null);
    }
  };

  const handleSendTestPush = async (delaySeconds = 0) => {
    setTesting(true);
    if (delaySeconds > 0) {
      setCountdownSec(delaySeconds);
      setFeedback({
        type: 'info',
        text: `Background push scheduled in ${delaySeconds}s — close the app or lock your phone now!`,
      });
    } else {
      setFeedback(null);
    }
    try {
      const res =
        audience === 'admin'
          ? await sendAdminTestPush({ userId, includeAllAdminDevices, delaySeconds })
          : await sendClientTestPush({ userId, delaySeconds });

      if (res.ok) {
        setFeedback({
          type: 'success',
          text:
            res.message ||
            `Real push notification delivered to ${res.sent} registered device${res.sent === 1 ? '' : 's'}.`,
          details:
            res.pruned > 0
              ? [`Automatically removed ${res.pruned} expired device registration${res.pruned === 1 ? '' : 's'}.`]
              : undefined,
        });
      } else {
        setCountdownSec(0);
        setFeedback({
          type: 'error',
          text:
            res.error ||
            res.message ||
            'Real push notification could not be delivered. Register a device first.',
          details: res.errors,
        });
      }
      await loadStatus();
    } catch (err: any) {
      setCountdownSec(0);
      setFeedback({
        type: 'error',
        text: err?.message || 'Test push request failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const devicesToShow =
    audience === 'admin' && status?.allAdminDevices
      ? status.allAdminDevices
      : status?.devices || [];

  const isCurrentRegistered = Boolean(status?.isCurrentDeviceRegistered);
  const cardBg = isDark
    ? 'bg-neutral-900 border-neutral-800 text-white'
    : 'bg-white border-stone-200 text-[#2B150A]';
  const subCardBg = isDark
    ? 'bg-neutral-950/70 border-neutral-800'
    : 'bg-stone-50 border-stone-200/80';
  const mutedText = isDark ? 'text-neutral-400' : 'text-stone-500';

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 sm:space-y-5 overflow-hidden ${cardBg}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#391E0F] text-[#DE9E74] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className={`text-sm sm:text-base font-serif font-bold leading-snug ${isDark ? 'text-white' : 'text-[#2B150A]'}`}>
              {audience === 'admin'
                ? 'Administrator Device Push Notifications'
                : 'Your Mobile & Desktop Push Notifications'}
            </h3>
            <p className={`text-xs mt-0.5 leading-relaxed ${mutedText}`}>
              {audience === 'admin'
                ? 'Receive real operating-system notifications in your phone notification bar even when the browser is closed.'
                : 'Get real push alerts on your phone for your own orders, invoices, credit notes, and payments.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={loading}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            isDark
              ? 'border-neutral-700 text-neutral-300 hover:bg-neutral-800'
              : 'border-stone-200 text-[#391E0F] hover:bg-stone-100'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Status</span>
        </button>
      </div>

      {/* HTTPS Requirement Warning */}
      {!env.isSecureContext && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-bold">HTTPS Required for Push Notifications</div>
            <p className="mt-0.5 opacity-90">
              Web Push notifications require a secure HTTPS connection. Open this application over HTTPS to register your device.
            </p>
          </div>
        </div>
      )}

      {/* iPhone Safari Add to Home Screen Guide (blocks premature permission prompt on iOS Safari) */}
      {env.requiresHomeScreenInstall && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h4 className={`text-xs font-bold uppercase tracking-wide ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                iPhone Setup Required — Add to Home Screen First
              </h4>
              <p className={`text-xs mt-1 leading-relaxed ${isDark ? 'text-amber-100/80' : 'text-amber-900/80'}`}>
                Apple iOS only enables real Lock Screen and Notification Centre push notifications once Savouré is installed on your Home Screen (iOS 16.4+):
              </p>
            </div>
          </div>

          <ol className={`text-xs space-y-2 pl-6 list-decimal ${isDark ? 'text-amber-100' : 'text-amber-950'}`}>
            <li>
              Tap the Safari <strong>Share</strong> button{' '}
              <Share className="w-3.5 h-3.5 inline text-amber-600 align-text-bottom mx-0.5" />{' '}
              at the bottom of your screen.
            </li>
            <li>
              Scroll down and tap <strong>Add to Home Screen</strong>{' '}
              <PlusSquare className="w-3.5 h-3.5 inline text-amber-600 align-text-bottom mx-0.5" />{' '}
              then tap <strong>Add</strong>.
            </li>
            <li>
              Close Safari and open <strong>Savouré</strong> from your iPhone Home Screen icon.
            </li>
            <li>
              Return to this screen inside the installed app and tap <strong>Enable Push Notifications</strong>.
            </li>
          </ol>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : feedback.type === 'error'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                : 'bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 flex-1 min-w-0 break-words">
            <div className="font-semibold">{feedback.text}</div>
            {feedback.details && feedback.details.length > 0 && (
              <ul className="list-disc pl-4 opacity-90 space-y-0.5">
                {feedback.details.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Current Device Registration Card */}
      <div className={`p-3.5 sm:p-4 rounded-xl border space-y-3 ${subCardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isCurrentRegistered
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'bg-[#CC8468]/15 text-[#CC8468]'
              }`}
            >
              {env.isMobile ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold break-words">{env.deviceLabel}</span>
                {isCurrentRegistered ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600">
                    Registered
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-500/15 text-stone-500">
                    Not Registered
                  </span>
                )}
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
                Permission: <strong className="capitalize">{env.permission}</strong>
                {env.isStandalone && ' · Installed Home Screen App'}
                {env.isAndroid && ' · Android background push supported'}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleEnableDevice}
              disabled={registering || !env.isSecureContext || env.requiresHomeScreenInstall}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-3 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed ${
                isCurrentRegistered
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-[#391E0F] hover:bg-[#2B150A] text-[#FFF9F0]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                {registering
                  ? 'Registering...'
                  : isCurrentRegistered
                    ? 'Refresh This Device'
                    : 'Enable Push on This Device'}
              </span>
            </button>

            {isCurrentRegistered && (
              <button
                type="button"
                onClick={() => {
                  const match = (status?.devices || []).find((d) => d.deviceId === currentDeviceId);
                  handleRemoveDevice(match?.id || '', currentDeviceId, false);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold transition-colors cursor-pointer"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>Disable</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* REAL PUSH TEST SECTION */}
      <div
        className={`p-3.5 sm:p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isDark
            ? 'bg-[#221B17] border-[#C98A5B]/40'
            : 'bg-[#fdf8f3] border-[#CC8468]/40'
        }`}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#CC8468] shrink-0" />
            <span className="text-xs font-bold">
              {audience === 'admin'
                ? 'Verify Real Phone / OS Push Delivery'
                : 'Test Push Delivery on Your Device'}
            </span>
          </div>
          <p className={`text-[11px] leading-relaxed ${mutedText}`}>
            {audience === 'admin'
              ? 'Sends a genuine operating-system push notification from the backend to your registered administrator device(s). Minimize or close the app to verify background delivery.'
              : 'Sends a real push notification to your registered device(s) to confirm alerts appear in your notification bar.'}
          </p>
          {audience === 'admin' && devicesToShow.length > 1 && (
            <label className="inline-flex items-center gap-2 text-xs sm:text-[11px] pt-1.5 cursor-pointer select-none min-h-[32px] sm:min-h-0">
              <input
                type="checkbox"
                checked={includeAllAdminDevices}
                onChange={(e) => setIncludeAllAdminDevices(e.target.checked)}
                className="w-4 h-4 accent-[#CC8468]"
              />
              <span>Deliver test push to all {devicesToShow.length} registered admin devices</span>
            </label>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleSendTestPush(0)}
            disabled={testing || devicesToShow.length === 0}
            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 min-h-[46px] sm:min-h-0 rounded-xl bg-[#CC8468] hover:bg-[#b86643] active:scale-[0.99] text-white text-xs font-extrabold tracking-wide uppercase shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {testing
                ? 'Sending Real Push...'
                : audience === 'admin'
                  ? 'TEST PUSH NOTIFICATION'
                  : 'TEST MY PUSH ALERTS'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSendTestPush(10)}
            disabled={testing || countdownSec > 0 || devicesToShow.length === 0}
            className={`w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-3 sm:py-2.5 min-h-[46px] sm:min-h-0 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isDark
                ? 'border-[#C98A5B]/50 text-[#F6E4D8] hover:bg-white/5'
                : 'border-[#391E0F]/25 bg-white text-[#2B150A] hover:bg-stone-50'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#CC8468]" />
            <span>
              {countdownSec > 0
                ? `Lock phone now (${countdownSec}s)`
                : '10s Close-App Test'}
            </span>
          </button>
        </div>
      </div>

      {/* Closed-App Delivery Guidance (iPhone & Android) */}
      <div className={`p-3.5 rounded-xl border text-[11px] leading-relaxed space-y-1.5 ${subCardBg} ${mutedText}`}>
        <div className={`font-bold text-xs ${isDark ? 'text-white' : 'text-[#2B150A]'}`}>
          Getting alerts when the app is closed or phone is locked:
        </div>
        <p>
          <strong>iPhone:</strong> Open <strong>Settings → Notifications → Savouré ERP</strong> and make sure{' '}
          <strong>Allow Notifications</strong>, <strong>Lock Screen</strong>, <strong>Notification Centre</strong>, and{' '}
          <strong>Banners</strong> are ON, and set <strong>Banner Style → Persistent</strong> so alerts stay on screen until you read them. You can also enable Admin alerts in ERP and Client alerts in the Merchant Portal on the same phone without one erasing the other.
        </p>
        <p>
          <strong>Android &amp; Desktop:</strong> Ensure browser notifications are allowed and Battery Saver is not restricting background activity. Use{' '}
          <strong>10s Close-App Test</strong> above, then immediately close the app and lock your screen to verify.
        </p>
      </div>

      {/* Configurable Event Preferences */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#CC8468]">
            {audience === 'admin' ? 'Admin Event Triggers' : 'Your Notification Preferences'}
          </h4>
          <span className={`text-[11px] ${mutedText}`}>
            Saved automatically per account
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(audience === 'admin'
            ? ADMIN_EVENT_OPTIONS
            : restrictedStaffClient
            ? CLIENT_EVENT_OPTIONS.filter((opt) => opt.key === 'order_updates' || opt.key === 'messages')
            : CLIENT_EVENT_OPTIONS
          ).map((item) => {
            const prefs = (status?.preferences || {}) as Record<string, boolean>;
            const enabled = prefs[item.key] !== false;
            const isSaving = savingPrefKey === item.key;

            return (
              <label
                key={item.key}
                className={`p-3.5 sm:p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors min-h-[60px] sm:min-h-0 ${subCardBg} ${
                  enabled ? 'border-[#CC8468]/45' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold leading-snug">{item.label}</div>
                  <div className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
                    {item.description}
                  </div>
                </div>
                <div className="relative inline-flex items-center shrink-0">
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={isSaving || !status}
                    onChange={(e) => handleTogglePreference(item.key, e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-6 sm:w-9 sm:h-5 rounded-full bg-stone-300 dark:bg-neutral-700 peer-checked:bg-[#CC8468] peer-disabled:opacity-50 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 sm:after:w-4 sm:after:h-4 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-4" />
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Registered Devices List (Supports Multiple Devices) */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#CC8468]">
            {audience === 'admin'
              ? `Registered Administrator Devices (${devicesToShow.length})`
              : `Your Registered Devices (${devicesToShow.length})`}
          </h4>
          <span className={`text-[11px] ${mutedText}`}>
            Multiple phones &amp; computers supported
          </span>
        </div>

        {devicesToShow.length === 0 ? (
          <div className={`p-4 rounded-xl border text-center text-xs ${subCardBg} ${mutedText}`}>
            No devices registered yet. Open Savouré on your phone or browser and tap{' '}
            <strong>Enable Push on This Device</strong>.
          </div>
        ) : (
          <div className="space-y-2">
            {devicesToShow.map((dev) => {
              const isThisDevice = dev.deviceId === currentDeviceId;
              return (
                <div
                  key={dev.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${subCardBg}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {dev.isMobile ? (
                      <Smartphone className="w-4 h-4 text-[#CC8468] shrink-0" />
                    ) : (
                      <Laptop className="w-4 h-4 text-[#CC8468] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold truncate">{dev.deviceLabel}</span>
                        {isThisDevice && (
                          <span className="px-1.5 py-0.5 rounded bg-[#CC8468]/15 text-[#CC8468] text-[10px] font-bold">
                            This Device
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] truncate ${mutedText}`}>
                        {dev.userName || dev.userEmail || dev.userId} · {dev.endpointHost} · Active{' '}
                        {new Date(dev.lastSeenAt).toLocaleDateString('en-ZA', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveDevice(dev.id, dev.deviceId, audience === 'admin')}
                    title="Remove this device"
                    className="p-2.5 sm:p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface PushNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  audience: PushAudience;
  userId: string;
  userName?: string;
  userEmail?: string;
  restrictedStaffClient?: boolean;
}

export const PushNotificationModal: React.FC<PushNotificationModalProps> = ({
  isOpen,
  onClose,
  audience,
  userId,
  userName,
  userEmail,
  restrictedStaffClient = false,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={audience === 'admin' ? 'Admin Push Notification Center' : 'Merchant Push Alerts'}
      className="fixed inset-0 z-[100] bg-white sm:bg-black/60 sm:backdrop-blur-xs flex items-stretch sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-[100dvh] sm:h-auto sm:max-w-2xl sm:max-h-[90vh] flex flex-col rounded-none sm:rounded-2xl bg-white sm:shadow-2xl sm:border sm:border-stone-200 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Modal Header with iPhone Safe-Area Top Inset */}
        <div className="bg-white border-b border-stone-200 px-4 sm:px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 sm:py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#391E0F] text-[#DE9E74] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <span className="font-serif font-bold text-base sm:text-sm text-[#2B150A] truncate">
              {audience === 'admin'
                ? 'Admin Push Notification Center'
                : restrictedStaffClient
                ? 'Order Status Push Alerts'
                : 'Merchant Push Alerts'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-1.5 rounded-xl bg-stone-100 sm:bg-transparent text-[#2B150A] sm:text-stone-500 hover:text-[#2B150A] hover:bg-stone-200 sm:hover:bg-stone-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close push notification settings"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {/* Full-Height Smooth Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <PushNotificationPanel
            audience={audience}
            userId={userId}
            userName={userName}
            userEmail={userEmail}
            theme="light"
            restrictedStaffClient={restrictedStaffClient}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
