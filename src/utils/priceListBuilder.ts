import {
  CompanySettings,
  Customer,
  MerchantPortalSettings,
  Product,
  ProductSizeOption,
  User,
} from '../types/erp';
import { SHOWCASE_CONTACT } from '../components/showcase/showcaseData';
import { escapeHtml } from './merchantGuideBuilder';
import {
  countActiveSpecialRates,
  findLinkedCustomerForMerchant,
  resolveMerchantProductRate,
} from './merchantPricing';

export type PriceListMode = 'standard' | 'retail' | 'combined' | 'special';

export interface PriceListLineRow {
  rowKey: string;
  productId: string;
  sizeId?: string;
  sku: string;
  originalSku?: string;
  category: string;
  productName: string;
  packSpec: string;
  dimensions: string;
  moq: number;
  vatApplicable: boolean;
  standardPrice: number;
  retailPrice?: number;
  hasExplicitRetailPrice: boolean;
  effectivePrice: number;
  isSpecialRate: boolean;
  rateSource: 'size_rate' | 'product_rate' | 'discount_percent' | 'retail' | 'standard';
  savingsPerUnit: number;
  discountPercentApplied: number;
}

export interface PriceListCategoryGroup {
  category: string;
  rows: PriceListLineRow[];
}

export interface PriceListBuildOptions {
  mode: PriceListMode;
  products: Product[];
  company?: CompanySettings | null;
  merchantSettings?: MerchantPortalSettings | null;
  selectedMerchantUser?: User | null;
  selectedCustomer?: Customer | null;
  allCustomers?: Customer[];
  selectedCategories?: string[]; // empty/undefined = all
  searchQuery?: string;
  onlySpecialItems?: boolean;
  showStandardPriceColumn?: boolean;
  showMoqColumn?: boolean;
  showVatColumn?: boolean;
  effectiveDateLabel?: string;
  customFooterNote?: string;
  notes?: string[];
  viewerRole?: User['role'];
  includeRetailForAdmin?: boolean;
}

/**
 * Merchant accounts are strictly restricted to either their Special Contract
 * Price List (when custom rates or an account discount exist) or the Standard
 * Wholesale Price List. Normal Retail pricing is never exposed to merchants.
 */
export function resolveMerchantAllowedPriceListMode(
  user?: User | null,
  customer?: Customer | null
): 'standard' | 'special' {
  const stats = countActiveSpecialRates(user, customer);
  return stats.hasAnySpecialPricing ? 'special' : 'standard';
}

export interface PriceListRecipientDetails {
  businessName: string;
  registeredName?: string;
  accountCode?: string;
  branch?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  registrationNumber?: string;
  paymentTerms?: string;
}

export interface BuiltPriceList {
  mode: PriceListMode;
  title: string;
  subtitle: string;
  companyName: string;
  currencySymbol: string;
  effectiveDateLabel: string;
  recipientName: string;
  recipientBranch: string;
  recipientDetails: PriceListRecipientDetails | null;
  specialSummary: {
    customRateCount: number;
    discountPercent: number;
    hasAnySpecialPricing: boolean;
  };
  groups: PriceListCategoryGroup[];
  allRows: PriceListLineRow[];
  specialItemCount: number;
  retailPricedCount: number;
  notes: string[];
  supportWhatsApp: string;
  supportEmail: string;
}

function getEffectiveProductSizes(prod: Product): ProductSizeOption[] {
  if (Array.isArray(prod.sizes) && prod.sizes.length > 0) {
    return prod.sizes;
  }
  return [
    {
      id: '',
      name: prod.name,
      shortName: prod.packSize || 'Standard Pack',
      dimensions: prod.physicalSize || 'Standard',
      packSpec: prod.packSize || 'Commercial Pack',
      price: Number(prod.unitPrice) || 0,
      retailPrice: prod.retailPrice,
      isDefault: true,
    },
  ];
}

function formatSouthAfricanToday(): string {
  try {
    return new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'Africa/Johannesburg',
    }).format(new Date());
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function collectTransferableNotes(notes?: string[], customFooterNote?: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const pushClean = (raw?: string) => {
    const cleaned = (raw || '').trim();
    if (!cleaned) return;
    if (seen.has(cleaned)) return;
    seen.add(cleaned);
    result.push(cleaned);
  };
  (notes || []).forEach((n) => pushClean(n));
  pushClean(customFooterNote);
  return result;
}

export function buildLivePriceList(options: PriceListBuildOptions): BuiltPriceList {
  const companyName =
    options.company?.tradingName ||
    options.company?.companyName ||
    'Savouré Artisanal Bakery & Food Services';
  const currencySymbol = options.company?.currency || 'R';
  const supportWhatsApp = SHOWCASE_CONTACT.whatsappDisplay || options.company?.phone || '061 364 5712';
  const supportEmail = options.company?.email || SHOWCASE_CONTACT.email || 'orders@savoure.co.za';

  const linkedCustomer =
    options.selectedCustomer ||
    findLinkedCustomerForMerchant(options.selectedMerchantUser, options.allCustomers || []);

  // Hard security/business guard: merchant accounts can NEVER receive Retail pricing
  const isMerchantViewer = options.viewerRole === 'merchant';
  const isMerchantAudience =
    isMerchantViewer || Boolean(options.selectedMerchantUser);
  const hideRetailPrices =
    isMerchantViewer ||
    (Boolean(options.selectedMerchantUser) && !options.includeRetailForAdmin);
  const resolvedMode: PriceListMode =
    isMerchantAudience && (options.mode === 'retail' || options.mode === 'combined')
      ? resolveMerchantAllowedPriceListMode(options.selectedMerchantUser, linkedCustomer)
      : options.mode;

  const specialSummary =
    resolvedMode === 'special'
      ? countActiveSpecialRates(options.selectedMerchantUser, linkedCustomer)
      : { customRateCount: 0, discountPercent: 0, hasAnySpecialPricing: false };

  const matchedBranch = (() => {
    const branches = linkedCustomer?.branches || [];
    if (branches.length === 0) return null;
    const merchantBranchName = (options.selectedMerchantUser?.branch || '').trim().toLowerCase();
    if (merchantBranchName) {
      const exact = branches.find(
        (b) => (b.branchName || '').trim().toLowerCase() === merchantBranchName
      );
      if (exact) return exact;
    }
    return branches[0];
  })();

  const recipientName =
    resolvedMode === 'special'
      ? options.selectedMerchantUser?.merchantStoreName ||
        linkedCustomer?.tradingName ||
        linkedCustomer?.registeredName ||
        options.selectedMerchantUser?.name ||
        'Selected Commercial Partner'
      : resolvedMode === 'retail'
        ? 'Sub MOQ Customers'
        : resolvedMode === 'combined'
          ? 'Wholesale & Sub MOQ Price Schedule'
          : 'All Commercial Wholesale Partners';

  const recipientBranch =
    resolvedMode === 'special'
      ? options.selectedMerchantUser?.branch || matchedBranch?.branchName || ''
      : '';

  const recipientDetails: PriceListRecipientDetails | null =
    resolvedMode === 'special'
      ? (() => {
          const clean = (v?: string | null) => (v || '').trim();
          const businessName = clean(recipientName);
          const legalRaw = clean(matchedBranch?.companyName || linkedCustomer?.registeredName);
          const registeredName =
            legalRaw && legalRaw.toLowerCase() !== businessName.toLowerCase() ? legalRaw : '';
          const accountCode = clean(linkedCustomer?.accountCode);
          const branch = clean(recipientBranch);
          const contactPerson = clean(
            options.selectedMerchantUser?.name ||
              matchedBranch?.contactPerson ||
              linkedCustomer?.primaryContact
          );
          const phone = clean(
            options.selectedMerchantUser?.merchantPhone ||
              options.selectedMerchantUser?.phone ||
              matchedBranch?.phone ||
              linkedCustomer?.primaryPhone
          );
          const email = clean(
            options.selectedMerchantUser?.email ||
              matchedBranch?.email ||
              linkedCustomer?.primaryEmail
          );
          const address = clean(
            options.selectedMerchantUser?.deliveryAddress ||
              options.selectedMerchantUser?.merchantAddress ||
              matchedBranch?.deliveryAddress ||
              matchedBranch?.billingAddress
          );
          const registrationNumber = clean(
            matchedBranch?.registrationNumber || linkedCustomer?.registrationNumber
          );
          const paymentTerms =
            linkedCustomer?.paymentTermsDays && linkedCustomer.paymentTermsDays > 0
              ? `${linkedCustomer.paymentTermsDays} Days`
              : '';

          return {
            businessName,
            ...(registeredName ? { registeredName } : {}),
            ...(accountCode ? { accountCode } : {}),
            ...(branch ? { branch } : {}),
            ...(contactPerson ? { contactPerson } : {}),
            ...(phone ? { phone } : {}),
            ...(email ? { email } : {}),
            ...(address ? { address } : {}),
            ...(registrationNumber ? { registrationNumber } : {}),
            ...(paymentTerms ? { paymentTerms } : {}),
          };
        })()
      : null;

  const categoryFilterSet =
    options.selectedCategories && options.selectedCategories.length > 0
      ? new Set(options.selectedCategories.map((c) => c.toLowerCase()))
      : null;
  const q = (options.searchQuery || '').trim().toLowerCase();

  const rows: PriceListLineRow[] = [];

  (options.products || []).forEach((prod) => {
    const category = (prod.category || 'Artisanal Bakery').trim() || 'Artisanal Bakery';
    if (categoryFilterSet && !categoryFilterSet.has(category.toLowerCase())) {
      return;
    }

    const sizes = getEffectiveProductSizes(prod);
    sizes.forEach((sz, idx) => {
      const hasRealSize = Boolean(sz.id);
      const wholesalePrice = Math.round((Number(hasRealSize ? sz.price : prod.unitPrice) || 0) * 100) / 100;

      const rawRetail = hideRetailPrices
        ? undefined
        : hasRealSize
          ? sz.retailPrice !== undefined && sz.retailPrice !== null && Number(sz.retailPrice) > 0
            ? Number(sz.retailPrice)
            : prod.retailPrice !== undefined && prod.retailPrice !== null && Number(prod.retailPrice) > 0
              ? Number(prod.retailPrice)
              : undefined
          : prod.retailPrice !== undefined && prod.retailPrice !== null && Number(prod.retailPrice) > 0
            ? Number(prod.retailPrice)
            : undefined;

      const explicitRetailPrice = rawRetail !== undefined ? Math.round(rawRetail * 100) / 100 : undefined;
      const hasExplicitRetailPrice = explicitRetailPrice !== undefined;

      const resolved =
        resolvedMode === 'special'
          ? resolveMerchantProductRate({
              product: prod,
              size: hasRealSize ? sz : null,
              user: options.selectedMerchantUser,
              customer: linkedCustomer,
            })
          : resolvedMode === 'retail'
            ? {
                standardPrice: wholesalePrice,
                effectivePrice: explicitRetailPrice !== undefined ? explicitRetailPrice : wholesalePrice,
                isSpecialRate: false,
                source: (hasExplicitRetailPrice ? 'retail' : 'standard') as 'retail' | 'standard',
                savingsPerUnit: 0,
                discountPercentApplied: 0,
              }
            : {
                standardPrice: wholesalePrice,
                effectivePrice: wholesalePrice,
                isSpecialRate: false,
                source: 'standard' as const,
                savingsPerUnit: 0,
                discountPercentApplied: 0,
              };

      if (resolvedMode === 'special' && options.onlySpecialItems && !resolved.isSpecialRate) {
        return;
      }

      const packSpec = hasRealSize
        ? [sz.shortName || sz.name, sz.packSpec && sz.packSpec !== sz.shortName ? sz.packSpec : '']
            .filter(Boolean)
            .join(' · ')
        : prod.packSize || 'Commercial Pack';
      const dimensions = hasRealSize ? sz.dimensions || prod.physicalSize || 'Standard' : prod.physicalSize || 'Standard';

      if (q) {
        const hay = `${prod.sku} ${prod.name} ${category} ${packSpec} ${dimensions}`.toLowerCase();
        if (!hay.includes(q)) return;
      }

      rows.push({
        rowKey: hasRealSize ? `${prod.id}___${sz.id}` : `${prod.id}___std_${idx}`,
        productId: prod.id,
        sizeId: hasRealSize ? sz.id : undefined,
        sku: sz.badge || prod.sku || 'SKU',
        originalSku: sz.badge || prod.sku || 'SKU',
        category,
        productName: prod.name,
        packSpec,
        dimensions,
        moq: Number(prod.moq) || Number(options.merchantSettings?.globalMinLineQty) || 0,
        vatApplicable: Boolean(prod.vatApplicable),
        standardPrice: resolved.standardPrice,
        retailPrice: explicitRetailPrice,
        hasExplicitRetailPrice,
        effectivePrice: resolved.effectivePrice,
        isSpecialRate: resolved.isSpecialRate,
        rateSource: resolved.source,
        savingsPerUnit: resolved.savingsPerUnit,
        discountPercentApplied: resolved.discountPercentApplied,
      });
    });
  });

  // Sort rows within each category from lowest price to highest price (never mutates stored product data)
  const compareRowsByPriceAsc = (a: PriceListLineRow, b: PriceListLineRow): number => {
    const primaryDiff = a.effectivePrice - b.effectivePrice;
    if (Math.abs(primaryDiff) > 0.0001) return primaryDiff;

    const stdDiff = a.standardPrice - b.standardPrice;
    if (Math.abs(stdDiff) > 0.0001) return stdDiff;

    const aRetail = a.hasExplicitRetailPrice && a.retailPrice !== undefined ? a.retailPrice : Number.POSITIVE_INFINITY;
    const bRetail = b.hasExplicitRetailPrice && b.retailPrice !== undefined ? b.retailPrice : Number.POSITIVE_INFINITY;
    if (aRetail !== bRetail) return aRetail - bRetail;

    const nameDiff = a.productName.localeCompare(b.productName);
    if (nameDiff !== 0) return nameDiff;

    return a.packSpec.localeCompare(b.packSpec);
  };

  // Group by category alphabetically, ordering items lowest-to-highest price within each category
  const groupMap = new Map<string, PriceListLineRow[]>();
  rows.forEach((r) => {
    const arr = groupMap.get(r.category) || [];
    arr.push(r);
    groupMap.set(r.category, arr);
  });

  // Group by category alphabetically, sort items lowest-to-highest price within each category,
  // and assign sequential display SKUs (SKU 01, SKU 02, ...) without modifying any stored product data.
  let skuCounter = 1;
  const groups: PriceListCategoryGroup[] = Array.from(groupMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([category, catRows]) => ({
      category,
      rows: [...catRows].sort(compareRowsByPriceAsc).map((row) => {
        const displaySku = `SKU ${String(skuCounter).padStart(2, '0')}`;
        skuCounter += 1;
        return {
          ...row,
          sku: displaySku,
        };
      }),
    }));

  const sortedAllRows = groups.flatMap((g) => g.rows);

  const effectiveDateLabel = options.effectiveDateLabel?.trim() || formatSouthAfricanToday();
  const specialItemCount = sortedAllRows.filter((r) => r.isSpecialRate).length;
  const retailPricedCount = sortedAllRows.filter((r) => r.hasExplicitRetailPrice).length;
  const notes = collectTransferableNotes(options.notes, options.customFooterNote);

  const title =
    resolvedMode === 'special'
      ? `Special Contract Price List — ${recipientName}`
      : resolvedMode === 'retail'
        ? 'Sub MOQ Price List'
        : resolvedMode === 'combined'
          ? 'Official Wholesale & Sub MOQ Price List'
          : 'Official Wholesale Price List';

  const subtitle =
    resolvedMode === 'special'
      ? specialSummary.discountPercent > 0
        ? `Negotiated commercial contract rates (${specialSummary.customRateCount} item overrides · ${specialSummary.discountPercent}% account discount).`
        : `Negotiated commercial contract rates (${specialItemCount} special-rate item${specialItemCount === 1 ? '' : 's'} active).`
      : resolvedMode === 'retail'
        ? 'Official Sub MOQ pricing synced live from Savouré ERP Catalogue.'
        : resolvedMode === 'combined'
          ? 'Side-by-side wholesale and Sub MOQ pricing synced live from Savouré ERP Catalogue.'
          : 'Live master commercial wholesale pricing synced directly from Savouré ERP Catalogue.';

  return {
    mode: resolvedMode,
    title,
    subtitle,
    companyName,
    currencySymbol,
    effectiveDateLabel,
    recipientName,
    recipientBranch,
    recipientDetails,
    specialSummary,
    groups,
    allRows: sortedAllRows,
    specialItemCount,
    retailPricedCount,
    notes,
    supportWhatsApp,
    supportEmail,
  };
}

export function buildPriceListCsv(options: PriceListBuildOptions): string {
  const list = buildLivePriceList(options);
  const isSpecial = list.mode === 'special';
  const isRetail = list.mode === 'retail';
  const isCombined = list.mode === 'combined';
  const showStd = Boolean(options.showStandardPriceColumn ?? true);
  const showMoq = Boolean(options.showMoqColumn ?? !isRetail);
  const showVat = Boolean(options.showVatColumn ?? true);

  const csvCell = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const headers: string[] = ['Category', 'SKU', 'Product Name', 'Pack / Size Spec', 'Dimensions'];
  if (showMoq) headers.push('MOQ (Packs)');
  if (showVat) headers.push('VAT Status');
  if (isSpecial && showStd) {
    headers.push(`Standard Price (${list.currencySymbol})`);
    headers.push(`Special Contract Price (${list.currencySymbol})`);
    headers.push(`Savings (${list.currencySymbol})`);
    headers.push('Discount %');
  } else if (isSpecial) {
    headers.push(`Contract Price (${list.currencySymbol})`);
    headers.push('Rate Type');
  } else if (isCombined) {
    headers.push(`Wholesale Price (${list.currencySymbol})`);
    headers.push(`Sub MOQ Price (${list.currencySymbol})`);
  } else if (isRetail) {
    headers.push(`Sub MOQ Price (${list.currencySymbol})`);
  } else {
    headers.push(`Wholesale Price (${list.currencySymbol})`);
  }

  const lines: string[] = [
    [csvCell(list.companyName), csvCell(list.title), csvCell(`Effective: ${list.effectiveDateLabel}`)].join(','),
  ];

  if (isSpecial && list.recipientDetails) {
    const d = list.recipientDetails;
    lines.push('');
    lines.push([csvCell('SPECIAL CUSTOMER DETAILS')].join(','));
    lines.push([csvCell('Customer / Trading Name'), csvCell(d.businessName)].join(','));
    if (d.registeredName) lines.push([csvCell('Registered / Legal Name'), csvCell(d.registeredName)].join(','));
    if (d.accountCode) lines.push([csvCell('Account Code'), csvCell(d.accountCode)].join(','));
    if (d.branch) lines.push([csvCell('Branch'), csvCell(d.branch)].join(','));
    if (d.contactPerson) lines.push([csvCell('Contact Person'), csvCell(d.contactPerson)].join(','));
    if (d.phone) lines.push([csvCell('Phone'), csvCell(d.phone)].join(','));
    if (d.email) lines.push([csvCell('Email'), csvCell(d.email)].join(','));
    if (d.address) lines.push([csvCell('Delivery Address'), csvCell(d.address)].join(','));
    if (d.registrationNumber) lines.push([csvCell('Company Reg No'), csvCell(d.registrationNumber)].join(','));
    if (d.paymentTerms) lines.push([csvCell('Payment Terms'), csvCell(d.paymentTerms)].join(','));
    lines.push([csvCell('Special Contract Items'), csvCell(list.specialItemCount)].join(','));
    if (list.specialSummary.discountPercent > 0) {
      lines.push([csvCell('Account Discount'), csvCell(`${list.specialSummary.discountPercent}%`)].join(','));
    }
  }

  lines.push('');
  lines.push(headers.map(csvCell).join(','));

  list.allRows.forEach((row) => {
    const cols: (string | number)[] = [
      row.category,
      row.sku,
      row.productName,
      row.packSpec,
      row.dimensions,
    ];
    if (showMoq) cols.push(row.moq > 0 ? row.moq : 'Standard');
    if (showVat) cols.push(row.vatApplicable ? '15% VAT' : 'VAT 0');
    if (isSpecial && showStd) {
      cols.push(row.standardPrice.toFixed(2));
      cols.push(row.effectivePrice.toFixed(2));
      cols.push(row.savingsPerUnit.toFixed(2));
      cols.push(row.discountPercentApplied > 0 ? `${row.discountPercentApplied.toFixed(1)}%` : '0%');
    } else if (isSpecial) {
      cols.push(row.effectivePrice.toFixed(2));
      cols.push(row.isSpecialRate ? 'Special Contract Rate' : 'Standard Wholesale');
    } else if (isCombined) {
      cols.push(row.standardPrice.toFixed(2));
      cols.push(
        row.hasExplicitRetailPrice && row.retailPrice !== undefined
          ? row.retailPrice.toFixed(2)
          : 'Not set'
      );
    } else if (isRetail) {
      cols.push(row.effectivePrice.toFixed(2));
    } else {
      cols.push(row.standardPrice.toFixed(2));
    }
    lines.push(cols.map(csvCell).join(','));
  });

  if (list.notes.length > 0) {
    lines.push('');
    lines.push([csvCell('NOTES & IMPORTANT INFORMATION')].join(','));
    list.notes.forEach((note, idx) => {
      lines.push([csvCell(`Note ${idx + 1}`), csvCell(note)].join(','));
    });
  }

  return lines.join('\r\n');
}

export function buildPriceListWhatsAppText(options: PriceListBuildOptions): string {
  const list = buildLivePriceList(options);
  const lines: string[] = [
    `*${list.companyName}*`,
    `*${list.title}*`,
    `Effective: ${list.effectiveDateLabel}`,
  ];

  if (list.mode === 'special' && list.recipientDetails) {
    const d = list.recipientDetails;
    lines.push('');
    lines.push('*SPECIAL CUSTOMER DETAILS*');
    lines.push(`Account: *${d.businessName}*${d.branch ? ` (${d.branch})` : ''}`);
    if (d.registeredName) lines.push(`Legal Name: ${d.registeredName}`);
    if (d.accountCode) lines.push(`Account Code: ${d.accountCode}`);
    if (d.contactPerson) lines.push(`Contact: ${d.contactPerson}`);
    if (d.phone) lines.push(`Phone: ${d.phone}`);
    if (d.email) lines.push(`Email: ${d.email}`);
    if (d.address) lines.push(`Address: ${d.address}`);
    if (d.registrationNumber) lines.push(`Reg No: ${d.registrationNumber}`);
    if (d.paymentTerms) lines.push(`Payment Terms: ${d.paymentTerms}`);
    lines.push(
      `Special Contract Items: ${list.specialItemCount}${
        list.specialSummary.discountPercent > 0
          ? ` · Account Discount: ${list.specialSummary.discountPercent}%`
          : ''
      }`
    );
  }
  lines.push('');

  list.groups.forEach((group) => {
    lines.push(`*${group.category.toUpperCase()}*`);
    group.rows.forEach((row) => {
      if (list.mode === 'combined') {
        const wholesaleStr = `${list.currencySymbol} ${row.standardPrice.toFixed(2)}`;
        const retailStr =
          row.hasExplicitRetailPrice && row.retailPrice !== undefined
            ? `${list.currencySymbol} ${row.retailPrice.toFixed(2)}`
            : 'Not set';
        lines.push(`• ${row.productName} (${row.packSpec}) — *Wholesale:* ${wholesaleStr} | *Sub MOQ:* ${retailStr}`);
      } else {
        const priceStr = `${list.currencySymbol} ${row.effectivePrice.toFixed(2)}`;
        const specialTag =
          list.mode === 'special' && row.isSpecialRate
            ? options.showStandardPriceColumn && row.savingsPerUnit > 0
              ? ` _(Special Rate · Std ${list.currencySymbol}${row.standardPrice.toFixed(2)})_`
              : ' _(Special Rate)_'
            : '';
        lines.push(`• ${row.productName} (${row.packSpec}) — *${priceStr}*${specialTag}`);
      }
    });
    lines.push('');
  });

  if (list.notes.length > 0) {
    lines.push('*NOTES & TERMS*');
    list.notes.forEach((note) => {
      lines.push(`• ${note}`);
    });
    lines.push('');
  }
  lines.push(`Orders & Dispatch: WhatsApp ${list.supportWhatsApp} · ${list.supportEmail}`);
  return lines.join('\n');
}

function formatNoteHtml(note: string): string {
  return escapeHtml(note).replace(/\r?\n/g, '<br />');
}

export function buildPriceListHtml(
  options: PriceListBuildOptions,
  mode: 'print' | 'standalone' | 'word'
): string {
  const list = buildLivePriceList(options);
  const isWord = mode === 'word';
  const isStandalone = mode === 'standalone';
  const isSpecial = list.mode === 'special';
  const isRetail = list.mode === 'retail';
  const isCombined = list.mode === 'combined';
  const showStd = Boolean(options.showStandardPriceColumn ?? true);
  const showMoq = Boolean(options.showMoqColumn ?? !isRetail);
  const showVat = Boolean(options.showVatColumn ?? true);

  const priceColumnLabel = isSpecial
    ? 'Contract Price'
    : isRetail
      ? 'Sub MOQ Price'
      : 'Wholesale Price';

  const divisionLabel = isRetail
    ? 'SUB MOQ DIVISION'
    : isCombined
      ? 'WHOLESALE & SUB MOQ DIVISION'
      : 'COMMERCIAL WHOLESALE DIVISION';
  const footerDivisionLabel = isRetail
    ? 'Sub MOQ Price List'
    : isCombined
      ? 'Wholesale & Sub MOQ Price List'
      : 'Commercial Wholesale Price List';

  const tablesHtml = list.groups
    .map((group) => {
      const rowsHtml = group.rows
        .map(
          (row) => `
          <tr class="${row.isSpecialRate ? 'row-special' : ''}">
            <td class="mono">${escapeHtml(row.sku)}</td>
            <td>
              <strong>${escapeHtml(row.productName)}</strong>
              ${row.isSpecialRate ? `<span class="special-flag">SPECIAL RATE</span>` : ''}
            </td>
            <td>${escapeHtml(row.packSpec)}${row.dimensions && row.dimensions !== 'Standard' ? `<div class="dim-sub">${escapeHtml(row.dimensions)}</div>` : ''}</td>
            ${showMoq ? `<td class="num">${row.moq > 0 ? escapeHtml(row.moq) : '—'}</td>` : ''}
            ${showVat ? `<td class="center">${row.vatApplicable ? '15% VAT' : 'VAT 0'}</td>` : ''}
            ${
              isSpecial && showStd
                ? `<td class="num muted">${escapeHtml(list.currencySymbol)} ${row.standardPrice.toFixed(2)}</td>
                   <td class="num price-strong">${escapeHtml(list.currencySymbol)} ${row.effectivePrice.toFixed(2)}</td>
                   <td class="num ${row.savingsPerUnit > 0 ? 'save-green' : 'muted'}">${row.savingsPerUnit > 0 ? `-${escapeHtml(list.currencySymbol)} ${row.savingsPerUnit.toFixed(2)}` : '—'}</td>`
                : isCombined
                  ? `<td class="num price-strong">${escapeHtml(list.currencySymbol)} ${row.standardPrice.toFixed(2)}</td>
                     <td class="num ${row.hasExplicitRetailPrice && row.retailPrice !== undefined ? 'price-retail' : 'muted'}">${
                       row.hasExplicitRetailPrice && row.retailPrice !== undefined
                         ? `${escapeHtml(list.currencySymbol)} ${row.retailPrice.toFixed(2)}`
                         : '—'
                     }</td>`
                  : `<td class="num price-strong">${escapeHtml(list.currencySymbol)} ${row.effectivePrice.toFixed(2)}</td>`
            }
          </tr>`
        )
        .join('');

      return `
      <section class="cat-section">
        <h2 class="cat-heading">${escapeHtml(group.category)} <span class="cat-count">(${group.rows.length} items)</span></h2>
        <table class="price-table">
          <thead>
            <tr>
              <th style="width: 11%;">SKU</th>
              <th style="width: 31%;">Product</th>
              <th style="width: 20%;">Pack / Spec</th>
              ${showMoq ? '<th class="num" style="width: 8%;">MOQ</th>' : ''}
              ${showVat ? '<th class="center" style="width: 10%;">VAT</th>' : ''}
              ${
                isSpecial && showStd
                  ? `<th class="num" style="width: 10%;">Standard</th>
                     <th class="num" style="width: 11%;">Contract Rate</th>
                     <th class="num" style="width: 9%;">Saving</th>`
                  : isCombined
                    ? `<th class="num" style="width: 12%;">Wholesale</th>
                       <th class="num" style="width: 12%;">Sub MOQ</th>`
                    : `<th class="num" style="width: 15%;">${escapeHtml(priceColumnLabel)}</th>`
              }
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </section>`;
    })
    .join('');

  const notesBlockHtml =
    list.notes.length > 0
      ? `
    <div class="footer-note">
      <div class="footer-note-title">${
        isRetail
          ? 'Sub MOQ Price List Notes &amp; Terms'
          : isCombined
            ? 'Wholesale &amp; Sub MOQ Notes &amp; Terms'
            : 'Notes &amp; Important Terms'
      }</div>
      ${
        list.notes.length === 1
          ? `<div class="footer-note-body">${formatNoteHtml(list.notes[0])}</div>`
          : `<ul class="footer-note-list">${list.notes
              .map((note) => `<li>${formatNoteHtml(note)}</li>`)
              .join('')}</ul>`
      }
    </div>`
      : `
    <div class="footer-note">
      <div class="footer-note-title">${
        isRetail
          ? 'Sub MOQ Pricing Information'
          : isCombined
            ? 'Wholesale &amp; Sub MOQ Pricing Information'
            : 'Wholesale Terms &amp; Live Pricing Note'
      }</div>
      <div class="footer-note-body">
        ${
          isRetail
            ? 'All prices are quoted in South African Rand (ZAR) for Sub MOQ purchases and synced live with Savouré ERP.'
            : isCombined
              ? 'All Wholesale and Sub MOQ prices are quoted in South African Rand (ZAR) and synced live with Savouré ERP. Internal schedule showing both tiers side-by-side.'
              : 'All prices are quoted in South African Rand (ZAR) and synced live with Savouré ERP. Orders can be placed 24/7 via your Savouré Merchant Portal with automatic contract pricing applied.'
        }
      </div>
    </div>`;

  const htmlOpenTag = isWord
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">`
    : `<html lang="en">`;

  const standaloneBar = isStandalone
    ? `
    <div class="no-print top-bar">
      <div><strong>${escapeHtml(list.companyName)}</strong> · ${escapeHtml(list.title)}</div>
      <button type="button" onclick="window.print()" class="print-btn">Print / Save PDF</button>
    </div>`
    : '';

  return `<!DOCTYPE html>
${htmlOpenTag}
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(list.title)} — ${escapeHtml(list.companyName)}</title>
  <style>
    @page { size: A4; margin: 13mm 12mm 15mm 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #23140C;
      background: #FBF8F4;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .top-bar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: #1E0F07;
      color: #FBF7F1;
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #CC8468;
    }
    .print-btn {
      background: #CC8468;
      color: #1E0F07;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 32px 34px 40px;
      border-left: 1px solid #E8DDD3;
      border-right: 1px solid #E8DDD3;
    }
    .hero {
      background: #1E0F07;
      color: #FFFFFF;
      border-radius: 14px;
      padding: 24px 28px;
      border-bottom: 4px solid #CC8468;
      margin-bottom: 18px;
    }
    .eyebrow {
      font-size: 10px;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #E0A282;
      font-weight: 700;
    }
    .hero h1 {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 24px;
      margin: 6px 0 6px;
      color: #FFFFFF;
    }
    .hero p {
      margin: 0;
      font-size: 12px;
      color: #DFCFC3;
    }
    .hero-meta {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid rgba(255,255,255,0.14);
      font-size: 11px;
      color: #F0D9C8;
    }
    .partner-box {
      background: #FBF7F1;
      border: 1px solid #E2D1C2;
      border-left: 4px solid #CC8468;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 18px;
      font-size: 11.5px;
      break-inside: avoid;
    }
    .partner-title {
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #8D5037;
      margin-bottom: 8px;
    }
    .partner-name {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 15px;
      font-weight: 700;
      color: #1E0F07;
      margin: 0 0 8px;
    }
    .partner-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .partner-table td {
      padding: 3px 10px 3px 0;
      vertical-align: top;
      color: #3D2418;
    }
    .partner-label {
      font-weight: 700;
      color: #7A5440;
      width: 16%;
      white-space: nowrap;
    }
    .partner-summary {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid #E8D9CA;
      font-size: 11px;
      color: #4A2E20;
    }
    .cat-section {
      margin-top: 20px;
      break-inside: auto;
    }
    .cat-heading {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 15px;
      color: #1E0F07;
      margin: 0 0 8px;
      padding-bottom: 5px;
      border-bottom: 2px solid #1E0F07;
      break-after: avoid;
    }
    .cat-count {
      font-family: -apple-system, sans-serif;
      font-size: 11px;
      font-weight: 600;
      color: #8D5037;
    }
    .price-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .price-table th {
      background: #F7EFE6;
      color: #6B3B27;
      text-align: left;
      padding: 7px 8px;
      border: 1px solid #E4D7CB;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .price-table td {
      padding: 7px 8px;
      border: 1px solid #EBE0D6;
      vertical-align: middle;
    }
    .price-table tr { break-inside: avoid; }
    .row-special td { background: #FFFBF4; }
    .mono { font-family: monospace; color: #66483B; font-size: 10.5px; }
    .num { text-align: right; font-family: monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; white-space: nowrap; }
    .muted { color: #7E665A; }
    .price-strong { font-weight: 800; color: #1E0F07; font-size: 11.5px; }
    .price-retail { font-weight: 800; color: #8D5037; font-size: 11.5px; }
    .save-green { color: #166534; font-weight: 700; }
    .dim-sub { font-size: 9.5px; color: #7A6256; }
    .special-flag {
      display: inline-block;
      margin-left: 6px;
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.08em;
      background: #1E0F07;
      color: #E0A282;
      padding: 2px 5px;
      border-radius: 4px;
      vertical-align: middle;
    }
    .footer-note {
      margin-top: 22px;
      padding: 14px 18px;
      border-radius: 10px;
      background: #FBF7F1;
      border: 1px solid #E4D7CB;
      font-size: 11px;
      color: #472D20;
      break-inside: avoid;
    }
    .footer-note-title {
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 10px;
      color: #8D5037;
      margin-bottom: 6px;
    }
    .footer-note-body {
      line-height: 1.55;
    }
    .footer-note-list {
      margin: 0;
      padding-left: 18px;
      line-height: 1.55;
    }
    .footer-note-list li {
      margin-bottom: 4px;
    }
    .footer-note-list li:last-child {
      margin-bottom: 0;
    }
    .doc-footer {
      margin-top: 20px;
      padding-top: 12px;
      border-top: 2px solid #1E0F07;
      font-size: 10.5px;
      color: #66483B;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      body { background: #FFFFFF; }
      .sheet { max-width: 100%; padding: 0; border: none; }
      .no-print { display: none !important; }
      .hero, .price-table th, .row-special td, .special-flag, .partner-box, .footer-note {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  ${standaloneBar}
  <div class="sheet">
    <header class="hero">
      <div class="eyebrow">${escapeHtml(list.companyName)} · ${escapeHtml(divisionLabel)}</div>
      <h1>${escapeHtml(list.title)}</h1>
      <p>${escapeHtml(list.subtitle)}</p>
      <div class="hero-meta">
        <strong>Effective Date:</strong> ${escapeHtml(list.effectiveDateLabel)} &nbsp;·&nbsp;
        <strong>Total SKUs Listed:</strong> ${escapeHtml(list.allRows.length)} &nbsp;·&nbsp;
        <strong>100% SANHA Halal Certified</strong>
      </div>
    </header>

    ${
      isSpecial && list.recipientDetails
        ? (() => {
            const d = list.recipientDetails;
            const pairs: Array<[string, string]> = [];
            if (d.registeredName) pairs.push(['Legal Name', d.registeredName]);
            if (d.accountCode) pairs.push(['Account Code', d.accountCode]);
            if (d.branch) pairs.push(['Branch', d.branch]);
            if (d.contactPerson) pairs.push(['Contact Person', d.contactPerson]);
            if (d.phone) pairs.push(['Phone', d.phone]);
            if (d.email) pairs.push(['Email', d.email]);
            if (d.registrationNumber) pairs.push(['Reg No', d.registrationNumber]);
            if (d.paymentTerms) pairs.push(['Payment Terms', d.paymentTerms]);
            if (d.address) pairs.push(['Delivery Address', d.address]);

            const rowsHtml: string[] = [];
            for (let i = 0; i < pairs.length; i += 2) {
              const left = pairs[i];
              const right = pairs[i + 1];
              rowsHtml.push(`
                <tr>
                  <td class="partner-label">${escapeHtml(left[0])}:</td>
                  <td style="width: 34%;">${escapeHtml(left[1])}</td>
                  ${
                    right
                      ? `<td class="partner-label">${escapeHtml(right[0])}:</td><td style="width: 34%;">${escapeHtml(right[1])}</td>`
                      : '<td class="partner-label"></td><td style="width: 34%;"></td>'
                  }
                </tr>`);
            }

            return `<div class="partner-box">
              <div class="partner-title">Special Customer Details</div>
              <div class="partner-name">${escapeHtml(d.businessName)}${d.branch ? ` <span style="font-family: -apple-system, sans-serif; font-size: 11px; font-weight: 600; color: #8D5037;">· ${escapeHtml(d.branch)}</span>` : ''}</div>
              ${rowsHtml.length > 0 ? `<table class="partner-table"><tbody>${rowsHtml.join('')}</tbody></table>` : ''}
              <div class="partner-summary">
                <strong>Special Contract Items:</strong> ${escapeHtml(list.specialItemCount)}
                ${list.specialSummary.discountPercent > 0 ? `&nbsp;·&nbsp; <strong>Account Discount:</strong> ${escapeHtml(list.specialSummary.discountPercent)}%` : ''}
              </div>
            </div>`;
          })()
        : ''
    }

    ${tablesHtml}

    ${notesBlockHtml}

    <footer class="doc-footer">
      <div><strong>${escapeHtml(list.companyName)}</strong> · ${escapeHtml(footerDivisionLabel)}</div>
      <div>WhatsApp Dispatch: ${escapeHtml(list.supportWhatsApp)} · ${escapeHtml(list.supportEmail)}</div>
    </footer>
  </div>
</body>
</html>`;
}
