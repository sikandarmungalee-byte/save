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
  ArrowLeft,
  Layers,
  Download,
  ShoppingBag,
  FileText,
  Inbox,
  AlertTriangle,
  ChevronRight,
  Receipt,
  Truck,
  Store,
  Users2,
  Factory,
  Landmark,
  LayoutGrid,
  ShieldCheck,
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

type WorkspaceHubId =
  | 'sales-billing'
  | 'orders-pos'
  | 'merchants-portal'
  | 'customers-crm'
  | 'bakery-stock'
  | 'team-admin';

interface WorkspaceHubDefinition {
  id: WorkspaceHubId;
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORKSPACE_HUBS: WorkspaceHubDefinition[] = [
  {
    id: 'sales-billing',
    title: 'Sales, Billing & Pricing',
    shortTitle: 'Sales & Billing',
    description:
      'Financial overview, tax invoices, luxury studio, quotations, receivables, POP approvals, credits, and price lists.',
    icon: Receipt,
  },
  {
    id: 'orders-pos',
    title: 'Orders, Dispatch & POS',
    shortTitle: 'Orders & POS',
    description:
      'Incoming merchant wholesale orders, delivery notes with digital POD signatures, and counter POS till.',
    icon: Truck,
  },
  {
    id: 'merchants-portal',
    title: 'Merchants & Storefront',
    shortTitle: 'Merchants',
    description:
      'Retail hub accounts, ordering windows & MOQ controls, downloadable merchant guides, and public website.',
    icon: Store,
  },
  {
    id: 'customers-crm',
    title: 'Customers, CRM & Enquiries',
    shortTitle: 'Customers & CRM',
    description:
      'Commercial customer accounts, branch delivery sites, sales lead pipeline, and incoming trade enquiries.',
    icon: Users2,
  },
  {
    id: 'bakery-stock',
    title: 'Bakery Production & Stock',
    shortTitle: 'Bakery & Stock',
    description:
      'Product catalogue, supplier purchase slips, stock movements, barcode scanner, and factory production lines.',
    icon: Factory,
  },
  {
    id: 'team-admin',
    title: 'Team, Finance & System',
    shortTitle: 'Team & System',
    description:
      'Staff payroll, QR clock-in attendance, general ledger, 52-week reports, user accounts, database, and company settings.',
    icon: Landmark,
  },
];

const MODULE_HUB_MAP: Record<string, WorkspaceHubId> = {
  // 1. Sales, Billing & Pricing (8 modules)
  dashboard: 'sales-billing',
  invoices: 'sales-billing',
  'invoice-studio': 'sales-billing',
  quotations: 'sales-billing',
  payments: 'sales-billing',
  'payment-approvals': 'sales-billing',
  'credit-notes': 'sales-billing',
  'price-lists': 'sales-billing',

  // 2. Orders, Dispatch & POS (3 modules)
  'merchant-orders': 'orders-pos',
  'delivery-notes': 'orders-pos',
  pos: 'orders-pos',

  // 3. Merchants & Storefront (4 modules)
  merchants: 'merchants-portal',
  'merchant-controls': 'merchants-portal',
  'merchant-guide': 'merchants-portal',
  'website-showcase': 'merchants-portal',

  // 4. Customers, CRM & Enquiries (3 modules)
  customers: 'customers-crm',
  crm: 'customers-crm',
  enquiries: 'customers-crm',

  // 5. Bakery Production & Stock (4 modules)
  catalog: 'bakery-stock',
  stock: 'bakery-stock',
  'barcode-scanner': 'bakery-stock',
  'production-line': 'bakery-stock',

  // 6. Team, Finance & System (7 modules)
  payroll: 'team-admin',
  attendance: 'team-admin',
  accounting: 'team-admin',
  reports: 'team-admin',
  users: 'team-admin',
  database: 'team-admin',
  settings: 'team-admin',
};

const getHubForModule = (moduleId: string): WorkspaceHubId => {
  return MODULE_HUB_MAP[moduleId] || 'team-admin';
};

const formatRoleLabel = (role?: string): string => {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Administrator';
    case 'accountant':
      return 'Financial Controller';
    case 'logistics':
      return 'Logistics & Dispatch';
    case 'sales':
      return 'Sales Team';
    case 'staff':
      return 'Operations Staff';
    default:
      return role ? role.replace(/_/g, ' ') : 'Administrator';
  }
};

export const SquareTileDashboard: React.FC<SquareTileDashboardProps> = ({
  onSelectModule,
  onSelectSubcategory,
  onOpenLoginModal,
  onGoToWebsite,
}) => {
  const erp = useERP();
  const { currentUser, lockApp, logout, refreshData, syncStatus } = erp;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHubId, setSelectedHubId] = useState<WorkspaceHubId | null>(null);
  const [showAllModulesMode, setShowAllModulesMode] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showPushModal, setShowPushModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLockConfirm, setShowLockConfirm] = useState(false);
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
        setShowLockConfirm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Time-of-day greeting & formatted current date
  const { timeGreeting, fullDate, shortDate } = useMemo(() => {
    try {
      const now = new Date();
      const hour = now.getHours();
      const greeting =
        hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      return {
        timeGreeting: greeting,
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
      return { timeGreeting: 'Welcome', fullDate: 'Today', shortDate: 'Today' };
    }
  }, []);

  // Compute live operational counts for the summary strip & hub alerts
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
    const inTransit = erp.deliveryNotes.filter((d) => d.status === 'In Transit').length;
    const onShiftCount = (erp.attendanceRecords || []).filter(
      (r) => r.status === 'CLOCKED_IN'
    ).length;

    return {
      pendingOrders,
      pendingPaymentApprovals,
      overdueInvoices,
      unpaidInvoices,
      totalBalanceDue,
      newEnquiries,
      outOfStockCount,
      inTransit,
      onShiftCount,
    };
  }, [
    erp.merchantOrders,
    erp.merchantPaymentSubmissions,
    erp.invoices,
    erp.enquiries,
    erp.stockItemStatuses,
    erp.deliveryNotes,
    erp.attendanceRecords,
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

    if (operationalMetrics.inTransit > 0) {
      list.push({
        id: 'in-transit',
        title: `${operationalMetrics.inTransit} Active Deliveries in Transit`,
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
  }, [erp.invoices, erp.quotations, operationalMetrics]);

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

  // Build populated hubs containing only the user's permitted modules (zero hidden/lost modules)
  const visibleHubs = useMemo(() => {
    return WORKSPACE_HUBS.map((hub) => {
      const modules = allowedModules.filter((m) => getHubForModule(m.id) === hub.id);
      const totalTools = modules.reduce((sum, m) => sum + m.subcategories.length, 0);

      let highlightText: string | undefined;
      let isUrgent = false;

      if (hub.id === 'sales-billing') {
        if (operationalMetrics.pendingPaymentApprovals > 0) {
          highlightText = `${operationalMetrics.pendingPaymentApprovals} POP pending`;
          isUrgent = true;
        } else if (operationalMetrics.overdueInvoices > 0) {
          highlightText = `${operationalMetrics.overdueInvoices} overdue`;
          isUrgent = true;
        } else if (operationalMetrics.unpaidInvoices > 0) {
          highlightText = `${operationalMetrics.unpaidInvoices} unpaid`;
        }
      } else if (hub.id === 'orders-pos') {
        if (operationalMetrics.pendingOrders > 0) {
          highlightText = `${operationalMetrics.pendingOrders} pending orders`;
          isUrgent = true;
        } else if (operationalMetrics.inTransit > 0) {
          highlightText = `${operationalMetrics.inTransit} in transit`;
        }
      } else if (hub.id === 'merchants-portal') {
        const merchantCount = erp.users.filter((u) => u.role === 'merchant').length;
        highlightText = `${merchantCount} merchant logins`;
      } else if (hub.id === 'customers-crm') {
        if (operationalMetrics.newEnquiries > 0) {
          highlightText = `${operationalMetrics.newEnquiries} new enquiries`;
          isUrgent = true;
        } else {
          highlightText = `${erp.customers.length} accounts`;
        }
      } else if (hub.id === 'bakery-stock') {
        if (operationalMetrics.outOfStockCount > 0) {
          highlightText = `${operationalMetrics.outOfStockCount} out of stock`;
          isUrgent = true;
        } else {
          highlightText = `${erp.products.length} products`;
        }
      } else if (hub.id === 'team-admin') {
        if (operationalMetrics.onShiftCount > 0) {
          highlightText = `${operationalMetrics.onShiftCount} on shift`;
        } else {
          highlightText = `${erp.staff.length} staff`;
        }
      }

      return {
        ...hub,
        modules,
        totalTools,
        highlightText,
        isUrgent,
      };
    }).filter((hub) => hub.modules.length > 0);
  }, [allowedModules, operationalMetrics, erp.users, erp.customers.length, erp.products.length, erp.staff.length]);

  const activeHub = useMemo(() => {
    if (!selectedHubId) return null;
    return visibleHubs.find((h) => h.id === selectedHubId) || null;
  }, [selectedHubId, visibleHubs]);

  // Global search results across ALL permitted modules & subcategories
  const searchMatchedModules = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];
    return allowedModules.filter((m) => {
      const hubMeta = WORKSPACE_HUBS.find((h) => h.id === getHubForModule(m.id));
      const matchModule =
        m.title.toLowerCase().includes(q) ||
        m.shortTitle.toLowerCase().includes(q) ||
        m.subtitle.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (hubMeta && hubMeta.title.toLowerCase().includes(q));
      const matchSub = m.subcategories.some(
        (s) => s.title.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q)
      );
      return matchModule || matchSub;
    });
  }, [searchQuery, allowedModules]);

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
  const roleLabel = formatRoleLabel(currentUser?.role);
  const anyMenuOpen = showNotifications || showProfileMenu;
  const isSearching = searchQuery.trim().length > 0;

  const isUrgentBadge = (text?: string) => {
    if (!text) return false;
    const lower = text.toLowerCase();
    return (
      lower.includes('overdue') ||
      lower.includes('out of stock') ||
      lower.includes('paused') ||
      lower.includes('closed') ||
      lower.includes('pending')
    );
  };

  const handleOpenHub = (hubId: WorkspaceHubId) => {
    setSelectedHubId(hubId);
    setShowAllModulesMode(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToHubs = () => {
    setSelectedHubId(null);
    setShowAllModulesMode(false);
    setSearchQuery('');
  };

  const renderModuleTile = (module: ERPModule, showHubCaption = false) => {
    const IconComponent = module.icon;
    const badgeText = module.badge ? module.badge(erp) : undefined;
    const urgent = isUrgentBadge(badgeText);
    const hubMeta = showHubCaption
      ? WORKSPACE_HUBS.find((h) => h.id === getHubForModule(module.id))
      : undefined;

    return (
      <button
        key={module.id}
        type="button"
        onClick={() => onSelectModule(module.id)}
        className="group relative flex flex-col justify-between p-4 sm:p-5 rounded-2xl bg-white border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2]/40 shadow-2xs hover:shadow-md active:scale-[0.985] transition-all duration-150 cursor-pointer text-left min-h-[152px] sm:min-h-[178px] select-none"
      >
        {/* Top Row: Icon + Number / Live Metric */}
        <div className="flex items-start justify-between gap-2 w-full">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#FAF7F2] border border-stone-200 group-hover:border-[#391E0F] group-hover:bg-[#391E0F] flex items-center justify-center text-[#391E0F] group-hover:text-white transition-colors shrink-0">
            <IconComponent className="w-5 h-5" />
          </div>

          <div className="flex flex-col items-end min-w-0">
            <span className="text-[11px] font-mono tabular-nums font-semibold text-stone-400 group-hover:text-[#391E0F] transition-colors">
              {String(module.number).padStart(2, '0')}
            </span>
            {badgeText && (
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold leading-tight text-right truncate max-w-[125px] mt-0.5 ${
                  urgent ? 'text-rose-700' : 'text-[#9D4D32]'
                }`}
              >
                {badgeText}
              </span>
            )}
          </div>
        </div>

        {/* Bottom: Title, Subtitle & Tool Count */}
        <div className="mt-3.5 sm:mt-4 w-full">
          {hubMeta && (
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[#9D4D32] mb-1 truncate">
              {hubMeta.shortTitle}
            </div>
          )}
          <h3 className="font-serif font-bold text-[15px] sm:text-base text-[#2B150A] group-hover:text-[#391E0F] leading-snug tracking-tight">
            {module.title}
          </h3>
          <p className="text-xs text-stone-500 leading-snug mt-1 line-clamp-2">
            {module.subtitle}
          </p>

          <div className="flex items-center justify-between pt-2.5 mt-3 border-t border-stone-100 text-[11px] text-stone-500 group-hover:text-[#9D4D32] transition-colors">
            <span className="font-medium tabular-nums">
              {module.subcategories.length} sub-tools
            </span>
            <span className="inline-flex items-center gap-1 font-semibold">
              <span>Open</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="flex-1 w-full bg-[#FAF7F2]/35 text-[#2B150A] flex flex-col font-sans selection:bg-[#CC8468] selection:text-white">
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
      {/* 1. COMPACT SINGLE-ROW STICKY HEADER                          */}
      {/* ============================================================ */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/90 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1600px] mx-auto h-14 sm:h-16 px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Left: Compact Brand Crest & Wordmark (clicks home to all workspaces) */}
          <button
            type="button"
            onClick={handleBackToHubs}
            title="Return to Admin ERP Home"
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0 text-left cursor-pointer"
          >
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
          </button>

          {/* Center: Desktop Integrated Global Search Bar */}
          <div className="hidden md:block flex-1 max-w-xl mx-4">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#CC8468]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any module, invoice, price list, POP, stock, POS, payroll..."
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

            {/* Desktop/Browser Install App Button */}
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

            {/* Notifications & Push Alerts Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                aria-label="Operational notifications and push alerts"
                className={`relative min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-2 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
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
                className={`flex items-center gap-2 min-h-[44px] sm:min-h-0 px-1.5 sm:px-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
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
                    className={`text-xs font-bold leading-tight truncate max-w-[130px] ${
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
                    {roleLabel}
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

                    {isModuleAllowed('settings') && (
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
                    )}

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
                        setShowLockConfirm(true);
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
      {/* 2. MAIN WORKSPACE CONTENT                                    */}
      {/* ============================================================ */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-7 pb-12">
        {/* Mobile Global Search Bar (16px font prevents iOS Safari zoom) */}
        <div className="md:hidden mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#CC8468]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search any module, invoice, stock..."
              className="w-full min-h-[44px] bg-white border border-stone-200 focus:border-[#CC8468] rounded-xl pl-10 pr-10 py-2.5 text-base text-[#2B150A] placeholder-stone-400 outline-none transition-colors"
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

        {/* ============================================================ */}
        {/* VIEW A: GLOBAL SEARCH RESULTS (ACROSS ALL 29 MODULES)        */}
        {/* ============================================================ */}
        {isSearching ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#2B150A] tracking-tight">
                  Search results for &ldquo;{searchQuery.trim()}&rdquo;
                </h1>
                <p className="text-xs sm:text-sm text-stone-500 mt-0.5 tabular-nums">
                  {searchMatchedModules.length} matching modules · {matchingSubcategories.length}{' '}
                  quick-jump tools
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:border-[#CC8468] text-xs font-semibold text-[#391E0F] transition-colors cursor-pointer"
              >
                Clear Search
              </button>
            </div>

            {/* Direct Subcategory Matches */}
            {matchingSubcategories.length > 0 && (
              <section className="mb-6 p-4 rounded-2xl bg-white border border-stone-200">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] uppercase tracking-wider text-[#9D4D32] font-bold">
                    Quick Jump Tools ({matchingSubcategories.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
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
                        className="p-3 rounded-xl bg-[#FAF7F2]/60 hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] text-left transition-colors flex items-center gap-3 cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-[#391E0F] flex items-center justify-center shrink-0">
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

            {/* Matching Module Tiles */}
            {searchMatchedModules.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                {searchMatchedModules.map((mod) => renderModuleTile(mod, true))}
              </div>
            ) : (
              <div className="text-center py-14 px-4 bg-white rounded-2xl border border-stone-200">
                <Search className="w-10 h-10 mx-auto text-[#CC8468] mb-3" />
                <h3 className="font-serif text-base sm:text-lg font-bold text-[#2B150A]">
                  No modules matching &ldquo;{searchQuery}&rdquo;
                </h3>
                <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
                  Try searching for invoice, price list, POP, orders, stock, POS, payroll, or
                  settings.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Back to Workspaces
                </button>
              </div>
            )}
          </div>
        ) : activeHub ? (
          /* ============================================================ */
          /* VIEW B: DRILLED-IN WORKSPACE SUB-TILES                       */
          /* ============================================================ */
          <div>
            {/* Back Button & Quick Workspace Switcher */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-5">
              <button
                type="button"
                onClick={() => setSelectedHubId(null)}
                className="self-start inline-flex items-center gap-2 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] text-xs font-semibold text-[#2B150A] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[#B86643]" />
                <span>All Workspaces</span>
              </button>

              {/* Horizontal Workspace Switcher for 1-tap jumping between departments */}
              <div
                role="tablist"
                aria-label="Switch workspace"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
              >
                {visibleHubs.map((hub) => {
                  const isCurrent = hub.id === activeHub.id;
                  return (
                    <button
                      key={hub.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => setSelectedHubId(hub.id)}
                      className={`min-h-[40px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#2B150A] text-[#FFF8F0]'
                          : 'bg-white border border-stone-200 text-[#391E0F] hover:border-[#CC8468] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <span>{hub.shortTitle}</span>
                      <span
                        className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                          isCurrent ? 'text-[#DE9E74]' : 'text-stone-400'
                        }`}
                      >
                        {hub.modules.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Workspace Header Banner */}
            <section className="rounded-3xl bg-gradient-to-br from-[#23140C] via-[#1A0F0A] to-[#2E1A10] text-white p-5 sm:p-7 mb-6 border border-[#3E2417] shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#391E0F] border border-[#CC8468]/40 flex items-center justify-center text-[#E0A282] shrink-0">
                    <activeHub.icon className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-[#DE9E74] font-semibold">
                      Workspace · {activeHub.modules.length} modules · {activeHub.totalTools} tools
                    </div>
                    <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1 [text-wrap:balance]">
                      {activeHub.title}
                    </h1>
                    <p className="text-xs sm:text-sm text-stone-300 mt-1.5 max-w-2xl leading-relaxed">
                      {activeHub.description}
                    </p>
                  </div>
                </div>

                {activeHub.highlightText && (
                  <div className="sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
                    <div className="text-[11px] uppercase tracking-wider text-stone-400">
                      Live Status
                    </div>
                    <div
                      className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
                        activeHub.isUrgent ? 'text-[#F6B48F]' : 'text-[#E0A282]'
                      }`}
                    >
                      {activeHub.highlightText}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Module Sub-Tiles inside the selected Workspace */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
              {activeHub.modules.map((mod) => renderModuleTile(mod, false))}
            </div>
          </div>
        ) : (
          /* ============================================================ */
          /* VIEW C: ADMIN ERP HOME — EXECUTIVE WELCOME + WORKSPACE HUBS  */
          /* ============================================================ */
          <div>
            {/* Executive Welcome Hero */}
            <section className="rounded-3xl bg-gradient-to-br from-[#23140C] via-[#1A0F0A] to-[#2E1A10] text-white p-5 sm:p-7 lg:p-8 mb-5 sm:mb-6 border border-[#3E2417] shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#DE9E74] tabular-nums">
                    <span>{timeGreeting}</span>
                    <span className="mx-2 text-[#DE9E74]/40">·</span>
                    <span>{roleLabel}</span>
                    <span className="mx-2 text-[#DE9E74]/40">·</span>
                    <span className="sm:hidden">{shortDate}</span>
                    <span className="hidden sm:inline">{fullDate}</span>
                  </div>

                  <h1 className="font-serif text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-white mt-2 leading-[1.12] [text-wrap:balance]">
                    Welcome, {userName}
                  </h1>

                  <p className="text-xs sm:text-sm text-stone-300 mt-2 max-w-2xl leading-relaxed">
                    Your {allowedModules.length} ERP modules are organized into{' '}
                    {visibleHubs.length} focused workspaces below. Open any workspace to access its
                    modules, or search above to jump anywhere instantly.
                  </p>
                </div>

                {/* Focused Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                  {isModuleAllowed('invoices') && (
                    <button
                      type="button"
                      onClick={() => onSelectSubcategory('invoices', 'create-tax-invoice')}
                      className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-[#CC8468] hover:bg-[#B86E52] text-[#1A0F0A] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>New Invoice</span>
                    </button>
                  )}

                  {isModuleAllowed('merchant-orders') && (
                    <button
                      type="button"
                      onClick={() => onSelectSubcategory('merchant-orders', 'orders-pending')}
                      className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#DE9E74]" />
                      <span>
                        Review Orders
                        {operationalMetrics.pendingOrders > 0
                          ? ` (${operationalMetrics.pendingOrders})`
                          : ''}
                      </span>
                    </button>
                  )}

                  {currentUser && currentUser.role !== 'merchant' && (
                    <button
                      type="button"
                      onClick={() => setShowPushModal(true)}
                      className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/15 text-stone-200 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Bell className="w-4 h-4 text-[#DE9E74]" />
                      <span>Push Alerts</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Pending Merchant POP Action Strip (only when POPs are awaiting admin verification) */}
            {operationalMetrics.pendingPaymentApprovals > 0 && isModuleAllowed('payment-approvals') && (
              <button
                type="button"
                onClick={() => onSelectSubcategory('payment-approvals', 'pending-approvals')}
                className="w-full mb-5 p-3.5 sm:px-5 rounded-2xl bg-[#FFF7ED] hover:bg-[#FFEDD5]/70 border border-[#E6B89C] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ShieldCheck className="w-5 h-5 text-[#9D4D32] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-[#2B150A]">
                      {operationalMetrics.pendingPaymentApprovals} Merchant Proof of Payment
                      {operationalMetrics.pendingPaymentApprovals === 1 ? '' : 's'} awaiting your
                      approval
                    </span>
                    <span className="hidden md:inline text-xs text-stone-600 ml-2">
                      Invoice totals remain untouched until you verify and accept.
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#9D4D32] whitespace-nowrap inline-flex items-center gap-1 shrink-0">
                  <span>Review Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {/* Live Operational Summary Strip (Compact 2x2 on Phone, 4-Column on Desktop) */}
            <section
              aria-label="Live Operational Summary"
              className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 mb-6 sm:mb-7"
            >
              <button
                type="button"
                onClick={() => onSelectModule('merchant-orders')}
                className="group text-left p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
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
                className="group text-left p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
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
                className="group text-left p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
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
                  <span className="text-[11px] text-stone-500 hidden sm:inline">
                    Website &amp; Trade
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectModule('stock')}
                className="group text-left p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] transition-colors cursor-pointer"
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

            {/* Install App Banner (only in browser, never when already installed on Home Screen) */}
            {!isStandalonePWA && (
              <div className="mb-6">
                <InstallAppBanner />
              </div>
            )}

            {/* Section Header with Hub / All-Modules Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-5">
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#2B150A] tracking-tight">
                  {showAllModulesMode ? 'All ERP Modules' : 'ERP Workspaces'}
                </h2>
                <span className="text-xs font-mono tabular-nums text-stone-500">
                  {showAllModulesMode
                    ? `${allowedModules.length} modules`
                    : `${visibleHubs.length} workspaces · ${allowedModules.length} modules`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowAllModulesMode((prev) => !prev)}
                className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FAF7F2] border border-stone-200 hover:border-[#CC8468] text-xs font-semibold text-[#391E0F] transition-colors cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#B86643]" />
                <span>
                  {showAllModulesMode
                    ? 'Group into Workspaces'
                    : `View All ${allowedModules.length} Modules`}
                </span>
              </button>
            </div>

            {/* ============================================================ */}
            {/* PRIMARY VIEW: 6 EXECUTIVE WORKSPACE HUB TILES                */}
            {/* ============================================================ */}
            {!showAllModulesMode ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-5">
                {visibleHubs.map((hub) => {
                  const HubIcon = hub.icon;
                  const previewNames = hub.modules.slice(0, 4).map((m) => m.shortTitle);
                  const remainingCount = Math.max(0, hub.modules.length - previewNames.length);

                  return (
                    <button
                      key={hub.id}
                      type="button"
                      onClick={() => handleOpenHub(hub.id)}
                      className="group relative flex flex-col justify-between p-5 sm:p-6 rounded-2xl bg-white border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2]/40 shadow-2xs hover:shadow-md active:scale-[0.99] transition-all duration-150 cursor-pointer text-left min-h-[212px] sm:min-h-[232px] select-none"
                    >
                      {/* Top Row: Hub Icon + Module Count & Live Signal */}
                      <div className="flex items-start justify-between gap-3 w-full">
                        <div className="w-12 h-12 rounded-2xl bg-[#FAF7F2] border border-stone-200 group-hover:border-[#391E0F] group-hover:bg-[#391E0F] flex items-center justify-center text-[#391E0F] group-hover:text-[#E0A282] transition-colors shrink-0">
                          <HubIcon className="w-6 h-6" />
                        </div>

                        <div className="text-right min-w-0">
                          <div className="text-xs font-mono tabular-nums font-semibold text-stone-500">
                            {hub.modules.length} {hub.modules.length === 1 ? 'module' : 'modules'}
                          </div>
                          {hub.highlightText && (
                            <div
                              className={`text-xs font-mono tabular-nums font-bold mt-0.5 truncate ${
                                hub.isUrgent ? 'text-rose-700' : 'text-[#9D4D32]'
                              }`}
                            >
                              {hub.highlightText}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Middle: Title, Description & Included Sub-Modules List */}
                      <div className="mt-4 w-full">
                        <h3 className="font-serif font-bold text-lg sm:text-xl text-[#2B150A] group-hover:text-[#391E0F] tracking-tight leading-snug">
                          {hub.title}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-stone-500 leading-relaxed mt-1.5 line-clamp-2">
                          {hub.description}
                        </p>

                        {/* Unboxed scannable preview of contained modules */}
                        <div className="mt-3 text-[11px] text-stone-600 leading-relaxed font-medium">
                          {previewNames.join(' · ')}
                          {remainingCount > 0 && (
                            <span className="text-[#9D4D32] font-semibold">
                              {' '}
                              · +{remainingCount} more
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Footer: Total Tools & Open Affordance */}
                      <div className="flex items-center justify-between pt-3.5 mt-4 border-t border-stone-100 w-full text-xs">
                        <span className="font-mono tabular-nums text-stone-400">
                          {hub.totalTools} tools inside
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#391E0F] group-hover:text-[#9D4D32] transition-colors">
                          <span>Open Workspace</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* ============================================================ */
              /* OPTIONAL FLAT VIEW: ALL 29 MODULES GROUPED BY WORKSPACE      */
              /* ============================================================ */
              <div className="space-y-8">
                {visibleHubs.map((hub) => {
                  const HubIcon = hub.icon;
                  return (
                    <section key={hub.id}>
                      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3.5 border-b border-stone-200/80">
                        <div className="flex items-center gap-2.5">
                          <HubIcon className="w-4 h-4 text-[#B86643]" />
                          <h3 className="font-serif text-base sm:text-lg font-bold text-[#2B150A]">
                            {hub.title}
                          </h3>
                          <span className="text-xs font-mono tabular-nums text-stone-400">
                            ({hub.modules.length})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenHub(hub.id)}
                          className="text-xs font-semibold text-[#9D4D32] hover:text-[#2B150A] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Focus</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                        {hub.modules.map((mod) => renderModuleTile(mod, false))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clean In-App Lock Screen Confirmation Modal (No browser window.confirm) */}
      {showLockConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lock-confirm-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-stone-200 shadow-2xl p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-[#FAF7F2] border border-stone-200 flex items-center justify-center text-[#391E0F]">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2
                  id="lock-confirm-title"
                  className="font-serif text-lg font-bold text-[#2B150A]"
                >
                  Lock ERP Screen?
                </h2>
                <p className="text-xs text-stone-500">Default unlock PIN is 1234.</p>
              </div>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed mb-5">
              Your session will stay active in the background and require the security PIN to resume.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLockConfirm(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLockConfirm(false);
                  lockApp();
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2B150A] hover:bg-[#391E0F] text-white text-xs font-semibold cursor-pointer"
              >
                Lock Screen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
