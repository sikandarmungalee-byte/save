import type { Customer, User } from '../types/erp';

export const DEFAULT_PAYMENT_TERMS_DAYS = 30;
export const NO_DUE_DATE_VALUE = 'None';

/**
 * Adds a whole number of calendar days to a YYYY-MM-DD date string using UTC
 * so timezone/DST transitions never shift the due date off by one day.
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const safeDays = Math.max(0, Math.round(Number(days) || 0));
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  const baseUtcMs = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : (() => {
        const now = new Date();
        return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      })();
  const target = new Date(baseUtcMs + safeDays * 86400000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns true if an invoice dueDate represents "no due date / None".
 */
export function isNoDueDate(dueDate?: string | null): boolean {
  if (dueDate === null || dueDate === undefined) return true;
  const normalized = String(dueDate).trim().toLowerCase();
  return normalized === '' || normalized === 'none' || normalized === 'n/a';
}

/**
 * Returns a clean display string for an invoice dueDate ("None" or YYYY-MM-DD).
 */
export function formatDueDateDisplay(dueDate?: string | null): string {
  return isNoDueDate(dueDate) ? NO_DUE_DATE_VALUE : String(dueDate).trim();
}

/**
 * Resolves the effective payment terms (in days) for a merchant/customer account.
 * Returns `null` when explicitly set to "None" (0 or null).
 * Returns `DEFAULT_PAYMENT_TERMS_DAYS` (30) only when neither record specifies a setting.
 */
export function resolveAccountPaymentTermsDays(
  linkedMerchant?: Partial<User> | null,
  linkedCustomer?: Partial<Customer> | null
): number | null {
  if (linkedMerchant && linkedMerchant.paymentTermsDays !== undefined) {
    if (linkedMerchant.paymentTermsDays === null) return null;
    const parsed = Number(linkedMerchant.paymentTermsDays);
    if (Number.isFinite(parsed)) {
      return parsed <= 0 ? null : Math.round(parsed);
    }
  }

  if (linkedCustomer && linkedCustomer.paymentTermsDays !== undefined) {
    if (linkedCustomer.paymentTermsDays === null) return null;
    const parsed = Number(linkedCustomer.paymentTermsDays);
    if (Number.isFinite(parsed)) {
      return parsed <= 0 ? null : Math.round(parsed);
    }
  }

  return DEFAULT_PAYMENT_TERMS_DAYS;
}

/**
 * Computes the invoice dueDate string from issueDate and termsDays.
 * When termsDays is null or <= 0, returns "None".
 */
export function computeDueDateFromTerms(issueDate: string, termsDays: number | null): string {
  if (termsDays === null || !Number.isFinite(termsDays) || termsDays <= 0) {
    return NO_DUE_DATE_VALUE;
  }
  return addDaysToIsoDate(issueDate, termsDays);
}

/**
 * Short display label for tables/badges (e.g. "None", "3 Days", "30 Days").
 */
export function formatPaymentTermsLabel(termsDays?: number | null): string {
  if (termsDays === null) return NO_DUE_DATE_VALUE;
  if (termsDays === undefined) return `${DEFAULT_PAYMENT_TERMS_DAYS} Days (Default)`;
  const parsed = Number(termsDays);
  if (!Number.isFinite(parsed) || parsed <= 0) return NO_DUE_DATE_VALUE;
  const rounded = Math.round(parsed);
  return `${rounded} ${rounded === 1 ? 'Day' : 'Days'}`;
}
