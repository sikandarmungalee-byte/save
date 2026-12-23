import React, { useState, useMemo, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERP_MODULES, ERPModule, ModuleSubcategory } from './moduleRegistry';
import {
  Search,
  Bell,
  ChevronDown,
  Lock,
  LogOut,
  Smartphone,
  Globe,
  RefreshCw,
  CheckCircle2,
  X,
  ArrowRight,
  Layers,
  Download,
  ShoppingBag,
  FileText,
  Inbox,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { InstallAppBanner } from '../InstallAppBanner';
import { openUniversalInstallModal } from '../UniversalInstallModal';
import { PushNotificationModal } from '../PushNotificationPanel';

interface SquareTileDashboardProps {
  onSelectModule: (moduleId: string) => void;
  onSelectSubcategory: (moduleId: string, subcategoryId: string) => void;
  onOpenLoginModal: () => void;
  onGoToWebsite?: () => void;
}

type CategoryFilterId = 'all' | 'sales' | 'orders' | 'production' | 'admin';

const MODULE_CATEGORY_MAP: Record<string, Exclude<CategoryFilterId, 'all'>> = {
  dashboard: 'sales',
  invoices: 'sales',
  'invoice-studio': 'sales',
  quotations: 'sales',
  payments: 'sales',
  'payment-approvals': 'sales',
  'price-lists': 'sales',
  'credit-notes': 'sales',
  customers: 'sales',
  crm: 'sales',
  enquiries: 'sales',

  'merchant-orders': 'orders',
  'delivery-notes': 'orders',
  pos: 'orders',
  merchants: 'orders',
  'merchant-controls': 'orders',
  'merchant-guide': 'orders',
  'website-showcase': 'orders',

  catalog: 'production',
  stock: 'production',
  'barcode-scanner': 'production',
  'production-line': 'production',

  payroll: 'admin',
  attendance: 'admin',
  accounting: 'admin',
  reports: 'admin',
  users: 'admin',
  database: 'admin',
  settings: 'admin',
};

const CATEGORY_TABS: { id: CategoryFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sales', label: 'Sales & Billing' },
  { id: 'orders', label: 'Orders & POS' },
  { id: 'production', label: 'Stock & Bakery' },
  { id: 'admin', label: 'Team & Admin' },
];

export const SquareTileDashboard: React.FC<SquareTileDashboardProps> = ({
  onSelectModule,
  onSelectSubcategory,
  onOpenLoginModal,
  onGoToWebsite,
}) => {
  const erp = useERP();
  const { currentUser, lockApp, logout, refreshData, syncStatus } = erp;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryFilterId>('all');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showPushModal, setShowPushModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isStandalonePWA, setIsStandalonePWA] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandalonePWA(standalone);
  }, []);

  // Close popovers on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowProfileMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Formatted current date (desktop full + mobile compact)
  const { fullDate, shortDate } = useMemo(() => {
    try {
      const now = new Date();
      return {
        fullDate: new Intl.DateTimeFormat('en-ZA', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(now),
        shortDate: new Intl.DateTimeFormat('en-ZA', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(now),
      };
    } catch {
      return { fullDate: 'Today', shortDate: 'Today' };
    }
  }, []);

  // Compute live operational counts for the top summary strip
  const operationalMetrics = useMemo(() => {
    const pendingOrders = (erp.merchantOrders || []).filter((o: any) => o.status === 'PENDING').length;
    const pendingPaymentApprovals = (erp.merchantPaymentSubmissions || []).filter(
      (s) => s.status === 'PENDING'
    ).length;
    const overdueInvoices = erp.invoices.filter((i) => i.status === 'Overdue').length;
    const unpaidInvoices = erp.invoices.filter((i) => i.balanceDue > 0).length;
    const totalBalanceDue = erp.invoices.reduce((sum, inv) => sum + (inv.balanceDue || 0), 0);
    const newEnquiries = (erp.enquiries || []).filter((e) => e.status === 'NEW').length;
    const outOfStockCount = (erp.stockItemStatuses || []).filter(
      (s) => s.isFinished || s.quantityOnHand <= 0
    ).length;

    return {
      pendingOrders,
      pendingPaymentApprovals,
      overdueInvoices,
      unpaidInvoices,
      totalBalanceDue,
      newEnquiries,
      outOfStockCount,
    };
  }, [
    erp.merchantOrders,
    erp.merchantPaymentSubmissions,
    erp.invoices,
    erp.enquiries,
    erp.stockItemStatuses,
  ]);

  // Compute live actionable notifications
  const notificationsList = useMemo(() => {
    const list: {
      id: string;
      title: string;
      desc: string;
      type: 'alert' | 'info' | 'warning';
      moduleId: string;
      subId?: string;
    }[] = [];

    if (operationalMetrics.pendingPaymentApprovals > 0) {
      list.push({
        id: 'pending-pop-approvals',
        title: `${operationalMetrics.pendingPaymentApprovals} Merchant POP${operationalMetrics.pendingPaymentApprovals === 1 ? '' : 's'} Awaiting Approval`,
        desc: 'Review Proof of Payment before deducting from invoice balances.',
        type: 'warning',
        moduleId: 'payment-approvals',
        subId: 'pending-approvals',
      });
    }

    if (operationalMetrics.pendingOrders > 0) {
      list.push({
        id: 'pending-orders',
        title: `${operationalMetrics.pendingOrders} Pending Merchant Orders`,
        desc: 'New wholesale orders awaiting bakery review and approval.',
        type: 'warning',
        moduleId: 'merchant-orders',
        subId: 'orders-pending',
      });
    }

    if (operationalMetrics.overdueInvoices > 0) {
      list.push({
        id: 'overdue-inv',
        title: `${operationalMetrics.overdueInvoices} Overdue Tax Invoices`,
        desc: 'Review accounts receivable and initiate debtor follow-up.',
        type: 'alert',
        moduleId: 'invoices',
        subId: 'overdue-invoices',
      });
    }

    const unpaidNonOverdue = erp.invoices.filter(
      (i) => i.balanceDue > 0 && i.status !== 'Overdue'
    ).length;
    if (unpaidNonOverdue > 0) {
      list.push({
        id: 'unpaid-inv',
        title: `${unpaidNonOverdue} Invoices Due for Settlement`,
        desc: 'Outstanding client balances ready for payment capture.',
        type: 'warning',
        moduleId: 'invoices',
        subId: 'unpaid-invoices',
      });
    }

    const inTransit = erp.deliveryNotes.filter((d) => d.status === 'In Transit').length;
    if (inTransit > 0) {
      list.push({
        id: 'in-transit',
        title: `${inTransit} Active Deliveries in Transit`,
        desc: 'Fleet dispatches out for store delivery and POD sign-off.',
        type: 'info',
        moduleId: 'delivery-notes',
        subId: 'in-transit-deliveries',
      });
    }

    if (operationalMetrics.outOfStockCount > 0) {
      list.push({
        id: 'stock-out',
        title: `${operationalMetrics.outOfStockCount} Bakery Items Out of Stock`,
        desc: 'Depleted pastry products requiring fresh production runs.',
        type: 'alert',
        moduleId: 'stock',
        subId: 'finished-out-of-stock',
      });
    }

    const pendingQuotes = erp.quotations.filter((q) => q.status === 'Sent').length;
    if (pendingQuotes > 0) {
      list.push({
        id: 'quotes-pending',
        title: `${pendingQuotes} Commercial Quotations Pending`,
        desc: 'Awaiting retailer sign-off for tax invoice conversion.',
        type: 'info',
        moduleId: 'quotations',
        subId: 'pending-quotes',
      });
    }

    if (operationalMetrics.newEnquiries > 0) {
      list.push({
        id: 'enquiries-new',
        title: `${operationalMetrics.newEnquiries} New Customer Enquiries`,
        desc: 'Incoming website cart & trade enquiries awaiting contact.',
        type: 'info',
        moduleId: 'enquiries',
        subId: 'new-enquiries',
      });
    }

    return list;
  }, [erp.invoices, erp.deliveryNotes, erp.quotations, operationalMetrics]);

  // Permission check for current user
  const isModuleAllowed = (moduleId: string): boolean => {
    if (!currentUser || currentUser.role === 'merchant') return false;
    if (currentUser.role === 'super_admin') return true;
    const perms = currentUser.permissions;
    if (!perms) return false;

    switch (moduleId) {
      case 'dashboard':
        return true;
      case 'invoices':
      case 'invoice-studio':
        return Boolean(perms.invoices);
      case 'credit-notes':
        return Boolean(perms.creditNotes ?? perms.invoices ?? perms.payments);
      case 'delivery-notes':
        return Boolean(perms.deliveryNotes);
      case 'quotations':
        return Boolean(perms.quotations);
      case 'payments':
        return Boolean(perms.payments);
      case 'payment-approvals':
        return Boolean(perms.paymentApprovals ?? perms.payments ?? perms.invoices);
      case 'price-lists':
        return Boolean(perms.priceLists ?? perms.catalog ?? perms.merchants);
      case 'customers':
        return Boolean(perms.customers);
      case 'catalog':
        return Boolean(perms.catalog);
      case 'stock':
        return Boolean(perms.stock);
      case 'barcode-scanner':
        return Boolean(perms.barcodeScanner ?? currentUser.role === 'logistics');
      case 'merchant-orders':
        return Boolean(perms.merchantOrders ?? true);
      case 'website-showcase':
        return Boolean(perms.websiteShowcase ?? currentUser.role === 'sales');
      case 'payroll':
        return Boolean(perms.payroll);
      case 'attendance':
        return Boolean(perms.attendance ?? perms.payroll ?? perms.manageUsers);
      case 'accounting':
        return Boolean(perms.accounting);
      case 'reports':
        return Boolean(perms.reports);
      case 'crm':
        return Boolean(perms.crmLeads);
      case 'enquiries':
        return Boolean(
          perms.enquiries ?? perms.crmLeads ?? perms.websiteShowcase ?? currentUser.role === 'sales'
        );
      case 'users':
        return Boolean(perms.manageUsers);
      case 'merchants':
        return Boolean(perms.merchants ?? perms.manageUsers);
      case 'merchant-controls':
        return Boolean(perms.merchantControls ?? perms.merchants ?? perms.manageUsers);
      case 'merchant-guide':
        return Boolean(perms.merchants ?? perms.merchantOrders ?? perms.manageUsers ?? true);
      case 'pos':
        return Boolean(perms.pos ?? true);
      case 'production-line':
        return Boolean(perms.productionLine ?? true);
      case 'database':
        return Boolean(perms.databaseExplorer);
      case 'settings':
        return Boolean(perms.companySettings);
      default:
        return false;
    }
  };

  const allowedModules = useMemo(() => {
    return ERP_MODULES.filter((m) => isModuleAllowed(m.id));
  }, [currentUser]);

  // Count per category for segmented tabs
  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilterId, number> = {
      all: allowedModules.length,
      sales: 0,
      orders: 0,
      production: 0,
      admin: 0,
    };
    allowedModules.forEach((m) => {
      const cat = MODULE_CATEGORY_MAP[m.id] || 'admin';
      counts[cat] += 1;
    });
    return counts;
  }, [allowedModules]);

  // Filtered modules (search overrides category filter so users never miss a match)
  const filteredModules = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (q) {
      return allowedModules.filter((m) => {
        const matchModule =
          m.title.toLowerCase().includes(q) ||
          m.shortTitle.toLowerCase().includes(q) ||
          m.subtitle.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q);
        const matchSub = m.subcategories.some(
          (s) => s.title.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q)
        );
        return matchModule || matchSub;
      });
    }

    if (activeCategory === 'all') return allowedModules;
    return allowedModules.filter((m) => (MODULE_CATEGORY_MAP[m.id] || 'admin') === activeCategory);
  }, [searchQuery, activeCategory, allowedModules]);

  // Matching subcategories for quick jump when search is active
  const matchingSubcategories = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];

    const matches: { module: ERPModule; subcategory: ModuleSubcategory }[] = [];
    allowedModules.forEach((mod) => {
      mod.subcategories.forEach((sub) => {
        if (
          sub.title.toLowerCase().includes(q) ||
          sub.subtitle.toLowerCase().includes(q) ||
          mod.title.toLowerCase().includes(q)
        ) {
          matches.push({ module: mod, subcategory: sub });
        }
      });
    });
    return matches.slice(0, 12);
  }, [searchQuery, allowedModules]);

  const userName = currentUser?.name || 'Master Admin';
  const firstName = userName.split(' ')[0] || userName;
  const anyMenuOpen = showNotifications || showProfileMenu;

  const isUrgentBadge = (text?: string) => {
    if (!text) return false;
    const lower = text.toLowerCase();
    return (
      lower.includes('overdue') ||
      lower.includes('out of stock') ||
      lower.includes('paused') ||
      lower.includes('closed')
    );
  };

  return (
    <div className="flex-1 w-full bg-white text-[#2B150A] flex flex-col font-sans selection:bg-[#CC8468] selection:text-white">
      {/* Backdrop for open header popovers */}
      {anyMenuOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/20 sm:bg-transparent"
          onClick={() => {
            setShowNotifications(false);
            setShowProfileMenu(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* ============================================================ */}
      {/* 1. COMPACT SINGLE-ROW STICKY HEADER (<=56px + SAFE AREA TOP) */}
      {/* ============================================================ */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/90 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1600px] mx-auto h-14 sm:h-16 px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Left: Compact Brand Crest & Wordmark */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-[#391E0F] to-[#2B150A] border border-[#CC8468]/45 flex items-center justify-center shadow-xs shrink-0">
              <span className="font-serif font-bold text-lg sm:text-xl text-[#E0A282] leading-none">
                S
              </span>
            </div>
            <div className="min-w-0">
              <div className="font-serif text-base sm:text-lg font-bold tracking-tight text-[#2B150A] leading-none truncate">
                Savouré
              </div>
              <div className="text-[11px] text-stone-500 leading-none mt-1 hidden sm:block truncate">
                Enterprise Bakery ERP
              </div>
            </div>
          </div>

          {/* Center: Desktop Integrated Search Bar */}
          <div className="hidden md:block flex-1 max-w-xl mx-4">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#CC8468]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search modules, invoices, stock, POS, payroll..."
                className="w-full bg-stone-50 border border-stone-200 focus:border-[#CC8468] focus:bg-white focus:ring-1 focus:ring-[#CC8468] rounded-xl pl-10 pr-9 py-2 text-sm text-[#2B150A] placeholder-stone-400 outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-[#2B150A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Clean Single-Row Utility Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Desktop Sync Button */}
            <button
              type="button"
              onClick={() => refreshData()}
              title="Refresh cloud data"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-50 border border-stone-200 text-xs text-[#391E0F] font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#CC8468] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              <span>{syncStatus === 'syncing' ? 'Syncing' : 'Sync'}</span>
            </button>

            {/* Desktop Public Website Link */}
            {onGoToWebsite && (
              <button
                type="button"
                onClick={onGoToWebsite}
                title="View Public Savouré Website"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-stone-50 border border-stone-200 hover:border-[#CC8468] text-[#391E0F] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#CC8468]" />
                <span>Website</span>
              </button>
            )}

            {/* Desktop/Browser Install App Button (hidden when already installed on Home Screen) */}
            {!isStandalonePWA && (
              <button
                type="button"
                onClick={openUniversalInstallModal}
                title="Install Savouré ERP App"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2B150A] hover:bg-[#391E0F] text-[#FFF8F0] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#DE9E74]" />
                <span>Install App</span>
              </button>
            )}

            {/* Notifications & Push Alerts Trigger (44x44 touch target on phone) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                aria-label="Operational notifications and push alerts"
                className={`relative min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 sm:p-2 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  showNotifications
                    ? 'bg-[#391E0F] border-[#391E0F] text-white'
                    : 'bg-white border-stone-200 text-[#391E0F] hover:bg-stone-50'
                }`}
              >
                <Bell className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
                {notificationsList.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B86643] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums">
                    {notificationsList.length}
                  </span>
                )}
              </button>

              {/* Responsive Notifications Panel */}
              {showNotifications && (
                <div className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-96 bg-white border border-stone-200 rounded-2xl shadow-xl p-3 z-50">
                  <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-stone-100 px-1.5">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#CC8468]" />
                      <span className="font-serif font-bold text-sm text-[#2B150A]">
                        Operational Alerts
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#9D4D32]">
                      {notificationsList.length} active
                    </span>
                  </div>

                  <div className="max-h-[55dvh] sm:max-h-80 overflow-y-auto overscroll-contain space-y-2 pr-0.5">
                    {notificationsList.length === 0 ? (
                      <div className="p-6 text-center text-xs text-stone-500">
                        <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-[#CC8468]" />
                        All operations, invoices, deliveries, and stock are nominal.
                      </div>
                    ) : (
                      notificationsList.map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            if (notif.subId) {
                              onSelectSubcategory(notif.moduleId, notif.subId);
                            } else {
                              onSelectModule(notif.moduleId);
                            }
                          }}
                          className="w-full text-left p-3 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200/80 cursor-pointer transition-colors flex items-start gap-2.5 group"
                        >
                          <div
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              notif.type === 'alert'
                                ? 'bg-rose-600'
                                : notif.type === 'warning'
                                ? 'bg-[#B86643]'
                                : 'bg-[#391E0F]'
                            }`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold text-[#2B150A] flex items-center justify-between gap-2">
                              <span className="truncate">{notif.title}</span>
                              <ArrowRight className="w-3.5 h-3.5 text-[#CC8468] shrink-0" />
                            </div>
                            <div className="text-[11px] text-stone-500 leading-snug mt-0.5">
                              {notif.desc}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  {/* Real Device Push Notification Settings & Test Push Shortcut */}
                  {currentUser && currentUser.role !== 'merchant' && (
                    <div className="pt-2.5 mt-2.5 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          setShowPushModal(true);
                        }}
                        className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-[#FFF9F0] text-xs font-bold flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Smartphone className="w-4 h-4 text-[#DE9E74]" />
                          <span>Phone Push Alerts &amp; Test Push</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#DE9E74]" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {currentUser && currentUser.role !== 'merchant' && (
              <PushNotificationModal
                isOpen={showPushModal}
                onClose={() => setShowPushModal(false)}
                audience="admin"
                userId={currentUser.id}
                userName={currentUser.name}
                userEmail={currentUser.email}
              />
            )}

            {/* User Profile Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                aria-label="Account menu"
                className={`flex items-center gap-2 min-h-[42px] sm:min-h-0 px-1.5 sm:px-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
                  showProfileMenu
                    ? 'bg-[#391E0F] border-[#391E0F] text-white'
                    : 'bg-white border-stone-200 hover:bg-stone-50 text-[#2B150A]'
                }`}
              >
                <div className="w-7 h-7 rounded-lg bg-[#391E0F] border border-[#CC8468]/40 flex items-center justify-center font-serif font-bold text-xs text-[#E0A282] uppercase overflow-hidden shrink-0">
                  {currentUser?.avatar ? (
                    <img src={currentUser.avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    userName.charAt(0)
                  )}
                </div>
                <div className="hidden sm:block text-left">
                  <div
                    className={`text-xs font-bold leading-tight truncate max-w-[110px] ${
                      showProfileMenu ? 'text-white' : 'text-[#2B150A]'
                    }`}
                  >
                    {userName}
                  </div>
                  <div
                    className={`text-[10px] leading-none uppercase tracking-wider mt-0.5 ${
                      showProfileMenu ? 'text-[#E0A282]' : 'text-stone-400'
                    }`}
                  >
                    {currentUser?.role === 'super_admin'
                      ? 'Super Admin'
                      : currentUser?.role || 'Admin'}
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 ${showProfileMenu ? 'text-[#E0A282]' : 'text-stone-400'}`}
                />
              </button>

              {/* Responsive Profile Menu */}
              {showProfileMenu && (
                <div className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-64 bg-white border border-stone-200 rounded-2xl shadow-xl py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-stone-100">
                    <div className="text-sm font-serif font-bold text-[#2B150A] truncate">
                      {userName}
                    </div>
                    <div className="text-xs text-stone-500 truncate">
                      {currentUser?.email || 'admin@savoure.co.za'}
                    </div>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    {currentUser && currentUser.role !== 'merchant' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setShowPushModal(true);
                        }}
                        className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                      >
                        <Bell className="w-4 h-4 text-[#CC8468]" />
                        <span>Phone Push Alerts &amp; Test</span>
                      </button>
                    )}

                    {onGoToWebsite && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          onGoToWebsite();
                        }}
                        className="w-full sm:hidden text-left px-3 py-2.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                      >
                        <Globe className="w-4 h-4 text-[#CC8468]" />
                        <span>Open Public Website</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onSelectModule('settings');
                      }}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <Layers className="w-4 h-4 text-[#CC8468]" />
                      <span>Company Profile &amp; Banking</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        refreshData();
                      }}
                      className="w-full lg:hidden text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-[#CC8468]" />
                      <span>Sync Cloud Data</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        if (window.confirm('Lock ERP screen with PIN? (Default PIN: 1234)')) {
                          lockApp();
                        }
                      }}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <Lock className="w-4 h-4 text-[#CC8468]" />
                      <span>Lock Screen (Security PIN)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onOpenLoginModal();
                      }}
                      className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                    >
                      <Smartphone className="w-4 h-4 text-[#CC8468]" />
                      <span>Switch Account</span>
                    </button>

                    {!isStandalonePWA && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          openUniversalInstallModal();
                        }}
                        className="w-full text-left px-3 py-2.5 sm:py-2 text-xs text-[#2B150A] hover:bg-stone-50 rounded-xl flex items-center gap-2.5 font-medium cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-[#CC8468]" />
                        <span>Install App on Device</span>
                      </button>
                    )}

                    <div className="pt-1 border-t border-stone-100 mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          logout();
                          onOpenLoginModal();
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
          </div>
        </div>
      </header>

      {/* ============================================================ */}
      {/* 2. MAIN WORKSPACE CONTENT (100% SCROLLABLE, ZERO CLIPPING)   */}
      {/* ============================================================ */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-7 pb-10">
        {/* Welcome Heading Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4 mb-4 sm:mb-6">
          <div className="min-w-0">
            <h1 className="font-serif text-xl sm:text-2xl lg:text-[28px] font-bold text-[#2B150A] tracking-tight leading-tight">
              Welcome back, {firstName}
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5 tabular-nums">
              <span className="sm:hidden">{shortDate}</span>
              <span className="hidden sm:inline">{fullDate}</span>
              <span className="mx-1.5 text-stone-300">·</span>
              <span>{allowedModules.length} workspace modules</span>
            </p>
          </div>

          {/* Desktop Quick Actions */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            {currentUser && currentUser.role !== 'merchant' && (
              <button
                type="button"
                onClick={() => setShowPushModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 hover:border-[#CC8468] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-[#391E0F] whitespace-nowrap transition-colors cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-[#B86643]" />
                <span>Push Alerts</span>
              </button>
            )}
            {isModuleAllowed('invoices') && (
              <button
                type="button"
                onClick={() => onSelectSubcategory('invoices', 'create-tax-invoice')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-xs font-semibold text-[#FFF8F0] whitespace-nowrap transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#DE9E74]" />
                <span>New Invoice</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Search Bar (Scrollable — keeps sticky bar tiny, 16px prevents iOS zoom) */}
        <div className="md:hidden mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#CC8468]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search modules, invoices, stock..."
              className="w-full min-h-[44px] bg-[#FAF7F2] border border-stone-200 focus:border-[#CC8468] focus:bg-white rounded-xl pl-10 pr-10 py-2.5 text-base text-[#2B150A] placeholder-stone-400 outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-stone-400 hover:text-[#2B150A]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Direct Subcategory Matches when Searching */}
        {searchQuery && matchingSubcategories.length > 0 && (
          <section className="mb-5 sm:mb-6 p-3.5 sm:p-4 rounded-2xl bg-[#FAF7F2] border border-stone-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] uppercase tracking-wider text-[#391E0F] font-bold">
                Quick Jump ({matchingSubcategories.length})
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[#9D4D32] hover:text-[#2B150A] font-semibold cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
              {matchingSubcategories.map(({ module: mod, subcategory: sub }) => {
                const SubIcon = sub.icon;
                return (
                  <button
                    key={`${mod.id}-${sub.id}`}
                    type="button"
                    onClick={() => {
                      onSelectSubcategory(mod.id, sub.id);
                      setSearchQuery('');
                    }}
                    className="p-3 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-[#CC8468] text-left transition-colors flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-stone-100 text-[#391E0F] flex items-center justify-center shrink-0">
                      <SubIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#2B150A] truncate">
                        {sub.title}
                      </div>
                      <div className="text-[11px] text-stone-500 truncate">{mod.shortTitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Live Operational Summary Strip (Compact 2x2 on Phone, 4-Column on Desktop) */}
        {!searchQuery && (
          <section
            aria-label="Live Operational Summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 mb-5 sm:mb-7"
          >
            <button
              type="button"
              onClick={() => onSelectModule('merchant-orders')}
              className="group text-left p-3 sm:p-4 rounded-2xl bg-[#FAF7F2]/80 hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-stone-600 truncate">
                  Pending Orders
                </span>
                <ShoppingBag className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#2B150A]">
                  {operationalMetrics.pendingOrders}
                </span>
                <span className="text-[11px] text-[#9D4D32] font-medium hidden sm:inline-flex items-center gap-0.5">
                  Review <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('invoices')}
              className="group text-left p-3 sm:p-4 rounded-2xl bg-[#FAF7F2]/80 hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-stone-600 truncate">
                  Unpaid Invoices
                </span>
                <FileText className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono tabular-nums text-xl sm:text-2xl font-bold ${
                    operationalMetrics.overdueInvoices > 0 ? 'text-rose-700' : 'text-[#2B150A]'
                  }`}
                >
                  {operationalMetrics.unpaidInvoices}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-stone-500 truncate">
                  R{Math.round(operationalMetrics.totalBalanceDue).toLocaleString('en-ZA')}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('enquiries')}
              className="group text-left p-3 sm:p-4 rounded-2xl bg-[#FAF7F2]/80 hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-stone-600 truncate">
                  New Enquiries
                </span>
                <Inbox className="w-4 h-4 text-[#B86643] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#2B150A]">
                  {operationalMetrics.newEnquiries}
                </span>
                <span className="text-[11px] text-stone-500 hidden sm:inline">Website &amp; Trade</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('stock')}
              className="group text-left p-3 sm:p-4 rounded-2xl bg-[#FAF7F2]/80 hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-stone-600 truncate">
                  Out of Stock
                </span>
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    operationalMetrics.outOfStockCount > 0 ? 'text-rose-600' : 'text-[#B86643]'
                  }`}
                />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono tabular-nums text-xl sm:text-2xl font-bold ${
                    operationalMetrics.outOfStockCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {operationalMetrics.outOfStockCount}
                </span>
                <span className="text-[11px] text-stone-500 hidden sm:inline">
                  {operationalMetrics.outOfStockCount > 0 ? 'Needs bake' : 'All stocked'}
                </span>
              </div>
            </button>
          </section>
        )}

        {/* Install App Banner (only in browser, never when already installed on iPhone Home Screen) */}
        {!isStandalonePWA && (
          <div className="mb-5 sm:mb-6">
            <InstallAppBanner />
          </div>
        )}

        {/* Directory Header & Interactive Category Filter Tabs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4 sm:mb-5">
          <div className="flex items-baseline justify-between md:justify-start gap-2.5">
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[#2B150A] tracking-tight">
              Operations &amp; Modules
            </h2>
            <span className="text-xs font-mono tabular-nums text-stone-500">
              {filteredModules.length} shown
            </span>
          </div>

          {/* Segmented Category Filter Tabs (Horizontally scrollable on Phone) */}
          {!searchQuery && (
            <div
              role="tablist"
              aria-label="Filter modules by department"
              className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
            >
              {CATEGORY_TABS.filter((tab) => tab.id === 'all' || categoryCounts[tab.id] > 0).map(
                (tab) => {
                  const isActive = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveCategory(tab.id)}
                      className={`min-h-[38px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#2B150A] text-[#FFF8F0]'
                          : 'bg-white border border-stone-200 text-[#391E0F] hover:border-[#CC8468] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      {tab.label}
                      <span
                        className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                          isActive ? 'text-[#DE9E74]' : 'text-stone-400'
                        }`}
                      >
                        {categoryCounts[tab.id]}
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          )}
        </div>

        {/* ============================================================ */}
        {/* 3. RESPONSIVE MODULE GRID (ADAPTIVE PHONE + RICH DESKTOP)    */}
        {/* ============================================================ */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5 lg:gap-4">
          {filteredModules.map((module) => {
            const IconComponent = module.icon;
            const badgeText = module.badge ? module.badge(erp) : undefined;
            const urgent = isUrgentBadge(badgeText);

            return (
              <button
                key={module.id}
                type="button"
                onClick={() => onSelectModule(module.id)}
                className="group relative flex flex-col justify-between p-3.5 sm:p-4 lg:p-5 rounded-2xl bg-white border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2]/40 shadow-2xs hover:shadow-md active:scale-[0.98] transition-all duration-150 cursor-pointer text-left min-h-[116px] sm:min-h-[168px] select-none"
              >
                {/* Top Row: Icon + Metric/Number */}
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#FAF7F2] border border-stone-200 group-hover:border-[#391E0F] group-hover:bg-[#391E0F] flex items-center justify-center text-[#391E0F] group-hover:text-white transition-colors shrink-0">
                    <IconComponent className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                  </div>

                  <div className="flex flex-col items-end min-w-0">
                    <span className="hidden sm:inline text-[11px] font-mono tabular-nums font-semibold text-stone-400 group-hover:text-[#391E0F] transition-colors">
                      {String(module.number).padStart(2, '0')}
                    </span>
                    {badgeText && (
                      <span
                        className={`text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold leading-tight text-right truncate max-w-[92px] sm:max-w-[115px] mt-0.5 ${
                          urgent ? 'text-rose-700' : 'text-[#9D4D32]'
                        }`}
                      >
                        {badgeText}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom: Clean Title + Subtitle (Never Clipped) */}
                <div className="mt-3 sm:mt-4 w-full">
                  <h3 className="font-serif font-bold text-[13px] sm:text-[15px] text-[#2B150A] group-hover:text-[#391E0F] leading-snug tracking-tight">
                    <span className="sm:hidden">{module.shortTitle}</span>
                    <span className="hidden sm:inline">{module.title}</span>
                  </h3>
                  <p className="text-[11px] sm:text-xs text-stone-500 leading-snug mt-1 line-clamp-1 sm:line-clamp-2">
                    {module.subtitle}
                  </p>

                  {/* Desktop Subcategory Count Footer */}
                  <div className="hidden sm:flex items-center justify-between pt-2.5 mt-3 border-t border-stone-100 text-[11px] text-stone-400 group-hover:text-[#9D4D32] transition-colors">
                    <span className="font-medium tabular-nums">
                      {module.subcategories.length} tools
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Empty Search State */}
        {filteredModules.length === 0 && (
          <div className="text-center py-14 px-4 bg-[#FAF7F2]/60 rounded-2xl border border-stone-200 mt-4">
            <Search className="w-10 h-10 mx-auto text-[#CC8468] mb-3" />
            <h3 className="font-serif text-base sm:text-lg font-bold text-[#2B150A]">
              No modules matching &ldquo;{searchQuery}&rdquo;
            </h3>
            <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
              Try searching by invoice, stock, POS, payroll, or reset your filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Show All Modules
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
