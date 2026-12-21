import type { Customer, Product, ProductSizeOption, User } from '../types/erp';

export interface ResolvedMerchantPrice {
  standardPrice: number;
  effectivePrice: number;
  isSpecialRate: boolean;
  source: 'size_rate' | 'product_rate' | 'discount_percent' | 'standard';
  savingsPerUnit: number;
  discountPercentApplied: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export function sanitizeSpecialRates(
  raw?: Record<string, number | string> | null
): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned: Record<string, number> = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (value === '' || value === null || value === undefined) return;
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0) {
      cleaned[key] = round2(num);
    }
  });
  return cleaned;
}

export function sanitizeDiscountPercent(raw?: number | string | null): number {
  if (raw === '' || raw === null || raw === undefined) return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100, round2(num));
}

export function findLinkedCustomerForMerchant(
  user?: User | null,
  customers?: Customer[] | null
): Customer | null {
  if (!user || !Array.isArray(customers) || customers.length === 0) return null;
  if (user.customerId) {
    const byId = customers.find((c) => c.id === user.customerId);
    if (byId) return byId;
  }
  const namesToMatch = [user.customerName, user.merchantStoreName]
    .map((s) => (s || '').trim().toLowerCase())
    .filter(Boolean);
  if (namesToMatch.length === 0) return null;

  return (
    customers.find((c) => {
      const reg = (c.registeredName || '').trim().toLowerCase();
      const trade = (c.tradingName || '').trim().toLowerCase();
      return namesToMatch.some((n) => (reg && reg === n) || (trade && trade === n));
    }) || null
  );
}

export function findLinkedMerchantsForCustomer(
  customer?: Customer | null,
  users?: User[] | null
): User[] {
  if (!customer || !Array.isArray(users) || users.length === 0) return [];
  const reg = (customer.registeredName || '').trim().toLowerCase();
  const trade = (customer.tradingName || '').trim().toLowerCase();

  return users.filter((u) => {
    if (u.role !== 'merchant') return false;
    if (u.customerId && u.customerId === customer.id) return true;
    const uCust = (u.customerName || '').trim().toLowerCase();
    const uStore = (u.merchantStoreName || '').trim().toLowerCase();
    return Boolean(
      (reg && (uCust === reg || uStore === reg)) ||
      (trade && (uCust === trade || uStore === trade))
    );
  });
}

export function getMergedSpecialPricing(
  user?: User | null,
  customer?: Customer | null
): {
  specialRates: Record<string, number>;
  specialDiscountPercent: number;
} {
  // Customer rates form the baseline; merchant-specific overrides layer on top
  const customerRates = sanitizeSpecialRates(customer?.specialRates);
  const userRates = sanitizeSpecialRates(user?.specialRates);
  const specialRates: Record<string, number> = {
    ...customerRates,
    ...userRates,
  };

  const userDisc = sanitizeDiscountPercent(user?.specialDiscountPercent);
  const custDisc = sanitizeDiscountPercent(customer?.specialDiscountPercent);
  const specialDiscountPercent = userDisc > 0 ? userDisc : custDisc;

  return { specialRates, specialDiscountPercent };
}

export function resolveMerchantProductRate(params: {
  product: Product;
  size?: ProductSizeOption | null;
  user?: User | null;
  customer?: Customer | null;
}): ResolvedMerchantPrice {
  const { product, size, user, customer } = params;
  const standardPrice = round2(size ? Number(size.price) : Number(product.unitPrice));
  const { specialRates, specialDiscountPercent } = getMergedSpecialPricing(user, customer);

  // 1. Exact product + size variant special rate
  if (size?.id) {
    const sizeKey = `${product.id}___${size.id}`;
    if (Object.prototype.hasOwnProperty.call(specialRates, sizeKey)) {
      const rate = round2(specialRates[sizeKey]);
      return {
        standardPrice,
        effectivePrice: rate,
        isSpecialRate: Math.abs(rate - standardPrice) > 0.001 || true,
        source: 'size_rate',
        savingsPerUnit: round2(standardPrice - rate),
        discountPercentApplied:
          standardPrice > 0 ? round2(((standardPrice - rate) / standardPrice) * 100) : 0,
      };
    }
  }

  // 2. Product-level special rate
  if (Object.prototype.hasOwnProperty.call(specialRates, product.id)) {
    const rate = round2(specialRates[product.id]);
    return {
      standardPrice,
      effectivePrice: rate,
      isSpecialRate: true,
      source: 'product_rate',
      savingsPerUnit: round2(standardPrice - rate),
      discountPercentApplied:
        standardPrice > 0 ? round2(((standardPrice - rate) / standardPrice) * 100) : 0,
    };
  }

  // 3. Blanket percentage discount
  if (specialDiscountPercent > 0 && standardPrice > 0) {
    const effectivePrice = round2(standardPrice * (1 - specialDiscountPercent / 100));
    return {
      standardPrice,
      effectivePrice,
      isSpecialRate: true,
      source: 'discount_percent',
      savingsPerUnit: round2(standardPrice - effectivePrice),
      discountPercentApplied: specialDiscountPercent,
    };
  }

  return {
    standardPrice,
    effectivePrice: standardPrice,
    isSpecialRate: false,
    source: 'standard',
    savingsPerUnit: 0,
    discountPercentApplied: 0,
  };
}

export function countActiveSpecialRates(
  user?: User | null,
  customer?: Customer | null
): {
  customRateCount: number;
  discountPercent: number;
  hasAnySpecialPricing: boolean;
} {
  const { specialRates, specialDiscountPercent } = getMergedSpecialPricing(user, customer);
  const customRateCount = Object.keys(specialRates).length;
  return {
    customRateCount,
    discountPercent: specialDiscountPercent,
    hasAnySpecialPricing: customRateCount > 0 || specialDiscountPercent > 0,
  };
}
