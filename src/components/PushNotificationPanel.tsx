import React, { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import {
  PushAudience,
  PushStatusResponse,
  AdminPushPreferences,
  ClientPushPreferences,
  detectPushEnvironment,
  getOrCreateDeviceId,
  registerDeviceForPush,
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
}

export const PushNotificationPanel: React.FC<PushNotificationPanelProps> = ({
  audience,
  userId,
  userName,
  userEmail,
  theme = 'light',
}) => {
  const [env, setEnv] = useState(() => detectPushEnvironment());
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [testing, setTesting] = useState(false);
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
      setEnv(detectPushEnvironment());
      const data = await fetchPushStatus({ userId, audience });
      setStatus(data);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to load device push notification status.',
      });
    } finally {
      setLoading(false);
    }
  }, [userId, audience]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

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

  const handleSendTestPush = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res =
        audience === 'admin'
          ? await sendAdminTestPush({ userId, includeAllAdminDevices })
          : await sendClientTestPush({ userId });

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
    <div className={`rounded-2xl border p-5 space-y-5 ${cardBg}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#391E0F] text-[#DE9E74] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className={`text-base font-serif font-bold ${isDark ? 'text-white' : 'text-[#2B150A]'}`}>
              {audience === 'admin'
                ? 'Administrator Device Push Notifications'
                : 'Your Mobile & Desktop Push Notifications'}
            </h3>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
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
          className={`self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
            isDark
              ? 'border-neutral-700 text-neutral-300 hover:bg-neutral-800'
              : 'border-stone-200 text-[#391E0F] hover:bg-stone-100'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* HTTPS Requirement Warning */}
      {!env.isSecureContext && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">HTTPS Required for Push Notifications</div>
            <p className="mt-0.5 opacity-90">
              Web Push notifications require a secure HTTPS connection. Open this application over HTTPS to register your device.
            </p>
          </div>
        </div>
      )}

      {/* iPhone Safari Add to Home Screen Guide (blocks premature permission prompt on iOS Safari) */}
      {env.requiresHomeScreenInstall && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className={`text-xs font-bold uppercase tracking-wide ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                iPhone Setup Required — Add to Home Screen First
              </h4>
              <p className={`text-xs mt-1 leading-relaxed ${isDark ? 'text-amber-100/80' : 'text-amber-900/80'}`}>
                Apple iOS only enables real Lock Screen and Notification Centre push notifications once Savouré is installed on your Home Screen (iOS 16.4+):
              </p>
            </div>
          </div>

          <ol className={`text-xs space-y-1.5 pl-7 list-decimal ${isDark ? 'text-amber-100' : 'text-amber-950'}`}>
            <li className="flex items-center gap-1.5">
              <span>Tap the Safari <strong>Share</strong> button</span>
              <Share className="w-3.5 h-3.5 inline text-amber-600 shrink-0" />
              <span>at the bottom of your screen.</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span>Scroll down and tap <strong>Add to Home Screen</strong></span>
              <PlusSquare className="w-3.5 h-3.5 inline text-amber-600 shrink-0" />
              <span>then tap <strong>Add</strong>.</span>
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
          <div className="space-y-1 flex-1">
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
      <div className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isCurrentRegistered
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'bg-[#CC8468]/15 text-[#CC8468]'
              }`}
            >
              {env.isMobile ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold">{env.deviceLabel}</span>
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
              <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                Permission: <strong className="capitalize">{env.permission}</strong>
                {env.isStandalone && ' · Installed Home Screen App'}
                {env.isAndroid && ' · Android background push supported'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleEnableDevice}
              disabled={registering || !env.isSecureContext || env.requiresHomeScreenInstall}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 text-xs font-semibold transition-colors cursor-pointer"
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
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isDark
            ? 'bg-[#221B17] border-[#C98A5B]/40'
            : 'bg-[#fdf8f3] border-[#CC8468]/40'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#CC8468]" />
            <span className="text-xs font-bold">
              {audience === 'admin'
                ? 'Verify Real Phone / OS Push Delivery'
                : 'Test Push Delivery on Your Device'}
            </span>
          </div>
          <p className={`text-[11px] ${mutedText}`}>
            {audience === 'admin'
              ? 'Sends a genuine operating-system push notification from the backend to your registered administrator device(s). Minimize or close the app to verify background delivery.'
              : 'Sends a real push notification to your registered device(s) to confirm alerts appear in your notification bar.'}
          </p>
          {audience === 'admin' && devicesToShow.length > 1 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAllAdminDevices}
                onChange={(e) => setIncludeAllAdminDevices(e.target.checked)}
                className="accent-[#CC8468]"
              />
              <span>Deliver test push to all {devicesToShow.length} registered admin devices</span>
            </label>
          )}
        </div>

        <button
          type="button"
          onClick={handleSendTestPush}
          disabled={testing || devicesToShow.length === 0}
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#CC8468] hover:bg-[#b86643] text-white text-xs font-extrabold tracking-wide uppercase shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
      </div>

      {/* Configurable Event Preferences */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#CC8468]">
            {audience === 'admin' ? 'Admin Event Triggers' : 'Your Notification Preferences'}
          </h4>
          <span className={`text-[11px] ${mutedText}`}>
            Saved automatically per account
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(audience === 'admin' ? ADMIN_EVENT_OPTIONS : CLIENT_EVENT_OPTIONS).map((item) => {
            const prefs = (status?.preferences || {}) as Record<string, boolean>;
            const enabled = prefs[item.key] !== false;
            const isSaving = savingPrefKey === item.key;

            return (
              <label
                key={item.key}
                className={`p-3 rounded-xl border flex items-start justify-between gap-3 cursor-pointer transition-colors ${subCardBg} ${
                  enabled ? 'border-[#CC8468]/40' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{item.label}</div>
                  <div className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
                    {item.description}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={isSaving || !status}
                  onChange={(e) => handleTogglePreference(item.key, e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#CC8468] shrink-0 cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* Registered Devices List (Supports Multiple Devices) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#CC8468]">
            {audience === 'admin'
              ? `Registered Administrator Devices (${devicesToShow.length})`
              : `Your Registered Devices (${devicesToShow.length})`}
          </h4>
          <span className={`text-[11px] ${mutedText}`}>
            Multiple phones & computers supported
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
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${subCardBg}`}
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
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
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
}

export const PushNotificationModal: React.FC<PushNotificationModalProps> = ({
  isOpen,
  onClose,
  audience,
  userId,
  userName,
  userEmail,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-stone-200 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#CC8468]" />
            <span className="font-serif font-bold text-sm text-[#2B150A]">
              {audience === 'admin' ? 'Admin Push Notification Center' : 'Merchant Push Alerts'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-[#2B150A] hover:bg-stone-100 transition-colors cursor-pointer"
            aria-label="Close push notification settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5">
          <PushNotificationPanel
            audience={audience}
            userId={userId}
            userName={userName}
            userEmail={userEmail}
            theme="light"
          />
        </div>
      </div>
    </div>
  );
};
