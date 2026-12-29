import React, { useMemo, useState, useEffect } from 'react';
import {
  Tag,
  Printer,
  FileSpreadsheet,
  FileText,
  Download,
  Copy,
  Check,
  Search,
  Store,
  SlidersHorizontal,
  CheckCircle2,
  Edit3,
  Sparkles,
  Save,
  RotateCcw,
  ShoppingBag,
  StickyNote,
  Plus,
  Trash2,
  Calendar,
  Layers,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { Customer, User } from '../types/erp';
import {
  PriceListBuildOptions,
  PriceListMode,
  buildLivePriceList,
  buildPriceListCsv,
  buildPriceListHtml,
  buildPriceListWhatsAppText,
} from '../utils/priceListBuilder';
import {
  countActiveSpecialRates,
  findLinkedCustomerForMerchant,
  sanitizeSpecialRates,
} from '../utils/merchantPricing';

type PriceListTab = 'standard' | 'retail' | 'combined' | 'special' | 'quick-edit';

interface PriceListGeneratorViewProps {
  initialTab?: PriceListTab;
}

interface SpecialAccountOption {
  key: string;
  label: string;
  branch: string;
  user?: User;
  customer?: Customer;
  specialCount: number;
  discountPercent: number;
}

export const PriceListGeneratorView: React.FC<PriceListGeneratorViewProps> = ({
  initialTab = 'standard',
}) => {
  const {
    currentUser,
    products,
    categories,
    users,
    customers,
    company,
    merchantSettings,
    updateProduct,
    updateUser,
    updateCustomer,
    updateCompany,
  } = useERP();

  const isMerchantViewer = currentUser?.role === 'merchant';
  const safeInitialTab: PriceListTab =
    isMerchantViewer &&
    (initialTab === 'retail' || initialTab === 'combined' || initialTab === 'quick-edit')
      ? 'standard'
      : initialTab;

  const [activeTab, setActiveTab] = useState<PriceListTab>(safeInitialTab);
  const [selectedAccountKey, setSelectedAccountKey] = useState<string>('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [onlySpecialItems, setOnlySpecialItems] = useState<boolean>(false);
  const [showStandardPriceColumn, setShowStandardPriceColumn] = useState<boolean>(true);
  const [showMoqColumn, setShowMoqColumn] = useState<boolean>(initialTab !== 'retail');
  const [showVatColumn, setShowVatColumn] = useState<boolean>(true);
  const [effectiveDateIso, setEffectiveDateIso] = useState<string>('');
  const [effectiveDateLabel, setEffectiveDateLabel] = useState<string>('');
  const [showOptionsDrawer, setShowOptionsDrawer] = useState<boolean>(false);

  const formatIsoToDisplayDate = (iso: string): string => {
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return iso;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    try {
      return new Intl.DateTimeFormat('en-ZA', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(year, month, day)));
    } catch {
      return iso;
    }
  };

  const handleEffectiveDatePickerChange = (iso: string) => {
    setEffectiveDateIso(iso);
    setEffectiveDateLabel(iso ? formatIsoToDisplayDate(iso) : '');
  };

  const handleResetEffectiveDate = () => {
    setEffectiveDateIso('');
    setEffectiveDateLabel('');
  };

  // Transferable Price List Notes (saved per price list type in Cloud Firestore via company.priceListNotes)
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [editingNoteIdx, setEditingNoteIdx] = useState<number | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [savingNotes, setSavingNotes] = useState<boolean>(false);

  const [banner, setBanner] = useState<string | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState<boolean>(false);

  // Quick Price Editor inline drafts
  const [basePriceDrafts, setBasePriceDrafts] = useState<Record<string, string>>({});
  const [retailPriceDrafts, setRetailPriceDrafts] = useState<Record<string, string>>({});
  const [specialRateDrafts, setSpecialRateDrafts] = useState<Record<string, string>>({});
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setShowMoqColumn(initialTab !== 'retail');
  }, [initialTab]);

  // Build unified list of Merchants & Customers (putting accounts with active special rates first!)
  const specialAccountOptions = useMemo<SpecialAccountOption[]>(() => {
    const map = new Map<string, SpecialAccountOption>();

    // Add merchant accounts first (prefer full account over staff duplicate)
    (users || [])
      .filter((u) => u.role === 'merchant')
      .forEach((u) => {
        const linkedCust = findLinkedCustomerForMerchant(u, customers);
        const label = (
          u.merchantStoreName ||
          linkedCust?.tradingName ||
          linkedCust?.registeredName ||
          u.name ||
          u.username ||
          'Merchant'
        ).trim();
        const key = `merchant_${label.toLowerCase()}`;
        const existing = map.get(key);
        const stats = countActiveSpecialRates(u, linkedCust);

        if (!existing || u.merchantAccessLevel !== 'staff') {
          map.set(key, {
            key,
            label,
            branch: u.branch || linkedCust?.branches?.[0]?.branchName || '',
            user: u,
            customer: linkedCust || undefined,
            specialCount: stats.customRateCount,
            discountPercent: stats.discountPercent,
          });
        }
      });

    // Also include customers that don't have a merchant login yet
    (customers || []).forEach((c) => {
      const label = (c.tradingName || c.registeredName || '').trim();
      if (!label) return;
      const merchantKey = `merchant_${label.toLowerCase()}`;
      if (map.has(merchantKey)) return;
      const stats = countActiveSpecialRates(null, c);
      map.set(`customer_${c.id}`, {
        key: `customer_${c.id}`,
        label,
        branch: c.branches?.[0]?.branchName || '',
        customer: c,
        specialCount: stats.customRateCount,
        discountPercent: stats.discountPercent,
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      const aHas = a.specialCount > 0 || a.discountPercent > 0 ? 1 : 0;
      const bHas = b.specialCount > 0 || b.discountPercent > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return a.label.localeCompare(b.label);
    });
  }, [users, customers]);

  // Default to the first merchant/customer with special rates when opening Special Rates mode
  useEffect(() => {
    if (!selectedAccountKey && specialAccountOptions.length > 0) {
      setSelectedAccountKey(specialAccountOptions[0].key);
    }
  }, [specialAccountOptions, selectedAccountKey]);

  const selectedAccount = useMemo(
    () => specialAccountOptions.find((a) => a.key === selectedAccountKey) || null,
    [specialAccountOptions, selectedAccountKey]
  );

  const allCategoryNames = useMemo(() => {
    const set = new Set<string>();
    (categories || []).forEach((c) => c && set.add(c.trim()));
    (products || []).forEach((p) => {
      if (p.category) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categories, products]);

  const effectiveMode: PriceListMode =
    activeTab === 'special'
      ? 'special'
      : activeTab === 'combined' && !isMerchantViewer
        ? 'combined'
        : activeTab === 'retail' && !isMerchantViewer
          ? 'retail'
          : 'standard';

  const savedNotesForMode = useMemo<string[]>(() => {
    const raw = company?.priceListNotes?.[effectiveMode];
    return Array.isArray(raw) ? raw.filter((n) => typeof n === 'string' && n.trim() !== '') : [];
  }, [company?.priceListNotes, effectiveMode]);

  // Combine saved notes + any text currently typed in the draft box so even unsaved notes transfer immediately
  const activeNotesForExport = useMemo<string[]>(() => {
    const list = [...savedNotesForMode];
    const trimmedDraft = noteDraft.trim();
    if (trimmedDraft && !list.includes(trimmedDraft)) {
      list.push(trimmedDraft);
    }
    return list;
  }, [savedNotesForMode, noteDraft]);

  const buildOptions = useMemo<PriceListBuildOptions>(
    () => ({
      mode: effectiveMode,
      products: products || [],
      company,
      merchantSettings,
      selectedMerchantUser: effectiveMode === 'special' ? selectedAccount?.user || null : null,
      selectedCustomer: effectiveMode === 'special' ? selectedAccount?.customer || null : null,
      allCustomers: customers || [],
      selectedCategories,
      searchQuery,
      onlySpecialItems: effectiveMode === 'special' ? onlySpecialItems : false,
      showStandardPriceColumn,
      showMoqColumn,
      showVatColumn,
      effectiveDateLabel,
      notes: activeNotesForExport,
      viewerRole: currentUser?.role,
    }),
    [
      effectiveMode,
      products,
      company,
      merchantSettings,
      selectedAccount,
      customers,
      selectedCategories,
      searchQuery,
      onlySpecialItems,
      showStandardPriceColumn,
      showMoqColumn,
      showVatColumn,
      effectiveDateLabel,
      activeNotesForExport,
      currentUser?.role,
    ]
  );

  const livePriceList = useMemo(() => buildLivePriceList(buildOptions), [buildOptions]);

  // Also build special-mode view for Quick Editor when an account is chosen
  const quickEditSpecialList = useMemo(
    () =>
      buildLivePriceList({
        mode: selectedAccount ? 'special' : 'standard',
        products: products || [],
        company,
        merchantSettings,
        selectedMerchantUser: selectedAccount?.user || null,
        selectedCustomer: selectedAccount?.customer || null,
        allCustomers: customers || [],
        selectedCategories,
        searchQuery,
        viewerRole: currentUser?.role,
        includeRetailForAdmin: !isMerchantViewer,
      }),
    [
      products,
      company,
      merchantSettings,
      selectedAccount,
      customers,
      selectedCategories,
      searchQuery,
      currentUser?.role,
      isMerchantViewer,
    ]
  );

  const notify = (text: string) => {
    setBanner(text);
    window.setTimeout(() => {
      setBanner((prev) => (prev === text ? null : prev));
    }, 4500);
  };

  const handleSelectTab = (nextTab: PriceListTab) => {
    setActiveTab(nextTab);
    setEditingNoteIdx(null);
    if (nextTab === 'retail') {
      setShowMoqColumn(false);
    } else if (nextTab === 'standard' || nextTab === 'combined' || nextTab === 'special') {
      setShowMoqColumn(true);
    }
  };

  const persistModeNotes = async (nextNotes: string[], message?: string) => {
    setSavingNotes(true);
    try {
      const existing = company?.priceListNotes || {};
      await updateCompany({
        priceListNotes: {
          ...existing,
          [effectiveMode]: nextNotes,
        },
      });
      if (message) notify(message);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddNote = async () => {
    const cleaned = noteDraft.trim();
    if (!cleaned) return;
    const nextNotes = [...savedNotesForMode, cleaned];
    setNoteDraft('');
    await persistModeNotes(
      nextNotes,
      'Note added & saved — it will automatically transfer to PDF, Excel, Word, HTML, and WhatsApp downloads.'
    );
  };

  const handleDeleteNote = async (index: number) => {
    const nextNotes = savedNotesForMode.filter((_, i) => i !== index);
    if (editingNoteIdx === index) {
      setEditingNoteIdx(null);
      setEditingNoteText('');
    }
    await persistModeNotes(nextNotes, 'Note removed from this price list.');
  };

  const handleSaveEditedNote = async (index: number) => {
    const cleaned = editingNoteText.trim();
    if (!cleaned) {
      await handleDeleteNote(index);
      return;
    }
    const nextNotes = savedNotesForMode.map((n, i) => (i === index ? cleaned : n));
    setEditingNoteIdx(null);
    setEditingNoteText('');
    await persistModeNotes(nextNotes, 'Note updated and synced to all downloadable formats.');
  };

  const handleCopyNotesToAllLists = async () => {
    const allCurrent = activeNotesForExport;
    if (allCurrent.length === 0) return;
    setSavingNotes(true);
    try {
      setNoteDraft('');
      await updateCompany({
        priceListNotes: {
          standard: [...allCurrent],
          retail: [...allCurrent],
          combined: [...allCurrent],
          special: [...allCurrent],
        },
      });
      notify('Applied these notes to Wholesale, Sub MOQ, Combined, and Special Rates price lists.');
    } finally {
      setSavingNotes(false);
    }
  };

  const makeSafeFileName = (ext: string) => {
    const slug =
      effectiveMode === 'special' && selectedAccount
        ? `Special-Rates-${selectedAccount.label.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`
        : effectiveMode === 'combined'
          ? 'Wholesale-and-Sub-MOQ-Price-List'
          : effectiveMode === 'retail'
            ? 'Sub-MOQ-Price-List'
            : 'Wholesale-Price-List';
    const dateSlug = new Date().toISOString().split('T')[0];
    return `Savoure-${slug}-${dateSlug}.${ext}`;
  };

  const handlePrintPdf = () => {
    try {
      const html = buildPriceListHtml(buildOptions, 'print');
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const frameDoc = iframe.contentWindow?.document;
      if (!frameDoc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        notify('Unable to open print frame. Use Download HTML or Download Word (.doc) instead.');
        return;
      }

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          notify('Print preview opened — select "Save as PDF" to export your live price list with all notes.');
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 2500);
        }
      }, 280);
    } catch {
      notify('Could not trigger print dialog. Please use Download Word (.doc) or Download Excel (.csv).');
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildPriceListCsv(buildOptions);
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = makeSafeFileName('csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`Downloaded ${makeSafeFileName('csv')} — includes all prices and notes for Excel & Google Sheets.`);
  };

  const handleDownloadWord = () => {
    const html = buildPriceListHtml(buildOptions, 'word');
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = makeSafeFileName('doc');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`Downloaded ${makeSafeFileName('doc')} — ready to send via email or WhatsApp.`);
  };

  const handleDownloadHtml = () => {
    const html = buildPriceListHtml(buildOptions, 'standalone');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = makeSafeFileName('html');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`Downloaded ${makeSafeFileName('html')} — opens cleanly on any phone with built-in Print/PDF.`);
  };

  const handleCopyWhatsApp = async () => {
    const txt = buildPriceListWhatsAppText(buildOptions);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedWhatsApp(true);
    notify('WhatsApp price list (with all notes) copied to clipboard — paste straight into any chat.');
    window.setTimeout(() => setCopiedWhatsApp(false), 3000);
  };

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  // Live Quick Wholesale Price Update handler (updates real ERP Product wholesale price)
  const handleSaveLiveBasePrice = async (prodId: string, sizeId: string | undefined, rowKey: string) => {
    const raw = basePriceDrafts[rowKey];
    if (raw === undefined || raw === '') return;
    const nextPrice = Math.round((Number(raw) || 0) * 100) / 100;
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;

    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;

    setSavingRowKey(rowKey);
    try {
      if (sizeId && Array.isArray(prod.sizes) && prod.sizes.length > 0) {
        const nextSizes = prod.sizes.map((s) => (s.id === sizeId ? { ...s, price: nextPrice } : s));
        const defaultSz = nextSizes.find((s) => s.isDefault) || nextSizes[0];
        await updateProduct(prod.id, {
          sizes: nextSizes,
          unitPrice: defaultSz ? defaultSz.price : prod.unitPrice,
        });
      } else {
        await updateProduct(prod.id, { unitPrice: nextPrice });
      }
      setBasePriceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[rowKey];
        return copy;
      });
      notify(`Updated ${prod.name} wholesale price to ${livePriceList.currencySymbol} ${nextPrice.toFixed(2)} — Wholesale Price List updated automatically.`);
    } finally {
      setSavingRowKey(null);
    }
  };

  // Live Quick Normal Retail Price Update handler (ONLY updates retailPrice — never touches wholesale unitPrice!)
  const handleSaveLiveRetailPrice = async (
    prodId: string,
    sizeId: string | undefined,
    rowKey: string,
    clearRetail = false
  ) => {
    const raw = retailPriceDrafts[rowKey];
    const nextRetail = clearRetail ? undefined : Math.round((Number(raw) || 0) * 100) / 100;
    if (!clearRetail && (raw === undefined || raw === '' || !Number.isFinite(nextRetail!) || nextRetail! <= 0)) {
      return;
    }

    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;

    setSavingRowKey(`ret_${rowKey}`);
    try {
      if (sizeId && Array.isArray(prod.sizes) && prod.sizes.length > 0) {
        const nextSizes = prod.sizes.map((s) => {
          if (s.id !== sizeId) return s;
          const updated = { ...s };
          if (clearRetail) delete updated.retailPrice;
          else updated.retailPrice = nextRetail;
          return updated;
        });
        const defaultSz = nextSizes.find((s) => s.isDefault) || nextSizes[0];
        await updateProduct(prod.id, {
          sizes: nextSizes,
          retailPrice: defaultSz ? defaultSz.retailPrice : prod.retailPrice,
        });
      } else {
        await updateProduct(prod.id, { retailPrice: nextRetail });
      }
      setRetailPriceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[rowKey];
        return copy;
      });
      notify(
        clearRetail
          ? `Cleared separate Sub MOQ price for ${prod.name} — wholesale price unchanged.`
          : `Updated ${prod.name} Sub MOQ price to ${livePriceList.currencySymbol} ${nextRetail!.toFixed(2)} — Sub MOQ Price List updated (wholesale price unchanged).`
      );
    } finally {
      setSavingRowKey(null);
    }
  };

  // Live Quick Special Rate Update handler (saves to merchant User & linked Customer so Merchant Portal + Special Price List stay 100% synced!)
  const handleSaveSpecialRate = async (
    prodId: string,
    sizeId: string | undefined,
    rowKey: string,
    clearRate = false
  ) => {
    if (!selectedAccount) return;
    const rateKey = sizeId ? `${prodId}___${sizeId}` : prodId;
    const raw = specialRateDrafts[rowKey];
    const parsed = clearRate ? null : Math.round((Number(raw) || 0) * 100) / 100;
    if (!clearRate && (raw === undefined || raw === '' || !Number.isFinite(parsed!) || parsed! < 0)) {
      return;
    }

    setSavingRowKey(`spec_${rowKey}`);
    try {
      const targetUser = selectedAccount.user;
      const targetCustomer = selectedAccount.customer;

      if (targetUser) {
        const nextRates = sanitizeSpecialRates(targetUser.specialRates);
        if (clearRate) delete nextRates[rateKey];
        else nextRates[rateKey] = parsed!;
        await updateUser(targetUser.id, { specialRates: nextRates });
      }

      if (targetCustomer) {
        const nextCustRates = sanitizeSpecialRates(targetCustomer.specialRates);
        if (clearRate) delete nextCustRates[rateKey];
        else nextCustRates[rateKey] = parsed!;
        await updateCustomer(targetCustomer.id, { specialRates: nextCustRates });
      }

      setSpecialRateDrafts((prev) => {
        const copy = { ...prev };
        delete copy[rowKey];
        return copy;
      });

      notify(
        clearRate
          ? `Cleared special rate for ${selectedAccount.label} — reverted to live wholesale price.`
          : `Saved special rate (${livePriceList.currencySymbol} ${parsed!.toFixed(2)}) for ${selectedAccount.label} — Special Rates Price List & Merchant Portal updated live.`
      );
    } finally {
      setSavingRowKey(null);
    }
  };

  const currency = livePriceList.currencySymbol;
  const accountsWithSpecialCount = specialAccountOptions.filter(
    (a) => a.specialCount > 0 || a.discountPercent > 0
  ).length;

  const modeDisplayName =
    effectiveMode === 'combined'
      ? 'Wholesale & Sub MOQ Price List'
      : effectiveMode === 'retail'
        ? 'Sub MOQ Price List'
        : effectiveMode === 'special'
          ? 'Special Rates Price List'
          : 'Standard Wholesale Price List';

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Executive Header & Export Bar */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>Auto-Synced Live Pricing · Wholesale, Sub MOQ &amp; Special Rates</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1E0F07] tracking-tight">
              Downloadable Price Lists &amp; Special Rates
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 max-w-2xl leading-relaxed">
              Generate live Wholesale, Sub MOQ, and Merchant Special Contract price lists synced directly with your ERP catalogue. Add custom notes below and they transfer automatically into every downloadable file.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-stone-500 font-medium tabular-nums">
              <span>{livePriceList.allRows.length} Priced Lines</span>
              <span aria-hidden="true">·</span>
              <span>{livePriceList.groups.length} Categories</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#8D5037] font-semibold">
                {accountsWithSpecialCount} Merchant{accountsWithSpecialCount === 1 ? '' : 's'} with Special Rates
              </span>
              {activeNotesForExport.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-semibold">
                    {activeNotesForExport.length} Note{activeNotesForExport.length === 1 ? '' : 's'} Attached
                  </span>
                </>
              )}
            </div>
          </div>

          {/* One-Click Download Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1E0F07] hover:bg-[#331B0E] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 text-[#E0A282]" />
              <span>Download PDF / Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#CC8468] hover:bg-[#B86F52] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel (.csv)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FBF7F1] border border-stone-300 text-[#1E0F07] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4 text-[#8D5037]" />
              <span>Word (.doc)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FBF7F1] border border-stone-300 text-[#1E0F07] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#8D5037]" />
              <span>HTML</span>
            </button>

            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FBF7F1] border border-stone-300 text-[#1E0F07] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedWhatsApp ? (
                <Check className="w-4 h-4 text-emerald-700" />
              ) : (
                <Copy className="w-4 h-4 text-[#8D5037]" />
              )}
              <span>{copiedWhatsApp ? 'Copied' : 'Copy WhatsApp'}</span>
            </button>
          </div>
        </div>

        {banner && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{banner}</span>
          </div>
        )}

        {/* Mode Switcher Tabs + Customize Toggle */}
        <div className="mt-5 pt-5 border-t border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'standard', label: 'Standard Wholesale', icon: Tag },
                ...(!isMerchantViewer
                  ? [
                      { id: 'retail' as const, label: 'Sub MOQ', icon: ShoppingBag },
                      { id: 'combined' as const, label: 'Wholesale & Sub MOQ', icon: Layers },
                    ]
                  : []),
                { id: 'special', label: 'Special Rates', icon: Sparkles },
                ...(!isMerchantViewer
                  ? [{ id: 'quick-edit' as const, label: 'Live Quick Price Updater', icon: Edit3 }]
                  : []),
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#1E0F07] text-white'
                      : 'bg-[#FBF7F1] text-[#4A2E20] hover:bg-[#F3E9DE] border border-stone-200'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#E0A282]' : 'text-[#8D5037]'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowOptionsDrawer((v) => !v)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border cursor-pointer self-start md:self-auto whitespace-nowrap ${
              showOptionsDrawer
                ? 'bg-[#FBF7F1] border-[#CC8468] text-[#1E0F07]'
                : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8D5037]" />
            <span>Sheet Columns</span>
          </button>
        </div>

        {/* Always-Visible Manual Effective Date Selector (Transfers to Preview + All Downloads) */}
        {activeTab !== 'quick-edit' && (
          <div className="mt-4 pt-4 border-t border-stone-200 flex flex-col md:flex-row md:items-end gap-3">
            <div className="w-full md:w-52">
              <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#8D5037]" />
                <span>Pick Effective Date</span>
              </label>
              <input
                type="date"
                value={effectiveDateIso}
                onChange={(e) => handleEffectiveDatePickerChange(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-300 text-xs font-semibold text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
              />
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                Effective Date Shown on Price List (Editable)
              </label>
              <input
                type="text"
                value={effectiveDateLabel}
                onChange={(e) => {
                  setEffectiveDateLabel(e.target.value);
                  if (!e.target.value.trim()) setEffectiveDateIso('');
                }}
                placeholder={livePriceList.effectiveDateLabel}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs font-medium text-[#1E0F07] placeholder:text-stone-400 focus:outline-hidden focus:border-[#CC8468]"
              />
            </div>

            {(effectiveDateLabel.trim() !== '' || effectiveDateIso !== '') && (
              <button
                type="button"
                onClick={handleResetEffectiveDate}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FBF7F1] hover:bg-[#F3E9DE] border border-stone-300 text-[#4A2E20] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#8D5037]" />
                <span>Reset to Today</span>
              </button>
            )}
          </div>
        )}

        {/* Sub MOQ / Combined Price Info Banner (Admin Only — Hidden from Merchants) */}
        {(activeTab === 'retail' || activeTab === 'combined') && !isMerchantViewer && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-[#FBF7F1] border border-[#E5D3C2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#4A2E20]">
            <div>
              <strong className="text-[#1E0F07]">Admin Only — Hidden from Merchant Accounts:</strong>{' '}
              Merchant logins can never view or download Sub MOQ prices or the combined Wholesale &amp; Sub MOQ sheet (they only ever receive Wholesale or their Special Contract rates).
              {livePriceList.allRows.length > 0 && livePriceList.retailPricedCount < livePriceList.allRows.length && (
                <span>
                  {' '}
                  Currently{' '}
                  <strong className="text-[#1E0F07]">
                    {livePriceList.retailPricedCount} of {livePriceList.allRows.length} items
                  </strong>{' '}
                  have a separate Sub MOQ price set.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleSelectTab('quick-edit')}
              className="px-3 py-1.5 rounded-lg bg-[#1E0F07] hover:bg-[#331B0E] text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Edit Sub MOQ Prices →
            </button>
          </div>
        )}

        {/* Special Rates Account Picker (Visible in Special Rates & Quick Edit tabs) */}
        {(activeTab === 'special' || activeTab === 'quick-edit') && (
          <div className="mt-4 pt-4 border-t border-stone-200 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-6">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                {activeTab === 'special'
                  ? 'Select Merchant / Customer for Special Rates Price List'
                  : 'Optional: Select Merchant to Edit Their Special Contract Rates Inline'}
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedAccountKey}
                  onChange={(e) => setSelectedAccountKey(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-300 text-xs font-semibold text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
                >
                  {specialAccountOptions.length === 0 ? (
                    <option value="">No merchant or customer accounts found yet</option>
                  ) : (
                    specialAccountOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                        {opt.branch ? ` (${opt.branch})` : ''}
                        {opt.specialCount > 0 || opt.discountPercent > 0
                          ? ` — ★ ${opt.specialCount} custom rate${opt.specialCount === 1 ? '' : 's'}${opt.discountPercent > 0 ? ` · ${opt.discountPercent}% off` : ''}`
                          : ' — Standard rates'}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {activeTab === 'special' && (
              <>
                <div className="md:col-span-3">
                  <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 flex items-center gap-2 cursor-pointer text-xs font-medium text-[#1E0F07]">
                    <input
                      type="checkbox"
                      checked={onlySpecialItems}
                      onChange={(e) => setOnlySpecialItems(e.target.checked)}
                      className="w-4 h-4 accent-[#1E0F07] cursor-pointer"
                    />
                    <span>Show Special-Rate Items Only</span>
                  </label>
                </div>

                <div className="md:col-span-3">
                  <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 flex items-center gap-2 cursor-pointer text-xs font-medium text-[#1E0F07]">
                    <input
                      type="checkbox"
                      checked={showStandardPriceColumn}
                      onChange={(e) => setShowStandardPriceColumn(e.target.checked)}
                      className="w-4 h-4 accent-[#1E0F07] cursor-pointer"
                    />
                    <span>Show Standard Price &amp; Savings</span>
                  </label>
                </div>
              </>
            )}

            {activeTab === 'special' && livePriceList.recipientDetails && (
              <div className="md:col-span-12 text-xs text-stone-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <span className="font-semibold text-[#8D5037]">Included on sheet:</span>
                <span className="font-semibold text-[#1E0F07]">{livePriceList.recipientDetails.businessName}</span>
                {livePriceList.recipientDetails.accountCode && (
                  <span className="font-mono">#{livePriceList.recipientDetails.accountCode}</span>
                )}
                {livePriceList.recipientDetails.contactPerson && (
                  <span>· {livePriceList.recipientDetails.contactPerson}</span>
                )}
                {livePriceList.recipientDetails.phone && (
                  <span>· {livePriceList.recipientDetails.phone}</span>
                )}
                {livePriceList.recipientDetails.email && (
                  <span>· {livePriceList.recipientDetails.email}</span>
                )}
                {livePriceList.recipientDetails.address && (
                  <span>· {livePriceList.recipientDetails.address}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Optional Sheet Customization Drawer */}
        {showOptionsDrawer && (
          <div className="mt-4 pt-4 border-t border-stone-200 flex flex-wrap items-center gap-2.5">
            <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 flex items-center gap-2 cursor-pointer text-xs font-medium text-[#1E0F07]">
              <input
                type="checkbox"
                checked={showMoqColumn}
                onChange={(e) => setShowMoqColumn(e.target.checked)}
                className="w-4 h-4 accent-[#1E0F07]"
              />
              <span>Show MOQ Column</span>
            </label>
            <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 flex items-center gap-2 cursor-pointer text-xs font-medium text-[#1E0F07]">
              <input
                type="checkbox"
                checked={showVatColumn}
                onChange={(e) => setShowVatColumn(e.target.checked)}
                className="w-4 h-4 accent-[#1E0F07]"
              />
              <span>Show VAT Column</span>
            </label>
          </div>
        )}
      </section>

      {/* Dedicated Transferable Price List Notes Manager (Always visible on Price List tabs) */}
      {activeTab !== 'quick-edit' && (
        <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8D5037]">
                <StickyNote className="w-3.5 h-3.5 shrink-0" />
                <span>Price List Notes · Transfers to All Downloads</span>
              </div>
              <h2 className="font-serif text-base sm:text-lg font-bold text-[#1E0F07] mt-0.5">
                Notes for {modeDisplayName}
              </h2>
              <p className="text-xs text-stone-500">
                Add delivery days, collection hours, payment/banking terms, or special notices. Every note added here transfers directly into PDF, Excel, Word, HTML, and WhatsApp exports.
              </p>
            </div>

            {activeNotesForExport.length > 0 && (
              <button
                type="button"
                disabled={savingNotes}
                onClick={handleCopyNotesToAllLists}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FBF7F1] hover:bg-[#F3E9DE] border border-[#E2D1C2] text-[#4A2E20] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0 whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5 text-[#8D5037]" />
                <span>Copy Notes to All Price Lists</span>
              </button>
            )}
          </div>

          {/* Add New Note Input */}
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
            <div className="flex-1">
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder={
                  effectiveMode === 'retail'
                    ? 'e.g. Sub MOQ orders available Mon–Sat 08:00–17:00 · Cash, Card & Instant EFT accepted · Pre-order 24 hours ahead for fresh trays.'
                    : 'e.g. Free refrigerated delivery on orders over R2,500 · Cut-off time for next-day delivery is 14:00 · Strictly 30 days on approved accounts.'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FBF7F1] border border-stone-300 text-xs text-[#1E0F07] placeholder:text-stone-400 focus:outline-hidden focus:border-[#CC8468] resize-y"
              />
            </div>
            <button
              type="button"
              disabled={!noteDraft.trim() || savingNotes}
              onClick={handleAddNote}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E0F07] hover:bg-[#331B0E] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#E0A282]" />
              <span>Add &amp; Save Note</span>
            </button>
          </div>

          {/* Saved Notes List */}
          {savedNotesForMode.length > 0 && (
            <div className="space-y-2 pt-1">
              {savedNotesForMode.map((note, idx) => (
                <div
                  key={`${effectiveMode}_note_${idx}`}
                  className="px-3.5 py-2.5 rounded-xl bg-[#FBF7F1] border border-[#E5D7CA] flex items-start justify-between gap-3"
                >
                  {editingNoteIdx === idx ? (
                    <div className="flex-1 flex flex-col sm:flex-row gap-2">
                      <textarea
                        rows={2}
                        value={editingNoteText}
                        onChange={(e) => setEditingNoteText(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-[#CC8468] text-xs text-[#1E0F07] focus:outline-hidden"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={savingNotes}
                          onClick={() => handleSaveEditedNote(idx)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-[#1E0F07] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5 text-[#E0A282]" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteIdx(null);
                            setEditingNoteText('');
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-stone-600 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="mt-0.5 w-5 h-5 rounded-md bg-[#1E0F07] text-[#E0A282] text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <p className="text-xs text-[#2B180E] whitespace-pre-line leading-relaxed break-words">
                          {note}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteIdx(idx);
                            setEditingNoteText(note);
                          }}
                          title="Edit note"
                          className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-[#1E0F07] hover:border-[#CC8468] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={savingNotes}
                          onClick={() => handleDeleteNote(idx)}
                          title="Remove note"
                          className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-rose-700 hover:border-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Search & Category Filter Strip */}
      <section className="bg-white border border-stone-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by product name, SKU, or pack spec..."
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 text-xs text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedCategories([])}
            className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
              selectedCategories.length === 0
                ? 'bg-[#1E0F07] text-white'
                : 'bg-[#FBF7F1] text-stone-700 border border-stone-200'
            }`}
          >
            All Categories
          </button>
          {allCategoryNames.map((cat) => {
            const active = selectedCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#CC8468] text-white'
                    : 'bg-white text-stone-700 border border-stone-200 hover:bg-[#FBF7F1]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 4: LIVE QUICK PRICE UPDATER (Wholesale + Sub MOQ + Special Rates) */}
      {activeTab === 'quick-edit' ? (
        <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-stone-200 bg-[#FBF7F1]">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
              Live Catalogue, Sub MOQ &amp; Contract Rate Sync
            </div>
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1E0F07] mt-0.5">
              Quick-Edit Wholesale, Sub MOQ &amp; Special Prices
            </h2>
            <p className="text-xs text-stone-600 mt-1">
              Set or update each product&apos;s <strong>Wholesale Price</strong>, <strong>Sub MOQ Price</strong>, or <strong>Special Rate</strong> for{' '}
              <strong>{selectedAccount?.label || 'a selected merchant'}</strong> below. Updating a Sub MOQ Price never changes your Wholesale Price List.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[10px] uppercase tracking-wider text-stone-500">
                  <th className="py-3 px-4 font-bold">Product &amp; Pack Spec</th>
                  <th className="py-3 px-4 font-bold">Category</th>
                  <th className="py-3 px-4 font-bold">Wholesale Price ({currency})</th>
                  <th className="py-3 px-4 font-bold text-[#8D5037]">Sub MOQ Price ({currency})</th>
                  {selectedAccount && (
                    <th className="py-3 px-4 font-bold">
                      Special Rate — {selectedAccount.label} ({currency})
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {quickEditSpecialList.allRows.map((row) => {
                  const baseDraft = basePriceDrafts[row.rowKey];
                  const retailDraft = retailPriceDrafts[row.rowKey];
                  const specDraft = specialRateDrafts[row.rowKey];
                  return (
                    <tr key={row.rowKey} className="hover:bg-[#FBF7F1]/50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1E0F07]">{row.productName}</div>
                        <div className="text-[11px] text-stone-500 font-mono">
                          {row.sku} · {row.packSpec}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-stone-600">{row.category}</td>

                      {/* Wholesale Price */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={baseDraft !== undefined ? baseDraft : row.standardPrice.toFixed(2)}
                            onChange={(e) =>
                              setBasePriceDrafts((prev) => ({ ...prev, [row.rowKey]: e.target.value }))
                            }
                            className="w-28 min-h-[36px] px-2.5 py-1 rounded-lg border border-stone-300 font-mono font-bold text-[#1E0F07] tabular-nums focus:outline-hidden focus:border-[#CC8468]"
                          />
                          {baseDraft !== undefined && (
                            <button
                              type="button"
                              disabled={savingRowKey === row.rowKey}
                              onClick={() => handleSaveLiveBasePrice(row.productId, row.sizeId, row.rowKey)}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#1E0F07] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5 text-[#E0A282]" />
                              <span>Save</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Normal Retail Price */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Set Sub MOQ..."
                            value={
                              retailDraft !== undefined
                                ? retailDraft
                                : row.hasExplicitRetailPrice && row.retailPrice !== undefined
                                  ? row.retailPrice.toFixed(2)
                                  : ''
                            }
                            onChange={(e) =>
                              setRetailPriceDrafts((prev) => ({
                                ...prev,
                                [row.rowKey]: e.target.value,
                              }))
                            }
                            className={`w-28 min-h-[36px] px-2.5 py-1 rounded-lg border font-mono font-bold tabular-nums focus:outline-hidden focus:border-[#CC8468] ${
                              row.hasExplicitRetailPrice
                                ? 'border-[#CC8468] bg-[#FBF7F1] text-[#1E0F07]'
                                : 'border-stone-300 text-stone-700'
                            }`}
                          />
                          {retailDraft !== undefined && retailDraft !== '' && (
                            <button
                              type="button"
                              disabled={savingRowKey === `ret_${row.rowKey}`}
                              onClick={() =>
                                handleSaveLiveRetailPrice(row.productId, row.sizeId, row.rowKey, false)
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#CC8468] hover:bg-[#B86F52] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Save</span>
                            </button>
                          )}
                          {row.hasExplicitRetailPrice && (
                            <button
                              type="button"
                              title="Clear separate Sub MOQ price"
                              disabled={savingRowKey === `ret_${row.rowKey}`}
                              onClick={() =>
                                handleSaveLiveRetailPrice(row.productId, row.sizeId, row.rowKey, true)
                              }
                              className="min-h-[36px] px-2 py-1 rounded-lg bg-white border border-stone-200 hover:border-rose-300 text-stone-500 hover:text-rose-700 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Special Contract Rate */}
                      {selectedAccount && (
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder={row.standardPrice.toFixed(2)}
                              value={
                                specDraft !== undefined
                                  ? specDraft
                                  : row.isSpecialRate
                                    ? row.effectivePrice.toFixed(2)
                                    : ''
                              }
                              onChange={(e) =>
                                setSpecialRateDrafts((prev) => ({
                                  ...prev,
                                  [row.rowKey]: e.target.value,
                                }))
                              }
                              className={`w-28 min-h-[36px] px-2.5 py-1 rounded-lg border font-mono font-bold tabular-nums focus:outline-hidden focus:border-[#CC8468] ${
                                row.isSpecialRate
                                  ? 'border-amber-400 bg-amber-50/50 text-[#1E0F07]'
                                  : 'border-stone-300 text-stone-700'
                              }`}
                            />
                            {specDraft !== undefined && specDraft !== '' && (
                              <button
                                type="button"
                                disabled={savingRowKey === `spec_${row.rowKey}`}
                                onClick={() =>
                                  handleSaveSpecialRate(row.productId, row.sizeId, row.rowKey, false)
                                }
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>Set</span>
                              </button>
                            )}
                            {row.isSpecialRate && row.rateSource !== 'discount_percent' && (
                              <button
                                type="button"
                                title="Clear custom override"
                                disabled={savingRowKey === `spec_${row.rowKey}`}
                                onClick={() =>
                                  handleSaveSpecialRate(row.productId, row.sizeId, row.rowKey, true)
                                }
                                className="min-h-[36px] px-2 py-1 rounded-lg bg-white border border-stone-200 hover:border-rose-300 text-stone-500 hover:text-rose-700 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* TAB 1, 2 & 3: LIVE DOWNLOADABLE PRICE LIST PREVIEW */
        <section className="space-y-5">
          {/* Branded Preview Header */}
          <div className="bg-[#1E0F07] text-white rounded-2xl p-6 sm:p-7 border border-[#3B2317]">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#E0A282]">
              {livePriceList.companyName} ·{' '}
              {effectiveMode === 'retail'
                ? 'Sub MOQ Price Sheet Preview'
                : effectiveMode === 'combined'
                  ? 'Wholesale & Sub MOQ Sheet Preview'
                  : 'Live Price Sheet Preview'}
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold mt-1.5">
              {livePriceList.title}
            </h2>
            {livePriceList.subtitle && (
              <p className="text-xs sm:text-sm text-[#DFCFC3] mt-1">{livePriceList.subtitle}</p>
            )}
            <div className="mt-4 pt-3.5 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#F2DCCD] tabular-nums">
              <span>
                <strong className="text-[#E0A282]">Effective:</strong> {livePriceList.effectiveDateLabel}
              </span>
              <span>
                <strong className="text-[#E0A282]">Items Listed:</strong> {livePriceList.allRows.length}
              </span>
              {effectiveMode === 'special' && (
                <span>
                  <strong className="text-[#E0A282]">Special Contract Items:</strong>{' '}
                  {livePriceList.specialItemCount}
                </span>
              )}
              {(effectiveMode === 'retail' || effectiveMode === 'combined') && (
                <span>
                  <strong className="text-[#E0A282]">Sub MOQ Priced SKUs:</strong>{' '}
                  {livePriceList.retailPricedCount} / {livePriceList.allRows.length}
                </span>
              )}
              <span>
                <strong className="text-[#E0A282]">Dispatch:</strong> {livePriceList.supportWhatsApp}
              </span>
            </div>
          </div>

          {/* Special Customer Details Card (Mirrors PDF / Word / HTML / CSV / WhatsApp Exports) */}
          {effectiveMode === 'special' && livePriceList.recipientDetails && (
            <div className="bg-[#FBF7F1] border border-[#E2D1C2] border-l-4 border-l-[#CC8468] rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
                    Special Customer Details · Included in All Downloads
                  </div>
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1E0F07] mt-0.5">
                    {livePriceList.recipientDetails.businessName}
                    {livePriceList.recipientDetails.branch && (
                      <span className="font-sans text-xs font-semibold text-[#8D5037] ml-2">
                        · {livePriceList.recipientDetails.branch}
                      </span>
                    )}
                  </h3>
                </div>
                <div className="text-xs font-semibold text-[#4A2E20] tabular-nums">
                  <span>{livePriceList.specialItemCount} Special Rate Item{livePriceList.specialItemCount === 1 ? '' : 's'}</span>
                  {livePriceList.specialSummary.discountPercent > 0 && (
                    <span className="ml-2 text-[#8D5037]">
                      · {livePriceList.specialSummary.discountPercent}% Account Discount
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 pt-2 border-t border-[#E6D6C6] text-xs">
                {livePriceList.recipientDetails.registeredName && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Legal Name:</span>{' '}
                    <span className="text-[#1E0F07]">{livePriceList.recipientDetails.registeredName}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.accountCode && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Account Code:</span>{' '}
                    <span className="font-mono text-[#1E0F07]">{livePriceList.recipientDetails.accountCode}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.contactPerson && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Contact Person:</span>{' '}
                    <span className="text-[#1E0F07]">{livePriceList.recipientDetails.contactPerson}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.phone && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Phone:</span>{' '}
                    <span className="font-mono text-[#1E0F07]">{livePriceList.recipientDetails.phone}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.email && (
                  <div className="break-all">
                    <span className="font-bold text-[#7A5440]">Email:</span>{' '}
                    <span className="text-[#1E0F07]">{livePriceList.recipientDetails.email}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.registrationNumber && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Reg No:</span>{' '}
                    <span className="font-mono text-[#1E0F07]">{livePriceList.recipientDetails.registrationNumber}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.paymentTerms && (
                  <div>
                    <span className="font-bold text-[#7A5440]">Payment Terms:</span>{' '}
                    <span className="text-[#1E0F07]">{livePriceList.recipientDetails.paymentTerms}</span>
                  </div>
                )}
                {livePriceList.recipientDetails.address && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <span className="font-bold text-[#7A5440]">Delivery Address:</span>{' '}
                    <span className="text-[#1E0F07]">{livePriceList.recipientDetails.address}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Grouped Category Price Tables */}
          {livePriceList.groups.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#1E0F07]">
                No products match your current filters.
              </p>
              <p className="text-xs text-stone-500">
                {onlySpecialItems
                  ? 'This merchant has no custom rate overrides yet. Untick "Show Special-Rate Items Only" or add rates in the Live Quick Price Updater tab.'
                  : 'Clear the search box or select All Categories to view your full live catalogue.'}
              </p>
            </div>
          ) : (
            livePriceList.groups.map((group) => (
              <div
                key={group.category}
                className="bg-white border border-stone-200 rounded-2xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-stone-200 bg-[#FBF7F1] flex items-center justify-between">
                  <h3 className="font-serif text-base sm:text-lg font-bold text-[#1E0F07]">
                    {group.category}
                  </h3>
                  <span className="font-mono text-xs font-semibold text-[#8D5037] tabular-nums">
                    {group.rows.length} item{group.rows.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 text-[10px] uppercase tracking-wider text-stone-500">
                        <th className="py-2.5 px-4 font-bold">SKU</th>
                        <th className="py-2.5 px-4 font-bold">Product</th>
                        <th className="py-2.5 px-4 font-bold">Pack / Spec</th>
                        {showMoqColumn && <th className="py-2.5 px-4 font-bold text-right">MOQ</th>}
                        {showVatColumn && <th className="py-2.5 px-4 font-bold text-center">VAT</th>}
                        {effectiveMode === 'special' && showStandardPriceColumn ? (
                          <>
                            <th className="py-2.5 px-4 font-bold text-right">Standard</th>
                            <th className="py-2.5 px-4 font-bold text-right">Contract Rate</th>
                            <th className="py-2.5 px-4 font-bold text-right">Savings</th>
                          </>
                        ) : effectiveMode === 'combined' ? (
                          <>
                            <th className="py-2.5 px-4 font-bold text-right">Wholesale</th>
                            <th className="py-2.5 px-4 font-bold text-right text-[#8D5037]">Sub MOQ</th>
                          </>
                        ) : (
                          <th className="py-2.5 px-4 font-bold text-right">
                            {effectiveMode === 'special'
                              ? 'Contract Price'
                              : effectiveMode === 'retail'
                                ? 'Sub MOQ Price'
                                : 'Wholesale Price'}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {group.rows.map((row) => (
                        <tr
                          key={row.rowKey}
                          className={
                            row.isSpecialRate
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-[#FBF7F1]/50'
                          }
                        >
                          <td className="py-3 px-4 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                            {row.sku}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-[#1E0F07]">{row.productName}</span>
                            {row.isSpecialRate && (
                              <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-[#8D5037]">
                                · Special Rate
                              </span>
                            )}
                            {effectiveMode === 'retail' && !row.hasExplicitRetailPrice && (
                              <span className="ml-2 text-[10px] font-medium text-stone-400">
                                (using standard price)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-stone-600">
                            <div>{row.packSpec}</div>
                            {row.dimensions && row.dimensions !== 'Standard' && (
                              <div className="text-[10.5px] text-stone-400">{row.dimensions}</div>
                            )}
                          </td>
                          {showMoqColumn && (
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-600">
                              {row.moq > 0 ? row.moq : '—'}
                            </td>
                          )}
                          {showVatColumn && (
                            <td className="py-3 px-4 text-center text-stone-600 whitespace-nowrap">
                              {row.vatApplicable ? '15% VAT' : 'VAT 0'}
                            </td>
                          )}
                          {effectiveMode === 'special' && showStandardPriceColumn ? (
                            <>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-500 whitespace-nowrap">
                                {currency} {row.standardPrice.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-[#1E0F07] tabular-nums whitespace-nowrap">
                                {currency} {row.effectivePrice.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {row.savingsPerUnit > 0 ? (
                                  <span className="font-semibold text-emerald-700">
                                    -{currency} {row.savingsPerUnit.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-stone-400">—</span>
                                )}
                              </td>
                            </>
                          ) : effectiveMode === 'combined' ? (
                            <>
                              <td className="py-3 px-4 text-right font-mono font-bold text-[#1E0F07] tabular-nums whitespace-nowrap">
                                {currency} {row.standardPrice.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                                {row.hasExplicitRetailPrice && row.retailPrice !== undefined ? (
                                  <span className="text-[#8D5037]">
                                    {currency} {row.retailPrice.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-stone-400 font-normal">—</span>
                                )}
                              </td>
                            </>
                          ) : (
                            <td className="py-3 px-4 text-right font-mono font-bold text-[#1E0F07] tabular-nums whitespace-nowrap">
                              {currency} {row.effectivePrice.toFixed(2)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}

          {/* Live Notes Preview Box (Mirrors exactly what transfers to downloaded PDF / Word / CSV / HTML / WhatsApp) */}
          <div className="bg-[#FBF7F1] border border-[#E4D7CB] rounded-2xl p-5">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8D5037] mb-2">
              {effectiveMode === 'retail'
                ? 'Sub MOQ Price List Notes & Terms (Included in Downloads)'
                : effectiveMode === 'combined'
                  ? 'Wholesale & Sub MOQ Notes & Terms (Included in Downloads)'
                  : 'Notes & Important Terms (Included in Downloads)'}
            </div>
            {livePriceList.notes.length > 0 ? (
              livePriceList.notes.length === 1 ? (
                <p className="text-xs text-[#3C2418] whitespace-pre-line leading-relaxed">
                  {livePriceList.notes[0]}
                </p>
              ) : (
                <ul className="list-disc pl-5 space-y-1.5 text-xs text-[#3C2418] leading-relaxed">
                  {livePriceList.notes.map((note, idx) => (
                    <li key={idx} className="whitespace-pre-line">
                      {note}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="text-xs text-stone-500">
                No custom notes added yet. Type any notes in the box above and they will automatically appear here and on every downloaded PDF, Excel, Word, HTML, and WhatsApp price list.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
