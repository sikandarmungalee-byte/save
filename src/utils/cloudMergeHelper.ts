import { ERPDatabase } from '../types/erp';

/**
 * Pure 3-way collection merge & payload size guard for high-concurrency
 * multi-user Firestore transactions on erp/main.
 *
 * When multiple merchants, staff, workers, and admins save simultaneously,
 * Firestore runs the transaction against the freshest server document and
 * threeWayMergeCollection() ensures:
 *  - Records added by other simultaneous users are ALWAYS preserved.
 *  - Updates made by other simultaneous users to unrelated records are NEVER overwritten.
 *  - Intentional edits and deletions made by the current user are applied cleanly.
 */

export const MERGEABLE_ID_COLLECTIONS: ReadonlyArray<keyof ERPDatabase> = [
  'users',
  'customers',
  'products',
  'invoices',
  'deliveryNotes',
  'quotations',
  'payments',
  'merchantPaymentSubmissions',
  'creditNotes',
  'enquiries',
  'merchantOrders',
  'merchantReports',
  'showcaseProducts',
  'posTransactions',
  'posSessions',
  'productionLines',
  'productionBatches',
  'leads',
  'communications',
  'staff',
  'payrollPayouts',
  'attendanceRecords',
  'stockPurchases',
  'stockItemStatuses',
  'stockMovements',
  'journalEntries',
  'loginLogs',
  'liveNews',
];

export type CollectionBaselineMap = Record<string, Map<string, string>>;

export function stableSerializeItem(item: unknown): string {
  try {
    return JSON.stringify(item);
  } catch {
    return '';
  }
}

export function buildServerBaselineSnapshot(
  source: Partial<ERPDatabase>
): CollectionBaselineMap {
  const baseline: CollectionBaselineMap = {};
  for (const key of MERGEABLE_ID_COLLECTIONS) {
    const arr = source[key];
    if (!Array.isArray(arr)) continue;
    const map = new Map<string, string>();
    for (const item of arr as any[]) {
      if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
        map.set(item.id, stableSerializeItem(item));
      }
    }
    baseline[key as string] = map;
  }
  return baseline;
}

export function updateBaselineForKeys(
  baseline: CollectionBaselineMap,
  merged: Record<string, any>,
  keys: string[]
): void {
  for (const key of keys) {
    const arr = merged[key];
    if (!Array.isArray(arr)) continue;
    const map = new Map<string, string>();
    for (const item of arr as any[]) {
      if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
        map.set(item.id, stableSerializeItem(item));
      }
    }
    baseline[key] = map;
  }
}

export function threeWayMergeCollection<T extends { id?: string }>(
  localItems: T[],
  serverItems: T[],
  baselineMap?: Map<string, string>
): T[] {
  const safeLocal = Array.isArray(localItems) ? localItems : [];
  const safeServer = Array.isArray(serverItems) ? serverItems : [];
  const baseline = baselineMap || new Map<string, string>();

  const localMap = new Map<string, { item: T; json: string }>();
  for (const item of safeLocal) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      localMap.set(item.id, { item, json: stableSerializeItem(item) });
    }
  }

  const serverMap = new Map<string, T>();
  for (const item of safeServer) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      serverMap.set(item.id, item);
    }
  }

  const result: T[] = [];
  const placedIds = new Set<string>();

  // 1. Place brand-new items created locally that are not on the server yet
  //    (keeps prepended newest-first ordering intact for orders, invoices, logs, etc.)
  for (const item of safeLocal) {
    const id = item && typeof item === 'object' && typeof item.id === 'string' ? item.id : '';
    if (!id) continue;
    if (!serverMap.has(id) && !baseline.has(id)) {
      result.push(item);
      placedIds.add(id);
    }
  }

  // 2. Walk current server items and reconcile against baseline + local changes
  for (const serverItem of safeServer) {
    const id =
      serverItem && typeof serverItem === 'object' && typeof serverItem.id === 'string'
        ? serverItem.id
        : '';
    if (!id) {
      result.push(serverItem);
      continue;
    }
    if (placedIds.has(id)) continue;

    const localEntry = localMap.get(id);
    const inBaseline = baseline.has(id);

    if (!localEntry) {
      if (!inBaseline) {
        // Added concurrently by another user -> MUST PRESERVE
        result.push(serverItem);
        placedIds.add(id);
      }
      // Else: was in our baseline and removed from localItems -> intentional delete by this user
      continue;
    }

    if (inBaseline) {
      const baselineJson = baseline.get(id);
      if (localEntry.json !== baselineJson) {
        // Modified locally by this user -> apply local update
        result.push(localEntry.item);
      } else {
        // Untouched locally -> keep latest server version (preserves other users' edits)
        result.push(serverItem);
      }
    } else {
      // Exists on both server and local without prior baseline -> prefer local
      result.push(localEntry.item);
    }
    placedIds.add(id);
  }

  // 3. Re-add any locally modified item that was deleted elsewhere before our write
  for (const item of safeLocal) {
    const id = item && typeof item === 'object' && typeof item.id === 'string' ? item.id : '';
    if (!id || placedIds.has(id)) continue;
    const baselineJson = baseline.get(id);
    const localJson = localMap.get(id)?.json;
    if (baselineJson && localJson && localJson !== baselineJson) {
      result.push(item);
      placedIds.add(id);
    }
  }

  return result;
}

const MAX_LOGIN_LOGS_CLOUD = 150;
const MAX_LIVE_NEWS_CLOUD = 60;
const SOFT_DOC_BYTE_LIMIT = 860_000; // 860 KB soft ceiling (Firestore hard limit is 1,048,576 bytes)

export function estimateUtf8Bytes(obj: unknown): number {
  try {
    const str = JSON.stringify(obj);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  } catch {
    return 0;
  }
}

export function enforceCloudPayloadBudget(
  fullDoc: Record<string, any>
): { payload: Record<string, any>; estimatedBytes: number; trimmed: boolean } {
  let trimmed = false;
  const payload: Record<string, any> = { ...fullDoc };

  if (Array.isArray(payload.loginLogs) && payload.loginLogs.length > MAX_LOGIN_LOGS_CLOUD) {
    payload.loginLogs = payload.loginLogs.slice(0, MAX_LOGIN_LOGS_CLOUD);
    trimmed = true;
  }
  if (Array.isArray(payload.liveNews) && payload.liveNews.length > MAX_LIVE_NEWS_CLOUD) {
    payload.liveNews = payload.liveNews.slice(0, MAX_LIVE_NEWS_CLOUD);
    trimmed = true;
  }

  let bytes = estimateUtf8Bytes(payload);
  if (bytes > SOFT_DOC_BYTE_LIMIT) {
    if (Array.isArray(payload.loginLogs) && payload.loginLogs.length > 40) {
      payload.loginLogs = payload.loginLogs.slice(0, 40);
      trimmed = true;
    }
    if (Array.isArray(payload.liveNews) && payload.liveNews.length > 20) {
      payload.liveNews = payload.liveNews.slice(0, 20);
      trimmed = true;
    }
    bytes = estimateUtf8Bytes(payload);
  }

  return { payload, estimatedBytes: bytes, trimmed };
}
