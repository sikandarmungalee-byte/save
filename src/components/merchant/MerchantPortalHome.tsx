import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  Layers,
  MessageCircle,
  Package,
  PenTool,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  TableProperties,
  Truck,
  AlertCircle,
  CheckCircle2,
  CreditCard,
  X,
} from 'lucide-react';
import type { MerchantOrder } from '../../types/erp';
import { SHOWCASE_CONTACT } from '../showcase/showcaseData';
import heroPastryImage from '../../assets/images/merchant_executive_hero_1797867600834.jpg';

export type MerchantHomeCategory =
  | 'all'
  | 'ordering'
  | 'orders'
  | 'billing'
  | 'account';

export interface MerchantHomeSubcategoryAction {
  id: string;
  category: Exclude<MerchantHomeCategory, 'all'>;
  categoryLabel: string;
  title: string;
  subtitle: string;
  metric?: string;
  urgent?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export interface MerchantPortalHomeProps {
  accessLevel?: 'ceo' | 'staff';
  customerDisplayName: string;
  contactPersonName?: string;
  currentBranch: string;
  currencySymbol: string;
  portalAccess: {
    orderingAllowed: boolean;
    todayWindowText: string;
    currentDayLabel: string;
    message: string;
    nextOpenText?: string | null;
    reasonCode?: string;
  };
  specialRateCount: number;
  specialDiscountPercent?: number;
  pendingOrdersCount: number;
  totalOrdersCount: number;
  deliveredOrdersCount?: number;
  totalBilled: number;
  totalPaid: number;
  totalBalanceDue: number;
  invoicesCount: number;
  unpaidInvoicesCount: number;
  overdueInvoicesCount: number;
  creditNotesCount: number;
  totalCreditedValue: number;
  deliveryNotesCount: number;
  unsignedPodCount: number;
  reportsCount: number;
  pendingPaymentsCount?: number;
  productCount: number;
  latestPreviousOrder: MerchantOrder | null;
  onOpenOrderDesk: (options?: {
    layout?: 'cards' | 'matrix';
    supplyFormat?: 'Fresh' | 'Frozen (Retail Distribution)';
    repeatLatest?: boolean;
  }) => void;
  onOpenMyOrders: (filter?: 'ALL' | 'PENDING') => void;
  onOpenDeliveryNotes: () => void;
  onOpenInvoices: (filter?: 'ALL' | 'Pending' | 'Overdue') => void;
  onOpenPayments: () => void;
  onOpenCreditNotes: () => void;
  onOpenReports: () => void;
  onOpenPushAlerts: () => void;
  onBackToWebsite: () => void;
}

const CEO_CATEGORY_TABS: { id: MerchantHomeCategory; label: string }[] = [
  { id: 'all', label: 'All Services' },
  { id: 'ordering', label: 'Ordering' },
  { id: 'orders', label: 'Orders & Dispatch' },
  { id: 'billing', label: 'Billing & Finance' },
  { id: 'account', label: 'Account & Alerts' },
];

const STAFF_CATEGORY_TABS: { id: MerchantHomeCategory; label: string }[] = [
  { id: 'all', label: 'All Services' },
  { id: 'ordering', label: 'Ordering' },
  { id: 'orders', label: 'Order Tracking' },
  { id: 'account', label: 'Order Alerts' },
];

export const MerchantPortalHome: React.FC<MerchantPortalHomeProps> = ({
  accessLevel = 'ceo',
  customerDisplayName,
  contactPersonName,
  currentBranch,
  currencySymbol,
  portalAccess,
  specialRateCount,
  specialDiscountPercent = 0,
  pendingOrdersCount,
  totalOrdersCount,
  deliveredOrdersCount = 0,
  totalBilled,
  totalPaid,
  totalBalanceDue,
  invoicesCount,
  unpaidInvoicesCount,
  overdueInvoicesCount,
  creditNotesCount,
  totalCreditedValue,
  deliveryNotesCount,
  unsignedPodCount,
  reportsCount,
  pendingPaymentsCount = 0,
  productCount,
  latestPreviousOrder,
  onOpenOrderDesk,
  onOpenMyOrders,
  onOpenDeliveryNotes,
  onOpenInvoices,
  onOpenPayments,
  onOpenCreditNotes,
  onOpenReports,
  onOpenPushAlerts,
  onBackToWebsite,
}) => {
  const isStaff = accessLevel === 'staff';
  const categoryTabs = isStaff ? STAFF_CATEGORY_TABS : CEO_CATEGORY_TABS;
  const [activeCategory, setActiveCategory] = useState<MerchantHomeCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const { greeting, fullDate, shortDate } = useMemo(() => {
    try {
      const now = new Date();
      const saHour = Number(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Africa/Johannesburg',
          hour: '2-digit',
          hour12: false,
        }).format(now)
      );
      const greet =
        saHour < 12 ? 'Good morning' : saHour < 18 ? 'Good afternoon' : 'Good evening';
      return {
        greeting: greet,
        fullDate: new Intl.DateTimeFormat('en-ZA', {
          timeZone: 'Africa/Johannesburg',
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(now),
        shortDate: new Intl.DateTimeFormat('en-ZA', {
          timeZone: 'Africa/Johannesburg',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(now),
      };
    } catch {
      return { greeting: 'Welcome back', fullDate: 'Today', shortDate: 'Today' };
    }
  }, []);

  const formatMoney = (amount: number) =>
    `${currencySymbol} ${Number(amount || 0).toLocaleString('en-ZA', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const subcategories: MerchantHomeSubcategoryAction[] = useMemo(() => {
    const orderingAndTrackingTiles: MerchantHomeSubcategoryAction[] = [
      {
        id: 'order-fresh',
        category: 'ordering',
        categoryLabel: 'Ordering',
        title: 'Wholesale Order Desk',
        subtitle: 'Order fresh chilled artisanal pastries, flatbreads, and daily bakery batches.',
        metric: `${productCount} items`,
        icon: ShoppingBag,
        onSelect: () => onOpenOrderDesk({ layout: 'cards', supplyFormat: 'Fresh' }),
      },
      {
        id: 'order-frozen',
        category: 'ordering',
        categoryLabel: 'Ordering',
        title: 'Frozen Retail Supply',
        subtitle: 'Sealed -18°C retail-ready packs prepared for supermarket freezers and cold chain.',
        metric: '-18°C cold chain',
        icon: Snowflake,
        onSelect: () =>
          onOpenOrderDesk({ layout: 'cards', supplyFormat: 'Frozen (Retail Distribution)' }),
      },
      {
        id: 'order-matrix',
        category: 'ordering',
        categoryLabel: 'Ordering',
        title: 'Express Bulk Matrix',
        subtitle: 'High-speed tabular order sheet built for rapid multi-SKU commercial restocking.',
        metric: 'Fast entry',
        icon: TableProperties,
        onSelect: () => onOpenOrderDesk({ layout: 'matrix' }),
      },
      {
        id: 'standing-reorder',
        category: 'ordering',
        categoryLabel: 'Ordering',
        title: latestPreviousOrder ? 'Repeat Standing Order' : 'Wholesale Catalogue',
        subtitle: latestPreviousOrder
          ? `Pre-fill your basket from #${latestPreviousOrder.orderNumber} (${latestPreviousOrder.items?.length || 0} lines) in one tap.`
          : 'Browse live commercial pack sizes, contract rates, and bakery specifications.',
        metric: latestPreviousOrder
          ? isStaff
            ? `${latestPreviousOrder.items?.length || 0} lines`
            : formatMoney(latestPreviousOrder.total || 0)
          : 'Live pricing',
        icon: RotateCcw,
        onSelect: () =>
          onOpenOrderDesk({
            layout: 'cards',
            repeatLatest: Boolean(latestPreviousOrder),
          }),
      },
      {
        id: 'active-orders',
        category: 'orders',
        categoryLabel: isStaff ? 'Order Tracking' : 'Orders & Dispatch',
        title: 'Active Bakery Queue',
        subtitle: 'Monitor orders currently awaiting approval, baking in our ovens, or preparing for dispatch.',
        metric: pendingOrdersCount > 0 ? `${pendingOrdersCount} active` : 'All clear',
        urgent: pendingOrdersCount > 0,
        icon: Clock,
        onSelect: () => onOpenMyOrders(pendingOrdersCount > 0 ? 'PENDING' : 'ALL'),
      },
      {
        id: 'order-history',
        category: 'orders',
        categoryLabel: isStaff ? 'Order Tracking' : 'Orders & Dispatch',
        title: 'Order History & Tracking',
        subtitle: 'Review all submitted wholesale orders, live status steps, and scheduled delivery dates.',
        metric: `${totalOrdersCount} orders`,
        icon: Package,
        onSelect: () => onOpenMyOrders('ALL'),
      },
    ];

    const ceoExecutiveTiles: MerchantHomeSubcategoryAction[] = [
      {
        id: 'delivery-pods',
        category: 'orders',
        categoryLabel: 'Orders & Dispatch',
        title: 'Delivery Notes & POD',
        subtitle: 'Inspect dispatched consignments and sign digital proof of delivery on phone or tablet.',
        metric:
          unsignedPodCount > 0
            ? `${unsignedPodCount} to sign`
            : `${deliveryNotesCount} notes`,
        urgent: unsignedPodCount > 0,
        icon: PenTool,
        onSelect: onOpenDeliveryNotes,
      },
      {
        id: 'tax-invoices',
        category: 'billing',
        categoryLabel: 'Billing & Finance',
        title: 'Tax Invoices',
        subtitle: 'View, download, and print official SARS-compliant tax invoices for your store.',
        metric: `${invoicesCount} invoices`,
        icon: FileText,
        onSelect: () => onOpenInvoices('ALL'),
      },
      {
        id: 'outstanding-balances',
        category: 'billing',
        categoryLabel: 'Billing & Finance',
        title: 'Outstanding Balances',
        subtitle: 'Check open or overdue statements and reconcile balances remaining on account.',
        metric:
          overdueInvoicesCount > 0
            ? `${overdueInvoicesCount} overdue`
            : unpaidInvoicesCount > 0
              ? `${unpaidInvoicesCount} open`
              : 'Settled',
        urgent: overdueInvoicesCount > 0 || totalBalanceDue > 0,
        icon: Receipt,
        onSelect: () =>
          onOpenInvoices(overdueInvoicesCount > 0 ? 'Overdue' : unpaidInvoicesCount > 0 ? 'Pending' : 'ALL'),
      },
      {
        id: 'submit-payment-pop',
        category: 'billing',
        categoryLabel: 'Billing & Finance',
        title: 'Submit Payment & POP',
        subtitle: 'Submit full or partial invoice payments with uploaded Proof of Payment for Accounts approval.',
        metric:
          pendingPaymentsCount > 0
            ? `${pendingPaymentsCount} pending`
            : 'Upload POP',
        urgent: pendingPaymentsCount > 0,
        icon: CreditCard,
        onSelect: onOpenPayments,
      },
      {
        id: 'credit-notes',
        category: 'billing',
        categoryLabel: 'Billing & Finance',
        title: 'Credit Notes & Refunds',
        subtitle: 'Inspect official credit adjustments, refund settlements, and updated tax invoices.',
        metric:
          creditNotesCount > 0
            ? `-${currencySymbol}${Math.round(totalCreditedValue).toLocaleString('en-ZA')}`
            : '0 notes',
        icon: Layers,
        onSelect: onOpenCreditNotes,
      },
      {
        id: 'reports-statements',
        category: 'billing',
        categoryLabel: 'Billing & Finance',
        title: 'Reports & Statements',
        subtitle: 'Generate executive purchase summaries, monthly statements, and accounting exports.',
        metric: `${reportsCount} saved`,
        icon: BarChart3,
        onSelect: onOpenReports,
      },
    ];

    const pushTile: MerchantHomeSubcategoryAction = {
      id: 'push-alerts',
      category: 'account',
      categoryLabel: isStaff ? 'Order Alerts' : 'Account & Alerts',
      title: 'Phone Push Alerts',
      subtitle: isStaff
        ? 'Configure instant lock-screen alerts on your phone for live bakery order and dispatch updates.'
        : 'Configure instant lock-screen alerts on your phone for order updates and new invoices.',
      metric: 'iOS & Android',
      icon: Bell,
      onSelect: onOpenPushAlerts,
    };

    return isStaff
      ? [...orderingAndTrackingTiles, pushTile]
      : [...orderingAndTrackingTiles, ...ceoExecutiveTiles, pushTile];
  }, [
    isStaff,
    productCount,
    latestPreviousOrder,
    pendingOrdersCount,
    totalOrdersCount,
    unsignedPodCount,
    deliveryNotesCount,
    invoicesCount,
    overdueInvoicesCount,
    unpaidInvoicesCount,
    totalBalanceDue,
    creditNotesCount,
    totalCreditedValue,
    reportsCount,
    pendingPaymentsCount,
    currencySymbol,
    onOpenOrderDesk,
    onOpenMyOrders,
    onOpenDeliveryNotes,
    onOpenInvoices,
    onOpenPayments,
    onOpenCreditNotes,
    onOpenReports,
    onOpenPushAlerts,
  ]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MerchantHomeCategory, number> = {
      all: subcategories.length,
      ordering: 0,
      orders: 0,
      billing: 0,
      account: 0,
    };
    subcategories.forEach((s) => {
      counts[s.category] += 1;
    });
    return counts;
  }, [subcategories]);

  const filteredSubcategories = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (q) {
      return subcategories.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.subtitle.toLowerCase().includes(q) ||
          s.categoryLabel.toLowerCase().includes(q)
      );
    }
    if (activeCategory === 'all') return subcategories;
    return subcategories.filter((s) => s.category === activeCategory);
  }, [subcategories, activeCategory, searchQuery]);

  const whatsappAccountHref = `https://wa.me/${SHOWCASE_CONTACT.whatsappNumber}?text=${encodeURIComponent(
    `Hello Savouré Wholesale Desk, this is ${customerDisplayName} (${currentBranch}).`
  )}`;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* ===================================================================== */}
      {/* 1. EXECUTIVE WELCOME HERO                                             */}
      {/* ===================================================================== */}
      <section
        aria-label="Merchant Account Welcome"
        className="relative rounded-3xl overflow-hidden bg-[#1A0F0A] text-[#FAF7F2] border border-[#3B2316]"
      >
        {/* Editorial Photography Backdrop with Measured Contrast Scrim */}
        {!heroImgFailed ? (
          <div className="absolute inset-0 pointer-events-none select-none">
            <img
              src={heroPastryImage}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover object-right opacity-70 sm:opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1A0F0A] via-[#1A0F0A]/90 to-[#1A0F0A]/55 lg:bg-gradient-to-r lg:from-[#1A0F0A] lg:via-[#1A0F0A]/92 lg:to-[#1A0F0A]/25" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#23140C] via-[#1A0F0A] to-[#2E1A10] pointer-events-none" />
        )}

        <div className="relative z-10 px-5 py-7 sm:px-8 sm:py-10 lg:px-11 lg:py-12 flex flex-col justify-between gap-7 lg:max-w-[66%]">
          <div className="space-y-3">
            {/* Unboxed Metadata Line */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] text-[#DEC7B6] tracking-[0.01em]">
              <span className="font-medium text-[#E5A983]">{greeting}</span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span>{isStaff ? 'Staff Ordering Desk' : 'Accounts Team Portal'}</span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span>{currentBranch}</span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span className="tabular-nums sm:hidden">{shortDate}</span>
              <span className="tabular-nums hidden sm:inline">{fullDate}</span>
            </div>

            {/* Hero Display Greeting */}
            <h1 className="font-serif text-[28px] sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-white [text-wrap:balance]">
              Welcome, {customerDisplayName}
            </h1>

            {/* Subtitle & Live Ordering Window Status */}
            <p className="text-sm sm:text-[15px] text-[#D8C7BA] leading-relaxed max-w-xl">
              {contactPersonName && contactPersonName.toLowerCase() !== customerDisplayName.toLowerCase()
                ? `Signed in as ${contactPersonName}. `
                : ''}
              {isStaff
                ? 'Place daily wholesale bakery orders, repeat standing store orders, and track live oven & dispatch progress.'
                : 'Manage your daily wholesale orders, live bakery dispatches, tax invoices, and statements from one executive desk.'}
            </p>

            {/* Quiet Operational Metadata Line (Unboxed, No Pills) */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-[#C7B3A4]">
              <span className="inline-flex items-center gap-1.5">
                {portalAccess.orderingAllowed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
                <span className={portalAccess.orderingAllowed ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                  {portalAccess.orderingAllowed ? 'Ordering open' : 'Ordering paused'}
                </span>
                <span className="tabular-nums text-[#C7B3A4]">({portalAccess.todayWindowText})</span>
              </span>

              {(specialRateCount > 0 || specialDiscountPercent > 0) && (
                <>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#E5A983] font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      {specialRateCount > 0
                        ? `${specialRateCount} contract rate${specialRateCount === 1 ? '' : 's'} active`
                        : `${specialDiscountPercent}% trade discount active`}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Focal Primary Action + Optional Secondary Standing Re-Order */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenOrderDesk({ layout: 'cards', supplyFormat: 'Fresh' })}
              className="min-h-[46px] sm:min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D49168] hover:bg-[#E2A27A] active:scale-[0.99] text-[#1A0F0A] text-sm font-bold inline-flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>Place New Order</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {latestPreviousOrder && (
              <button
                type="button"
                onClick={() => onOpenOrderDesk({ layout: 'cards', repeatLatest: true })}
                className="min-h-[46px] sm:min-h-[44px] px-5 py-2.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/18 text-[#FAF7F2] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4 text-[#E5A983] shrink-0" />
                <span>Repeat #{latestPreviousOrder.orderNumber}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. FULL-WIDTH 4-COLUMN EXECUTIVE ACCOUNT SUMMARY STRIP                */}
      {/* ===================================================================== */}
      <section
        aria-label="Account Financial & Order Overview"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <button
          type="button"
          onClick={() => onOpenMyOrders(pendingOrdersCount > 0 ? 'PENDING' : 'ALL')}
          className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-500">Active Orders</span>
            <Clock className="w-4 h-4 text-[#B86643] shrink-0" />
          </div>
          <div className="mt-2.5 font-mono tabular-nums text-2xl sm:text-[28px] font-bold text-[#23140C] leading-none">
            {pendingOrdersCount}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
            <span className="truncate">In bakery queue</span>
            <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenMyOrders('ALL')}
          className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-500">Total Orders</span>
            <Package className="w-4 h-4 text-[#B86643] shrink-0" />
          </div>
          <div className="mt-2.5 font-mono tabular-nums text-2xl sm:text-[28px] font-bold text-[#23140C] leading-none">
            {totalOrdersCount}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
            <span className="truncate">Commercial orders</span>
            <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
        </button>

        {isStaff ? (
          <>
            <button
              type="button"
              onClick={() => onOpenMyOrders('ALL')}
              className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500">Dispatched &amp; Delivered</span>
                <Truck className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-2.5 font-mono tabular-nums text-2xl sm:text-[28px] font-bold text-[#23140C] leading-none">
                {deliveredOrdersCount}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-emerald-700">
                <span className="truncate">Completed deliveries</span>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenOrderDesk({ layout: 'cards', supplyFormat: 'Fresh' })}
              className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500">Wholesale Catalogue</span>
                <ShoppingBag className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-2.5 font-mono tabular-nums text-2xl sm:text-[28px] font-bold text-[#23140C] leading-none">
                {productCount}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
                <span className="truncate">Items ready to order</span>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onOpenInvoices('ALL')}
              className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500">Total Invoiced</span>
                <Receipt className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-2.5 font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#23140C] leading-none truncate">
                {formatMoney(totalBilled)}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-emerald-700">
                <span className="truncate font-mono tabular-nums">Settled {formatMoney(totalPaid)}</span>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenInvoices(overdueInvoicesCount > 0 ? 'Overdue' : unpaidInvoicesCount > 0 ? 'Pending' : 'ALL')
              }
              className="group text-left p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] transition-colors duration-150 cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500">Account Balance</span>
                {totalBalanceDue > 0 ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
              </div>
              <div
                className={`mt-2.5 font-mono tabular-nums text-xl sm:text-2xl font-bold leading-none truncate ${
                  overdueInvoicesCount > 0
                    ? 'text-rose-700'
                    : totalBalanceDue > 0
                      ? 'text-amber-800'
                      : 'text-emerald-700'
                }`}
              >
                {formatMoney(totalBalanceDue)}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
                <span className="truncate">
                  {overdueInvoicesCount > 0
                    ? `${overdueInvoicesCount} overdue statement${overdueInvoicesCount === 1 ? '' : 's'}`
                    : totalBalanceDue > 0
                      ? 'Pending settlement'
                      : 'Account fully settled'}
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#B86643] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>
          </>
        )}
      </section>

      {/* ===================================================================== */}
      {/* 3. SUBCATEGORIES DIRECTORY & EXECUTIVE TILES GRID                     */}
      {/* ===================================================================== */}
      <section aria-label="Portal Subcategories" className="space-y-4 sm:space-y-5">
        {/* Directory Title + Search + Department Filter Bar */}
        <div className="flex flex-col gap-3.5 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#23140C] tracking-tight">
                {isStaff ? 'Ordering & Tracking Services' : 'Portal Subcategories'}
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                {isStaff
                  ? 'Select a tile below to place a wholesale order or track live bakery dispatch status.'
                  : 'Select any workspace tile below to place orders, track dispatches, or manage your account.'}
              </p>
            </div>

            {/* Clean Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isStaff ? 'Search ordering or order tracking...' : 'Search services, invoices, orders...'}
                className="w-full min-h-[44px] sm:min-h-[38px] pl-10 pr-9 py-2 rounded-xl bg-white border border-stone-200 focus:border-[#B86643] focus:ring-1 focus:ring-[#B86643] text-base sm:text-xs text-[#23140C] placeholder-stone-400 outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-[#23140C] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Department Filter Tabs */}
          {!searchQuery && (
            <div
              role="tablist"
              aria-label="Filter subcategories by department"
              className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
            >
              {categoryTabs.map((tab) => {
                const isActive = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveCategory(tab.id)}
                    className={`min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[#23140C] text-[#FAF7F2]'
                        : 'bg-white border border-stone-200 text-[#3B2316] hover:border-[#B86643] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                        isActive ? 'text-[#E5A983]' : 'text-stone-400'
                      }`}
                    >
                      {categoryCounts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Executive Subcategory Tiles Grid */}
        {filteredSubcategories.length === 0 ? (
          <div className="py-12 px-4 rounded-2xl bg-white border border-stone-200 text-center space-y-2">
            <p className="text-sm text-stone-600">
              No portal subcategory matches &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-semibold text-[#9D4D32] hover:text-[#23140C] underline cursor-pointer"
            >
              Show all subcategories
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {filteredSubcategories.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onSelect}
                  className="group relative flex flex-col justify-between p-4 sm:p-5 lg:p-6 rounded-2xl bg-white border border-stone-200/90 hover:border-[#B86643] hover:bg-[#FAF7F2]/50 active:scale-[0.985] transition-all duration-150 cursor-pointer text-left min-h-[154px] sm:min-h-[192px] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B86643]"
                >
                  {/* Tile Top: Icon Medallion + Clean Unboxed Metric */}
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#FAF7F2] border border-stone-200/90 group-hover:bg-[#23140C] group-hover:border-[#23140C] flex items-center justify-center text-[#3B2316] group-hover:text-[#E5A983] transition-colors duration-150 shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>

                    {tile.metric && (
                      <span
                        className={`text-[11px] font-mono tabular-nums font-semibold text-right truncate max-w-[110px] pt-0.5 ${
                          tile.urgent ? 'text-[#9D4D32]' : 'text-stone-500'
                        }`}
                      >
                        {tile.metric}
                      </span>
                    )}
                  </div>

                  {/* Tile Body: Quiet Category Kicker + Serif Title + Description */}
                  <div className="mt-4 sm:mt-5 w-full flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] font-medium text-[#9D4D32]/90 leading-none mb-1.5">
                        {tile.categoryLabel}
                      </div>
                      <h3 className="font-serif font-bold text-[15px] sm:text-[17px] text-[#23140C] leading-snug tracking-tight">
                        {tile.title}
                      </h3>
                      <p className="text-xs text-stone-500 leading-relaxed mt-1.5 line-clamp-2">
                        {tile.subtitle}
                      </p>
                    </div>

                    {/* Subtle Hairline Footer Affordance */}
                    <div className="flex items-center justify-between pt-3 mt-3.5 border-t border-stone-100 text-xs text-stone-400 group-hover:text-[#9D4D32] transition-colors duration-150">
                      <span className="font-medium">Open</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-150" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* 4. QUIET EXECUTIVE ACCOUNT CONCIERGE BAR                              */}
      {/* ===================================================================== */}
      <footer className="pt-4 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-500">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-serif font-semibold text-[#23140C]">Savouré Wholesale Concierge</span>
          <span aria-hidden="true" className="text-stone-300">
            ·
          </span>
          <span>Direct bakery dispatch &amp; cold-chain fleet support</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <a
            href={whatsappAccountHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[#23140C] hover:text-[#9D4D32] transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
            <span>WhatsApp Dispatch</span>
          </a>
          <button
            type="button"
            onClick={onBackToWebsite}
            className="inline-flex items-center gap-1.5 font-semibold text-stone-600 hover:text-[#23140C] transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#B86643]" />
            <span>Public Storefront</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
