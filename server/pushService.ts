import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as webpushNamespace from 'web-push';

const webpush: typeof webpushNamespace =
  ((webpushNamespace as any).default as typeof webpushNamespace) || webpushNamespace;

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

export const DEFAULT_ADMIN_PUSH_PREFERENCES: AdminPushPreferences = {
  new_registration: true,
  payment_received: true,
  payment_failed: true,
  client_request: true,
  message: true,
  new_order: true,
  staff_attendance: true,
  system_error: true,
};

export const DEFAULT_CLIENT_PUSH_PREFERENCES: ClientPushPreferences = {
  order_updates: true,
  invoices: true,
  credit_notes: true,
  payments: true,
  messages: true,
};

export interface WebPushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface StoredPushDevice {
  id: string; // Unique device record ID
  deviceId: string; // Client-generated stable browser/device UUID
  userId: string;
  userName?: string;
  userEmail?: string;
  audience: PushAudience;
  deviceLabel: string;
  platform: string;
  isMobile: boolean;
  isStandalone: boolean;
  subscription: WebPushSubscriptionPayload;
  createdAt: string;
  lastSeenAt: string;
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
  targetUserIds?: string[];
  totalTargeted: number;
  sent: number;
  failed: number;
  pruned: number;
  errors?: string[];
}

interface PushStoreFile {
  vapid: {
    publicKey: string;
    privateKey: string;
    subject: string;
  };
  devices: StoredPushDevice[];
  preferences: Record<string, AdminPushPreferences | ClientPushPreferences>;
  deliveryLog: PushDeliveryRecord[];
}

const IS_VERCEL = Boolean(process.env.VERCEL);
const PRIMARY_DATA_DIR = path.resolve(process.cwd(), 'data');
const FALLBACK_TMP_DIR = path.resolve('/tmp', 'savoure-data');

let activeStoreFile: string = IS_VERCEL
  ? path.resolve(FALLBACK_TMP_DIR, 'push-store.json')
  : path.resolve(PRIMARY_DATA_DIR, 'push-store.json');

let memoryStore: PushStoreFile | null = null;
let vapidConfigured = false;
let lastCloudSyncAt = 0;
let cloudHydrated = false;
let cloudSyncInFlight: Promise<void> | null = null;

interface FirebaseAppletConfigLite {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

let cachedFirebaseConfig: FirebaseAppletConfigLite | null | undefined;

function getFirebaseRestConfig(): FirebaseAppletConfigLite | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfigLite;
      if (parsed?.projectId && parsed?.firestoreDatabaseId && parsed?.apiKey) {
        cachedFirebaseConfig = parsed;
        return cachedFirebaseConfig;
      }
    }
  } catch {
    // Ignore config load failure
  }
  cachedFirebaseConfig = null;
  return null;
}

function getPushRegistryDocUrl(): string | null {
  const cfg = getFirebaseRestConfig();
  if (!cfg?.projectId || !cfg?.firestoreDatabaseId || !cfg?.apiKey) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/erp/push_registry?key=${encodeURIComponent(cfg.apiKey)}`;
}

async function persistPushStoreToCloud(store: PushStoreFile): Promise<void> {
  const url = getPushRegistryDocUrl();
  if (!url) return;
  try {
    // SECURITY: Never write VAPID privateKey to Firestore! Only persist device subscriptions, preferences & recent delivery logs.
    const safePayload = {
      vapidPublicKey: store.vapid.publicKey,
      devices: store.devices.slice(0, 150),
      preferences: store.preferences,
      deliveryLog: store.deliveryLog.slice(0, 40),
      updatedAt: new Date().toISOString(),
    };
    const body = {
      fields: {
        payloadJson: { stringValue: JSON.stringify(safePayload) },
        vapidPublicKey: { stringValue: store.vapid.publicKey },
        updatedAt: { stringValue: safePayload.updatedAt },
      },
    };
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      console.warn(`[PushService] Cloud registry save HTTP ${res.status}:`, txt.slice(0, 120));
    }
  } catch (err: any) {
    console.warn('[PushService] Cloud registry save notice:', err?.message || err);
  }
}

export async function ensurePushStoreSynced(force = false): Promise<PushStoreFile> {
  const store = ensureStore();
  const nowMs = Date.now();
  const needsSync = force || !cloudHydrated || store.devices.length === 0 || nowMs - lastCloudSyncAt > 8000;
  if (!needsSync) return store;

  if (cloudSyncInFlight) {
    await cloudSyncInFlight;
    return ensureStore();
  }

  cloudSyncInFlight = (async () => {
    const url = getPushRegistryDocUrl();
    if (!url) {
      cloudHydrated = true;
      lastCloudSyncAt = Date.now();
      return;
    }
    try {
      const res = await fetch(url, { method: 'GET' });
      if (res.status === 404) {
        // First time creating registry in Firestore
        cloudHydrated = true;
        lastCloudSyncAt = Date.now();
        if (store.devices.length > 0) {
          void persistPushStoreToCloud(store);
        }
        return;
      }
      if (!res.ok) return;
      const doc = (await res.json()) as any;
      const rawPayload = doc?.fields?.payloadJson?.stringValue;
      if (!rawPayload || typeof rawPayload !== 'string') {
        cloudHydrated = true;
        lastCloudSyncAt = Date.now();
        return;
      }
      const parsed = JSON.parse(rawPayload) as {
        devices?: StoredPushDevice[];
        preferences?: Record<string, AdminPushPreferences | ClientPushPreferences>;
        deliveryLog?: PushDeliveryRecord[];
      };

      const remoteDevices = Array.isArray(parsed.devices) ? parsed.devices : [];
      if (remoteDevices.length > 0) {
        // Key by (audience + endpoint) so Admin and Client entries on an owner's test device never overwrite each other
        const mergedByKey = new Map<string, StoredPushDevice>();
        const keyOf = (d: StoredPushDevice) => `${d.audience}::${d.subscription.endpoint}`;
        for (const d of remoteDevices) {
          if (d?.subscription?.endpoint) {
            mergedByKey.set(keyOf(d), d);
          }
        }
        for (const localDev of store.devices) {
          if (!localDev?.subscription?.endpoint) continue;
          const k = keyOf(localDev);
          const existing = mergedByKey.get(k);
          if (!existing || new Date(localDev.lastSeenAt || 0).getTime() >= new Date(existing.lastSeenAt || 0).getTime()) {
            mergedByKey.set(k, localDev);
          }
        }
        store.devices = Array.from(mergedByKey.values()).sort(
          (a, b) => new Date(b.lastSeenAt || 0).getTime() - new Date(a.lastSeenAt || 0).getTime()
        );
      }

      if (parsed.preferences && typeof parsed.preferences === 'object') {
        store.preferences = { ...parsed.preferences, ...store.preferences };
      }

      if (Array.isArray(parsed.deliveryLog) && parsed.deliveryLog.length > 0 && store.deliveryLog.length === 0) {
        store.deliveryLog = parsed.deliveryLog.slice(0, 100);
      }

      await saveStore(store, false);
      cloudHydrated = true;
      lastCloudSyncAt = Date.now();
    } catch (err: any) {
      console.warn('[PushService] Cloud registry sync notice:', err?.message || err);
    }
  })();

  try {
    await cloudSyncInFlight;
  } finally {
    cloudSyncInFlight = null;
  }
  return ensureStore();
}

function buildPrefKey(audience: PushAudience, userId: string): string {
  return `${audience}::${String(userId || '').trim().toLowerCase()}`;
}

function decodeBase64Url(input: string): Buffer | null {
  try {
    const clean = String(input || '').trim();
    if (!clean || /[^A-Za-z0-9\-_=]/.test(clean)) return null;
    const pad = '='.repeat((4 - (clean.length % 4)) % 4);
    const b64 = (clean + pad).replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(b64, 'base64');
  } catch {
    return null;
  }
}

function isValidVapidPublicKey(key: string): boolean {
  const buf = decodeBase64Url(key);
  // Standard uncompressed P-256 public key is 65 bytes starting with 0x04
  return Boolean(buf && buf.length === 65 && buf[0] === 0x04);
}

function isValidVapidPrivateKey(key: string): boolean {
  const buf = decodeBase64Url(key);
  return Boolean(buf && buf.length === 32);
}

function isValidVapidSubject(subject: string): boolean {
  const clean = String(subject || '').trim();
  if (!clean) return false;
  if (clean.startsWith('mailto:')) {
    return /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
  }
  try {
    const u = new URL(clean);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function readStoreFromDisk(): PushStoreFile | null {
  const candidates = IS_VERCEL
    ? [path.resolve(FALLBACK_TMP_DIR, 'push-store.json'), path.resolve(PRIMARY_DATA_DIR, 'push-store.json')]
    : [activeStoreFile, path.resolve(FALLBACK_TMP_DIR, 'push-store.json')];

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as PushStoreFile;
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function saveStore(store: PushStoreFile, syncCloud = true): Promise<void> {
  memoryStore = store;
  const serialized = JSON.stringify(store, null, 2);

  const targets = IS_VERCEL
    ? [path.resolve(FALLBACK_TMP_DIR, 'push-store.json')]
    : [activeStoreFile, path.resolve(FALLBACK_TMP_DIR, 'push-store.json')];

  for (const filePath of targets) {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, serialized, 'utf-8');
      activeStoreFile = filePath;
      break;
    } catch (err) {
      console.warn(`[PushService] Could not persist push store to ${filePath}, trying fallback:`, (err as any)?.code || err);
    }
  }

  if (syncCloud) {
    await persistPushStoreToCloud(store);
  }
}

function ensureStore(): PushStoreFile {
  let store: PushStoreFile | null = memoryStore || readStoreFromDisk();

  const rawEnvPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const rawEnvPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const rawEnvSubject = (process.env.VAPID_SUBJECT || '').trim();

  const hasValidEnvKeys = isValidVapidPublicKey(rawEnvPub) && isValidVapidPrivateKey(rawEnvPriv);
  const resolvedSubject = isValidVapidSubject(rawEnvSubject) ? rawEnvSubject : 'mailto:info@savoure.co.za';

  let changed = false;
  if (!store || typeof store !== 'object') {
    const generated = hasValidEnvKeys
      ? { publicKey: rawEnvPub, privateKey: rawEnvPriv }
      : webpush.generateVAPIDKeys();
    store = {
      vapid: {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: resolvedSubject,
      },
      devices: [],
      preferences: {},
      deliveryLog: [],
    };
    vapidConfigured = false;
    changed = true;
  } else {
    const storedValid =
      store.vapid &&
      isValidVapidPublicKey(store.vapid.publicKey) &&
      isValidVapidPrivateKey(store.vapid.privateKey) &&
      isValidVapidSubject(store.vapid.subject);

    if (!storedValid) {
      const generated = hasValidEnvKeys
        ? { publicKey: rawEnvPub, privateKey: rawEnvPriv }
        : webpush.generateVAPIDKeys();
      store.vapid = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: resolvedSubject,
      };
      vapidConfigured = false;
      changed = true;
    } else if (
      hasValidEnvKeys &&
      (store.vapid.publicKey !== rawEnvPub ||
        store.vapid.privateKey !== rawEnvPriv ||
        store.vapid.subject !== resolvedSubject)
    ) {
      store.vapid = {
        publicKey: rawEnvPub,
        privateKey: rawEnvPriv,
        subject: resolvedSubject,
      };
      vapidConfigured = false;
      changed = true;
    }
    if (!Array.isArray(store.devices)) {
      store.devices = [];
      changed = true;
    }
    if (!store.preferences || typeof store.preferences !== 'object') {
      store.preferences = {};
      changed = true;
    }
    if (!Array.isArray(store.deliveryLog)) {
      store.deliveryLog = [];
      changed = true;
    }
  }

  memoryStore = store;
  if (changed) {
    saveStore(store);
  }

  if (!vapidConfigured) {
    try {
      webpush.setVapidDetails(store.vapid.subject, store.vapid.publicKey, store.vapid.privateKey);
      vapidConfigured = true;
    } catch {
      // Self-heal with freshly generated keypair if anything ever disagrees with web-push validator
      const fresh = webpush.generateVAPIDKeys();
      store.vapid = {
        publicKey: fresh.publicKey,
        privateKey: fresh.privateKey,
        subject: 'mailto:info@savoure.co.za',
      };
      webpush.setVapidDetails(store.vapid.subject, store.vapid.publicKey, store.vapid.privateKey);
      vapidConfigured = true;
      saveStore(store);
    }
  }

  return store;
}

export function getPublicVapidConfig(): { publicKey: string; subject: string; configured: boolean } {
  const store = ensureStore();
  return {
    publicKey: store.vapid.publicKey,
    subject: store.vapid.subject,
    configured: Boolean(store.vapid.publicKey && store.vapid.privateKey),
  };
}

export function validatePushSubscription(sub: any): WebPushSubscriptionPayload | null {
  if (!sub || typeof sub !== 'object') return null;
  if (typeof sub.endpoint !== 'string' || !sub.endpoint.trim()) return null;
  try {
    const parsed = new URL(sub.endpoint);
    if (parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  if (!sub.keys || typeof sub.keys !== 'object') return null;
  if (typeof sub.keys.p256dh !== 'string' || sub.keys.p256dh.length < 16) return null;
  if (typeof sub.keys.auth !== 'string' || sub.keys.auth.length < 8) return null;

  return {
    endpoint: sub.endpoint.trim(),
    expirationTime: sub.expirationTime ?? null,
    keys: {
      p256dh: sub.keys.p256dh.trim(),
      auth: sub.keys.auth.trim(),
    },
  };
}

function toSafeDevice(d: StoredPushDevice): SafePushDevice {
  let endpointHost = 'push-gateway';
  try {
    endpointHost = new URL(d.subscription.endpoint).hostname;
  } catch {}
  return {
    id: d.id,
    deviceId: d.deviceId,
    userId: d.userId,
    userName: d.userName,
    userEmail: d.userEmail,
    audience: d.audience,
    deviceLabel: d.deviceLabel,
    platform: d.platform,
    isMobile: d.isMobile,
    isStandalone: d.isStandalone,
    endpointHost,
    createdAt: d.createdAt,
    lastSeenAt: d.lastSeenAt,
  };
}

export async function registerPushDevice(params: {
  userId: string;
  userName?: string;
  userEmail?: string;
  audience: PushAudience;
  deviceId?: string;
  deviceLabel?: string;
  platform?: string;
  isMobile?: boolean;
  isStandalone?: boolean;
  subscription: WebPushSubscriptionPayload;
}): Promise<{ device: SafePushDevice; totalForUser: number; totalForAudience: number }> {
  const store = ensureStore();
  const now = new Date().toISOString();
  const cleanUserId = String(params.userId).trim();
  const cleanDeviceId =
    (params.deviceId || '').trim() ||
    'dev_' + crypto.createHash('sha256').update(params.subscription.endpoint).digest('hex').slice(0, 16);

  // Deduplicate strictly WITHIN the same audience (admin vs client):
  // - If two different customers share a browser, the newer client registration replaces the old client registration on that endpoint.
  // - If the bakery owner registers BOTH Admin (ERP) and Client (Merchant Portal) on their own iPhone, BOTH registrations coexist safely without wiping each other out.
  const existingIdx = store.devices.findIndex(
    (d) =>
      d.audience === params.audience &&
      (d.subscription.endpoint === params.subscription.endpoint ||
        (d.userId === cleanUserId && d.deviceId === cleanDeviceId))
  );

  // Remove any other stale entry in the SAME audience matching this endpoint or (userId + deviceId)
  const existingRecord = existingIdx >= 0 ? store.devices[existingIdx] : undefined;
  store.devices = store.devices.filter((d) => {
    if (d.audience !== params.audience) return true;
    if (existingRecord && d.id === existingRecord.id) return true;
    if (d.subscription.endpoint === params.subscription.endpoint) return false;
    if (d.userId === cleanUserId && d.deviceId === cleanDeviceId) return false;
    return true;
  });

  const record: StoredPushDevice = {
    id: existingRecord ? existingRecord.id : 'pdev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    deviceId: cleanDeviceId,
    userId: cleanUserId,
    userName: params.userName || undefined,
    userEmail: params.userEmail || undefined,
    audience: params.audience,
    deviceLabel: (params.deviceLabel || 'Web Browser').slice(0, 80),
    platform: (params.platform || 'Unknown').slice(0, 60),
    isMobile: Boolean(params.isMobile),
    isStandalone: Boolean(params.isStandalone),
    subscription: params.subscription,
    createdAt: existingRecord ? existingRecord.createdAt : now,
    lastSeenAt: now,
  };

  const replaceIdx = existingRecord ? store.devices.findIndex((d) => d.id === existingRecord.id) : -1;
  if (replaceIdx >= 0) {
    store.devices[replaceIdx] = record;
  } else {
    store.devices.unshift(record);
  }

  // Ensure default preferences exist for this user
  const prefKey = buildPrefKey(params.audience, cleanUserId);
  if (!store.preferences[prefKey]) {
    store.preferences[prefKey] =
      params.audience === 'admin'
        ? { ...DEFAULT_ADMIN_PUSH_PREFERENCES }
        : { ...DEFAULT_CLIENT_PUSH_PREFERENCES };
  }

  await saveStore(store);

  const totalForUser = store.devices.filter((d) => d.audience === params.audience && d.userId === cleanUserId).length;
  const totalForAudience = store.devices.filter((d) => d.audience === params.audience).length;

  return {
    device: toSafeDevice(record),
    totalForUser,
    totalForAudience,
  };
}

export async function unregisterPushDevice(params: {
  userId: string;
  audience: PushAudience;
  deviceId?: string;
  recordId?: string;
  endpoint?: string;
  allowAnyAdminDevice?: boolean;
}): Promise<{ removedCount: number }> {
  const store = ensureStore();
  const cleanUserId = String(params.userId).trim();
  const before = store.devices.length;

  store.devices = store.devices.filter((d) => {
    if (d.audience !== params.audience) return true;
    const ownerMatches = d.userId === cleanUserId || (params.audience === 'admin' && params.allowAnyAdminDevice);
    if (!ownerMatches) return true;
    if (params.recordId && d.id === params.recordId) return false;
    if (params.deviceId && d.deviceId === params.deviceId) return false;
    if (params.endpoint && d.subscription.endpoint === params.endpoint) return false;
    return true;
  });

  const removedCount = before - store.devices.length;
  if (removedCount > 0) {
    await saveStore(store);
  }
  return { removedCount };
}

export async function resubscribePushEndpoint(params: {
  oldEndpoint?: string;
  newSubscription: WebPushSubscriptionPayload;
}): Promise<{ updated: boolean; updatedCount: number }> {
  const store = ensureStore();
  const now = new Date().toISOString();
  const oldEp = typeof params.oldEndpoint === 'string' ? params.oldEndpoint.trim() : '';

  let updatedCount = 0;
  store.devices = store.devices.map((d) => {
    const matchesOld = Boolean(oldEp && d.subscription.endpoint === oldEp);
    const matchesNew = d.subscription.endpoint === params.newSubscription.endpoint;
    if (matchesOld || matchesNew) {
      updatedCount += 1;
      return {
        ...d,
        subscription: params.newSubscription,
        lastSeenAt: now,
      };
    }
    return d;
  });

  if (updatedCount === 0) {
    return { updated: false, updatedCount: 0 };
  }

  await saveStore(store);
  return { updated: true, updatedCount };
}

export function getUserPushPreferences(
  audience: PushAudience,
  userId: string
): AdminPushPreferences | ClientPushPreferences {
  const store = ensureStore();
  const key = buildPrefKey(audience, userId);
  const existing = store.preferences[key];
  if (audience === 'admin') {
    return { ...DEFAULT_ADMIN_PUSH_PREFERENCES, ...(existing as Partial<AdminPushPreferences> | undefined) };
  }
  return { ...DEFAULT_CLIENT_PUSH_PREFERENCES, ...(existing as Partial<ClientPushPreferences> | undefined) };
}

export async function updateUserPushPreferences(
  audience: PushAudience,
  userId: string,
  partial: Record<string, unknown>
): Promise<AdminPushPreferences | ClientPushPreferences> {
  const store = ensureStore();
  const key = buildPrefKey(audience, userId);

  if (audience === 'admin') {
    const current = { ...DEFAULT_ADMIN_PUSH_PREFERENCES, ...(store.preferences[key] as Partial<AdminPushPreferences> | undefined) };
    const allowed: (keyof AdminPushPreferences)[] = [
      'new_registration',
      'payment_received',
      'payment_failed',
      'client_request',
      'message',
      'new_order',
      'staff_attendance',
      'system_error',
    ];
    for (const k of allowed) {
      if (typeof partial[k] === 'boolean') {
        current[k] = partial[k] as boolean;
      }
    }
    store.preferences[key] = current;
    await saveStore(store);
    return current;
  } else {
    const current = { ...DEFAULT_CLIENT_PUSH_PREFERENCES, ...(store.preferences[key] as Partial<ClientPushPreferences> | undefined) };
    const allowed: (keyof ClientPushPreferences)[] = [
      'order_updates',
      'invoices',
      'credit_notes',
      'payments',
      'messages',
    ];
    for (const k of allowed) {
      if (typeof partial[k] === 'boolean') {
        current[k] = partial[k] as boolean;
      }
    }
    store.preferences[key] = current;
    await saveStore(store);
    return current;
  }
}

export function getPushStatusForUser(params: { userId: string; audience: PushAudience; currentDeviceId?: string }) {
  const store = ensureStore();
  const cleanUserId = String(params.userId).trim();

  const userDevices = store.devices
    .filter((d) => d.audience === params.audience && d.userId === cleanUserId)
    .map(toSafeDevice);

  // For admins, also return all registered admin devices across admin accounts so multi-admin setup is visible
  const allAdminDevices =
    params.audience === 'admin'
      ? store.devices.filter((d) => d.audience === 'admin').map(toSafeDevice)
      : undefined;

  const isCurrentDeviceRegistered = Boolean(
    params.currentDeviceId &&
      userDevices.some((d) => d.deviceId === params.currentDeviceId)
  );

  const recentDeliveries = store.deliveryLog
    .filter((entry) => {
      if (entry.audience !== params.audience) return false;
      if (params.audience === 'client') {
        return Array.isArray(entry.targetUserIds) && entry.targetUserIds.includes(cleanUserId);
      }
      return true;
    })
    .slice(0, 15);

  return {
    vapidPublicKey: store.vapid.publicKey,
    audience: params.audience,
    userId: cleanUserId,
    isCurrentDeviceRegistered,
    devices: userDevices,
    allAdminDevices,
    preferences: getUserPushPreferences(params.audience, cleanUserId),
    recentDeliveries,
  };
}

export interface DispatchPushParams {
  audience: PushAudience;
  eventType: PushEventType;
  title: string;
  body: string;
  url: string;
  tag?: string;
  targetUserIds?: string[]; // Required for 'client'; optional for 'admin' (omit to target all opted-in admins)
  targetEmails?: string[]; // Optional fallback match for client accounts
  data?: Record<string, string | number | boolean>;
  bypassPreferences?: boolean; // Only true for explicit manual TEST PUSH NOTIFICATION
}

export interface DispatchPushResult {
  ok: boolean;
  totalTargeted: number;
  sent: number;
  failed: number;
  pruned: number;
  errors: string[];
  deliveryId: string;
}

export async function dispatchRealWebPush(params: DispatchPushParams): Promise<DispatchPushResult> {
  const store = await ensurePushStoreSynced();
  const now = new Date().toISOString();

  // Strict audience isolation
  let candidates = store.devices.filter((d) => d.audience === params.audience);

  if (params.audience === 'client') {
    const idSet = new Set((params.targetUserIds || []).map((id) => String(id).trim()).filter(Boolean));
    const emailSet = new Set((params.targetEmails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean));
    if (idSet.size === 0 && emailSet.size === 0) {
      // Never broadcast a client notification to all clients!
      return {
        ok: false,
        totalTargeted: 0,
        sent: 0,
        failed: 0,
        pruned: 0,
        errors: ['No target client user specified.'],
        deliveryId: 'dlv_' + Date.now(),
      };
    }
    candidates = candidates.filter(
      (d) =>
        idSet.has(d.userId) ||
        (d.userEmail ? emailSet.has(d.userEmail.trim().toLowerCase()) : false)
    );
  } else if (params.targetUserIds && params.targetUserIds.length > 0) {
    const idSet = new Set(params.targetUserIds.map((id) => String(id).trim()).filter(Boolean));
    candidates = candidates.filter((d) => idSet.has(d.userId));
  }

  // Filter by per-user event preference (unless explicit test push)
  if (!params.bypassPreferences && params.eventType !== 'test') {
    candidates = candidates.filter((device) => {
      const prefs = getUserPushPreferences(params.audience, device.userId) as unknown as Record<string, boolean>;
      return prefs[params.eventType] !== false;
    });
  }

  // Omit `tag` so iOS Notification Centre & Android stack every alert cleanly instead of collapsing/replacing prior notifications
  const payloadJson = JSON.stringify({
    title: params.title,
    body: params.body,
    url: params.url || '/',
    eventType: params.eventType,
    audience: params.audience,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    timestamp: Date.now(),
    data: params.data || {},
  });

  let sent = 0;
  let failed = 0;
  const expiredDeviceIds = new Set<string>();
  const errors: string[] = [];

  await Promise.all(
    candidates.map(async (device) => {
      try {
        await webpush.sendNotification(device.subscription, payloadJson, {
          TTL: 60 * 60 * 24, // 24 hours delivery window for offline/asleep phones
          urgency: 'high', // Required for Apple APNs & Android Doze to wake closed/locked devices immediately
        });
        sent += 1;
        device.lastSeenAt = now;
      } catch (err: any) {
        failed += 1;
        const statusCode = Number(err?.statusCode || 0);
        const msg = err?.body || err?.message || `HTTP ${statusCode || 'error'}`;
        // 404 Not Found or 410 Gone means subscription expired / user revoked / browser reset -> auto-prune
        if (statusCode === 404 || statusCode === 410) {
          expiredDeviceIds.add(device.id);
          errors.push(`Removed expired device "${device.deviceLabel}" (HTTP ${statusCode})`);
        } else {
          errors.push(`Device "${device.deviceLabel}": ${String(msg).slice(0, 140)}`);
        }
      }
    })
  );

  const pruned = expiredDeviceIds.size;
  if (pruned > 0) {
    store.devices = store.devices.filter((d) => !expiredDeviceIds.has(d.id));
  }

  const deliveryId = 'dlv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const logEntry: PushDeliveryRecord = {
    id: deliveryId,
    timestamp: now,
    audience: params.audience,
    eventType: params.eventType,
    title: params.title,
    body: params.body,
    url: params.url || '/',
    targetUserIds: params.targetUserIds,
    totalTargeted: candidates.length,
    sent,
    failed,
    pruned,
    errors: errors.length > 0 ? errors.slice(0, 5) : undefined,
  };

  store.deliveryLog.unshift(logEntry);
  if (store.deliveryLog.length > 100) {
    store.deliveryLog = store.deliveryLog.slice(0, 100);
  }

  await saveStore(store);

  return {
    ok: sent > 0,
    totalTargeted: candidates.length,
    sent,
    failed,
    pruned,
    errors,
    deliveryId,
  };
}
