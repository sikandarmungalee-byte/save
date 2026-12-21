import React, { useEffect, useMemo, useState } from 'react';
import {
  Tag,
  X,
  Search,
  Percent,
  RotateCcw,
  Save,
  CheckCircle2,
  Store,
  Building2,
  Package,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import type { Customer, Product, ProductSizeOption, User } from '../types/erp';
import {
  findLinkedCustomerForMerchant,
  findLinkedMerchantsForCustomer,
  getMergedSpecialPricing,
  sanitizeDiscountPercent,
  sanitizeSpecialRates,
} from '../utils/merchantPricing';

interface SpecialRatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  customer?: Customer | null;
  merchant?: User | null;
  onSaved?: (payload: {
    specialRates: Record<string, number>;
    specialDiscountPercent: number;
  }) => void;
}

interface EditableRateRow {
  rateKey: string;
  product: Product;
  size?: ProductSizeOption;
  label: string;
  sublabel: string;
  standardPrice: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const SpecialRatesModal: React.FC<SpecialRatesModalProps> = ({
  isOpen,
  onClose,
  customer,
  merchant,
  onSaved,
}) => {
  const { products, customers, users, company, updateCustomer, updateUser } = useERP();

  const resolvedCustomer = useMemo(() => {
    if (customer) {
      return customers.find((c) => c.id === customer.id) || customer;
    }
    return findLinkedCustomerForMerchant(merchant, customers);
  }, [customer, merchant, customers]);

  const resolvedMerchants = useMemo(() => {
    if (merchant) {
      const liveM = users.find((u) => u.id === merchant.id) || merchant;
      if (resolvedCustomer) {
        const linked = findLinkedMerchantsForCustomer(resolvedCustomer, users);
        const byId = new Map<string, User>();
        byId.set(liveM.id, liveM);
        linked.forEach((m) => byId.set(m.id, m));
        return Array.from(byId.values());
      }
      return [liveM];
    }
    return findLinkedMerchantsForCustomer(resolvedCustomer, users);
  }, [merchant, resolvedCustomer, users]);

  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [discountInput, setDiscountInput] = useState<string>('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [onlyOverrides, setOnlyOverrides] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const primaryUser = merchant
      ? users.find((u) => u.id === merchant.id) || merchant
      : resolvedMerchants[0] || null;
    const merged = getMergedSpecialPricing(primaryUser, resolvedCustomer);

    const nextInputs: Record<string, string> = {};
    Object.entries(merged.specialRates).forEach(([k, v]) => {
      nextInputs[k] = String(v);
    });
    setRateInputs(nextInputs);
    setDiscountInput(merged.specialDiscountPercent > 0 ? String(merged.specialDiscountPercent) : '');
    setSearch('');
    setCategoryFilter('ALL');
    setOnlyOverrides(false);
    setSavedNotice(null);
  }, [isOpen, customer?.id, merchant?.id]);

  const currency = company?.currency || 'R';

  const allRows = useMemo<EditableRateRow[]>(() => {
    const rows: EditableRateRow[] = [];
    (products || [])
      .filter((p) => Boolean(p && p.name && p.name.trim()))
      .forEach((prod) => {
        if (prod.sizes && prod.sizes.length > 1) {
          prod.sizes.forEach((size) => {
            rows.push({
              rateKey: `${prod.id}___${size.id}`,
              product: prod,
              size,
              label: `${prod.name} — ${size.shortName || size.name}`,
              sublabel: [prod.sku, size.dimensions, size.packSpec].filter(Boolean).join(' · '),
              standardPrice: round2(Number(size.price) || Number(prod.unitPrice) || 0),
            });
          });
        } else {
          const singleSize = prod.sizes?.[0];
          rows.push({
            rateKey: prod.id,
            product: prod,
            size: singleSize,
            label: prod.name,
            sublabel: [prod.sku, prod.physicalSize || singleSize?.dimensions, prod.packSize || singleSize?.packSpec]
              .filter(Boolean)
              .join(' · '),
            standardPrice: round2(singleSize ? Number(singleSize.price) : Number(prod.unitPrice) || 0),
          });
        }
      });
    return rows;
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    allRows.forEach((r) => {
      if (r.product.category && r.product.category.trim()) {
        set.add(r.product.category.trim());
      }
    });
    return ['ALL', ...Array.from(set)];
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      const matchCat = categoryFilter === 'ALL' || (row.product.category || '').trim() === categoryFilter;
      const matchSearch =
        !q ||
        row.label.toLowerCase().includes(q) ||
        row.sublabel.toLowerCase().includes(q) ||
        (row.product.category || '').toLowerCase().includes(q);
      const rawVal = (rateInputs[row.rateKey] || '').trim();
      const matchOverride = !onlyOverrides || rawVal !== '';
      return matchCat && matchSearch && matchOverride;
    });
  }, [allRows, categoryFilter, search, onlyOverrides, rateInputs]);

  const parsedDiscount = sanitizeDiscountPercent(discountInput);
  const activeCustomCount = useMemo(
    () =>
      Object.values(rateInputs).filter((val) => {
        const t = String(val || '').trim();
        return t !== '' && Number.isFinite(Number(t)) && Number(t) >= 0;
      }).length,
    [rateInputs]
  );

  if (!isOpen) return null;

  const targetTitle =
    resolvedCustomer?.registeredName ||
    merchant?.merchantStoreName ||
    merchant?.name ||
    'Selected Customer';

  const handleRateChange = (rateKey: string, val: string) => {
    setRateInputs((prev) => {
      const next = { ...prev };
      if (val === '') {
        delete next[rateKey];
      } else {
        next[rateKey] = val;
      }
      return next;
    });
  };

  const handleResetAll = () => {
    setRateInputs({});
    setDiscountInput('');
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(null);
    try {
      const cleanedRates = sanitizeSpecialRates(rateInputs);
      const cleanedDiscount = sanitizeDiscountPercent(discountInput);

      if (resolvedCustomer) {
        await updateCustomer(resolvedCustomer.id, {
          specialRates: cleanedRates,
          specialDiscountPercent: cleanedDiscount,
        });
      }

      // Sync to all linked merchant portal user accounts so rates take effect immediately on login/ordering
      for (const m of resolvedMerchants) {
        await updateUser(m.id, {
          specialRates: cleanedRates,
          specialDiscountPercent: cleanedDiscount,
        });
      }

      onSaved?.({
        specialRates: cleanedRates,
        specialDiscountPercent: cleanedDiscount,
      });

      setSavedNotice('Special merchant rates saved and synced live.');
      setTimeout(() => {
        onClose();
      }, 600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-[#1A1411] border border-[#C98A5B]/40 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-[#EDE6DE]">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-[#2C211B] flex items-start justify-between gap-4 bg-[#221B17]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-[#C98A5B]/20 border border-[#C98A5B]/40 text-[#DE9E74] flex items-center justify-center">
                <Tag className="w-4 h-4" />
              </div>
              <h3 className="text-lg font-serif font-bold text-white">
                Special Merchant Rates — {targetTitle}
              </h3>
            </div>
            <p className="text-xs text-[#A69385]">
              Set custom unit prices or a blanket percentage discount that only this customer sees inside their Merchant Portal.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              {resolvedCustomer && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-neutral-300">
                  <Building2 className="w-3 h-3 text-[#DE9E74]" />
                  <span>Customer: {resolvedCustomer.registeredName}</span>
                </span>
              )}
              {resolvedMerchants.length > 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800 text-emerald-300">
                  <Store className="w-3 h-3" />
                  <span>
                    Auto-syncs to {resolvedMerchants.length} Merchant Portal{' '}
                    {resolvedMerchants.length === 1 ? 'account' : 'accounts'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/70 text-amber-300">
                  <Store className="w-3 h-3" />
                  <span>Saved on customer profile (will apply automatically once Merchant Portal access is enabled)</span>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8A776B] hover:text-white hover:bg-[#2C211B] transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Blanket Discount & Search Controls */}
        <div className="p-4 sm:px-6 border-b border-[#2C211B] bg-[#16110E] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Blanket Percentage Discount */}
            <div className="md:col-span-4 p-3 rounded-xl bg-[#221B17] border border-[#C98A5B]/30">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#DE9E74] flex items-center gap-1.5 mb-1.5">
                <Percent className="w-3.5 h-3.5" />
                <span>Blanket Portal Discount (%)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0"
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-[#120F0D] border border-[#3A2D25] focus:border-[#C98A5B] text-xs font-mono text-white outline-none"
                />
                <span className="text-[11px] text-[#A69385] leading-tight">
                  Applied to products without a fixed special rate below.
                </span>
              </div>
            </div>

            {/* Search & Filters */}
            <div className="md:col-span-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#8A776B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products by name, SKU, or size..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#120F0D] border border-[#2C211B] focus:border-[#C98A5B] text-xs text-white placeholder-[#7A685D] outline-none"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#120F0D] border border-[#2C211B] focus:border-[#C98A5B] text-xs text-white outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? 'All Collections' : cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOnlyOverrides((v) => !v)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  onlyOverrides
                    ? 'bg-[#C98A5B] text-[#120F0D] border-[#C98A5B]'
                    : 'bg-[#221B17] text-[#EDE6DE] border-[#3A2D25] hover:border-[#C98A5B]/50'
                }`}
              >
                Custom Only ({activeCustomCount})
              </button>
            </div>
          </div>
        </div>

        {/* Product Rates Table */}
        <div className="flex-1 overflow-y-auto p-4 sm:px-6">
          {filteredRows.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#A69385] space-y-2 border border-dashed border-[#2C211B] rounded-xl">
              <Package className="w-8 h-8 text-[#8A776B]/50 mx-auto" />
              <p className="text-white font-semibold">No matching products found.</p>
              <p>Try clearing your search or turning off the Custom Only filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#2C211B]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#221B17] text-[#A69385] uppercase text-[10px] tracking-wider border-b border-[#2C211B] sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3">Product &amp; Spec</th>
                    <th className="py-2.5 px-3 text-right">Standard Rate</th>
                    <th className="py-2.5 px-3 text-right">Special Rate ({currency})</th>
                    <th className="py-2.5 px-3 text-right">Merchant Sees</th>
                    <th className="py-2.5 px-2 text-center">Clear</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C211B]">
                  {filteredRows.map((row) => {
                    const rawVal = rateInputs[row.rateKey] ?? '';
                    const hasCustom = rawVal.trim() !== '' && Number.isFinite(Number(rawVal)) && Number(rawVal) >= 0;
                    const effectivePrice = hasCustom
                      ? round2(Number(rawVal))
                      : parsedDiscount > 0 && row.standardPrice > 0
                        ? round2(row.standardPrice * (1 - parsedDiscount / 100))
                        : row.standardPrice;
                    const diff = round2(row.standardPrice - effectivePrice);
                    const pct =
                      row.standardPrice > 0 ? round2((diff / row.standardPrice) * 100) : 0;

                    return (
                      <tr
                        key={row.rateKey}
                        className={`transition-colors ${
                          hasCustom ? 'bg-[#C98A5B]/10' : 'hover:bg-[#221B17]/60'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white">{row.label}</div>
                          <div className="text-[10px] text-[#A69385] flex items-center gap-1.5 flex-wrap">
                            {row.product.category && (
                              <span className="text-[#DE9E74]">{row.product.category}</span>
                            )}
                            {row.sublabel && <span>· {row.sublabel}</span>}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-[#A69385] whitespace-nowrap">
                          {currency} {row.standardPrice.toFixed(2)}
                        </td>

                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[#8A776B] font-mono text-[11px]">{currency}</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={rawVal}
                              onChange={(e) => handleRateChange(row.rateKey, e.target.value)}
                              placeholder={
                                parsedDiscount > 0
                                  ? effectivePrice.toFixed(2)
                                  : row.standardPrice.toFixed(2)
                              }
                              aria-label={`Special rate for ${row.label}`}
                              className={`w-28 px-2.5 py-1.5 rounded-lg text-right font-mono text-xs outline-none border transition-colors ${
                                hasCustom
                                  ? 'bg-[#120F0D] border-[#C98A5B] text-[#DE9E74] font-bold'
                                  : 'bg-[#120F0D] border-[#2C211B] text-white focus:border-[#C98A5B]'
                              }`}
                            />
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="font-mono font-bold text-white">
                            {currency} {effectivePrice.toFixed(2)}
                          </div>
                          {hasCustom ? (
                            <div
                              className={`text-[10px] font-mono ${
                                diff >= 0 ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {diff > 0
                                ? `Save ${currency}${diff.toFixed(2)} (${pct.toFixed(1)}%)`
                                : diff < 0
                                  ? `Custom +${currency}${Math.abs(diff).toFixed(2)}`
                                  : 'Custom fixed'}
                            </div>
                          ) : parsedDiscount > 0 ? (
                            <div className="text-[10px] font-mono text-emerald-400">
                              -{parsedDiscount}% blanket
                            </div>
                          ) : (
                            <div className="text-[10px] text-[#7A685D]">Standard</div>
                          )}
                        </td>

                        <td className="py-2.5 px-2 text-center">
                          {hasCustom && (
                            <button
                              type="button"
                              onClick={() => handleRateChange(row.rateKey, '')}
                              className="p-1 rounded hover:bg-[#2C211B] text-[#A69385] hover:text-white cursor-pointer"
                              title="Reset to standard price"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:px-6 border-t border-[#2C211B] bg-[#221B17] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap text-xs">
            <button
              type="button"
              onClick={handleResetAll}
              disabled={saving || (activeCustomCount === 0 && parsedDiscount === 0)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1411] hover:bg-red-950/60 border border-[#3A2D25] hover:border-red-800/70 text-[#A69385] hover:text-red-300 text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All to Standard</span>
            </button>

            <span className="text-[11px] text-[#A69385] font-mono">
              {activeCustomCount} custom {activeCustomCount === 1 ? 'rate' : 'rates'}
              {parsedDiscount > 0 ? ` · ${parsedDiscount}% blanket discount` : ''}
            </span>

            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savedNotice}</span>
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#1A1411] hover:bg-[#2C211B] border border-[#3A2D25] text-xs font-semibold text-[#EDE6DE] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#B87A4D] text-[#120F0D] font-bold text-xs shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Rates...' : 'Save Special Rates'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
