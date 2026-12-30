// ============================================================================
// Savouré Real Device Web Push Client (W3C Push API + VAPID)
// Supports Android Chrome (background/closed), iPhone Safari Home Screen PWAs
// (iOS 16.4+ standalone mode), and Desktop browsers.
// Never contains private keys — fetches only the public VAPID key from backend.
// ============================================================================

import { withApiAuthHeaders } from './apiAuth';

export type PushAudience = 'admin' | 'client';

export type AdminPushEventType =
  | 'new_registration'
  | 'payment_received'
  | 'payment_failed'
  | 'client_request'
  | 'message'
  | 'new_order'
  | 'staff_attendance'
  | 'system_error';

export type ClientPushEventType =
  | 'order_updates'
  | 'invoices'
  | 'credit_notes'
  | 'payments'
  | 'messages';

export type PushEventType = AdminPushEventType | ClientPushEventType | 'test';

export interface AdminPushPreferences {
  new_registration: boolean;
  payment_received: boolean;
  payment_failed: boolean;
  client_request: boolean;
  message: boolean;
  new_order: boolean;
  staff_attendance: boolean;
  system_error: boolean;
}

export interface ClientPushPreferences {
  order_updates: boolean;
  invoices: boolean;
  credit_notes: boolean;
  payments: boolean;
  messages: boolean;
}

export interface SafePushDevice {
  id: string;
  deviceId: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  audience: PushAudience;
  deviceLabel: string;
  platform: string;
  isMobile: boolean;
  isStandalone: boolean;
  endpointHost: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface PushDeliveryRecord {
  id: string;
  timestamp: string;
  audience: PushAudience;
  eventType: PushEventType;
  title: string;
  body: string;
  url: string;
  totalTargeted: number;
  sent: number;
  failed: number;
  pruned: number;
  errors?: string[];
}

export interface PushStatusResponse {
  vapidPublicKey: string;
  audience: PushAudience;
  userId: string;
  isCurrentDeviceRegistered: boolean;
  devices: SafePushDevice[];
  allAdminDevices?: SafePushDevice[];
  preferences: AdminPushPreferences | ClientPushPreferences;
  recentDeliveries: PushDeliveryRecord[];
}

export interface PushEnvironmentInfo {
  isSecureContext: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotificationApi: boolean;
  supportsPush: boolean;
  requiresHomeScreenInstall: boolean;
  permission: NotificationPermission | 'unsupported';
  deviceLabel: string;
  platform: string;
}

const DEVICE_ID_STORAGE_KEY = 'savoure_push_device_id_v1';
const PUSH_OPTIN_PREFIX = 'savoure_push_opted_in_v1_';

function buildOptInKey(audience: PushAudience, userId: string): string {
  return `${PUSH_OPTIN_PREFIX}${audience}_${String(userId).trim()}`;
}

export function setPushOptIn(audience: PushAudience, userId: string, optedIn: boolean): void {
  try {
    const key = buildOptInKey(audience, userId);
    if (optedIn) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {}
}

export function hasPushOptIn(audience: PushAudience, userId: string): boolean {
  try {
    return localStorage.getItem(buildOptInKey(audience, userId)) === '1';
  } catch {
    return false;
  }
}

function hasAnyOtherPushOptIn(excludeAudience: PushAudience, excludeUserId: string): boolean {
  try {
    const excludedKey = buildOptInKey(excludeAudience, excludeUserId);
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PUSH_OPTIN_PREFIX) && k !== excludedKey && localStorage.getItem(k) === '1') {
        return true;
      }
    }
  } catch {}
  return false;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev_${crypto.randomUUID()}`
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectPushEnvironment(): PushEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSecureContext: false,
      isIOS: false,
      isAndroid: false,
      isMobile: false,
      isStandalone: false,
      hasServiceWorker: false,
      hasPushManager: false,
      hasNotificationApi: false,
      supportsPush: false,
      requiresHomeScreenInstall: false,
      permission: 'unsupported',
      deviceLabel: 'Unknown Device',
      platform: 'Unknown',
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as any).standalone === true;

  const isSecureContext = Boolean(window.isSecureContext);
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const hasNotificationApi = typeof Notification !== 'undefined';

  // iPhone Safari requires Add to Home Screen (standalone PWA mode) before Web Push & Notification APIs activate
  const requiresHomeScreenInstall = isIOS && !isStandalone;
  const supportsPush =
    isSecureContext &&
    hasServiceWorker &&
    hasPushManager &&
    hasNotificationApi &&
    !requiresHomeScreenInstall;

  const permission: NotificationPermission | 'unsupported' = hasNotificationApi
    ? Notification.permission
    : 'unsupported';

  let browserName = 'Browser';
  if (/Edg\//i.test(ua)) browserName = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/CriOS/i.test(ua)) browserName = 'Chrome iOS';
  else if (/Chrome\//i.test(ua)) browserName = 'Chrome';
  else if (/Firefox\//i.test(ua)) browserName = 'Firefox';
  else if (/Safari\//i.test(ua)) browserName = 'Safari';

  let osName = 'Desktop';
  if (isIOS) osName = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
  else if (isAndroid) osName = 'Android';
  else if (/Macintosh|Mac OS/i.test(ua)) osName = 'macOS';
  else if (/Windows/i.test(ua)) osName = 'Windows';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  const deviceLabel = isIOS && isStandalone
    ? `${osName} Home Screen App`
    : isAndroid && isStandalone
      ? `${osName} Installed App`
      : `${osName} (${browserName})`;

  return {
    isSecureContext,
    isIOS,
    isAndroid,
    isMobile,
    isStandalone,
    hasServiceWorker,
    hasPushManager,
    hasNotificationApi,
    supportsPush,
    requiresHomeScreenInstall,
    permission,
    deviceLabel,
    platform: `${osName} · ${browserName}`,
  };
}

async function safeJsonResponse<T = any>(res: Response): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
  const rawText = await res.text().catch(() => '');
  let data: T | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as T;
    } catch {
      data = null;
    }
  }
  return { ok: res.ok, status: res.status, data, rawText };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const clean = String(base64String || '').trim();
  if (!clean || /[^A-Za-z0-9\-_=]/.test(clean)) {
    throw new Error('Server returned an invalid push encryption key. Please refresh and try again.');
  }
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  if (outputArray.length !== 65 || outputArray[0] !== 0x04) {
    throw new Error('Server push key format is invalid for iPhone/Android Web Push. Please refresh and retry.');
  }
  return outputArray;
}

async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported in this browser.');
  }
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) {
    await existing.update().catch(() => {});
  } else {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  const readyReg = await navigator.serviceWorker.ready;
  if (!readyReg.pushManager) {
    throw new Error(
      'Push Manager is unavailable. On iPhone, make sure you opened Savouré from your Home Screen icon (iOS 16.4+).'
    );
  }
  return readyReg;
}

export async function registerDeviceForPush(params: {
  userId: string;
  userName?: string;
  userEmail?: string;
  audience: PushAudience;
}): Promise<{ ok: boolean; deviceLabel?: string; error?: string }> {
  const env = detectPushEnvironment();

  if (!env.isSecureContext) {
    return {
      ok: false,
      error: 'Push notifications require a secure HTTPS connection.',
    };
  }

  // Strict iPhone Safari rule: NEVER request notification permission before Add to Home Screen install
  if (env.requiresHomeScreenInstall) {
    return {
      ok: false,
      error:
        'On iPhone, tap Share → Add to Home Screen first, open Savouré from your Home Screen icon, then tap Enable Push Notifications.',
    };
  }

  if (!env.supportsPush) {
    return {
      ok: false,
      error:
        'This browser does not support Web Push notifications. Use Chrome/Edge/Samsung Internet on Android, or Safari Home Screen App on iPhone (iOS 16.4+).',
    };
  }

  try {
    // Request permission explicitly on user gesture (must run BEFORE any network fetch on iOS Safari)
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        error:
          permission === 'denied'
            ? 'Notification permission was blocked. Please enable Notifications for this site in your browser or phone Settings, then try again.'
            : 'Notification permission prompt was dismissed.',
      };
    }

    // Fetch public VAPID key from backend (bypass iOS Safari cache)
    const keyRes = await fetch(`/api/push/vapid-public-key?t=${Date.now()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const parsedKey = await safeJsonResponse<{ publicKey?: string; error?: string }>(keyRes);
    if (!parsedKey.ok || !parsedKey.data?.publicKey) {
      const snippet = parsedKey.rawText ? ` (${parsedKey.rawText.replace(/<[^>]+>/g, ' ').trim().slice(0, 90)})` : '';
      throw new Error(
        parsedKey.data?.error ||
          `Could not retrieve server push key (HTTP ${parsedKey.status})${snippet}. Please reload and try again.`
      );
    }

    const registration = await ensurePushServiceWorker();
    const applicationServerKey = urlBase64ToUint8Array(parsedKey.data.publicKey);

    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      // Check if existing subscription uses a different VAPID key; if so, re-subscribe cleanly
      try {
        const existingKey = subscription.options?.applicationServerKey;
        if (existingKey) {
          const existingBytes = new Uint8Array(existingKey);
          const sameLength = existingBytes.length === applicationServerKey.length;
          const sameKey =
            sameLength && existingBytes.every((b, idx) => b === applicationServerKey[idx]);
          if (!sameKey) {
            await subscription.unsubscribe();
            subscription = null;
          }
        }
      } catch {
        // Proceed with existing subscription if browser hides options
      }
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
    }

    const subJson = subscription.toJSON();
    if (!subJson?.endpoint || !subJson?.keys?.p256dh || !subJson?.keys?.auth) {
      throw new Error('Your browser returned an incomplete push subscription. Please close and reopen the app and try again.');
    }

    const deviceId = getOrCreateDeviceId();

    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        userName: params.userName,
        userEmail: params.userEmail,
        audience: params.audience,
        deviceId,
        deviceLabel: env.deviceLabel,
        platform: env.platform,
        isMobile: env.isMobile,
        isStandalone: env.isStandalone,
        subscription: {
          endpoint: subJson.endpoint,
          expirationTime: subJson.expirationTime ?? null,
          keys: subJson.keys,
        },
      }),
    });

    const saveParsed = await safeJsonResponse<{ success?: boolean; error?: string }>(saveRes);
    if (!saveParsed.ok) {
      throw new Error(saveParsed.data?.error || `Failed to save device registration on server (HTTP ${saveParsed.status}).`);
    }

    setPushOptIn(params.audience, params.userId, true);
    return { ok: true, deviceLabel: env.deviceLabel };
  } catch (err: any) {
    const rawMsg = err?.message || '';
    if (/did not match the expected pattern/i.test(rawMsg)) {
      return {
        ok: false,
        error:
          'iPhone Safari rejected the push registration response. Please close the Home Screen app, reopen it, and tap Enable Push on This Device again.',
      };
    }
    return {
      ok: false,
      error: rawMsg || 'Failed to enable push notifications on this device.',
    };
  }
}

/**
 * Silently verifies & re-syncs this device's Web Push subscription with the server
 * whenever notification permission is ALREADY granted. Never prompts the user.
 * Automatically heals dropped registrations after container restarts or OS token rotation.
 */
export async function syncExistingPushSubscription(params: {
  userId: string;
  userName?: string;
  userEmail?: string;
  audience: PushAudience;
}): Promise<{ synced: boolean }> {
  try {
    if (!params.userId) return { synced: false };
    // Only auto-sync if this device explicitly opted in for THIS (audience + userId)
    if (!hasPushOptIn(params.audience, params.userId)) {
      return { synced: false };
    }
    const env = detectPushEnvironment();
    if (!env.supportsPush || env.permission !== 'granted') {
      return { synced: false };
    }

    const keyRes = await fetch(`/api/push/vapid-public-key?t=${Date.now()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const parsedKey = await safeJsonResponse<{ publicKey?: string }>(keyRes);
    if (!parsedKey.ok || !parsedKey.data?.publicKey) {
      return { synced: false };
    }

    const registration = await ensurePushServiceWorker();
    const applicationServerKey = urlBase64ToUint8Array(parsedKey.data.publicKey);

    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      try {
        const existingKey = subscription.options?.applicationServerKey;
        if (existingKey) {
          const existingBytes = new Uint8Array(existingKey);
          const sameKey =
            existingBytes.length === applicationServerKey.length &&
            existingBytes.every((b, idx) => b === applicationServerKey[idx]);
          if (!sameKey) {
            await subscription.unsubscribe().catch(() => {});
            subscription = null;
          }
        }
      } catch {
        // Keep existing subscription if browser restricts options inspection
      }
    }

    if (!subscription) {
      // Permission is already granted — silently re-create subscription
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
    }

    const subJson = subscription.toJSON();
    if (!subJson?.endpoint || !subJson?.keys?.p256dh || !subJson?.keys?.auth) {
      return { synced: false };
    }

    const deviceId = getOrCreateDeviceId();
    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        userName: params.userName,
        userEmail: params.userEmail,
        audience: params.audience,
        deviceId,
        deviceLabel: env.deviceLabel,
        platform: env.platform,
        isMobile: env.isMobile,
        isStandalone: env.isStandalone,
        subscription: {
          endpoint: subJson.endpoint,
          expirationTime: subJson.expirationTime ?? null,
          keys: subJson.keys,
        },
      }),
    });
    return { synced: saveRes.ok };
  } catch {
    return { synced: false };
  }
}

export async function unregisterDeviceForPush(params: {
  userId: string;
  audience: PushAudience;
  deviceId?: string;
  recordId?: string;
  isCurrentDevice?: boolean;
  allowAnyAdminDevice?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    let endpoint: string | undefined;
    if (params.isCurrentDevice) {
      setPushOptIn(params.audience, params.userId, false);
    }
    if (params.isCurrentDevice && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          // Only tear down the OS browser push subscription if NO other role/account on this device is still opted in
          if (!hasAnyOtherPushOptIn(params.audience, params.userId)) {
            await sub.unsubscribe().catch(() => {});
          }
        }
      } catch {}
    }

    const res = await fetch('/api/push/unsubscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        audience: params.audience,
        deviceId: params.deviceId,
        recordId: params.recordId,
        endpoint,
        allowAnyAdminDevice: params.allowAnyAdminDevice,
      }),
    });
    const parsed = await safeJsonResponse<{ error?: string }>(res);
    if (!parsed.ok) {
      return { ok: false, error: parsed.data?.error || 'Failed to remove device.' };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to remove device.' };
  }
}

export async function fetchPushStatus(params: {
  userId: string;
  audience: PushAudience;
}): Promise<PushStatusResponse> {
  const deviceId = getOrCreateDeviceId();
  const qs = new URLSearchParams({
    userId: params.userId,
    audience: params.audience,
    deviceId,
  });
  const res = await fetch(`/api/push/status?${qs.toString()}`, {
    credentials: 'same-origin',
    headers: withApiAuthHeaders(),
  });
  const parsed = await safeJsonResponse<PushStatusResponse & { error?: string }>(res);
  if (!parsed.ok || !parsed.data) {
    throw new Error(parsed.data?.error || `Failed to load push notification status (HTTP ${parsed.status}).`);
  }
  return parsed.data;
}

export async function savePushPreferences(params: {
  userId: string;
  audience: PushAudience;
  preferences: Partial<AdminPushPreferences | ClientPushPreferences>;
}): Promise<AdminPushPreferences | ClientPushPreferences> {
  const res = await fetch('/api/push/preferences', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: withApiAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const parsed = await safeJsonResponse<{ preferences?: AdminPushPreferences | ClientPushPreferences; error?: string }>(res);
  if (!parsed.ok || !parsed.data?.preferences) {
    throw new Error(parsed.data?.error || 'Failed to update notification preferences.');
  }
  return parsed.data.preferences;
}

export async function sendAdminTestPush(params: {
  userId: string;
  includeAllAdminDevices?: boolean;
  delaySeconds?: number;
}): Promise<{
  ok: boolean;
  scheduled?: boolean;
  delaySeconds?: number;
  sent: number;
  failed: number;
  pruned: number;
  totalTargeted: number;
  message?: string;
  error?: string;
  errors?: string[];
}> {
  const res = await fetch('/api/push/test-admin', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: Boolean(params.delaySeconds && params.delaySeconds > 0),
    headers: withApiAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const parsed = await safeJsonResponse<any>(res);
  const data = parsed.data || {};
  return {
    ok: Boolean(parsed.ok && data?.ok),
    scheduled: Boolean(data?.scheduled),
    delaySeconds: typeof data?.delaySeconds === 'number' ? data.delaySeconds : undefined,
    sent: Number(data?.sent || 0),
    failed: Number(data?.failed || 0),
    pruned: Number(data?.pruned || 0),
    totalTargeted: Number(data?.totalTargeted || 0),
    message: data?.message,
    error: data?.error || (!parsed.ok ? `Test push failed (HTTP ${parsed.status}).` : undefined),
    errors: data?.errors,
  };
}

export async function sendClientTestPush(params: {
  userId: string;
  delaySeconds?: number;
}): Promise<{
  ok: boolean;
  scheduled?: boolean;
  delaySeconds?: number;
  sent: number;
  failed: number;
  pruned: number;
  totalTargeted: number;
  message?: string;
  error?: string;
  errors?: string[];
}> {
  const res = await fetch('/api/push/test-client', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: Boolean(params.delaySeconds && params.delaySeconds > 0),
    headers: withApiAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const parsed = await safeJsonResponse<any>(res);
  const data = parsed.data || {};
  return {
    ok: Boolean(parsed.ok && data?.ok),
    scheduled: Boolean(data?.scheduled),
    delaySeconds: typeof data?.delaySeconds === 'number' ? data.delaySeconds : undefined,
    sent: Number(data?.sent || 0),
    failed: Number(data?.failed || 0),
    pruned: Number(data?.pruned || 0),
    totalTargeted: Number(data?.totalTargeted || 0),
    message: data?.message,
    error: data?.error || (!parsed.ok ? `Test push failed (HTTP ${parsed.status}).` : undefined),
    errors: data?.errors,
  };
}

export async function dispatchAppPushEvent(params: {
  audience: PushAudience;
  eventType: PushEventType;
  title: string;
  body: string;
  url: string;
  tag?: string;
  targetUserIds?: string[];
  targetEmails?: string[];
  data?: Record<string, string | number | boolean>;
}): Promise<void> {
  try {
    await fetch('/api/push/dispatch', {
      method: 'POST',
      credentials: 'same-origin',
      headers: withApiAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
  } catch (err) {
    console.warn('[PushClient] Event dispatch notice:', err);
  }
}
