import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { Invoice, DeliveryNote, MerchantOrderItem, Product, ProductSizeOption, MerchantOrder, CreditNote, SupplyFormatOption } from '../../types/erp';
import {
  Store,
  FileText,
  Printer,
  LogOut,
  Globe,
  Search,
  Filter,
  CheckCircle,
  Clock,
  ArrowLeft,
  ArrowRight,
  Building2,
  Phone,
  MessageCircle,
  ShieldCheck,
  AlertCircle,
  Receipt,
  Download,
  Calendar,
  Truck,
  PenTool,
  CheckCircle2,
  X,
  Package,
  MapPin,
  User,
  Plus,
  Minus,
  ShoppingBag,
  Bell,
  Sparkles,
  Send,
  BarChart3,
  Check,
  Trash2,
  SlidersHorizontal,
  ChevronDown,
  Info,
  RefreshCw,
  LayoutGrid,
  TableProperties,
  RotateCcw,
  FileDown,
  ChevronRight,
  Scale,
  Snowflake,
  Leaf,
  Tag,
  CreditCard,
  ShieldAlert
} from 'lucide-react';
import { InvoicePrintModal } from '../InvoicePrintModal';
import { Invoice as LuxuryInvoice } from '../invoice/Invoice';
import { SHOWCASE_CONTACT } from '../showcase/showcaseData';
import { MerchantReportsTab } from './MerchantReportsTab';
import {
  addDaysToYYYYMMDD,
  checkMerchantPortalAccess,
  evaluateDeliveryScheduleConstraint,
  evaluateMerchantOrderMOQ,
  evaluateMerchantOutstandingHold,
  normalizeMerchantSettings,
} from '../../utils/merchantRules';
import {
  countActiveSpecialRates,
  findLinkedCustomerForMerchant,
  resolveMerchantProductRate,
} from '../../utils/merchantPricing';
import {
  buildPriceListHtml,
  resolveMerchantAllowedPriceListMode,
} from '../../utils/priceListBuilder';
import { PushNotificationModal } from '../PushNotificationPanel';
import { MerchantPortalHome } from './MerchantPortalHome';
import { MerchantPaymentsTab } from './MerchantPaymentsTab';

// Helper to map bakery product to showcase photography
export function getProductImage(prod: Product): string {
  const name = prod.name.toLowerCase();
  const id = prod.id.toLowerCase();
  const cat = (prod.category || '').toLowerCase();

  if (id.includes('spring_roll') || name.includes('spring roll') || cat.includes('spring roll')) {
    return '/showcase/savoure-springroll.png';
  }
  if (id.includes('samoosa') || name.includes('samoosa') || name.includes('samosa') || cat.includes('samoosa') || cat.includes('samosa')) {
    return '/showcase/savoure-samoosa.png';
  }
  if (id.includes('roti') || name.includes('roti') || cat.includes('roti')) {
    return '/showcase/savoure-roti.png';
  }
  if (id.includes('tortilla') || name.includes('tortilla') || name.includes('wrap') || cat.includes('tortilla') || cat.includes('wrap')) {
    return '/showcase/savoure-tortilla.png';
  }
  return '/showcase/savoure-logo.png';
}

// Helper to retrieve size/packaging options from real ERP product fields
export function getProductSizes(prod: Product): ProductSizeOption[] {
  if (prod.sizes && prod.sizes.length > 0) {
    return prod.sizes;
  }
  const basePrice = Number(prod.unitPrice) || 0;
  return [
    {
      id: `${prod.id}_std`,
      name: prod.name,
      shortName: prod.packSize || 'Standard Pack',
      dimensions: prod.physicalSize || 'Standard Spec',
      packSpec: prod.packSize || 'Commercial Pack',
      price: basePrice,
      isDefault: true,
      badge: prod.sku || undefined,
    },
  ];
}

type MerchantPortalTab =
  | 'home'
  | 'place-order'
  | 'my-orders'
  | 'reports'
  | 'invoices'
  | 'payments'
  | 'credit-notes'
  | 'delivery-notes';

interface MerchantPortalProps {
  onBackToWebsite: () => void;
  initialTab?: MerchantPortalTab;
}

export const MerchantPortal: React.FC<MerchantPortalProps> = ({ onBackToWebsite, initialTab }) => {
  const {
    currentUser,
    users,
    invoices,
    creditNotes,
    deliveryNotes,
    products,
    categories,
    merchantOrders,
    createMerchantOrder,
    logout,
    customers,
    company,
    savePOD,
    merchantReports,
    saveMerchantReport,
    deleteMerchantReport,
    merchantPaymentSubmissions,
    submitMerchantPayment,
    syncStatus,
    lastSynced,
    refreshData,
    merchantSettings,
  } = useERP();

  const STAFF_ALLOWED_TABS: MerchantPortalTab[] = ['home', 'place-order', 'my-orders'];
  const liveCurrentUserInitial = (currentUser && (users || []).find((u) => u.id === currentUser.id)) || currentUser;
  const isStaffInitial =
    liveCurrentUserInitial?.role === 'merchant' && liveCurrentUserInitial?.merchantAccessLevel === 'staff';

  // Navigation tab: defaults to executive 'home' welcome & subcategory tiles hub unless deep-linked
  const [activeTab, setActiveTab] = useState<MerchantPortalTab>(() => {
    const requested = initialTab || 'home';
    if (isStaffInitial && !STAFF_ALLOWED_TABS.includes(requested)) {
      return 'home';
    }
    return requested;
  });
  const [showClientPushModal, setShowClientPushModal] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  useEffect(() => {
    if (initialTab) {
      if (isStaffInitial && !STAFF_ALLOWED_TABS.includes(initialTab)) {
        setActiveTab('home');
      } else {
        setActiveTab(initialTab);
      }
    }
  }, [initialTab, isStaffInitial]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAccountMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Search & filter states
  const [search, setSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'ALL' | 'Paid' | 'Pending' | 'Overdue'>('ALL');
  const [creditNoteStatusFilter, setCreditNoteStatusFilter] = useState<'ALL' | 'Applied' | 'Refunded' | 'Issued'>('ALL');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<'ALL' | 'In Transit' | 'Delivered'>('ALL');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | 'PENDING' | 'ACCEPTED' | 'PREPARING' | 'DISPATCHED' | 'DELIVERED'>('ALL');

  // Modal states
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<Invoice | null>(null);
  const [selectedCreditNoteForPrint, setSelectedCreditNoteForPrint] = useState<CreditNote | null>(null);
  const [creditNoteModalTab, setCreditNoteModalTab] = useState<'credit-note' | 'original-invoice' | 'updated-invoice'>('credit-note');
  const [selectedDeliveryNoteForView, setSelectedDeliveryNoteForView] = useState<DeliveryNote | null>(null);
  const [preselectedPaymentInvoiceId, setPreselectedPaymentInvoiceId] = useState<string | null>(null);

  const resolveMerchantCreditNoteInvoices = (
    cn: CreditNote
  ): { originalInvoice: Invoice | null; updatedInvoice: Invoice | null } => {
    const liveInv =
      (cn.invoiceId ? invoices.find((i) => i.id === cn.invoiceId) : undefined) ||
      (cn.invoiceNumber ? invoices.find((i) => i.invoiceNumber === cn.invoiceNumber) : undefined);

    if (cn.originalInvoiceSnapshot || cn.updatedInvoiceSnapshot) {
      return {
        originalInvoice: cn.originalInvoiceSnapshot || liveInv || null,
        updatedInvoice: cn.updatedInvoiceSnapshot || liveInv || null,
      };
    }
    if (!liveInv) return { originalInvoice: null, updatedInvoice: null };

    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const prevCredit = Math.max(0, round2((Number(liveInv.creditApplied) || 0) - (Number(cn.grandTotal) || 0)));
    const origBal = Math.max(0, round2(liveInv.grandTotal - (Number(liveInv.amountPaid) || 0) - prevCredit));
    const originalInvoice: Invoice = {
      ...liveInv,
      creditApplied: prevCredit,
      balanceDue: origBal,
      status: origBal <= 0.01 ? 'Paid' : (Number(liveInv.amountPaid) || 0) + prevCredit > 0 ? 'Partial' : 'Sent',
    };
    const updCredit = Math.max(Number(liveInv.creditApplied) || 0, round2(prevCredit + (Number(cn.grandTotal) || 0)));
    const updBal = Math.max(0, round2(liveInv.grandTotal - (Number(liveInv.amountPaid) || 0) - updCredit));
    const updatedInvoice: Invoice = {
      ...liveInv,
      creditApplied: updCredit,
      balanceDue: updBal,
      status: updBal <= 0.01 ? 'Paid' : (Number(liveInv.amountPaid) || 0) + updCredit > 0 ? 'Partial' : liveInv.status,
    };
    return { originalInvoice, updatedInvoice };
  };

  // Digital POD Signature Modal
  const [podNote, setPodNote] = useState<DeliveryNote | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [podNotes, setPodNotes] = useState('');
  const [podError, setPodError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  // ------------------------------------------------------------------
  // NEW ORDER FORM STATE (WITH DYNAMIC SIZE PICKER & FROZEN RETAIL OPTIONS)
  // ------------------------------------------------------------------
  const [orderQuantities, setOrderQuantities] = useState<Record<string, number>>({});
  const [selectedSizePerProduct, setSelectedSizePerProduct] = useState<Record<string, string>>({});
  const [defaultSupplyFormat, setDefaultSupplyFormat] = useState<SupplyFormatOption>('Fresh');
  const [itemSupplyFormats, setItemSupplyFormats] = useState<Record<string, SupplyFormatOption>>({});
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [catalogCategory, setCatalogCategory] = useState<string>('ALL');
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [showAllSizesMap, setShowAllSizesMap] = useState<Record<string, boolean>>({});
  const [requestedDeliveryDate, setRequestedDeliveryDate] = useState<string>(() => {
    const d = new Date(Date.now() + 86400000 * 2);
    return d.toISOString().split('T')[0];
  });
  const [deliveryAddress, setDeliveryAddress] = useState<string>(
    currentUser?.deliveryAddress || currentUser?.merchantAddress || 'Commercial Store Dispatch Address'
  );
  const [selectedBranch, setSelectedBranch] = useState<string>(
    currentUser?.branch || 'Main Branch'
  );
  const [orderNotes, setOrderNotes] = useState<string>('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [orderSuccessBanner, setOrderSuccessBanner] = useState<string | null>(null);
  const [catalogLayout, setCatalogLayout] = useState<'cards' | 'matrix'>('cards');
  const [confirmedOrder, setConfirmedOrder] = useState<MerchantOrder | null>(null);
  const [coldChainRequired, setColdChainRequired] = useState<boolean>(true);
  const [deliveryPreset, setDeliveryPreset] = useState<'tomorrow' | 'twoDays' | 'threeDays' | 'custom'>('twoDays');
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const liveCurrentUser = useMemo(
    () => (currentUser && (users || []).find((u) => u.id === currentUser.id)) || currentUser,
    [users, currentUser]
  );

  const merchantAccessLevel: 'ceo' | 'staff' =
    liveCurrentUser?.role === 'merchant' && liveCurrentUser?.merchantAccessLevel === 'staff'
      ? 'staff'
      : 'ceo';
  const isStaffMerchant = merchantAccessLevel === 'staff';

  // Runtime safety guard: never allow Staff logins to remain on billing/executive tabs
  useEffect(() => {
    if (isStaffMerchant && !STAFF_ALLOWED_TABS.includes(activeTab)) {
      setActiveTab('home');
    }
  }, [isStaffMerchant, activeTab]);

  const normalizedSettings = useMemo(
    () => normalizeMerchantSettings(merchantSettings),
    [merchantSettings]
  );

  const portalAccess = useMemo(
    () => checkMerchantPortalAccess(normalizedSettings, liveCurrentUser, nowTick, 'order'),
    [normalizedSettings, liveCurrentUser, nowTick]
  );

  const deliveryConstraint = useMemo(
    () =>
      evaluateDeliveryScheduleConstraint({
        settings: normalizedSettings,
        user: liveCurrentUser,
        requestedDeliveryDate,
        now: nowTick,
      }),
    [normalizedSettings, liveCurrentUser, requestedDeliveryDate, nowTick]
  );

  useEffect(() => {
    if (
      deliveryConstraint.enforced &&
      (!requestedDeliveryDate || requestedDeliveryDate < deliveryConstraint.minAllowedDate)
    ) {
      setRequestedDeliveryDate(deliveryConstraint.minAllowedDate);
      if (deliveryConstraint.minLeadDays >= 2) {
        setDeliveryPreset('twoDays');
      }
    }
  }, [
    deliveryConstraint.enforced,
    deliveryConstraint.minAllowedDate,
    deliveryConstraint.minLeadDays,
    requestedDeliveryDate,
  ]);

  // Find linked customer record from ERP database if available
  const linkedCustomer = useMemo(
    () => findLinkedCustomerForMerchant(liveCurrentUser, customers),
    [customers, liveCurrentUser]
  );

  const specialRateSummary = useMemo(
    () => countActiveSpecialRates(liveCurrentUser, linkedCustomer),
    [liveCurrentUser, linkedCustomer]
  );

  const getMerchantRate = (prod: Product, size?: ProductSizeOption | null) =>
    resolveMerchantProductRate({
      product: prod,
      size,
      user: liveCurrentUser,
      customer: linkedCustomer,
    });

  const currencySymbol = company?.currency || 'R';
  const currentBranch = currentUser?.branch || linkedCustomer?.branches?.[0]?.branchName || 'Main Branch';
  const customerDisplayName =
    currentUser?.customerName ||
    linkedCustomer?.registeredName ||
    currentUser?.merchantStoreName ||
    currentUser?.name ||
    'Merchant Partner';

  // Keep branch and delivery address aligned with live hydrated merchant / customer data
  useEffect(() => {
    const resolvedBranch = currentUser?.branch || linkedCustomer?.branches?.[0]?.branchName;
    if (resolvedBranch && (selectedBranch === 'Main Branch' || !selectedBranch)) {
      setSelectedBranch(resolvedBranch);
    }
    const resolvedAddr =
      currentUser?.deliveryAddress ||
      currentUser?.merchantAddress ||
      linkedCustomer?.branches?.[0]?.deliveryAddress;
    if (resolvedAddr && (deliveryAddress === 'Commercial Store Dispatch Address' || !deliveryAddress)) {
      setDeliveryAddress(resolvedAddr);
    }
  }, [currentUser, linkedCustomer]);

  // ------------------------------------------------------------------
  // STRICT AUTOMATIC FILTERING FOR INVOICES
  // ------------------------------------------------------------------
  const merchantInvoices = useMemo(() => {
    if (!currentUser) return [];

    return invoices.filter((inv) => {
      if (currentUser.customerId && inv.customerId === currentUser.customerId) return true;
      if (linkedCustomer?.id && inv.customerId === linkedCustomer.id) return true;
      if (inv.merchantId && inv.merchantId === currentUser.id) return true;
      if (inv.merchantEmail && currentUser.email && inv.merchantEmail.toLowerCase() === currentUser.email.toLowerCase()) return true;
      if (inv.merchantName && (
        (currentUser.name && inv.merchantName.toLowerCase() === currentUser.name.toLowerCase()) ||
        (currentUser.merchantStoreName && inv.merchantName.toLowerCase() === currentUser.merchantStoreName.toLowerCase())
      )) return true;

      const targetCustomerNames = [
        currentUser.customerName?.toLowerCase(),
        currentUser.merchantStoreName?.toLowerCase(),
        linkedCustomer?.registeredName.toLowerCase(),
        linkedCustomer?.tradingName.toLowerCase(),
      ].filter(Boolean);

      const invCustomerName = (inv.customerName || '').toLowerCase();
      const invTradingName = (inv.customerTradingName || '').toLowerCase();

      return targetCustomerNames.some((name) => name && (invCustomerName.includes(name) || invTradingName.includes(name) || name.includes(invCustomerName)));
    });
  }, [invoices, currentUser, linkedCustomer]);

  // ------------------------------------------------------------------
  // STRICT AUTOMATIC FILTERING FOR DELIVERY NOTES
  // ------------------------------------------------------------------
  const merchantDeliveryNotes = useMemo(() => {
    if (!currentUser) return [];

    return deliveryNotes.filter((note) => {
      if (currentUser.customerId && note.customerId === currentUser.customerId) return true;
      if (linkedCustomer?.id && note.customerId === linkedCustomer.id) return true;
      if (note.merchantId && note.merchantId === currentUser.id) return true;

      const targetCustomerNames = [
        currentUser.customerName?.toLowerCase(),
        currentUser.merchantStoreName?.toLowerCase(),
        linkedCustomer?.registeredName.toLowerCase(),
        linkedCustomer?.tradingName.toLowerCase(),
      ].filter(Boolean);

      const noteCustomerName = (note.customerName || '').toLowerCase();
      return targetCustomerNames.some((name) => name && (noteCustomerName.includes(name) || name.includes(noteCustomerName)));
    });
  }, [deliveryNotes, currentUser, linkedCustomer]);

  // ------------------------------------------------------------------
  // STRICT AUTOMATIC FILTERING FOR MERCHANT ORDERS (SHARED ACROSS STORE CEO + STAFF)
  // ------------------------------------------------------------------
  const storeRelatedMerchantIds = useMemo(() => {
    const ids = new Set<string>();
    if (!liveCurrentUser) return ids;
    ids.add(liveCurrentUser.id);
    if (liveCurrentUser.linkedCeoUserId) ids.add(liveCurrentUser.linkedCeoUserId);
    (users || []).forEach((u) => {
      if (u.role !== 'merchant') return;
      if (u.linkedCeoUserId && u.linkedCeoUserId === liveCurrentUser.id) {
        ids.add(u.id);
      }
      if (
        liveCurrentUser.linkedCeoUserId &&
        u.linkedCeoUserId &&
        u.linkedCeoUserId === liveCurrentUser.linkedCeoUserId
      ) {
        ids.add(u.id);
      }
      if (liveCurrentUser.customerId && u.customerId === liveCurrentUser.customerId) {
        ids.add(u.id);
      }
    });
    return ids;
  }, [liveCurrentUser, users]);

  const myOrdersList = useMemo(() => {
    if (!liveCurrentUser) return [];
    const storeNames = [
      liveCurrentUser.merchantStoreName?.toLowerCase(),
      liveCurrentUser.customerName?.toLowerCase(),
      linkedCustomer?.registeredName?.toLowerCase(),
      linkedCustomer?.tradingName?.toLowerCase(),
    ].filter(Boolean) as string[];

    return (merchantOrders || []).filter((o) => {
      if (o.merchantId && storeRelatedMerchantIds.has(o.merchantId)) return true;
      if (liveCurrentUser.email && o.merchantEmail && o.merchantEmail.toLowerCase() === liveCurrentUser.email.toLowerCase()) return true;
      if (o.merchantStoreName && storeNames.includes(o.merchantStoreName.toLowerCase())) return true;
      return false;
    });
  }, [merchantOrders, liveCurrentUser, linkedCustomer, storeRelatedMerchantIds]);

  const deliveredOrdersCount = useMemo(
    () => myOrdersList.filter((o) => o.status === 'DISPATCHED' || o.status === 'DELIVERED').length,
    [myOrdersList]
  );

  const latestPreviousOrder = useMemo(() => {
    if (!myOrdersList || myOrdersList.length === 0) return null;
    return [...myOrdersList].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )[0];
  }, [myOrdersList]);

  // ------------------------------------------------------------------
  // STRICT AUTOMATIC FILTERING FOR MERCHANT CREDIT NOTES & REFUNDS
  // ------------------------------------------------------------------
  const merchantCreditNotes = useMemo(() => {
    if (!currentUser) return [];
    const merchantInvoiceIds = new Set(merchantInvoices.map((i) => i.id));
    const merchantOrderIds = new Set(myOrdersList.map((o) => o.id));
    const targetNames = [
      currentUser.customerName?.toLowerCase(),
      currentUser.merchantStoreName?.toLowerCase(),
      currentUser.name?.toLowerCase(),
      linkedCustomer?.registeredName?.toLowerCase(),
      linkedCustomer?.tradingName?.toLowerCase(),
    ].filter(Boolean) as string[];

    return (creditNotes || [])
      .filter((cn) => {
        if (cn.status === 'Voided') return false;
        if (cn.invoiceId && merchantInvoiceIds.has(cn.invoiceId)) return true;
        if (cn.merchantOrderId && merchantOrderIds.has(cn.merchantOrderId)) return true;
        if (currentUser.customerId && cn.customerId === currentUser.customerId) return true;
        if (linkedCustomer?.id && cn.customerId === linkedCustomer.id) return true;
        const cnName = (cn.customerName || '').toLowerCase();
        const cnTrade = (cn.customerTradingName || '').toLowerCase();
        return targetNames.some(
          (t) => cnName === t || cnTrade === t || (cnName && (cnName.includes(t) || t.includes(cnName)))
        );
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [creditNotes, merchantInvoices, myOrdersList, currentUser, linkedCustomer]);

  const totalCreditedValue = useMemo(
    () => merchantCreditNotes.reduce((acc, cn) => acc + (Number(cn.grandTotal) || 0), 0),
    [merchantCreditNotes]
  );

  // Financial statistics
  const totalBilled = merchantInvoices.reduce((acc, i) => acc + (Number(i.grandTotal) || 0), 0);
  const totalPaid = merchantInvoices.reduce((acc, i) => acc + (Number(i.amountPaid) || 0), 0);
  const totalBalanceDue = merchantInvoices.reduce((acc, i) => acc + (Number(i.balanceDue) || 0), 0);
  const pendingOrdersCount = myOrdersList.filter((o) => o.status === 'PENDING' || o.status === 'ACCEPTED' || o.status === 'PREPARING').length;

  const outstandingHold = useMemo(
    () =>
      evaluateMerchantOutstandingHold({
        user: liveCurrentUser,
        users,
        customers,
        invoices,
        currency: currencySymbol,
      }),
    [liveCurrentUser, users, customers, invoices, currencySymbol]
  );

  // Ordering catalog items (linked directly to all live ERP products added in Admin)
  const orderableProducts = useMemo(() => {
    return (products || []).filter((p) => Boolean(p && p.name && p.name.trim()));
  }, [products]);

  const availableCategories = useMemo(() => {
    const catSet = new Set<string>();
    (categories || []).forEach((c) => {
      if (c && c.trim()) catSet.add(c.trim());
    });
    orderableProducts.forEach((p) => {
      if (p.category && p.category.trim()) catSet.add(p.category.trim());
    });
    return ['ALL', ...Array.from(catSet)];
  }, [categories, orderableProducts]);

  useEffect(() => {
    if (catalogCategory !== 'ALL' && !availableCategories.includes(catalogCategory)) {
      setCatalogCategory('ALL');
    }
  }, [availableCategories, catalogCategory]);

  // Helper to determine currently active size option for a product card
  const getSelectedSizeForProduct = (prod: Product): ProductSizeOption => {
    const sizes = getProductSizes(prod);
    const selectedId = selectedSizePerProduct[prod.id];
    if (selectedId) {
      const found = sizes.find((s) => s.id === selectedId);
      if (found) return found;
    }
    return sizes.find((s) => s.isDefault) || sizes[0];
  };

  const handleSelectSize = (prodId: string, sizeId: string) => {
    setSelectedSizePerProduct((prev) => ({ ...prev, [prodId]: sizeId }));
  };

  const toggleShowAllSizes = (prodId: string) => {
    setShowAllSizesMap((prev) => ({ ...prev, [prodId]: !prev[prodId] }));
  };

  // Filter products by category & search query
  const filteredCatalogProducts = useMemo(() => {
    return orderableProducts.filter((p) => {
      const matchCat = catalogCategory === 'ALL' || (p.category || '').trim() === catalogCategory;
      const q = catalogSearch.toLowerCase().trim();
      const sizes = getProductSizes(p);
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q)) ||
        sizes.some((s) => s.name.toLowerCase().includes(q) || s.dimensions.toLowerCase().includes(q) || s.packSpec.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });
  }, [orderableProducts, catalogCategory, catalogSearch]);

  const getItemSupplyFormat = (itemKey: string): SupplyFormatOption => {
    return itemSupplyFormats[itemKey] || defaultSupplyFormat;
  };

  const handleSetItemSupplyFormat = (itemKey: string, format: SupplyFormatOption) => {
    setItemSupplyFormats((prev) => ({ ...prev, [itemKey]: format }));
  };

  const handleSwitchDefaultSupplyFormat = (format: SupplyFormatOption) => {
    setDefaultSupplyFormat(format);
    setItemSupplyFormats((prev) => {
      const next: Record<string, SupplyFormatOption> = {};
      Object.keys(prev).forEach((k) => {
        next[k] = format;
      });
      return next;
    });
    if (format === 'Frozen (Retail Distribution)') {
      setColdChainRequired(true);
    }
  };

  // Calculate order items and total with precise size specifications & supply format
  const selectedOrderItems: MerchantOrderItem[] = useMemo(() => {
    const list: MerchantOrderItem[] = [];
    Object.entries(orderQuantities).forEach(([itemKey, qty]) => {
      if (qty > 0) {
        const [prodId, sizeId] = itemKey.includes('___') ? itemKey.split('___') : [itemKey, ''];
        const prod = orderableProducts.find((p) => p.id === prodId);
        if (prod) {
          const sizes = getProductSizes(prod);
          const size = sizes.find((s) => s.id === sizeId) || sizes.find((s) => s.isDefault) || sizes[0];
          const resolvedRate = resolveMerchantProductRate({
            product: prod,
            size,
            user: liveCurrentUser,
            customer: linkedCustomer,
          });
          const unitPrice = resolvedRate.effectivePrice;
          const packSize = size ? `${size.shortName || size.name}${size.packSpec && size.packSpec !== size.shortName ? ` [${size.packSpec}]` : ''}` : (prod.packSize || 'Commercial Pack');
          const supplyFormat: SupplyFormatOption = itemSupplyFormats[itemKey] || defaultSupplyFormat;
          list.push({
            productId: prod.id,
            productName: prod.name,
            packSize,
            quantity: qty,
            unitPrice,
            lineTotal: Math.round(qty * unitPrice * 100) / 100,
            supplyFormat,
            notes: [
              size?.dimensions ? `Size: ${size.dimensions}` : '',
              supplyFormat === 'Frozen (Retail Distribution)' ? 'Frozen for Retail Distribution (-18°C)' : '',
            ]
              .filter(Boolean)
              .join(' · ') || undefined,
          });
        }
      }
    });
    return list;
  }, [orderQuantities, orderableProducts, itemSupplyFormats, defaultSupplyFormat, liveCurrentUser, linkedCustomer]);

  const orderDistributionMode = useMemo<'Fresh' | 'Frozen (Retail Distribution)' | 'Mixed'>(() => {
    if (selectedOrderItems.length === 0) return defaultSupplyFormat;
    const hasFrozen = selectedOrderItems.some((it) => it.supplyFormat === 'Frozen (Retail Distribution)');
    const hasFresh = selectedOrderItems.some((it) => it.supplyFormat !== 'Frozen (Retail Distribution)');
    if (hasFrozen && hasFresh) return 'Mixed';
    return hasFrozen ? 'Frozen (Retail Distribution)' : 'Fresh';
  }, [selectedOrderItems, defaultSupplyFormat]);

  const orderSubtotal = selectedOrderItems.reduce((acc, it) => acc + it.lineTotal, 0);
  const orderTotal = orderSubtotal; // Zero-rated / staple food exemption default
  const totalPackCount = selectedOrderItems.reduce((acc, it) => acc + it.quantity, 0);

  const moqCheck = useMemo(
    () =>
      evaluateMerchantOrderMOQ({
        items: selectedOrderItems,
        products,
        user: liveCurrentUser,
        settings: normalizedSettings,
        currency: currencySymbol,
      }),
    [selectedOrderItems, products, liveCurrentUser, normalizedSettings, currencySymbol]
  );

  const handleQtyChange = (prodId: string, sizeId: string, delta: number) => {
    const itemKey = `${prodId}___${sizeId}`;
    setOrderQuantities((prev) => {
      const cur = prev[itemKey] || 0;
      const next = Math.max(0, cur + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemKey];
        return copy;
      }
      return { ...prev, [itemKey]: next };
    });
  };

  const handleSetExactQty = (prodId: string, sizeId: string, rawValue: string) => {
    const itemKey = `${prodId}___${sizeId}`;
    const parsed = Math.max(0, parseInt(rawValue, 10) || 0);
    setOrderQuantities((prev) => {
      if (parsed === 0) {
        const copy = { ...prev };
        delete copy[itemKey];
        return copy;
      }
      return { ...prev, [itemKey]: parsed };
    });
  };

  const handleQuickAddQty = (prodId: string, sizeId: string, delta: number) => {
    const itemKey = `${prodId}___${sizeId}`;
    setOrderQuantities((prev) => {
      const cur = prev[itemKey] || 0;
      return { ...prev, [itemKey]: cur + delta };
    });
  };

  const handleRemoveOrderItem = (itemKey: string) => {
    setOrderQuantities((prev) => {
      const copy = { ...prev };
      delete copy[itemKey];
      return copy;
    });
  };

  const handleRepeatPreviousOrder = (order: MerchantOrder) => {
    if (!order || !order.items || order.items.length === 0) return;
    const newQuantities: Record<string, number> = {};
    const newFormats: Record<string, SupplyFormatOption> = {};
    order.items.forEach((item) => {
      const prod = orderableProducts.find(
        (p) => p.id === item.productId || p.name.toLowerCase() === item.productName.toLowerCase()
      );
      if (prod) {
        const sizes = getProductSizes(prod);
        const matchedSize =
          sizes.find(
            (s) =>
              item.packSize &&
              (item.packSize.includes(s.shortName || '') || item.packSize.includes(s.name))
          ) || sizes[0];
        const key = `${prod.id}___${matchedSize.id}`;
        newQuantities[key] = (newQuantities[key] || 0) + item.quantity;
        if (item.supplyFormat) {
          newFormats[key] = item.supplyFormat;
        }
      }
    });
    setOrderQuantities(newQuantities);
    setItemSupplyFormats(newFormats);
    if (order.distributionMode === 'Frozen (Retail Distribution)') {
      setDefaultSupplyFormat('Frozen (Retail Distribution)');
    }
    setOrderNotice(
      `⚡ Pre-filled ${Object.keys(newQuantities).length} item lines from Order #${order.orderNumber}. Adjust quantities or Fresh/Frozen format as needed.`
    );
    setTimeout(() => setOrderNotice(null), 6000);
  };

  const handleSelectDeliveryPreset = (preset: 'tomorrow' | 'twoDays' | 'threeDays' | 'custom') => {
    if (preset === 'tomorrow' && deliveryConstraint.enforced && !deliveryConstraint.isTomorrowAvailable) {
      setOrderNotice(deliveryConstraint.message);
      setTimeout(() => setOrderNotice(null), 6000);
      return;
    }
    setDeliveryPreset(preset);
    const baseToday = deliveryConstraint.todayDate;
    if (preset === 'tomorrow') {
      setRequestedDeliveryDate(addDaysToYYYYMMDD(baseToday, 1));
    } else if (preset === 'twoDays') {
      setRequestedDeliveryDate(addDaysToYYYYMMDD(baseToday, 2));
    } else if (preset === 'threeDays') {
      setRequestedDeliveryDate(addDaysToYYYYMMDD(baseToday, 3));
    }
  };

  const handlePlaceOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (outstandingHold.blocked) {
      setOrderNotice(
        isStaffMerchant ? outstandingHold.staffMessage : outstandingHold.message
      );
      setTimeout(() => setOrderNotice(null), 8000);
      return;
    }
    if (!portalAccess.orderingAllowed) {
      setOrderNotice(portalAccess.message);
      setTimeout(() => setOrderNotice(null), 6000);
      return;
    }
    if (deliveryConstraint.enforced && !deliveryConstraint.valid) {
      setOrderNotice(deliveryConstraint.message);
      setTimeout(() => setOrderNotice(null), 6000);
      return;
    }
    if (selectedOrderItems.length === 0) {
      setOrderNotice('Please select at least one bakery product and choose a size to place an order.');
      setTimeout(() => setOrderNotice(null), 5000);
      return;
    }
    if (moqCheck.enforced && !moqCheck.valid) {
      setOrderNotice(`Minimum Order Requirement: ${moqCheck.violations.join(' · ')}`);
      setTimeout(() => setOrderNotice(null), 7000);
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const hasFrozenItems = selectedOrderItems.some(
        (it) => it.supplyFormat === 'Frozen (Retail Distribution)'
      );
      const created = await createMerchantOrder({
        merchantId: currentUser?.id,
        merchantName: currentUser?.name || 'Commercial Merchant',
        merchantStoreName: customerDisplayName,
        merchantEmail: currentUser?.email || 'orders@savoure.co.za',
        merchantPhone: currentUser?.merchantPhone || currentUser?.phone || '061 364 5712',
        branch: selectedBranch,
        deliveryAddress: deliveryAddress.trim() || 'Store Direct Delivery',
        requestedDeliveryDate,
        distributionMode: orderDistributionMode,
        items: selectedOrderItems,
        subtotal: orderSubtotal,
        vat: 0,
        total: orderTotal,
        specialInstructions: [
          orderNotes.trim(),
          hasFrozenItems
            ? `Supply Format: ${orderDistributionMode} — Retail Distribution Frozen Packs (-18°C)`
            : '',
          coldChainRequired ? 'Cold-Chain Refrigerated Transit Requested (-18°C / +4°C)' : '',
        ]
          .filter(Boolean)
          .join(' | '),
      });

      setOrderQuantities({});
      setItemSupplyFormats({});
      setOrderNotes('');
      setConfirmedOrder(created);
      setOrderSuccessBanner(
        `🎉 Order #${created.orderNumber} successfully received! Live dispatch ticket generated.`
      );
      setTimeout(() => setOrderSuccessBanner(null), 8000);
    } catch (err: any) {
      setOrderNotice(err?.message || 'Failed to submit order. Please try again or WhatsApp dispatch.');
      setTimeout(() => setOrderNotice(null), 6000);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Hidden-iframe printable Credit Note generator (no popup/window.open needed)
  const handlePrintCreditNoteDoc = (cn: CreditNote) => {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Credit Note ${esc(cn.creditNoteNumber)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 36px; color: #1E0F07; }
          .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2B150A; padding-bottom: 16px; margin-bottom: 20px; }
          .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.04em; color: #2B150A; }
          .sub { font-size: 12px; color: #66483B; margin-top: 4px; }
          .doc-title { text-align: right; }
          .doc-title h1 { margin: 0; font-size: 20px; text-transform: uppercase; letter-spacing: 0.08em; color: #9F1239; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; font-size: 12px; background: #FBF7F1; padding: 14px; border: 1px solid #E8D9CD; border-radius: 8px; }
          .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #8D5037; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
          th { background: #2B150A; color: #fff; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
          td { border-bottom: 1px solid #E8D9CD; padding: 9px 10px; }
          .num { text-align: right; font-variant-numeric: tabular-nums; }
          .totals { margin-top: 18px; width: 280px; margin-left: auto; font-size: 13px; }
          .totals-row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #E8D9CD; }
          .totals-grand { font-weight: 800; font-size: 15px; color: #9F1239; border-bottom: 2px solid #2B150A; padding-top: 8px; }
          .footer-note { margin-top: 28px; font-size: 11px; color: #66483B; border-top: 1px solid #E8D9CD; padding-top: 12px; }
        </style>
      </head>
      <body>
        <div class="top">
          <div>
            <div class="brand">${esc(company?.tradingName || company?.companyName || 'Savouré Artisanal Bakery')}</div>
            <div class="sub">${esc(company?.address || '')}</div>
            ${company?.vatNumber ? `<div class="sub">VAT Reg: ${esc(company.vatNumber)}</div>` : ''}
          </div>
          <div class="doc-title">
            <h1>${cn.type === 'REFUND' ? 'Refund Note' : 'Credit Note'}</h1>
            <div class="sub"><strong>${esc(cn.creditNoteNumber)}</strong></div>
            <div class="sub">Issued: ${esc(cn.issueDate)} · Status: ${esc(cn.status)}</div>
          </div>
        </div>
        <div class="meta-grid">
          <div>
            <div class="label">Issued To</div>
            <div style="font-weight:700;margin-top:4px;">${esc(cn.customerName)}</div>
            ${cn.branchName ? `<div>Branch: ${esc(cn.branchName)}</div>` : ''}
            ${cn.customerVat ? `<div>VAT: ${esc(cn.customerVat)}</div>` : ''}
          </div>
          <div>
            <div class="label">Credit Reference &amp; Settlement</div>
            <div style="margin-top:4px;"><strong>Reference:</strong> ${esc(cn.invoiceNumber || cn.merchantOrderNumber || 'Account Credit')}</div>
            <div><strong>Reason:</strong> ${esc(cn.reason)}</div>
            <div><strong>Settlement:</strong> ${esc(cn.settlementMethod)}</div>
            ${cn.refundReference ? `<div><strong>Refund Ref:</strong> ${esc(cn.refundReference)}</div>` : ''}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th>Pack Spec</th>
              <th class="num">Qty</th>
              <th class="num">Unit Price</th>
              <th class="num">Total (${esc(currencySymbol)})</th>
            </tr>
          </thead>
          <tbody>
            ${(cn.items || [])
              .map(
                (it) => `
              <tr>
                <td><strong>${esc(it.description)}</strong>${it.sku ? ` <span style="color:#8D5037;font-size:11px;">(${esc(it.sku)})</span>` : ''}</td>
                <td>${esc(it.packSize || 'Standard')}</td>
                <td class="num">${Number(it.quantity) || 0}</td>
                <td class="num">${esc(currencySymbol)} ${(Number(it.unitPrice) || 0).toFixed(2)}</td>
                <td class="num"><strong>-${esc(currencySymbol)} ${(Number(it.total) || 0).toFixed(2)}</strong></td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
        <div class="totals">
          <div class="totals-row"><span>Subtotal</span><span>-${esc(currencySymbol)} ${(Number(cn.subtotal) || 0).toFixed(2)}</span></div>
          <div class="totals-row"><span>VAT</span><span>-${esc(currencySymbol)} ${(Number(cn.vatTotal) || 0).toFixed(2)}</span></div>
          <div class="totals-row totals-grand"><span>Total Credited</span><span>-${esc(currencySymbol)} ${(Number(cn.grandTotal) || 0).toFixed(2)}</span></div>
        </div>
        ${cn.notes ? `<div class="footer-note"><strong>Notes:</strong> ${esc(cn.notes)}</div>` : ''}
      </body>
      </html>
    `);
    doc.close();
    iframe.contentWindow?.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      document.body.removeChild(iframe);
    }, 350);
  };

  // Digital Signature Canvas Handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    setHasDrawn(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1E0F07';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSavePodSignature = async () => {
    if (!podNote) return;
    if (!recipientName.trim()) {
      setPodError('Please enter recipient full name.');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) {
      setPodError('Please provide a digital signature.');
      return;
    }

    try {
      const sigData = canvas.toDataURL('image/png');
      await savePOD(podNote.id, {
        podSignature: sigData,
        podReceivedBy: recipientName.trim(),
        notes: podNotes.trim(),
      });
      setPodNote(null);
      clearCanvas();
      setOrderSuccessBanner('Proof of Delivery (POD) signed and submitted successfully.');
      setTimeout(() => setOrderSuccessBanner(null), 6000);
    } catch (e: any) {
      setPodError(e.message || 'Failed to submit POD signature');
    }
  };

  const unpaidInvoicesCount = merchantInvoices.filter((i) => (Number(i.balanceDue) || 0) > 0 && i.status !== 'Paid').length;
  const overdueInvoicesCount = merchantInvoices.filter((i) => i.status === 'Overdue').length;
  const unsignedPodCount = merchantDeliveryNotes.filter((n) => !n.podSignature).length;

  const merchantSubmissionsList = useMemo(() => {
    const storeLower = (customerDisplayName || '').trim().toLowerCase();
    const emailLower = (currentUser?.email || '').trim().toLowerCase();
    const myCustomerId = linkedCustomer?.id || currentUser?.customerId || '';
    const myInvoiceIds = new Set(merchantInvoices.map((inv) => inv.id));

    return (merchantPaymentSubmissions || [])
      .filter((sub) => {
        if (currentUser?.id && sub.merchantId === currentUser.id) return true;
        if (myCustomerId && sub.customerId === myCustomerId) return true;
        if (sub.invoiceId && myInvoiceIds.has(sub.invoiceId)) return true;
        if (emailLower && sub.merchantEmail && sub.merchantEmail.toLowerCase() === emailLower) return true;
        if (
          storeLower &&
          ((sub.merchantStoreName && sub.merchantStoreName.toLowerCase() === storeLower) ||
            (sub.customerName && sub.customerName.toLowerCase() === storeLower))
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }, [merchantPaymentSubmissions, currentUser, linkedCustomer, customerDisplayName, merchantInvoices]);

  const pendingPaymentsCount = merchantSubmissionsList.filter((s) => s.status === 'PENDING').length;

  const navigateToTab = (tab: MerchantPortalTab) => {
    if (isStaffMerchant && !STAFF_ALLOWED_TABS.includes(tab)) {
      setActiveTab('home');
      setShowAccountMenu(false);
      return;
    }
    setActiveTab(tab);
    setShowAccountMenu(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenOrderDeskFromHome = (options?: {
    layout?: 'cards' | 'matrix';
    supplyFormat?: 'Fresh' | 'Frozen (Retail Distribution)';
    repeatLatest?: boolean;
  }) => {
    if (options?.layout) {
      setCatalogLayout(options.layout);
    }
    if (options?.supplyFormat) {
      handleSwitchDefaultSupplyFormat(options.supplyFormat);
    }
    if (options?.repeatLatest && latestPreviousOrder) {
      handleRepeatPreviousOrder(latestPreviousOrder);
    }
    navigateToTab('place-order');
  };

  const handleOpenMyOrdersFromHome = (filter?: 'ALL' | 'PENDING') => {
    setOrderStatusFilter(filter || 'ALL');
    navigateToTab('my-orders');
  };

  const handleOpenInvoicesFromHome = (filter?: 'ALL' | 'Pending' | 'Overdue') => {
    if (isStaffMerchant) return;
    setInvoiceStatusFilter(filter || 'ALL');
    navigateToTab('invoices');
  };

  const handleOpenPayForInvoice = (invoiceId?: string) => {
    if (isStaffMerchant) return;
    setPreselectedPaymentInvoiceId(invoiceId || null);
    navigateToTab('payments');
  };

  const handleDownloadMerchantPriceList = () => {
    if (isStaffMerchant || !liveCurrentUser) return;
    // Merchants strictly receive ONLY their Special Contract Price List or Standard Wholesale Price List — NEVER Retail
    const allowedMode = resolveMerchantAllowedPriceListMode(liveCurrentUser, linkedCustomer);
    const savedNotes = company?.priceListNotes?.[allowedMode];
    const html = buildPriceListHtml(
      {
        mode: allowedMode,
        products: products || [],
        company,
        merchantSettings,
        selectedMerchantUser: allowedMode === 'special' ? liveCurrentUser : null,
        selectedCustomer: allowedMode === 'special' ? linkedCustomer : null,
        allCustomers: customers || [],
        showStandardPriceColumn: allowedMode === 'special',
        showMoqColumn: true,
        showVatColumn: true,
        notes: Array.isArray(savedNotes) ? savedNotes : [],
        viewerRole: 'merchant',
      },
      'print'
    );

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
      return;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 2500);
      }
    }, 260);
  };

  const ALL_WORKSPACE_TABS: Array<{
    id: Exclude<MerchantPortalTab, 'home'>;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'place-order', label: 'Order Desk', shortLabel: 'Order Desk', icon: ShoppingBag },
    { id: 'my-orders', label: 'My Orders', shortLabel: 'Orders', icon: Package, count: myOrdersList.length },
    { id: 'delivery-notes', label: 'Delivery Notes & POD', shortLabel: 'Deliveries', icon: Truck, count: merchantDeliveryNotes.length },
    { id: 'invoices', label: 'Tax Invoices', shortLabel: 'Invoices', icon: FileText, count: merchantInvoices.length },
    { id: 'payments', label: 'Payments & POP', shortLabel: 'Payments', icon: CreditCard, count: pendingPaymentsCount > 0 ? pendingPaymentsCount : undefined },
    { id: 'credit-notes', label: 'Credit Notes', shortLabel: 'Credits', icon: RotateCcw, count: merchantCreditNotes.length },
    { id: 'reports', label: 'Reports & Statements', shortLabel: 'Reports', icon: BarChart3, count: merchantReports.length },
  ];

  const WORKSPACE_TABS = isStaffMerchant
    ? ALL_WORKSPACE_TABS.filter((t) => t.id === 'place-order' || t.id === 'my-orders')
    : ALL_WORKSPACE_TABS;

  const activeWorkspaceMeta = WORKSPACE_TABS.find((t) => t.id === activeTab);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#23140C] flex flex-col font-sans selection:bg-[#B86643] selection:text-white">
      {/* Backdrop for open account popover */}
      {showAccountMenu && (
        <div
          className="fixed inset-0 z-30 bg-black/20 sm:bg-transparent"
          onClick={() => setShowAccountMenu(false)}
          aria-hidden="true"
        />
      )}

      {/* ===================================================================== */}
      {/* 1. CLEAN SINGLE-ROW EXECUTIVE TOP BAR (3-ZONE CONTRACT)               */}
      {/* ===================================================================== */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200/90 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1360px] mx-auto h-14 sm:h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-Line Brand Wordmark (returns to Executive Home) */}
          <button
            type="button"
            onClick={() => navigateToTab('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer group"
            aria-label="Savouré Merchant Portal Home"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#391E0F] to-[#1A0F0A] border border-[#CC8468]/45 flex items-center justify-center shrink-0">
              <span className="font-serif font-bold text-lg text-[#E5A983] leading-none">S</span>
            </div>
            <span className="font-serif text-lg font-bold tracking-tight text-[#23140C] group-hover:text-[#9D4D32] transition-colors">
              Savouré
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Text Navigation Links (Desktop) */}
          <nav
            aria-label="Primary Merchant Navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium"
          >
            {(isStaffMerchant
              ? [
                  { id: 'home' as const, label: 'Home' },
                  { id: 'place-order' as const, label: 'Order Desk' },
                  { id: 'my-orders' as const, label: 'My Orders' },
                ]
              : [
                  { id: 'home' as const, label: 'Home' },
                  { id: 'place-order' as const, label: 'Order Desk' },
                  { id: 'my-orders' as const, label: 'My Orders' },
                  { id: 'invoices' as const, label: 'Invoices' },
                  { id: 'payments' as const, label: 'Payments' },
                  { id: 'reports' as const, label: 'Reports' },
                ]
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#23140C] font-semibold'
                      : 'text-stone-500 hover:text-[#23140C]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#B86643]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Focused Utility & Account Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  setShowAccountMenu(false);
                  setShowClientPushModal(true);
                }}
                className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 px-2.5 sm:px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#B86643] text-[#23140C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Phone Push Alerts"
                aria-label="Phone Push Alerts"
              >
                <Bell className="w-4 h-4 text-[#B86643] shrink-0" />
                <span className="hidden sm:inline">Push Alerts</span>
              </button>
            )}

            {/* Account Profile Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAccountMenu((prev) => !prev)}
                aria-label="Merchant account menu"
                aria-expanded={showAccountMenu}
                className={`flex items-center gap-2 min-h-[42px] sm:min-h-0 px-1.5 sm:px-2.5 py-1 rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showAccountMenu
                    ? 'bg-[#23140C] border-[#23140C] text-white'
                    : 'bg-white border-stone-200 hover:border-[#B86643] text-[#23140C]'
                }`}
              >
                <div className="w-7 h-7 rounded-lg bg-[#23140C] border border-[#CC8468]/45 flex items-center justify-center font-serif font-bold text-xs text-[#E5A983] uppercase shrink-0">
                  {customerDisplayName.charAt(0)}
                </div>
                <span className="hidden lg:inline text-xs font-semibold max-w-[140px] truncate">
                  {customerDisplayName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 ${
                    showAccountMenu ? 'text-[#E5A983]' : 'text-stone-400'
                  }`}
                />
              </button>

              {showAccountMenu && (
                <div className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-64 bg-white border border-stone-200 rounded-2xl shadow-xl py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-stone-100">
                    <div className="font-serif font-bold text-sm text-[#23140C] truncate">
                      {customerDisplayName}
                    </div>
                    <div className="text-[11px] font-medium text-[#9D4D32] mt-0.5">
                      {isStaffMerchant ? 'Staff · Ordering & Tracking' : 'Accounts Team · Full Access'}
                    </div>
                    <div className="text-xs text-stone-500 truncate mt-0.5">
                      {currentBranch}
                      {currentUser?.email ? ` · ${currentUser.email}` : ''}
                    </div>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => navigateToTab('home')}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#23140C] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <LayoutGrid className="w-4 h-4 text-[#B86643]" />
                      <span>Portal Home &amp; Subcategories</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        refreshData();
                      }}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#23140C] hover:bg-stone-50 rounded-xl flex items-center justify-between gap-2 font-medium cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <RefreshCw
                          className={`w-4 h-4 text-[#B86643] ${
                            syncStatus === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Refresh Account Data</span>
                      </span>
                      {lastSynced && (
                        <span className="text-[10px] font-mono text-stone-400">{lastSynced}</span>
                      )}
                    </button>

                    {currentUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountMenu(false);
                          setShowClientPushModal(true);
                        }}
                        className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#23140C] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                      >
                        <Bell className="w-4 h-4 text-[#B86643]" />
                        <span>Phone Push Alerts</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        onBackToWebsite();
                      }}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#23140C] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <Globe className="w-4 h-4 text-[#B86643]" />
                      <span>Public Storefront</span>
                    </button>

                    <div className="pt-1 mt-1 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountMenu(false);
                          logout();
                        }}
                        className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-rose-600 hover:bg-rose-50 rounded-xl flex items-center gap-2.5 font-semibold cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-rose-500" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {currentUser && (
              <PushNotificationModal
                isOpen={showClientPushModal}
                onClose={() => setShowClientPushModal(false)}
                audience="client"
                userId={currentUser.id}
                userName={currentUser.merchantStoreName || currentUser.name}
                userEmail={currentUser.email}
                restrictedStaffClient={isStaffMerchant}
              />
            )}
          </div>
        </div>

        {/* Compact Test Mode Notice */}
        <div
          role="status"
          className="bg-red-600 text-white border-t border-red-700/80 px-4 py-1.5"
        >
          <div className="max-w-[1360px] mx-auto flex items-center justify-center gap-2 text-center text-[11px] sm:text-xs leading-snug">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-100" />
            <span>
              <strong className="font-bold tracking-wide uppercase">Test Mode:</strong>{' '}
              This portal is currently in test mode — any changes or orders made are null and void.
            </span>
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="flex-1 max-w-[1360px] mx-auto w-full px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-12 space-y-6">
        {/* Account On Hold — Outstanding Balance Limit Reached Banner */}
        {outstandingHold.blocked && (
          <div className="p-4 sm:p-5 rounded-2xl bg-red-50 border border-red-300 text-red-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-xs">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-red-900">
                  Ordering Temporarily On Hold — Account Settlement Required
                </div>
                <p className="text-xs text-red-800 mt-1 leading-relaxed">
                  {isStaffMerchant ? outstandingHold.staffMessage : outstandingHold.message}
                </p>
                {!isStaffMerchant && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-red-900 font-semibold">
                    <span>
                      Outstanding: {currencySymbol}{' '}
                      {outstandingHold.outstandingBalance.toLocaleString('en-ZA', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="text-red-300">·</span>
                    <span>
                      Hold Limit: {currencySymbol}{' '}
                      {outstandingHold.limit.toLocaleString('en-ZA', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}
              </div>
            </div>
            {!isStaffMerchant && (
              <button
                type="button"
                onClick={() => setActiveTab('payments')}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>Pay &amp; Submit POP</span>
              </button>
            )}
          </div>
        )}

        {/* Portal Ordering Window Alert Banner (portal stays open 24/7 for browsing, invoices, PODs & draft carts) */}
        {!portalAccess.orderingAllowed && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  {portalAccess.reasonCode === 'MANUAL_LOCKDOWN'
                    ? 'New Order Submissions Temporarily Paused — Portal Access Open 24/7'
                    : 'Ordering Window Currently Closed — Portal & Cart Preparation Open'}
                </div>
                <p className="text-xs text-amber-900 mt-0.5">
                  {portalAccess.message}{' '}
                  {portalAccess.nextOpenText ? `Next ordering window opens ${portalAccess.nextOpenText}.` : ''}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-amber-900 shrink-0">
              {portalAccess.currentDayLabel}: {portalAccess.todayWindowText}
            </span>
          </div>
        )}

        {/* Success Banner */}
        {orderSuccessBanner && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{orderSuccessBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setOrderSuccessBanner(null)}
              aria-label="Dismiss notice"
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ===================================================================== */}
        {/* HOME VIEW: EXECUTIVE WELCOME HERO + ACCOUNT SUMMARY + SUBCATEGORY TILES */}
        {/* ===================================================================== */}
        {activeTab === 'home' && (
          <MerchantPortalHome
            accessLevel={merchantAccessLevel}
            customerDisplayName={customerDisplayName}
            contactPersonName={currentUser?.name}
            currentBranch={currentBranch}
            currencySymbol={currencySymbol}
            portalAccess={portalAccess}
            specialRateCount={specialRateSummary.customRateCount}
            specialDiscountPercent={specialRateSummary.discountPercent}
            pendingOrdersCount={pendingOrdersCount}
            totalOrdersCount={myOrdersList.length}
            deliveredOrdersCount={deliveredOrdersCount}
            totalBilled={totalBilled}
            totalPaid={totalPaid}
            totalBalanceDue={totalBalanceDue}
            invoicesCount={merchantInvoices.length}
            unpaidInvoicesCount={unpaidInvoicesCount}
            overdueInvoicesCount={overdueInvoicesCount}
            creditNotesCount={merchantCreditNotes.length}
            totalCreditedValue={totalCreditedValue}
            deliveryNotesCount={merchantDeliveryNotes.length}
            unsignedPodCount={unsignedPodCount}
            reportsCount={merchantReports.length}
            pendingPaymentsCount={pendingPaymentsCount}
            productCount={orderableProducts.length}
            latestPreviousOrder={latestPreviousOrder}
            onOpenOrderDesk={handleOpenOrderDeskFromHome}
            onOpenMyOrders={handleOpenMyOrdersFromHome}
            onOpenDeliveryNotes={() => navigateToTab('delivery-notes')}
            onOpenInvoices={handleOpenInvoicesFromHome}
            onOpenPayments={() => handleOpenPayForInvoice()}
            onOpenCreditNotes={() => navigateToTab('credit-notes')}
            onOpenReports={() => navigateToTab('reports')}
            onOpenPushAlerts={() => setShowClientPushModal(true)}
            onBackToWebsite={onBackToWebsite}
          />
        )}

        {/* ===================================================================== */}
        {/* ACTIVE SUBCATEGORY BREADCRUMB & QUICK WORKSPACE SWITCHER              */}
        {/* ===================================================================== */}
        {activeTab !== 'home' && (
          <div className="space-y-3 pb-4 border-b border-stone-200/90">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Left: Back to Home + Breadcrumb */}
              <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                <button
                  type="button"
                  onClick={() => navigateToTab('home')}
                  className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#23140C] border border-stone-200 hover:border-[#B86643] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#B86643] group-hover:-translate-x-0.5 transition-transform" />
                  <span>Portal Home</span>
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span className="font-serif font-bold text-[#23140C] truncate">
                  {activeWorkspaceMeta?.label || 'Workspace'}
                </span>
              </div>

              {/* Right: Compact Account Context Readout */}
              <div className="hidden lg:flex items-center gap-3 text-xs text-stone-500 whitespace-nowrap shrink-0">
                <span>{customerDisplayName}</span>
                <span aria-hidden="true" className="text-stone-300">
                  ·
                </span>
                {isStaffMerchant ? (
                  <span className="font-medium text-[#9D4D32]">Staff Ordering Desk</span>
                ) : (
                  <span className="font-mono tabular-nums">
                    Balance:{' '}
                    <strong className={totalBalanceDue > 0 ? 'text-amber-800' : 'text-emerald-700'}>
                      {currencySymbol} {totalBalanceDue.toFixed(2)}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {/* Clean Segmented Subcategory Switcher */}
            <div
              role="tablist"
              aria-label="Switch Merchant Portal workspace"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1"
            >
              {WORKSPACE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => navigateToTab(tab.id)}
                    className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#23140C] text-[#FAF7F2]'
                        : 'bg-white border border-stone-200 text-[#3B2316] hover:border-[#B86643] hover:bg-stone-50'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E5A983]' : 'text-[#B86643]'}`} />
                    <span>{tab.shortLabel}</span>
                    {typeof tab.count === 'number' && tab.count > 0 && (
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          isActive ? 'text-[#E5A983]' : 'text-stone-400'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 1: PLACE NEW ORDER (DUAL-VIEW & REFINED LEDGER)  */}
        {/* ---------------------------------------------------- */}
        {activeTab === 'place-order' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Product Catalog & Fast Ordering */}
            <div className="lg:col-span-8 space-y-5">
              {/* 1. Quick Re-order Banner (if previous order exists) */}
              {latestPreviousOrder && (
                <div className="p-4 sm:p-5 rounded-3xl bg-linear-to-r from-[#2B150A] via-[#3A1E10] to-[#2B150A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md border border-[#DE9E74]/20 relative overflow-hidden">
                  <div className="absolute right-0 top-0 bottom-0 w-48 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#CC8468]/15 via-transparent to-transparent pointer-events-none" />
                  <div className="flex items-center gap-3.5 relative z-10">
                    <div className="w-11 h-11 rounded-2xl bg-[#CC8468]/20 border border-[#CC8468]/40 flex items-center justify-center shrink-0">
                      <RotateCcw className="w-5 h-5 text-[#DE9E74]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#DE9E74]">
                          Instant Standing Re-Order
                        </span>
                        <span className="text-white/40">·</span>
                        <span className="text-xs font-mono text-white/90 font-semibold">
                          #{latestPreviousOrder.orderNumber}
                        </span>
                      </div>
                      <p className="text-xs text-white/80 mt-0.5">
                        Repeat order from {new Date(latestPreviousOrder.createdAt).toLocaleDateString()} ({latestPreviousOrder.items?.length || 0} items · <span className="font-mono font-bold text-white">R {latestPreviousOrder.total?.toFixed(2)}</span>)
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRepeatPreviousOrder(latestPreviousOrder)}
                    className="relative z-10 px-4 py-2.5 rounded-xl bg-[#CC8468] hover:bg-[#DE9E74] text-[#1E0F07] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm hover:scale-[1.02]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Pre-Fill This Order</span>
                  </button>
                </div>
              )}

              {/* 2. Catalog Card Header & Filters */}
              <div className="bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E8D9CD]">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A]">
                        Artisanal Wholesale Order Desk
                      </h2>
                      <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Live Oven Queue
                      </span>
                    </div>
                    <p className="text-xs text-[#66483B] mt-0.5">
                      Direct bakery dispatch with temp-controlled cold chain logistics across South Africa.
                    </p>
                    {(moqCheck.enforced || normalizedSettings.enforceLoginHours || normalizedSettings.enforceNextDayCutoff) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FBF7F1] border border-[#E8D9CD] text-[#75412E] font-medium">
                          <Clock className="w-3 h-3 text-[#CC8468]" />
                          <span>Ordering: {portalAccess.todayWindowText}</span>
                        </span>
                        {normalizedSettings.enforceNextDayCutoff && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FBF7F1] border border-[#E8D9CD] text-[#75412E] font-medium">
                            <Truck className="w-3 h-3 text-[#CC8468]" />
                            <span>
                              Next-Day Cutoff: {normalizedSettings.nextDayCutoffTime}
                            </span>
                          </span>
                        )}
                        {moqCheck.enforced && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 font-semibold">
                            <Scale className="w-3 h-3 text-amber-700" />
                            <span>
                              MOQ Active
                              {moqCheck.effectiveMinOrderQty > 0 ? ` · Min ${moqCheck.effectiveMinOrderQty} total packs` : ''}
                              {moqCheck.effectiveGlobalLineQty > 0 ? ` · Min ${moqCheck.effectiveGlobalLineQty}/SKU` : ''}
                              {moqCheck.effectiveMinOrderValue > 0 ? ` · Min ${currencySymbol} ${moqCheck.effectiveMinOrderValue.toFixed(0)}` : ''}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* View Mode Switcher: Cards vs Matrix + Download Wholesale/Special Price List (Accounts Team Only) */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start md:self-center">
                    {!isStaffMerchant && (
                      <button
                        type="button"
                        onClick={handleDownloadMerchantPriceList}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FBF7F1] border border-[#BD896E]/40 text-[#2B150A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        title={
                          specialRateSummary.hasAnySpecialPricing
                            ? 'Download your live Special Contract Price List (PDF / Print)'
                            : 'Download your live Wholesale Price List (PDF / Print)'
                        }
                      >
                        <Download className="w-3.5 h-3.5 text-[#B86643]" />
                        <span>
                          {specialRateSummary.hasAnySpecialPricing ? 'My Special Price List' : 'Wholesale Price List'}
                        </span>
                      </button>
                    )}

                    <div className="flex items-center bg-[#FBF7F1] p-1 rounded-2xl border border-[#BD896E]/30">
                      <button
                        type="button"
                        onClick={() => setCatalogLayout('cards')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          catalogLayout === 'cards'
                            ? 'bg-[#2B150A] text-white shadow-xs'
                            : 'text-[#66483B] hover:text-[#1E0F07]'
                        }`}
                        title="Visual product cards view"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Visual Cards</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatalogLayout('matrix')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          catalogLayout === 'matrix'
                            ? 'bg-[#2B150A] text-white shadow-xs'
                            : 'text-[#66483B] hover:text-[#1E0F07]'
                        }`}
                        title="Express tabular matrix for high-speed commercial procurement"
                      >
                        <TableProperties className="w-3.5 h-3.5" />
                        <span>Express Matrix</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Supply Format Mode Bar: Fresh Chilled vs Frozen for Retail Distribution */}
                <div className="p-3.5 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      defaultSupplyFormat === 'Frozen (Retail Distribution)'
                        ? 'bg-sky-100 text-sky-800 border border-sky-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}>
                      {defaultSupplyFormat === 'Frozen (Retail Distribution)' ? (
                        <Snowflake className="w-4 h-4" />
                      ) : (
                        <Leaf className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#2B150A] flex items-center gap-2 flex-wrap">
                        <span>Supply Format: {defaultSupplyFormat === 'Frozen (Retail Distribution)' ? 'Frozen Options for Retail Distribution (-18°C)' : 'Fresh Chilled Supply (+4°C)'}</span>
                        {orderDistributionMode === 'Mixed' && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-semibold">
                            Mixed Order (Fresh &amp; Frozen)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#66483B] mt-0.5">
                        {defaultSupplyFormat === 'Frozen (Retail Distribution)'
                          ? 'Retail-ready frozen packs sealed for supermarket freezers, retail chains & regional cold-chain distribution. You can also toggle individual items below.'
                          : 'Freshly crafted chilled packs for immediate kitchen prep and counter display. Switch to Frozen anytime for retail distribution.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center bg-white p-1 rounded-xl border border-[#BD896E]/30 shrink-0 self-start md:self-center">
                    <button
                      type="button"
                      onClick={() => handleSwitchDefaultSupplyFormat('Fresh')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        defaultSupplyFormat === 'Fresh'
                          ? 'bg-[#2B150A] text-white shadow-2xs'
                          : 'text-[#66483B] hover:text-[#1E0F07]'
                      }`}
                    >
                      <Leaf className="w-3.5 h-3.5" />
                      <span>Fresh Chilled</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchDefaultSupplyFormat('Frozen (Retail Distribution)')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        defaultSupplyFormat === 'Frozen (Retail Distribution)'
                          ? 'bg-sky-700 text-white shadow-2xs'
                          : 'text-sky-900 hover:bg-sky-50'
                      }`}
                    >
                      <Snowflake className="w-3.5 h-3.5" />
                      <span>Frozen (Retail Dist.)</span>
                    </button>
                  </div>
                </div>

                {/* Search & Category Filter Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#8D5037] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search bakery items, sizes, or pack specs..."
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#FBF7F1] border border-[#BD896E]/30 text-xs text-[#2B150A] placeholder-[#8D5037]/60 focus:outline-hidden focus:border-[#CC8468] transition-colors"
                    />
                    {catalogSearch && (
                      <button
                        type="button"
                        onClick={() => setCatalogSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
                    onWheel={(e) => {
                      if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth && Math.abs(e.deltaY) > 0) {
                        e.currentTarget.scrollLeft += e.deltaY;
                      }
                    }}
                  >
                    {availableCategories.map((cat) => {
                      const catCount =
                        cat === 'ALL'
                          ? orderableProducts.length
                          : orderableProducts.filter((p) => (p.category || '').trim() === cat).length;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCatalogCategory(cat)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            catalogCategory === cat
                              ? 'bg-[#CC8468] text-[#1E0F07] shadow-xs'
                              : 'bg-[#FBF7F1] text-[#66483B] hover:text-[#1E0F07]'
                          }`}
                        >
                          {cat === 'ALL' ? `All Products (${catCount})` : `${cat} (${catCount})`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Special Partner Pricing Banner */}
                {specialRateSummary.hasAnySpecialPricing && (
                  <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        <strong>Special Partner Rates Active</strong> for {customerDisplayName}
                        {specialRateSummary.customRateCount > 0
                          ? ` · ${specialRateSummary.customRateCount} product ${specialRateSummary.customRateCount === 1 ? 'rate' : 'rates'} customized`
                          : ''}
                        {specialRateSummary.discountPercent > 0
                          ? ` · ${specialRateSummary.discountPercent}% partner discount applied`
                          : ''}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Negotiated Pricing
                    </span>
                  </div>
                )}

                {/* Validation Notice if any */}
                {orderNotice && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium flex items-center justify-between gap-2 shadow-2xs animate-fade-in">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{orderNotice}</span>
                    </div>
                    <button onClick={() => setOrderNotice(null)} className="text-amber-700 hover:text-amber-900 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* ---------------------------------------------------- */}
                {/* VIEW A: VISUAL CARDS VIEW                            */}
                {/* ---------------------------------------------------- */}
                {catalogLayout === 'cards' && (
                  <div className="space-y-4 pt-2">
                    {orderableProducts.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[#7A6458] space-y-3 bg-[#FBF7F1]/70 rounded-2xl border border-dashed border-[#BD896E]/40">
                        <Package className="w-10 h-10 text-[#CC8468]/60 mx-auto" />
                        <div className="font-serif text-base font-bold text-[#2B150A]">
                          No ERP Products Synced Yet
                        </div>
                        <p className="max-w-md mx-auto">
                          Products added in Savouré Admin ERP (&rarr; Products &amp; Catalog) appear here automatically from live Cloud Firestore.
                        </p>
                        <button
                          type="button"
                          onClick={() => refreshData()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2B150A] text-white text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Refresh Live Catalog</span>
                        </button>
                      </div>
                    ) : filteredCatalogProducts.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[#7A6458] space-y-2">
                        <Package className="w-10 h-10 text-stone-300 mx-auto" />
                        <p>No products match your search or filter.</p>
                        <button
                          onClick={() => {
                            setCatalogSearch('');
                            setCatalogCategory('ALL');
                          }}
                          className="text-xs font-bold text-[#8D5037] underline cursor-pointer"
                        >
                          Clear filters
                        </button>
                      </div>
                    ) : (
                      filteredCatalogProducts.map((prod) => {
                        const sizes = getProductSizes(prod);
                        const activeSize = getSelectedSizeForProduct(prod);
                        const activeRate = getMerchantRate(prod, activeSize);
                        const curQtyForActiveSize = orderQuantities[`${prod.id}___${activeSize.id}`] || 0;
                        const prodImg = getProductImage(prod);

                        const totalProdQty = sizes.reduce(
                          (acc, s) => acc + (orderQuantities[`${prod.id}___${s.id}`] || 0),
                          0
                        );
                        const requiredLineMoq = normalizedSettings.enforceMoq
                          ? prod.moq && prod.moq > 0
                            ? Number(prod.moq)
                            : normalizedSettings.globalMinLineQty
                          : 0;
                        const isBelowLineMoq = requiredLineMoq > 0 && totalProdQty > 0 && totalProdQty < requiredLineMoq;

                        return (
                          <div
                            key={prod.id}
                            className={`p-4 sm:p-5 rounded-3xl bg-[#FBF7F1]/50 border transition-all space-y-4 ${
                              isBelowLineMoq
                                ? 'border-amber-400 hover:border-amber-500'
                                : 'border-[#E8D9CD] hover:border-[#CC8468]/50'
                            }`}
                          >
                            {/* Product Header */}
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="flex items-start gap-4">
                                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border border-[#BD896E]/30 p-2 shrink-0 flex items-center justify-center overflow-hidden shadow-2xs group">
                                  <img
                                    src={prodImg}
                                    alt={prod.name}
                                    className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).src = '/showcase/savoure-logo.png';
                                    }}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-serif text-base sm:text-lg font-bold text-[#2B150A]">
                                      {prod.name}
                                    </h3>
                                    {activeRate.isSpecialRate && (
                                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                                        <Tag className="w-2.5 h-2.5" />
                                        <span>Special Rate</span>
                                      </span>
                                    )}
                                    {prod.badge && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#CC8468]/20 text-[#8D5037] font-semibold">
                                        {prod.badge}
                                      </span>
                                    )}
                                    {prod.category && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#EAD8C6] text-[#75412E] font-medium">
                                        {prod.category}
                                      </span>
                                    )}
                                    {prod.sku && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-[#BD896E]/30 font-mono text-[#66483B]">
                                        SKU: {prod.sku}
                                      </span>
                                    )}
                                    {requiredLineMoq > 0 && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-mono font-bold">
                                        Min Order: {requiredLineMoq} packs
                                      </span>
                                    )}
                                  </div>
                                  {prod.description && (
                                    <p className="text-xs text-[#66483B] line-clamp-2 max-w-xl">
                                      {prod.description}
                                    </p>
                                  )}
                                  <div className="text-[11px] text-[#7A6458] flex flex-wrap items-center gap-x-2">
                                    <span>Size: <strong className="text-[#2B150A] font-semibold">{prod.physicalSize || activeSize.dimensions}</strong></span>
                                    <span>·</span>
                                    <span>Pack: <strong className="text-[#2B150A] font-semibold">{prod.packSize || activeSize.packSpec}</strong></span>
                                    {typeof prod.stockOnHand === 'number' && (
                                      <>
                                        <span>·</span>
                                        <span>Available Stock: <strong className={prod.stockOnHand > 0 ? 'text-emerald-700 font-mono' : 'text-amber-700 font-mono'}>{prod.stockOnHand}</strong></span>
                                      </>
                                    )}
                                  </div>
                                  {isBelowLineMoq && (
                                    <div className="text-[11px] text-amber-800 font-semibold flex items-center gap-2 pt-1">
                                      <span>
                                        Add {requiredLineMoq - totalProdQty} more pack(s) to meet product MOQ ({requiredLineMoq}).
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleSetExactQty(prod.id, activeSize.id, String(requiredLineMoq))}
                                        className="px-2 py-0.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold cursor-pointer"
                                      >
                                        Set Min ({requiredLineMoq})
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Cart status badge */}
                              <div className="self-start sm:self-center shrink-0 flex items-center gap-2">
                                {requiredLineMoq > 0 && totalProdQty === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetExactQty(prod.id, activeSize.id, String(requiredLineMoq))}
                                    className="px-2.5 py-1 rounded-full bg-[#EAD8C6] hover:bg-[#CC8468] text-[#2B150A] hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                                  >
                                    + Set Min {requiredLineMoq}
                                  </button>
                                )}
                                {totalProdQty > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold font-mono shadow-2xs ${
                                      isBelowLineMoq
                                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{totalProdQty} in order</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Size Selection Chips (when multiple configured in ERP) */}
                            {sizes.length > 1 && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#75412E]">
                                  <span>Select Size &amp; Specification:</span>
                                  <span className="text-[#8D5037] font-normal lowercase">click to switch active packaging</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                  {sizes.map((size) => {
                                    const isSelected = activeSize.id === size.id;
                                    const sizeInCart = orderQuantities[`${prod.id}___${size.id}`] || 0;
                                    const sizeRate = getMerchantRate(prod, size);

                                    return (
                                      <button
                                        key={size.id}
                                        type="button"
                                        onClick={() => handleSelectSize(prod.id, size.id)}
                                        className={`p-3 rounded-2xl text-left transition-all cursor-pointer border flex flex-col justify-between ${
                                          isSelected
                                            ? 'bg-white border-[#CC8468] ring-2 ring-[#CC8468]/30 shadow-xs'
                                            : 'bg-white/70 border-[#BD896E]/20 hover:border-[#CC8468]/60 hover:bg-white'
                                        }`}
                                      >
                                        <div>
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="font-bold text-xs text-[#1E0F07]">
                                              {size.shortName || size.name}
                                            </span>
                                            {size.badge && (
                                              <span className="text-[9px] px-1.5 py-0.5 rounded-full font-semibold bg-[#EAD8C6] text-[#75412E]">
                                                {size.badge}
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-[10px] text-[#7A6458] mt-1 space-y-0.5">
                                            <div>{size.dimensions}</div>
                                            <div className="text-[#8D5037]">{size.packSpec}</div>
                                          </div>
                                        </div>

                                        <div className="mt-2 pt-2 border-t border-[#E8D9CD] flex items-center justify-between gap-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className={`font-mono font-bold text-xs ${sizeRate.isSpecialRate ? 'text-emerald-800' : 'text-[#1E0F07]'}`}>
                                              {currencySymbol} {sizeRate.effectivePrice.toFixed(2)}
                                            </span>
                                            {sizeRate.isSpecialRate && sizeRate.savingsPerUnit > 0 && (
                                              <span className="font-mono text-[10px] text-[#A69385] line-through">
                                                {currencySymbol} {sizeRate.standardPrice.toFixed(2)}
                                              </span>
                                            )}
                                          </div>
                                          {sizeInCart > 0 ? (
                                            <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                                              {sizeInCart} added
                                            </span>
                                          ) : isSelected ? (
                                            <span className="text-[10px] font-bold text-[#CC8468]">Selected</span>
                                          ) : null}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Active Size Stepper & Quick-Case Adds */}
                            <div className="pt-3 border-t border-[#BD896E]/20 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl">
                              <div className="space-y-1">
                                <div className="text-xs text-[#1E0F07] flex items-center gap-2 flex-wrap">
                                  <span>
                                    Unit Spec: <strong className="font-bold text-[#8D5037]">{activeSize.shortName || activeSize.name}</strong>
                                  </span>
                                  {(() => {
                                    const activeItemKey = `${prod.id}___${activeSize.id}`;
                                    const fmt = getItemSupplyFormat(activeItemKey);
                                    const isFrozen = fmt === 'Frozen (Retail Distribution)';
                                    return (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSetItemSupplyFormat(
                                            activeItemKey,
                                            isFrozen ? 'Fresh' : 'Frozen (Retail Distribution)'
                                          )
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                                          isFrozen
                                            ? 'bg-sky-50 text-sky-900 border-sky-300 hover:bg-sky-100'
                                            : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                                        }`}
                                        title="Toggle between Fresh Chilled and Frozen for Retail Distribution"
                                      >
                                        {isFrozen ? <Snowflake className="w-3 h-3" /> : <Leaf className="w-3 h-3" />}
                                        <span>{isFrozen ? 'Frozen (Retail Dist.)' : 'Fresh Chilled'}</span>
                                      </button>
                                    );
                                  })()}
                                </div>
                                <div className="text-[11px] text-[#7A6458] flex items-center gap-1.5 flex-wrap">
                                  <span>{activeSize.dimensions} · {activeSize.packSpec} ·</span>
                                  <span className="font-mono font-bold text-emerald-800">
                                    {currencySymbol} {activeRate.effectivePrice.toFixed(2)} / unit
                                  </span>
                                  {activeRate.isSpecialRate && activeRate.savingsPerUnit > 0 && (
                                    <span className="font-mono text-[10px] text-[#A69385] line-through">
                                      {currencySymbol} {activeRate.standardPrice.toFixed(2)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5 self-end md:self-center">
                                {/* Quick Case Add Buttons */}
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] uppercase font-bold text-[#75412E] mr-1 hidden sm:inline">
                                    Quick Add:
                                  </span>
                                  {[5, 10, 25].map((amt) => (
                                    <button
                                      key={amt}
                                      type="button"
                                      onClick={() => handleQuickAddQty(prod.id, activeSize.id, amt)}
                                      className="px-2.5 py-1 rounded-xl bg-[#FBF7F1] hover:bg-[#EAD8C6] border border-[#BD896E]/30 text-[11px] font-mono font-bold text-[#75412E] cursor-pointer transition-colors"
                                      title={`Add ${amt} units`}
                                    >
                                      +{amt}
                                    </button>
                                  ))}
                                </div>

                                {/* Stepper with Direct Numeric Input */}
                                <div className="flex items-center border border-[#BD896E]/40 rounded-full bg-white p-1 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => handleQtyChange(prod.id, activeSize.id, -1)}
                                    disabled={curQtyForActiveSize === 0}
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#2B150A] hover:bg-[#EAD8C6] disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer transition-colors"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min="0"
                                    value={curQtyForActiveSize === 0 ? '' : curQtyForActiveSize}
                                    placeholder="0"
                                    onChange={(e) => handleSetExactQty(prod.id, activeSize.id, e.target.value)}
                                    aria-label={`Quantity for ${prod.name}`}
                                    className="w-12 text-center font-mono font-bold text-xs tabular-nums text-[#2B150A] bg-transparent outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleQtyChange(prod.id, activeSize.id, 1)}
                                    className="w-8 h-8 rounded-full flex items-center justify-center bg-[#CC8468] hover:bg-[#B86643] text-white cursor-pointer transition-colors shadow-2xs"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="w-24 text-right font-mono font-bold text-xs text-[#2B150A]">
                                  {currencySymbol} {(curQtyForActiveSize * activeRate.effectivePrice).toFixed(2)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* ---------------------------------------------------- */}
                {/* VIEW B: EXPRESS WHOLESALE MATRIX                     */}
                {/* ---------------------------------------------------- */}
                {catalogLayout === 'matrix' && (
                  <div className="overflow-x-auto pt-2">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#E8D9CD] text-[10px] font-bold uppercase tracking-wider text-[#75412E] bg-[#FBF7F1]/60">
                          <th className="py-3 px-3">Product</th>
                          <th className="py-3 px-3">Size & Dimension</th>
                          <th className="py-3 px-3">Pack Spec</th>
                          <th className="py-3 px-3 text-right">Unit Price</th>
                          <th className="py-3 px-3 text-center">Quick Case</th>
                          <th className="py-3 px-3 text-center">Order Qty</th>
                          <th className="py-3 px-3 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8D9CD]/50">
                        {filteredCatalogProducts.flatMap((prod) => {
                          const sizes = getProductSizes(prod);
                          const prodImg = getProductImage(prod);
                          const requiredLineMoq = normalizedSettings.enforceMoq
                            ? prod.moq && prod.moq > 0
                              ? Number(prod.moq)
                              : normalizedSettings.globalMinLineQty
                            : 0;

                          return sizes.map((size, idx) => {
                            const itemKey = `${prod.id}___${size.id}`;
                            const qty = orderQuantities[itemKey] || 0;
                            const sizeRate = getMerchantRate(prod, size);

                            return (
                              <tr
                                key={itemKey}
                                className={`hover:bg-[#FBF7F1]/60 transition-colors ${
                                  qty > 0 ? 'bg-amber-50/40' : ''
                                }`}
                              >
                                <td className="py-3 px-3 font-medium text-[#2B150A]">
                                  <div className="flex items-center gap-2.5">
                                    {idx === 0 ? (
                                      <img
                                        src={prodImg}
                                        alt={prod.name}
                                        className="w-8 h-8 rounded-lg object-contain bg-white border border-[#BD896E]/20 p-0.5 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-8 h-8" />
                                    )}
                                    <div>
                                      <div className="font-semibold text-xs text-[#2B150A] flex items-center gap-1.5 flex-wrap">
                                        <span>{prod.name}</span>
                                        {sizeRate.isSpecialRate && (
                                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                                            Special
                                          </span>
                                        )}
                                      </div>
                                      {idx === 0 && (
                                        <div className="text-[10px] text-[#7A6458] flex items-center gap-1.5 flex-wrap">
                                          <span>{prod.category}</span>
                                          {requiredLineMoq > 0 && (
                                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono font-bold">
                                              MOQ: {requiredLineMoq}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-semibold text-xs text-[#1E0F07]">
                                    {size.shortName || size.name}
                                  </div>
                                  <div className="text-[10px] text-[#8D5037]">{size.dimensions}</div>
                                </td>
                                <td className="py-3 px-3 text-[#66483B] text-[11px]">
                                  <div>{size.packSpec}</div>
                                  {(() => {
                                    const fmt = getItemSupplyFormat(itemKey);
                                    const isFrozen = fmt === 'Frozen (Retail Distribution)';
                                    return (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSetItemSupplyFormat(
                                            itemKey,
                                            isFrozen ? 'Fresh' : 'Frozen (Retail Distribution)'
                                          )
                                        }
                                        className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                                          isFrozen
                                            ? 'bg-sky-50 text-sky-900 border-sky-300'
                                            : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                        }`}
                                      >
                                        {isFrozen ? <Snowflake className="w-2.5 h-2.5" /> : <Leaf className="w-2.5 h-2.5" />}
                                        <span>{isFrozen ? 'Frozen Retail' : 'Fresh'}</span>
                                      </button>
                                    );
                                  })()}
                                </td>
                                <td className="py-3 px-3 text-right font-mono font-semibold whitespace-nowrap">
                                  <div className={sizeRate.isSpecialRate ? 'text-emerald-800 font-bold' : 'text-[#1E0F07]'}>
                                    {currencySymbol} {sizeRate.effectivePrice.toFixed(2)}
                                  </div>
                                  {sizeRate.isSpecialRate && sizeRate.savingsPerUnit > 0 && (
                                    <div className="text-[10px] text-[#A69385] line-through">
                                      {currencySymbol} {sizeRate.standardPrice.toFixed(2)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    {[5, 10, 25].map((amt) => (
                                      <button
                                        key={amt}
                                        type="button"
                                        onClick={() => handleQuickAddQty(prod.id, size.id, amt)}
                                        className="px-2 py-0.5 rounded-lg bg-white hover:bg-[#EAD8C6] border border-[#BD896E]/30 text-[10px] font-mono font-bold text-[#75412E] cursor-pointer"
                                      >
                                        +{amt}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <div className="inline-flex items-center border border-[#BD896E]/40 rounded-full bg-white px-1 py-0.5 shadow-2xs">
                                    <button
                                      type="button"
                                      onClick={() => handleQtyChange(prod.id, size.id, -1)}
                                      disabled={qty === 0}
                                      className="w-5 h-5 flex items-center justify-center text-xs text-[#2B150A] disabled:opacity-30 cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min="0"
                                      value={qty === 0 ? '' : qty}
                                      placeholder="0"
                                      onChange={(e) => handleSetExactQty(prod.id, size.id, e.target.value)}
                                      aria-label={`Matrix quantity for ${prod.name}`}
                                      className="w-10 text-center font-mono font-bold text-xs bg-transparent outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleQtyChange(prod.id, size.id, 1)}
                                      className="w-5 h-5 flex items-center justify-center text-xs text-[#CC8468] font-bold cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right font-mono font-bold text-[#2B150A]">
                                  {currencySymbol} {(qty * sizeRate.effectivePrice).toFixed(2)}
                                </td>
                              </tr>
                            );
                          });
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Sticky Wholesale Order Ledger & Dispatch Form */}
            <div className="lg:col-span-4 bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm sticky top-28 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#E8D9CD]">
                <h3 className="font-serif text-lg font-bold text-[#2B150A] flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#CC8468]" />
                  <span>Wholesale Order Ledger</span>
                </h3>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-[#EAD8C6] text-[#75412E]">
                  {selectedOrderItems.length} lines · {totalPackCount} packs
                </span>
              </div>

              {/* Items List */}
              {selectedOrderItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#7A6458] space-y-2">
                  <Package className="w-10 h-10 text-stone-300 mx-auto" />
                  <p className="font-semibold text-[#2B150A]">Your order ledger is empty.</p>
                  <p className="text-[11px] text-[#A69385]">Pick your packaging size and click + to add wholesale cases.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1 divide-y divide-[#FBF7F1]">
                  {Object.entries(orderQuantities).map(([itemKey, qty]) => {
                    if (qty <= 0) return null;
                    const [prodId, sizeId] = itemKey.includes('___') ? itemKey.split('___') : [itemKey, ''];
                    const prod = (products || []).find((p) => p.id === prodId);
                    if (!prod) return null;
                    const sizes = getProductSizes(prod);
                    const size = sizes.find((s) => s.id === sizeId) || sizes.find((s) => s.isDefault) || sizes[0];
                    const resolvedRate = getMerchantRate(prod, size);
                    const unitPrice = resolvedRate.effectivePrice;
                    const prodImg = getProductImage(prod);

                    return (
                      <div key={itemKey} className="pt-2.5 text-xs flex items-start justify-between gap-2.5">
                        <img
                          src={prodImg}
                          alt={prod.name}
                          className="w-9 h-9 rounded-xl object-contain bg-[#FBF7F1] border border-[#BD896E]/20 p-0.5 shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/showcase/savoure-logo.png';
                          }}
                        />
                        <div className="space-y-0.5 flex-1 min-w-0">
                          <div className="font-semibold text-[#2B150A] truncate leading-tight">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-[#8D5037] font-medium font-mono truncate">
                            {size?.shortName || size?.name} ({size?.dimensions})
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span className="text-[10px] text-[#7A6458]">
                              {qty} × {currencySymbol} {unitPrice.toFixed(2)} / pack
                            </span>
                            {resolvedRate.isSpecialRate && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-900 font-bold">
                                Special Rate
                              </span>
                            )}
                            {(() => {
                              const fmt = getItemSupplyFormat(itemKey);
                              const isFrozen = fmt === 'Frozen (Retail Distribution)';
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSetItemSupplyFormat(
                                      itemKey,
                                      isFrozen ? 'Fresh' : 'Frozen (Retail Distribution)'
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold border cursor-pointer ${
                                    isFrozen
                                      ? 'bg-sky-50 text-sky-900 border-sky-300'
                                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  }`}
                                >
                                  {isFrozen ? <Snowflake className="w-2.5 h-2.5" /> : <Leaf className="w-2.5 h-2.5" />}
                                  <span>{isFrozen ? 'Frozen Retail' : 'Fresh'}</span>
                                </button>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="font-mono font-bold text-[#2B150A]">
                            {currencySymbol} {(qty * unitPrice).toFixed(2)}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleQtyChange(prod.id, size?.id || '', -1)}
                              className="w-5 h-5 rounded-full bg-[#FBF7F1] hover:bg-[#EAD8C6] flex items-center justify-center font-mono font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-mono text-xs font-bold px-1">{qty}</span>
                            <button
                              type="button"
                              onClick={() => handleQtyChange(prod.id, size?.id || '', 1)}
                              className="w-5 h-5 rounded-full bg-[#CC8468] text-white flex items-center justify-center font-mono font-bold text-xs cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveOrderItem(itemKey)}
                              className="w-5 h-5 ml-1 text-stone-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                              title="Remove item"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Delivery Settings & Schedule Presets */}
              <form onSubmit={handlePlaceOrderSubmit} className="space-y-4 pt-3 border-t border-[#E8D9CD]">
                {/* Schedule Presets */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#75412E] mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#8D5037]" />
                    <span>Requested Delivery Schedule</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    <button
                      type="button"
                      disabled={deliveryConstraint.enforced && !deliveryConstraint.isTomorrowAvailable}
                      onClick={() => handleSelectDeliveryPreset('tomorrow')}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-center border transition-colors ${
                        deliveryConstraint.enforced && !deliveryConstraint.isTomorrowAvailable
                          ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed line-through'
                          : deliveryPreset === 'tomorrow'
                          ? 'bg-[#2B150A] text-white border-[#2B150A] cursor-pointer'
                          : 'bg-[#FBF7F1] text-[#66483B] border-[#BD896E]/20 hover:bg-[#EAD8C6] cursor-pointer'
                      }`}
                    >
                      {deliveryConstraint.enforced && !deliveryConstraint.isTomorrowAvailable
                        ? 'Tomorrow (Cutoff Passed)'
                        : 'Tomorrow Morning'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDeliveryPreset('twoDays')}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-center border cursor-pointer transition-colors ${
                        deliveryPreset === 'twoDays'
                          ? 'bg-[#2B150A] text-white border-[#2B150A]'
                          : 'bg-[#FBF7F1] text-[#66483B] border-[#BD896E]/20 hover:bg-[#EAD8C6]'
                      }`}
                    >
                      In 2 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDeliveryPreset('threeDays')}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-center border cursor-pointer transition-colors ${
                        deliveryPreset === 'threeDays'
                          ? 'bg-[#2B150A] text-white border-[#2B150A]'
                          : 'bg-[#FBF7F1] text-[#66483B] border-[#BD896E]/20 hover:bg-[#EAD8C6]'
                      }`}
                    >
                      In 3 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDeliveryPreset('custom')}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-center border cursor-pointer transition-colors ${
                        deliveryPreset === 'custom'
                          ? 'bg-[#2B150A] text-white border-[#2B150A]'
                          : 'bg-[#FBF7F1] text-[#66483B] border-[#BD896E]/20 hover:bg-[#EAD8C6]'
                      }`}
                    >
                      Custom Date
                    </button>
                  </div>

                  <input
                    type="date"
                    required
                    min={deliveryConstraint.minAllowedDate}
                    value={requestedDeliveryDate}
                    onChange={(e) => {
                      setRequestedDeliveryDate(e.target.value);
                      setDeliveryPreset('custom');
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#FBF7F1] border border-[#BD896E]/30 text-xs text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                  />

                  {deliveryConstraint.enforced && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-[11px] leading-snug ${
                        !deliveryConstraint.valid
                          ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                          : deliveryConstraint.isTomorrowAvailable
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-[#FBF7F1] border-[#E8D9CD] text-[#66483B]'
                      }`}
                    >
                      {!deliveryConstraint.valid
                        ? deliveryConstraint.message
                        : deliveryConstraint.isTomorrowAvailable
                        ? `Order before ${deliveryConstraint.cutoffTime} today for tomorrow (${deliveryConstraint.tomorrowDate}).`
                        : `Cutoff (${deliveryConstraint.cutoffTime}) passed · Next available delivery: ${deliveryConstraint.minAllowedDate}.`}
                    </div>
                  )}
                </div>

                {/* Delivery Location */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#75412E] mb-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#8D5037]" />
                    <span>Store Delivery Location</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Enter commercial branch or kitchen address"
                    className="w-full px-3 py-2 rounded-xl bg-[#FBF7F1] border border-[#BD896E]/30 text-xs text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                  />
                </div>

                {/* Cold-Chain Fleet Delivery Toggle */}
                <div className="p-3 rounded-2xl bg-[#FBF7F1] border border-[#BD896E]/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#CC8468] shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-[#2B150A]">
                        Refrigerated Cold Chain (-18°C / +4°C)
                      </div>
                      <div className="text-[10px] text-[#7A6458]">
                        Nationwide dedicated temp-controlled fleet
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={coldChainRequired}
                    onChange={(e) => setColdChainRequired(e.target.checked)}
                    className="w-4 h-4 text-[#CC8468] rounded accent-[#CC8468] cursor-pointer"
                  />
                </div>

                {/* Special Bakery Instructions */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#75412E] mb-1">
                    Special Bakery / Oven Instructions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="e.g. Early morning receiving, please pack in double insulated cold crate..."
                    className="w-full px-3 py-2 rounded-xl bg-[#FBF7F1] border border-[#BD896E]/30 text-xs text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                  />
                </div>

                {/* MOQ Compliance Checklist (when MOQ rules are active) */}
                {moqCheck.enforced && (
                  <div
                    className={`p-3.5 rounded-2xl border space-y-2.5 text-xs ${
                      selectedOrderItems.length === 0
                        ? 'bg-[#FBF7F1] border-[#E8D9CD] text-[#4C2A1A]'
                        : moqCheck.valid
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-[#8D5037]" />
                        <span>Minimum Order Requirements</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          selectedOrderItems.length === 0
                            ? 'bg-[#EAD8C6] text-[#75412E]'
                            : moqCheck.valid
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {selectedOrderItems.length === 0
                          ? 'Active'
                          : moqCheck.valid
                          ? 'Met'
                          : 'Below MOQ'}
                      </span>
                    </div>

                    {moqCheck.effectiveMinOrderQty > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span>Total Packs Minimum</span>
                          <span className="font-mono font-bold">
                            {moqCheck.totalPacks} / {moqCheck.effectiveMinOrderQty} packs
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/10 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              moqCheck.packsRemaining === 0 ? 'bg-emerald-600' : 'bg-[#CC8468]'
                            }`}
                            style={{
                              width: `${Math.min(
                                100,
                                (moqCheck.totalPacks / Math.max(1, moqCheck.effectiveMinOrderQty)) * 100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {moqCheck.effectiveMinOrderValue > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span>Minimum Order Spend</span>
                          <span className="font-mono font-bold">
                            {currencySymbol} {moqCheck.totalValue.toFixed(0)} / {currencySymbol}{' '}
                            {moqCheck.effectiveMinOrderValue.toFixed(0)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/10 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              moqCheck.valueRemaining === 0 ? 'bg-emerald-600' : 'bg-[#CC8468]'
                            }`}
                            style={{
                              width: `${Math.min(
                                100,
                                (moqCheck.totalValue / Math.max(1, moqCheck.effectiveMinOrderValue)) * 100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {moqCheck.effectiveGlobalLineQty > 0 && (
                      <div className="flex justify-between text-[11px] text-[#66483B]">
                        <span>Default Min Qty per Product</span>
                        <span className="font-mono font-bold text-[#2B150A]">
                          {moqCheck.effectiveGlobalLineQty} packs / SKU
                        </span>
                      </div>
                    )}

                    {moqCheck.effectiveMinOrderQty === 0 &&
                      moqCheck.effectiveMinOrderValue === 0 &&
                      moqCheck.effectiveGlobalLineQty === 0 && (
                        <div className="text-[11px] text-[#66483B]">
                          Product-specific minimum pack rules apply to marked SKUs in the catalog.
                        </div>
                      )}

                    {selectedOrderItems.length > 0 && moqCheck.violations.length > 0 && (
                      <ul className="space-y-1 pt-1 border-t border-amber-200 text-[11px] text-amber-900 list-disc pl-4">
                        {moqCheck.violations.map((v, idx) => (
                          <li key={idx}>{v}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Transparent Ledger Breakdown & Zero-Rated VAT */}
                <div className="pt-3 border-t border-[#E8D9CD] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#66483B]">
                    <span>Distinct ERP SKUs</span>
                    <span className="font-mono font-semibold">{selectedOrderItems.length} items</span>
                  </div>
                  <div className="flex justify-between text-[#66483B]">
                    <span>Total Units / Packs</span>
                    <span className="font-mono font-semibold">{totalPackCount} packs</span>
                  </div>
                  <div className="flex justify-between text-[#66483B]">
                    <span>Cold-Chain Delivery</span>
                    <span className="font-mono text-emerald-700 font-semibold">Included (Free)</span>
                  </div>
                  <div className="flex justify-between text-[#66483B]">
                    <span>VAT 0</span>
                    <span className="font-mono font-semibold text-emerald-700">{currencySymbol} 0.00</span>
                  </div>
                  <div className="flex justify-between text-base font-serif font-bold text-[#2B150A] pt-2 border-t border-[#E8D9CD]">
                    <span>Total Order Amount</span>
                    <span className="font-mono text-[#8D5037]">{currencySymbol} {orderTotal.toFixed(2)}</span>
                  </div>
                </div>

                {outstandingHold.blocked && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-[11px] leading-relaxed flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p className="font-semibold">
                        {isStaffMerchant ? outstandingHold.staffMessage : outstandingHold.message}
                      </p>
                      {!isStaffMerchant && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('payments')}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 underline underline-offset-2 hover:text-red-900 cursor-pointer"
                        >
                          <span>Open Payments &amp; Submit Proof of Payment</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    outstandingHold.blocked ||
                    isSubmittingOrder ||
                    selectedOrderItems.length === 0 ||
                    !portalAccess.orderingAllowed ||
                    (deliveryConstraint.enforced && !deliveryConstraint.valid) ||
                    (moqCheck.enforced && !moqCheck.valid)
                  }
                  className="w-full py-3.5 rounded-full bg-[#CC8468] hover:bg-[#B86643] disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm hover:-translate-y-0.5"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {outstandingHold.blocked
                      ? 'Account On Hold — Settle Balance to Order'
                      : !portalAccess.orderingAllowed
                      ? `Ordering Window Closed${portalAccess.nextOpenText ? ` (${portalAccess.nextOpenText})` : ''}`
                      : deliveryConstraint.enforced && !deliveryConstraint.valid
                      ? `Select Delivery From ${deliveryConstraint.minAllowedDate}`
                      : isSubmittingOrder
                      ? 'Submitting to Live Oven Queue...'
                      : moqCheck.enforced && selectedOrderItems.length > 0 && !moqCheck.valid
                      ? 'Meet Minimum Order Qty to Submit'
                      : `Submit Order (R ${orderTotal.toFixed(2)})`}
                  </span>
                </button>

                <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#8D5037]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Submitting transmits directly to the bakery oven dispatch queue</span>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 1.5: REPORTS & AUDIT STATEMENTS (WEEKLY, MONTHLY, */}
        {/* 3-MONTH, 6-MONTH, YEARLY, AND PAST ARCHIVES)         */}
        {/* ---------------------------------------------------- */}
        {!isStaffMerchant && activeTab === 'reports' && (
          <MerchantReportsTab
            currentUser={currentUser}
            customerDisplayName={customerDisplayName}
            currentBranch={currentBranch}
            company={company}
            myOrdersList={myOrdersList}
            merchantInvoices={merchantInvoices}
            merchantReports={merchantReports}
            saveMerchantReport={saveMerchantReport}
            deleteMerchantReport={deleteMerchantReport}
          />
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 2: MY ORDERS                                     */}
        {/* ---------------------------------------------------- */}
        {activeTab === 'my-orders' && (
          <div className="bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8D9CD]">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A]">
                  My Bakery Orders ({myOrdersList.length})
                </h2>
                <p className="text-xs text-[#66483B]">
                  Live status tracking for wholesale delivery orders from dispatch to delivery.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 bg-[#FBF7F1] p-1 rounded-xl border border-[#E8D9CD] overflow-x-auto">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'PENDING', label: 'Active Queue' },
                      { id: 'DISPATCHED', label: 'Dispatched' },
                      { id: 'DELIVERED', label: 'Delivered' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderStatusFilter(st.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        orderStatusFilter === st.id
                          ? 'bg-[#23140C] text-white'
                          : 'text-[#66483B] hover:text-[#2B150A]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('place-order')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B86643] hover:bg-[#9D4D32] text-white font-semibold text-xs whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Place New Order</span>
                </button>
              </div>
            </div>

            {(() => {
              const visibleOrders = myOrdersList.filter((o) => {
                if (orderStatusFilter === 'ALL') return true;
                if (orderStatusFilter === 'PENDING') {
                  return o.status === 'PENDING' || o.status === 'ACCEPTED' || o.status === 'PREPARING';
                }
                return o.status === orderStatusFilter;
              });

              if (visibleOrders.length === 0) {
                return (
                  <div className="py-16 text-center space-y-3">
                    <Package className="w-12 h-12 text-stone-300 mx-auto" />
                    <h3 className="font-serif text-lg text-[#2B150A]">
                      {myOrdersList.length === 0
                        ? 'No orders placed yet'
                        : 'No orders match this status filter'}
                    </h3>
                    <p className="text-xs text-[#7A6458] max-w-sm mx-auto">
                      {myOrdersList.length === 0
                        ? 'Ready to restock your store? Open the Wholesale Order Desk to request fresh batches.'
                        : 'Switch back to All Orders to view your full commercial order history.'}
                    </p>
                    {myOrdersList.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab('place-order')}
                        className="px-5 py-2.5 rounded-xl bg-[#23140C] text-white text-xs font-semibold cursor-pointer"
                      >
                        Open Order Catalog
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setOrderStatusFilter('ALL')}
                        className="px-5 py-2.5 rounded-xl bg-[#23140C] text-white text-xs font-semibold cursor-pointer"
                      >
                        Show All Orders
                      </button>
                    )}
                  </div>
                );
              }

              return (
              <div className="space-y-4">
                {visibleOrders.map((ord) => {
                  const statusColors: Record<string, string> = {
                    PENDING: 'bg-amber-100 text-amber-800 border-amber-300',
                    ACCEPTED: 'bg-blue-100 text-blue-800 border-blue-300',
                    PREPARING: 'bg-purple-100 text-purple-800 border-purple-300',
                    DISPATCHED: 'bg-indigo-100 text-indigo-800 border-indigo-300',
                    DELIVERED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                    CANCELLED: 'bg-rose-100 text-rose-800 border-rose-300',
                  };

                  return (
                    <div
                      key={ord.id}
                      className="p-5 rounded-2xl bg-[#FBF7F1]/80 border border-[#E8D9CD] space-y-4 hover:shadow-xs transition-shadow"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E8D9CD]/60">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-sm font-bold text-[#2B150A]">
                              {ord.orderNumber}
                            </span>
                            <span
                              className={`text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border ${
                                statusColors[ord.status] || 'bg-stone-100 text-stone-800 border-stone-300'
                              }`}
                            >
                              {ord.status}
                            </span>
                            {ord.distributionMode && ord.distributionMode !== 'Fresh' && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-300">
                                <Snowflake className="w-3 h-3" />
                                <span>{ord.distributionMode}</span>
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#66483B] flex items-center gap-2">
                            <span>Placed: {new Date(ord.createdAt).toLocaleDateString()}</span>
                            <span>·</span>
                            <span>Delivery Target: {ord.requestedDeliveryDate}</span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-xs text-[#66483B] block">Order Amount</span>
                          <span className="font-mono text-lg font-bold text-[#8D5037]">
                            R {ord.total.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* Items */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {ord.items.map((it, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-xl bg-white border border-[#E8D9CD]/70 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="font-semibold text-[#2B150A] truncate">{it.productName}</div>
                              {it.supplyFormat === 'Frozen (Retail Distribution)' && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-sky-50 text-sky-900 border border-sky-200 text-[9px] font-bold shrink-0">
                                  <Snowflake className="w-2.5 h-2.5" />
                                  Frozen
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#7A6458] flex justify-between">
                              <span>Qty: {it.quantity} ({it.packSize})</span>
                              <span className="font-mono font-bold">R {it.lineTotal.toFixed(2)}</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {ord.specialInstructions && (
                        <div className="p-3 rounded-xl bg-white border border-[#E8D9CD]/60 text-xs text-[#66483B]">
                          <strong>Instructions:</strong> {ord.specialInstructions}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-[#7A6458]">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#8D5037]" />
                          <span>{ord.deliveryAddress || 'Standard Delivery Location'}</span>
                        </div>

                        <a
                          href={`https://wa.me/${SHOWCASE_CONTACT.whatsappNumber}?text=${encodeURIComponent(
                            `Hello Savouré Bakery Desk, regarding Order ${ord.orderNumber} for ${ord.merchantStoreName || ord.merchantName}...`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#25D366] text-white font-bold text-[10px] uppercase tracking-wider hover:bg-[#20ba59]"
                        >
                          <MessageCircle className="w-3 h-3 fill-white" />
                          <span>WhatsApp Desk</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
              );
            })()}
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 3: TAX INVOICES & STATEMENTS                     */}
        {/* ---------------------------------------------------- */}
        {!isStaffMerchant && activeTab === 'invoices' && (
          <div className="bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8D9CD]">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A]">
                  Tax Invoices & Statement History
                </h2>
                <p className="text-xs text-[#66483B]">
                  Official SARS-compliant tax invoices issued for your commercial wholesale purchases.
                </p>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1 bg-[#FBF7F1] p-1 rounded-xl border border-[#E8D9CD]">
                {(['ALL', 'Paid', 'Pending', 'Overdue'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setInvoiceStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      invoiceStatusFilter === st
                        ? 'bg-[#CC8468] text-white shadow-2xs'
                        : 'text-[#66483B] hover:text-[#2B150A]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {merchantInvoices.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#7A6458]">
                No invoices recorded for your merchant profile.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FBF7F1] text-[#8D5037] uppercase text-[10px] tracking-wider border-b border-[#E8D9CD]">
                    <tr>
                      <th className="py-3 px-4 font-bold">Invoice #</th>
                      <th className="py-3 px-4 font-bold">Issue Date</th>
                      <th className="py-3 px-4 font-bold">Due Date</th>
                      <th className="py-3 px-4 font-bold">Total (ZAR)</th>
                      <th className="py-3 px-4 font-bold">Balance Due</th>
                      <th className="py-3 px-4 font-bold">Status</th>
                      <th className="py-3 px-4 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D9CD]/50">
                    {merchantInvoices
                      .filter((i) => {
                        if (invoiceStatusFilter === 'ALL') return true;
                        if (invoiceStatusFilter === 'Pending') {
                          return (
                            i.status === 'Sent' ||
                            i.status === 'Partial' ||
                            i.status === 'Draft' ||
                            ((Number(i.balanceDue) || 0) > 0 && i.status !== 'Paid' && i.status !== 'Overdue')
                          );
                        }
                        return i.status === invoiceStatusFilter;
                      })
                      .map((inv) => (
                        <tr key={inv.id} className="hover:bg-[#FBF7F1]/60 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-[#2B150A]">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-3.5 px-4 text-[#66483B]">{inv.issueDate}</td>
                          <td className="py-3.5 px-4 text-[#66483B]">{inv.dueDate}</td>
                          <td className="py-3.5 px-4 font-mono font-bold text-[#2B150A]">
                            R {inv.grandTotal.toFixed(2)}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-[#8D5037]">
                            <div>R {inv.balanceDue.toFixed(2)}</div>
                            {(Number(inv.creditApplied) || 0) > 0 && (
                              <div className="text-[10px] font-normal text-rose-700">
                                Credit: -R {(Number(inv.creditApplied) || 0).toFixed(2)}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                inv.status === 'Paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : inv.status === 'Overdue'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                              {(Number(inv.balanceDue) || 0) > 0.01 && inv.status !== 'Paid' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPayForInvoice(inv.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#23140C] hover:bg-[#3A2215] text-white font-semibold text-xs cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5 text-[#E5A983]" />
                                  <span>Pay / POP</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedInvoiceForPrint(inv)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FBF7F1] hover:bg-[#EAD8C6] text-[#2B150A] border border-[#BD896E]/30 font-semibold text-xs cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>View / Print</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Quick Link Banner to Dedicated Credit Notes & Refunds Tab */}
            {merchantCreditNotes.length > 0 && (
              <div className="pt-5 border-t border-[#E8D9CD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#2B150A]">
                    Credit Notes &amp; Refunds ({merchantCreditNotes.length})
                  </h3>
                  <p className="text-xs text-[#66483B]">
                    Total credited to your merchant account: <strong className="font-mono text-rose-700">-R {totalCreditedValue.toFixed(2)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('credit-notes')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2B150A] hover:bg-[#3A1E10] text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#DE9E74]" />
                  <span>Open Credit Notes Tab</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 3A: PAYMENTS & PROOF OF PAYMENT (POP) SUBMISSION */}
        {/* ---------------------------------------------------- */}
        {!isStaffMerchant && activeTab === 'payments' && (
          <MerchantPaymentsTab
            currentUser={liveCurrentUser}
            customerDisplayName={customerDisplayName}
            currentBranch={currentBranch}
            currencySymbol={currencySymbol}
            company={company}
            merchantInvoices={merchantInvoices}
            submissions={merchantSubmissionsList}
            preselectedInvoiceId={preselectedPaymentInvoiceId}
            onClearPreselectedInvoice={() => setPreselectedPaymentInvoiceId(null)}
            onSubmitPayment={submitMerchantPayment}
          />
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 3B: DEDICATED CREDIT NOTES & REFUNDS             */}
        {/* ---------------------------------------------------- */}
        {!isStaffMerchant && activeTab === 'credit-notes' && (
          <div className="bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8D9CD]">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A]">
                  Credit Notes &amp; Refunds
                </h2>
                <p className="text-xs text-[#66483B]">
                  View, download, and print all official credit notes and refunds linked to your invoices and wholesale orders.
                </p>
              </div>

              <div className="flex items-center gap-1 bg-[#FBF7F1] p-1 rounded-xl border border-[#E8D9CD]">
                {(['ALL', 'Applied', 'Refunded', 'Issued'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCreditNoteStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      creditNoteStatusFilter === st
                        ? 'bg-[#CC8468] text-white shadow-2xs'
                        : 'text-[#66483B] hover:text-[#2B150A]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Credit Note KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD]">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[#8D5037]">Total Credit Notes</div>
                <div className="text-2xl font-serif font-bold text-[#2B150A] mt-1">{merchantCreditNotes.length}</div>
                <div className="text-[11px] text-[#7A6458]">Issued to your account</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD]">
                <div className="text-[10px] uppercase font-bold tracking-wider text-rose-700">Total Credited Value</div>
                <div className="text-2xl font-serif font-bold text-rose-700 mt-1 font-mono">
                  -{currencySymbol} {totalCreditedValue.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#7A6458]">Cumulative credit adjustments</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD]">
                <div className="text-[10px] uppercase font-bold tracking-wider text-emerald-700">Applied to Invoices</div>
                <div className="text-2xl font-serif font-bold text-emerald-800 mt-1">
                  {merchantCreditNotes.filter((c) => c.status === 'Applied').length}
                </div>
                <div className="text-[11px] text-[#7A6458]">Offset against open balance</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD]">
                <div className="text-[10px] uppercase font-bold tracking-wider text-indigo-700">Direct Refunds</div>
                <div className="text-2xl font-serif font-bold text-indigo-800 mt-1">
                  {merchantCreditNotes.filter((c) => c.status === 'Refunded' || c.type === 'REFUND').length}
                </div>
                <div className="text-[11px] text-[#7A6458]">EFT / Cash / Card settlements</div>
              </div>
            </div>

            {merchantCreditNotes.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#7A6458] space-y-2 bg-[#FBF7F1]/60 rounded-2xl border border-dashed border-[#BD896E]/40">
                <RotateCcw className="w-10 h-10 text-[#CC8468]/60 mx-auto" />
                <div className="font-serif text-base font-bold text-[#2B150A]">No Credit Notes Issued Yet</div>
                <p className="max-w-md mx-auto">
                  When Savouré processes a credit note, short-delivery adjustment, or refund on your account, it will appear here automatically for instant viewing and printing.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FBF7F1] text-[#8D5037] uppercase text-[10px] tracking-wider border-b border-[#E8D9CD]">
                    <tr>
                      <th className="py-3 px-4 font-bold">Credit Note #</th>
                      <th className="py-3 px-4 font-bold">Issue Date</th>
                      <th className="py-3 px-4 font-bold">Linked Reference</th>
                      <th className="py-3 px-4 font-bold">Reason &amp; Settlement</th>
                      <th className="py-3 px-4 font-bold text-right">Amount ({currencySymbol})</th>
                      <th className="py-3 px-4 font-bold">Status</th>
                      <th className="py-3 px-4 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D9CD]/50">
                    {merchantCreditNotes
                      .filter((cn) => creditNoteStatusFilter === 'ALL' || cn.status === creditNoteStatusFilter)
                      .map((cn) => (
                        <tr key={cn.id} className="hover:bg-[#FBF7F1]/60 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-mono font-bold text-[#2B150A]">{cn.creditNoteNumber}</div>
                            <div className="text-[10px] text-[#8D5037] uppercase font-semibold">
                              {cn.type === 'REFUND' ? 'Refund' : 'Credit Note'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[#66483B]">{cn.issueDate}</td>
                          <td className="py-3.5 px-4 font-mono text-[#66483B]">
                            {cn.invoiceNumber || cn.merchantOrderNumber || 'Account Credit'}
                          </td>
                          <td className="py-3.5 px-4 text-[#66483B]">
                            <div className="font-semibold text-[#2B150A]">{cn.reason}</div>
                            <div className="text-[11px] text-[#7A6458]">{cn.settlementMethod}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-rose-700">
                            -{currencySymbol} {(Number(cn.grandTotal) || 0).toFixed(2)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                cn.status === 'Applied'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : cn.status === 'Refunded'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {cn.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                              {(cn.invoiceId || cn.invoiceNumber || cn.originalInvoiceSnapshot || cn.updatedInvoiceSnapshot) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCreditNoteForPrint(cn);
                                      setCreditNoteModalTab('original-invoice');
                                    }}
                                    className="px-2.5 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[11px] cursor-pointer"
                                  >
                                    Original Inv
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCreditNoteForPrint(cn);
                                      setCreditNoteModalTab('updated-invoice');
                                    }}
                                    className="px-2.5 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                                  >
                                    Updated Inv
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCreditNoteForPrint(cn);
                                  setCreditNoteModalTab('credit-note');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FBF7F1] hover:bg-[#EAD8C6] text-[#2B150A] border border-[#BD896E]/30 font-semibold text-xs cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>View / Print</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* TAB 4: DELIVERY NOTES & PODS                         */}
        {/* ---------------------------------------------------- */}
        {!isStaffMerchant && activeTab === 'delivery-notes' && (
          <div className="bg-white rounded-3xl border border-[#E8D9CD] p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8D9CD]">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A]">
                  Delivery Notes & Proof of Delivery (POD)
                </h2>
                <p className="text-xs text-[#66483B]">
                  View dispatched bakery consignments and sign digital PODs on your phone or tablet.
                </p>
              </div>
            </div>

            {merchantDeliveryNotes.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#7A6458]">
                No delivery notes recorded for your store.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {merchantDeliveryNotes.map((note) => (
                  <div
                    key={note.id}
                    className="p-5 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-[#2B150A]">
                        {note.deliveryNoteNumber || note.id}
                      </span>
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                          note.status === 'Delivered'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {note.status}
                      </span>
                    </div>

                    <div className="text-xs text-[#66483B] space-y-1">
                      <div><strong>Date:</strong> {note.deliveryDate}</div>
                      <div><strong>Items:</strong> {note.items?.length || 0} consignment lines</div>
                      <div><strong>Driver:</strong> {note.driverName || 'Savouré Dispatch Fleet'}</div>
                    </div>

                    <div className="pt-2 flex items-center justify-between border-t border-[#E8D9CD]/60">
                      {note.podSignature ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>POD Signed: {note.podReceivedBy}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPodNote(note);
                            setRecipientName('');
                            setPodNotes('');
                            setPodError(null);
                            clearCanvas();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#CC8468] hover:bg-[#B86643] text-white font-bold text-xs uppercase tracking-wider cursor-pointer shadow-2xs"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          <span>Sign Digital POD</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedDeliveryNoteForView(note)}
                        className="text-xs text-[#8D5037] hover:underline font-semibold"
                      >
                        Details →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* 4. DIGITAL POD SIGNATURE MODAL */}
      {podNote && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8D9CD]">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#2B150A]">
                  Digital Proof of Delivery (POD)
                </h3>
                <p className="text-xs text-[#66483B]">Consignment #{podNote.deliveryNoteNumber || podNote.id}</p>
              </div>
              <button onClick={() => setPodNote(null)} className="text-stone-400 hover:text-stone-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {podError && (
              <div className="p-3 rounded-xl bg-rose-50 text-rose-800 text-xs border border-rose-200">
                {podError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#75412E] mb-1">
                  Recipient Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="e.g. Fatima Adams (Receiving Bay Manager)"
                  className="w-full px-3 py-2 rounded-xl bg-[#FBF7F1] border border-[#BD896E]/30 text-xs text-[#2B150A] focus:outline-hidden focus:border-[#CC8468]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[#75412E]">
                    Digital Signature <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="text-[11px] text-[#8D5037] hover:underline"
                  >
                    Clear Canvas
                  </button>
                </div>
                <div className="border border-[#BD896E]/40 rounded-2xl bg-white overflow-hidden">
                  <canvas
                    ref={canvasRef}
                    width={440}
                    height={160}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                    className="w-full h-40 bg-white cursor-crosshair touch-none"
                  />
                </div>
                <span className="text-[10px] text-stone-400 block mt-1">Sign with finger or stylus</span>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E8D9CD] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPodNote(null)}
                className="px-4 py-2.5 rounded-full bg-stone-100 text-stone-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSavePodSignature}
                className="px-6 py-2.5 rounded-full bg-[#CC8468] hover:bg-[#B86643] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs"
              >
                Confirm & Submit POD
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Confirmation Receipt Modal */}
      {confirmedOrder && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl border border-[#E8D9CD] max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-start justify-between pb-4 border-b border-[#E8D9CD]">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#FBF7F1] border border-[#BD896E]/30 p-2 flex items-center justify-center shrink-0">
                  <img
                    src="/showcase/savoure-logo.png"
                    alt="Savouré Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Oven Queue Enqueued
                    </span>
                    <span className="text-xs font-mono font-bold text-[#8D5037]">
                      #{confirmedOrder.orderNumber}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A] mt-0.5">
                    Wholesale Order Confirmed
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  setActiveTab('my-orders');
                }}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Merchant & Dispatch Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FBF7F1] p-4 rounded-2xl border border-[#BD896E]/20">
              <div className="space-y-1">
                <div className="text-[10px] uppercase font-bold text-[#75412E]">Merchant / Store</div>
                <div className="font-bold text-[#2B150A]">{confirmedOrder.merchantStoreName}</div>
                <div className="text-[#66483B]">{confirmedOrder.branch || 'Main Branch'}</div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] uppercase font-bold text-[#75412E]">Delivery Schedule</div>
                <div className="font-bold text-[#2B150A]">{confirmedOrder.requestedDeliveryDate}</div>
                <div className="text-[#66483B] truncate">{confirmedOrder.deliveryAddress}</div>
              </div>
            </div>

            {/* Itemized Table */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#75412E] mb-2 flex items-center justify-between">
                <span>Itemized Bakery Batch</span>
                <span className="font-mono text-xs">{confirmedOrder.items?.length || 0} line items</span>
              </div>
              <div className="border border-[#E8D9CD] rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FBF7F1] text-[10px] font-bold uppercase text-[#75412E] border-b border-[#E8D9CD]">
                    <tr>
                      <th className="py-2.5 px-3">Item & Pack Spec</th>
                      <th className="py-2.5 px-3 text-center">Quantity</th>
                      <th className="py-2.5 px-3 text-right">Unit Price</th>
                      <th className="py-2.5 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D9CD]/50">
                    {confirmedOrder.items?.map((item, idx) => (
                      <tr key={idx} className="hover:bg-[#FBF7F1]/30">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#2B150A] flex items-center gap-1.5 flex-wrap">
                            <span>{item.productName}</span>
                            {item.supplyFormat === 'Frozen (Retail Distribution)' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-sky-50 text-sky-900 border border-sky-200 text-[9px] font-bold">
                                <Snowflake className="w-2.5 h-2.5" />
                                Frozen (Retail Dist.)
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#8D5037]">{item.packSize}</div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-[#2B150A]">
                          {item.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#66483B]">
                          R {item.unitPrice.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#2B150A]">
                          R {item.lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Financial Totals */}
            <div className="pt-2 border-t border-[#E8D9CD] space-y-1.5 text-xs">
              <div className="flex justify-between text-[#66483B]">
                <span>Items Subtotal</span>
                <span className="font-mono font-semibold">R {confirmedOrder.subtotal?.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#66483B]">
                <span>Refrigerated Cold Chain Fleet</span>
                <span className="font-mono text-emerald-700 font-semibold">Included (Free)</span>
              </div>
              <div className="flex justify-between text-[#66483B]">
                <span>VAT 0</span>
                <span className="font-mono text-emerald-700 font-semibold">R 0.00</span>
              </div>
              <div className="flex justify-between text-base font-serif font-bold text-[#2B150A] pt-2 border-t border-[#E8D9CD]">
                <span>Grand Total (ZAR)</span>
                <span className="font-mono text-[#8D5037]">R {confirmedOrder.total?.toFixed(2)}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full sm:w-auto px-4 py-2.5 rounded-full bg-[#FBF7F1] hover:bg-[#EAD8C6] border border-[#BD896E]/30 text-[#2B150A] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Order Receipt</span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <a
                  href={`https://wa.me/27613645712?text=${encodeURIComponent(
                    `Hello Savouré Bakery Dispatch, I have placed Wholesale Order #${confirmedOrder.orderNumber} for ${confirmedOrder.merchantStoreName} (Total R ${confirmedOrder.total?.toFixed(2)}). Please confirm oven baking schedule.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Dispatch</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmedOrder(null);
                    setActiveTab('my-orders');
                  }}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-[#2B150A] hover:bg-[#1E0F07] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  View in My Orders
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Print Modal */}
      {!isStaffMerchant && selectedInvoiceForPrint && (
        <InvoicePrintModal
          invoice={selectedInvoiceForPrint}
          onClose={() => setSelectedInvoiceForPrint(null)}
        />
      )}

      {/* Credit Note + Original Invoice + Updated Invoice View & Print Modal */}
      {!isStaffMerchant && selectedCreditNoteForPrint && (() => {
        const { originalInvoice, updatedInvoice } = resolveMerchantCreditNoteInvoices(selectedCreditNoteForPrint);
        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-4xl w-full p-5 sm:p-7 space-y-5 shadow-2xl border border-[#E8D9CD] max-h-[93vh] overflow-y-auto">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E8D9CD] no-print">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                      {selectedCreditNoteForPrint.type === 'REFUND' ? 'Official Refund Note' : 'Official Credit Note'}
                    </span>
                    <span className="text-xs font-mono font-bold text-[#2B150A]">
                      {selectedCreditNoteForPrint.creditNoteNumber}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl font-bold text-[#2B150A] mt-1">
                    {selectedCreditNoteForPrint.customerName}
                  </h3>
                  <p className="text-xs text-[#66483B]">
                    Issued {selectedCreditNoteForPrint.issueDate} · Reference:{' '}
                    <strong className="font-mono">
                      {selectedCreditNoteForPrint.invoiceNumber ||
                        selectedCreditNoteForPrint.merchantOrderNumber ||
                        'Account Credit'}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#FBF7F1] border border-[#E8D9CD]">
                    <button
                      type="button"
                      onClick={() => setCreditNoteModalTab('credit-note')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        creditNoteModalTab === 'credit-note'
                          ? 'bg-[#2B150A] text-white'
                          : 'text-[#66483B] hover:text-[#2B150A]'
                      }`}
                    >
                      Credit Note
                    </button>
                    {originalInvoice && (
                      <button
                        type="button"
                        onClick={() => setCreditNoteModalTab('original-invoice')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          creditNoteModalTab === 'original-invoice'
                            ? 'bg-amber-600 text-white'
                            : 'text-[#66483B] hover:text-[#2B150A]'
                        }`}
                      >
                        Original Invoice
                      </button>
                    )}
                    {updatedInvoice && (
                      <button
                        type="button"
                        onClick={() => setCreditNoteModalTab('updated-invoice')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          creditNoteModalTab === 'updated-invoice'
                            ? 'bg-emerald-700 text-white'
                            : 'text-[#66483B] hover:text-[#2B150A]'
                        }`}
                      >
                        Updated Invoice
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCreditNoteForPrint(null)}
                    className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {creditNoteModalTab === 'credit-note' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FBF7F1] p-4 rounded-2xl border border-[#E8D9CD] text-xs">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-[#8D5037]">Reason</div>
                      <div className="font-semibold text-[#2B150A] mt-0.5">{selectedCreditNoteForPrint.reason}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-[#8D5037]">Settlement Method</div>
                      <div className="font-semibold text-[#2B150A] mt-0.5">{selectedCreditNoteForPrint.settlementMethod}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-[#8D5037]">Status</div>
                      <div className="font-semibold text-emerald-800 mt-0.5">{selectedCreditNoteForPrint.status}</div>
                    </div>
                  </div>

                  {originalInvoice && updatedInvoice && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                            Original Invoice ({originalInvoice.invoiceNumber})
                          </span>
                          <button
                            type="button"
                            onClick={() => setCreditNoteModalTab('original-invoice')}
                            className="text-[10px] font-bold underline text-amber-900 cursor-pointer"
                          >
                            View Full Invoice →
                          </button>
                        </div>
                        <div className="flex justify-between text-[#66483B]">
                          <span>Original Total:</span>
                          <span className="font-mono font-bold text-[#2B150A]">
                            {currencySymbol} {originalInvoice.grandTotal.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#66483B]">
                          <span>Balance Before Credit:</span>
                          <span className="font-mono font-bold text-amber-900">
                            {currencySymbol} {originalInvoice.balanceDue.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                            Updated Invoice ({updatedInvoice.invoiceNumber})
                          </span>
                          <button
                            type="button"
                            onClick={() => setCreditNoteModalTab('updated-invoice')}
                            className="text-[10px] font-bold underline text-emerald-900 cursor-pointer"
                          >
                            View Full Invoice →
                          </button>
                        </div>
                        <div className="flex justify-between text-rose-700">
                          <span>Less Credit Applied:</span>
                          <span className="font-mono font-bold">
                            -{currencySymbol} {(Number(updatedInvoice.creditApplied) || selectedCreditNoteForPrint.grandTotal).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-emerald-900 font-bold">
                          <span>Updated Balance Due:</span>
                          <span className="font-mono">
                            {currencySymbol} {updatedInvoice.balanceDue.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="border border-[#E8D9CD] rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FBF7F1] text-[10px] uppercase font-bold text-[#75412E] border-b border-[#E8D9CD]">
                        <tr>
                          <th className="py-2.5 px-3">Item Description</th>
                          <th className="py-2.5 px-3 text-center">Qty</th>
                          <th className="py-2.5 px-3 text-right">Unit Price</th>
                          <th className="py-2.5 px-3 text-right">Credit Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8D9CD]/50">
                        {(selectedCreditNoteForPrint.items || []).map((item, idx) => (
                          <tr key={item.id || idx}>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#2B150A]">{item.description}</div>
                              <div className="text-[10px] text-[#8D5037]">{item.packSize || 'Standard Pack'}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-[#2B150A]">{item.quantity}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#66483B]">
                              {currencySymbol} {(Number(item.unitPrice) || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                              -{currencySymbol} {(Number(item.total) || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-2 border-t border-[#E8D9CD] space-y-1 text-xs">
                    <div className="flex justify-between text-[#66483B]">
                      <span>Subtotal</span>
                      <span className="font-mono font-semibold">
                        -{currencySymbol} {(Number(selectedCreditNoteForPrint.subtotal) || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#66483B]">
                      <span>VAT</span>
                      <span className="font-mono font-semibold">
                        -{currencySymbol} {(Number(selectedCreditNoteForPrint.vatTotal) || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-base font-serif font-bold text-rose-700 pt-2 border-t border-[#E8D9CD]">
                      <span>Total Credited ({currencySymbol})</span>
                      <span className="font-mono">
                        -{currencySymbol} {(Number(selectedCreditNoteForPrint.grandTotal) || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {selectedCreditNoteForPrint.notes && (
                    <div className="p-3 rounded-xl bg-[#FBF7F1] border border-[#E8D9CD] text-xs text-[#66483B]">
                      <strong>Notes:</strong> {selectedCreditNoteForPrint.notes}
                    </div>
                  )}
                </>
              )}

              {creditNoteModalTab === 'original-invoice' && originalInvoice && (
                <div className="bg-[#120F0D] p-3 sm:p-5 rounded-2xl">
                  <LuxuryInvoice invoice={originalInvoice} documentLabel="ORIGINAL INVOICE" />
                </div>
              )}

              {creditNoteModalTab === 'updated-invoice' && updatedInvoice && (
                <div className="bg-[#120F0D] p-3 sm:p-5 rounded-2xl">
                  <LuxuryInvoice
                    invoice={updatedInvoice}
                    documentLabel="UPDATED INVOICE"
                    creditNoteReference={selectedCreditNoteForPrint.creditNoteNumber}
                  />
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3 no-print">
                <button
                  type="button"
                  onClick={() => setSelectedCreditNoteForPrint(null)}
                  className="px-4 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (creditNoteModalTab === 'credit-note') {
                      handlePrintCreditNoteDoc(selectedCreditNoteForPrint);
                    } else {
                      window.print();
                    }
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#2B150A] hover:bg-[#1E0F07] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {creditNoteModalTab === 'original-invoice'
                      ? 'Print Original Invoice'
                      : creditNoteModalTab === 'updated-invoice'
                      ? 'Print Updated Invoice'
                      : 'Print Credit Note'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
