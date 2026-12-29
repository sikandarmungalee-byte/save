import React, { useState, useEffect } from 'react';
import { ERPProvider, useERP } from './context/ERPContext';
import { PinLockModal } from './components/PinLockModal';
import { UserLoginModal } from './components/UserLoginModal';
import { DashboardOverview } from './components/DashboardOverview';
import { InvoicesView } from './components/InvoicesView';
import { DeliveryNotesView } from './components/DeliveryNotesView';
import { QuotationsView } from './components/QuotationsView';
import { PaymentsView } from './components/PaymentsView';
import { CustomersView } from './components/CustomersView';
import { ProductsView } from './components/ProductsView';
import { ReportsView } from './components/ReportsView';
import { CRMLeadsView } from './components/CRMLeadsView';
import { UserManagementView } from './components/UserManagementView';
import { DatabaseExplorerView } from './components/DatabaseExplorerView';
import { CompanySettingsView } from './components/CompanySettingsView';
import { InvoiceStudioView } from './components/invoice/InvoiceStudioView';
import { StaffPayrollView } from './components/StaffPayrollView';
import { StockCapturingView } from './components/StockCapturingView';
import { AccountingView } from './components/AccountingView';
import { MerchantsManagementView } from './components/MerchantsManagementView';
import { WebsiteShowcaseView } from './components/WebsiteShowcaseView';
import { MerchantOrdersView } from './components/MerchantOrdersView';
import { BarcodeScannerModuleView } from './components/BarcodeScannerModuleView';
import { POSModuleView } from './components/POSModuleView';
import { ProductionLineModuleView } from './components/ProductionLineModuleView';
import { MerchantControlsView } from './components/MerchantControlsView';
import { MerchantUserGuideView } from './components/MerchantUserGuideView';
import { MerchantPaymentApprovalsView } from './components/MerchantPaymentApprovalsView';
import { PriceListGeneratorView } from './components/PriceListGeneratorView';
import { CreditNotesView } from './components/CreditNotesView';
import { EnquiriesView } from './components/EnquiriesView';
import { AttendanceClockView } from './components/AttendanceClockView';
import { WorkerClockStationView } from './components/WorkerClockStationView';
import { ShowcaseApp } from './components/showcase/ShowcaseApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CloudSyncAlertBanner } from './components/CloudSyncAlertBanner';
import { ShieldCheck } from 'lucide-react';

// New Square-Tile Architecture Components
import { ERP_MODULES, ERPModule, ModuleSubcategory } from './components/dashboard/moduleRegistry';
import { SquareTileDashboard } from './components/dashboard/SquareTileDashboard';
import { ModuleSubcategoriesPage } from './components/dashboard/ModuleSubcategoriesPage';
import { CompactTopNav } from './components/dashboard/CompactTopNav';
import { SubcategoryNavigationStrip } from './components/dashboard/SubcategoryNavigationStrip';
import { UniversalInstallModal } from './components/UniversalInstallModal';
import { AdminLiveNewsFooter } from './components/dashboard/AdminLiveNewsFooter';
import { syncExistingPushSubscription } from './lib/pushClient';

interface MainLayoutProps {
  onGoToWebsite?: () => void;
  onOpenClockStation?: (action: 'in' | 'out') => void;
  initialModuleId?: string | null;
  initialSubcategoryId?: string | null;
}

const MainLayout: React.FC<MainLayoutProps> = ({
  onGoToWebsite,
  onOpenClockStation,
  initialModuleId = null,
  initialSubcategoryId = null,
}) => {
  const { currentUser } = useERP();

  // Navigation State: null means home launcher with 18 square tiles
  const [currentModuleId, setCurrentModuleId] = useState<string | null>(initialModuleId);
  const [currentSubcategoryId, setCurrentSubcategoryId] = useState<string | null>(initialSubcategoryId);

  // Sync deep-link updates (e.g. clicking an OS push notification while app is open)
  useEffect(() => {
    if (initialModuleId !== undefined) {
      if (initialModuleId === 'dashboard') {
        setCurrentModuleId(null);
        setCurrentSubcategoryId(null);
      } else if (initialModuleId) {
        const mod = ERP_MODULES.find((m) => m.id === initialModuleId);
        if (mod) {
          setCurrentModuleId(mod.id);
          setCurrentSubcategoryId(initialSubcategoryId || mod.subcategories?.[0]?.id || null);
        }
      }
    }
  }, [initialModuleId, initialSubcategoryId]);

  const [creditNotePreselect, setCreditNotePreselect] = useState<{
    invoiceId?: string;
    merchantOrderId?: string;
  } | null>(null);

  // Automatically re-sync existing granted push subscription on app open & clear Home Screen badge
  useEffect(() => {
    try {
      if (typeof navigator !== 'undefined' && typeof (navigator as any).clearAppBadge === 'function') {
        void (navigator as any).clearAppBadge().catch(() => {});
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_BADGE' });
      }
    } catch {}

    if (!currentUser || currentUser.role === 'merchant') return;
    void syncExistingPushSubscription({
      userId: currentUser.id,
      userName: currentUser.name,
      userEmail: currentUser.email,
      audience: 'admin',
    });
  }, [currentUser?.id, currentUser?.role, currentUser?.name, currentUser?.email]);

  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);

  // Strictly require a signed-in non-merchant Admin ERP account
  const isAuthorizedAdminUser = Boolean(currentUser && currentUser.role !== 'merchant');
  const shouldShowLogin = isLoginModalOpen || !isAuthorizedAdminUser;

  // Resolve current active module object
  const activeModule: ERPModule | undefined = currentModuleId
    ? ERP_MODULES.find((m) => m.id === currentModuleId)
    : undefined;

  // Resolve active subcategory object
  const activeSubcategory: ModuleSubcategory | null =
    activeModule && currentSubcategoryId
      ? activeModule.subcategories.find((s) => s.id === currentSubcategoryId) || null
      : null;

  // Navigation Handlers
  const handleSelectModule = (moduleId: string) => {
    setCreditNotePreselect(null);
    setCurrentModuleId(moduleId);
    setCurrentSubcategoryId(null); // Open module's subcategories grid by default
  };

  const handleSelectSubcategory = (moduleId: string, subcategoryId: string) => {
    setCreditNotePreselect(null);
    setCurrentModuleId(moduleId);
    setCurrentSubcategoryId(subcategoryId);
  };

  const handleLaunchCreditNoteFromSource = (source: { invoiceId?: string; merchantOrderId?: string }) => {
    setCreditNotePreselect(source);
    setCurrentModuleId('credit-notes');
    setCurrentSubcategoryId('issue-credit-note');
  };

  const handleBackToDashboard = () => {
    setCreditNotePreselect(null);
    setCurrentModuleId(null);
    setCurrentSubcategoryId(null);
  };

  const handleBackToSubcategoriesGrid = () => {
    setCurrentSubcategoryId(null);
  };

  // Permission check for active user (strictly block merchant accounts from Admin ERP)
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
        return Boolean(perms.barcodeScanner ?? (currentUser.role === 'logistics'));
      case 'merchant-orders':
        return Boolean(perms.merchantOrders ?? true);
      case 'website-showcase':
        return Boolean(perms.websiteShowcase ?? (currentUser.role === 'sales'));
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
        return Boolean(perms.enquiries ?? perms.crmLeads ?? perms.websiteShowcase ?? (currentUser.role === 'sales'));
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

  // Render the real active view based on active module & selected subcategory
  const renderModuleActiveView = () => {
    if (!activeModule) return null;

    if (!isModuleAllowed(activeModule.id)) {
      return (
        <div className="p-8 max-w-lg mx-auto my-12 bg-white rounded-3xl border border-stone-200 text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h3 className="font-serif text-xl font-bold text-[#2B150A]">Access Restricted</h3>
          <p className="text-xs text-stone-600">
            Your user account does not have permission to access the <strong>{activeModule.title}</strong> module.
            Please consult your Savouré system administrator to update your assigned permissions.
          </p>
          <button
            onClick={handleBackToDashboard}
            className="px-4 py-2 rounded-xl bg-[#CC8468] text-white text-xs font-semibold hover:bg-[#b86643] transition-colors cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      );
    }

    const targetConfig = activeSubcategory?.targetConfig || {};

    switch (activeModule.id) {
      case 'dashboard':
        return <DashboardOverview onNavigate={(tab) => handleSelectModule(tab)} />;

      case 'invoices':
        if (currentSubcategoryId === 'credit-notes' || targetConfig.initialTab === 'credit-notes') {
          return (
            <CreditNotesView
              key="invoices-credit-notes"
              onNavigateToModule={(modId, subId) =>
                subId ? handleSelectSubcategory(modId, subId) : handleSelectModule(modId)
              }
            />
          );
        }
        return (
          <InvoicesView
            key={currentSubcategoryId || 'all-invoices'}
            onNavigateToDeliveryNotes={() => handleSelectModule('delivery-notes')}
            onNavigateToPayments={() => handleSelectModule('payments')}
            onIssueCreditNote={(invoiceId) => handleLaunchCreditNoteFromSource({ invoiceId })}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
            initialTab={targetConfig.initialTab}
          />
        );

      case 'credit-notes':
        return (
          <CreditNotesView
            key={`${currentSubcategoryId || 'all-credit-notes'}-${creditNotePreselect?.invoiceId || creditNotePreselect?.merchantOrderId || 'none'}`}
            initialFilter={targetConfig.initialFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate || creditNotePreselect)}
            initialInvoiceId={creditNotePreselect?.invoiceId}
            initialMerchantOrderId={creditNotePreselect?.merchantOrderId}
            onNavigateToModule={(modId, subId) =>
              subId ? handleSelectSubcategory(modId, subId) : handleSelectModule(modId)
            }
          />
        );

      case 'invoice-studio':
        return (
          <InvoiceStudioView
            key={currentSubcategoryId || 'invoice-studio'}
            initialTab={targetConfig.initialTab || 'list'}
          />
        );

      case 'delivery-notes':
        return (
          <DeliveryNotesView
            key={currentSubcategoryId || 'delivery-notes'}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
          />
        );

      case 'quotations':
        return (
          <QuotationsView
            key={currentSubcategoryId || 'quotations'}
            onNavigateToInvoices={() => handleSelectModule('invoices')}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'payments':
        return (
          <PaymentsView
            key={currentSubcategoryId || 'payments'}
            initialMethodFilter={targetConfig.initialMethodFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'customers':
        return (
          <CustomersView
            key={currentSubcategoryId || 'customers'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'catalog':
        return (
          <ProductsView
            key={currentSubcategoryId || 'catalog'}
            initialTab={targetConfig.initialTab || 'catalog'}
            initialCategoryFilter={targetConfig.initialCategoryFilter || 'ALL'}
            initialSearch={targetConfig.initialSearch || ''}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'stock':
        return (
          <StockCapturingView
            key={currentSubcategoryId || 'stock'}
            initialTab={targetConfig.initialTab || 'movements'}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
            initialOpenScanner={Boolean(targetConfig.initialOpenScanner)}
          />
        );

      case 'payroll':
        return (
          <StaffPayrollView
            key={currentSubcategoryId || 'payroll'}
            initialTab={targetConfig.initialTab || 'payouts'}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
            initialDepartmentFilter={targetConfig.initialDepartmentFilter || ''}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'accounting':
        return (
          <AccountingView
            key={currentSubcategoryId || 'accounting'}
            initialTab={targetConfig.initialTab || 'overview'}
          />
        );

      case 'reports':
        return (
          <ReportsView
            key={currentSubcategoryId || 'reports'}
            initialPeriod={targetConfig.period || 'weekly'}
          />
        );

      case 'crm':
        return (
          <CRMLeadsView
            key={currentSubcategoryId || 'crm'}
            initialTab={targetConfig.initialTab || 'pipeline'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'users':
        return (
          <UserManagementView
            key={currentSubcategoryId || 'users'}
            initialRoleFilter={targetConfig.initialRoleFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
            initialTab={targetConfig.initialTab || 'users'}
          />
        );

      case 'merchants':
        return (
          <MerchantsManagementView
            key={currentSubcategoryId || 'merchants'}
            initialBranchFilter={targetConfig.initialBranchFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'database':
        return (
          <DatabaseExplorerView
            key={currentSubcategoryId || 'database'}
            initialCollection={targetConfig.initialCollection || 'invoices'}
          />
        );

      case 'settings':
        return <CompanySettingsView key={currentSubcategoryId || 'settings'} />;

      case 'website-showcase':
        return (
          <WebsiteShowcaseView
            key={currentSubcategoryId || 'website-showcase'}
            onGoToWebsite={onGoToWebsite}
          />
        );

      case 'merchant-orders':
        return (
          <MerchantOrdersView
            key={currentSubcategoryId || 'merchant-orders'}
            initialStatusFilter={targetConfig.initialStatusFilter || 'ALL'}
            onIssueCreditNote={(merchantOrderId) => handleLaunchCreditNoteFromSource({ merchantOrderId })}
          />
        );

      case 'barcode-scanner':
        return (
          <BarcodeScannerModuleView
            key={currentSubcategoryId || 'barcode-scanner'}
          />
        );

      case 'pos':
        return (
          <POSModuleView
            key={currentSubcategoryId || 'pos'}
            initialSubcategoryId={currentSubcategoryId}
          />
        );

      case 'production-line':
        return (
          <ProductionLineModuleView
            key={currentSubcategoryId || 'production-line'}
            initialSubcategoryId={currentSubcategoryId}
          />
        );

      case 'merchant-controls':
        return (
          <MerchantControlsView
            key={currentSubcategoryId || 'merchant-controls'}
            initialTab={targetConfig.initialTab || 'hours'}
            onNavigateModule={handleSelectModule}
          />
        );

      case 'merchant-guide':
        return (
          <MerchantUserGuideView
            key={currentSubcategoryId || 'merchant-guide'}
            initialEdition={targetConfig.initialEdition || 'complete'}
            initialFocusDownload={Boolean(targetConfig.initialFocusDownload)}
          />
        );

      case 'payment-approvals':
        return (
          <MerchantPaymentApprovalsView
            key={currentSubcategoryId || 'payment-approvals'}
            initialStatusFilter={targetConfig.initialStatusFilter || 'PENDING'}
          />
        );

      case 'price-lists':
        return (
          <PriceListGeneratorView
            key={currentSubcategoryId || 'price-lists'}
            initialTab={targetConfig.initialTab || 'standard'}
          />
        );

      case 'enquiries':
        return (
          <EnquiriesView
            key={currentSubcategoryId || 'enquiries'}
            initialFilter={targetConfig.initialFilter || 'ALL'}
            initialOpenCreate={Boolean(targetConfig.initialOpenCreate)}
          />
        );

      case 'attendance':
        return (
          <AttendanceClockView
            key={currentSubcategoryId || 'attendance'}
            initialTab={targetConfig.initialTab || 'live-register'}
            onOpenKiosk={onOpenClockStation}
            onNavigateToStaff={() => handleSelectSubcategory('payroll', 'staff-directory')}
          />
        );

      default:
        return <DashboardOverview onNavigate={(tab) => handleSelectModule(tab)} />;
    }
  };

  const handleSetupBiometricsAfterLogin = () => {
    handleSelectSubcategory('users', 'admin-google-authenticator');
    window.setTimeout(() => {
      const el = document.getElementById('admin-biometrics-setup');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
  };

  // Never render Admin ERP workspace, tiles, KPIs, or live news until a valid non-merchant Admin user is signed in
  if (!isAuthorizedAdminUser) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#FAF5F0] text-[#2B150A] flex flex-col font-sans">
        <UserLoginModal
          isOpen={true}
          onClose={() => setIsLoginModalOpen(false)}
          onGoToWebsite={onGoToWebsite}
          onSetupBiometricsAfterLogin={handleSetupBiometricsAfterLogin}
        />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip bg-white text-[#2B150A] flex flex-col font-sans selection:bg-[#CC8468] selection:text-white">
      {/* Security PIN Screen Lock Overlay */}
      <PinLockModal />

      {/* Cross-Platform Download & Install Modal */}
      <UniversalInstallModal />

      {/* Multi-Device Login / Switch Account Modal */}
      <UserLoginModal
        isOpen={shouldShowLogin}
        onClose={() => setIsLoginModalOpen(false)}
        onGoToWebsite={onGoToWebsite}
        onSetupBiometricsAfterLogin={handleSetupBiometricsAfterLogin}
      />

      {/* SCREEN 1: MAIN SQUARE-TILE DASHBOARD HOMEPAGE */}
      {currentModuleId === null ? (
        <SquareTileDashboard
          onSelectModule={handleSelectModule}
          onSelectSubcategory={handleSelectSubcategory}
          onOpenLoginModal={() => setIsLoginModalOpen(true)}
          onGoToWebsite={onGoToWebsite}
        />
      ) : (
        /* SCREEN 2 & 3: MODULE VIEW WITH COMPACT TOP NAV (NO SIDEBAR) */
        <div className="flex-1 flex flex-col bg-white">
          {activeModule && (
            <CompactTopNav
              currentModule={activeModule}
              currentSubcategory={activeSubcategory}
              onBackToDashboard={handleBackToDashboard}
              onBackToSubcategoriesGrid={handleBackToSubcategoriesGrid}
              onSelectModule={handleSelectModule}
              onSelectSubcategory={handleSelectSubcategory}
              onOpenLoginModal={() => setIsLoginModalOpen(true)}
              onGoToWebsite={onGoToWebsite}
            />
          )}

          {/* Subcategory selector strip (when a subcategory is actively viewed) */}
          {activeModule && currentSubcategoryId !== null && (
            <SubcategoryNavigationStrip
              module={activeModule}
              activeSubcategoryId={currentSubcategoryId}
              onSelectSubcategory={(subId) => setCurrentSubcategoryId(subId)}
              onOpenSubcategoriesGrid={handleBackToSubcategoriesGrid}
            />
          )}

          {/* Main Content Area */}
          <main className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 lg:p-8 pb-12 bg-white">
            <div className="max-w-[1600px] mx-auto">
              {/* If no subcategory is selected, show the module's square tiles */}
              {currentSubcategoryId === null && activeModule ? (
                <ModuleSubcategoriesPage
                  module={activeModule}
                  onSelectSubcategory={(subId) => setCurrentSubcategoryId(subId)}
                  onBackToDashboard={handleBackToDashboard}
                />
              ) : (
                /* Otherwise show the active feature view */
                renderModuleActiveView()
              )}
            </div>
          </main>
        </div>
      )}

      {/* Admin Live News Footer across Home & All ERP Modules */}
      <AdminLiveNewsFooter
        onSelectModule={handleSelectModule}
        onSelectSubcategory={handleSelectSubcategory}
      />
    </div>
  );
};

const AppContent: React.FC = () => {
  // Enable mouse-wheel horizontal scrolling on horizontal strips/wide tables without stealing vertical page scroll at bounds
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || e.deltaY === 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const container = target.closest('.savoure-scroll-x, .overflow-x-auto') as HTMLElement | null;
      if (!container) return;

      const hasHorizontalOverflow = container.scrollWidth > container.clientWidth + 2;
      if (!hasHorizontalOverflow) return;

      // Do not hijack containers that also have their own vertical scrollbar
      const hasVerticalOverflow = container.scrollHeight > container.clientHeight + 2;
      const computedOverflowY = window.getComputedStyle(container).overflowY;
      if (hasVerticalOverflow && (computedOverflowY === 'auto' || computedOverflowY === 'scroll')) return;

      const atLeft = container.scrollLeft <= 1;
      const atRight = container.scrollLeft + container.clientWidth >= container.scrollWidth - 1;
      if ((e.deltaY < 0 && atLeft) || (e.deltaY > 0 && atRight)) return;

      container.scrollLeft += e.deltaY;
      e.preventDefault();
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, []);

  const parseDeepLinkTarget = (rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const view = parsed.searchParams.get('view');
      const moduleParam = parsed.searchParams.get('module');
      const subParam = parsed.searchParams.get('sub');
      const tabParam = parsed.searchParams.get('tab');
      const actionParam = parsed.searchParams.get('action');
      return { view, moduleParam, subParam, tabParam, actionParam };
    } catch {
      return { view: null, moduleParam: null, subParam: null, tabParam: null, actionParam: null };
    }
  };

  const initialDeepLink =
    typeof window !== 'undefined'
      ? parseDeepLinkTarget(window.location.href)
      : { view: null, moduleParam: null, subParam: null, tabParam: null, actionParam: null };

  const [viewMode, setViewMode] = useState<'website' | 'admin' | 'clock'>(() => {
    if (initialDeepLink.view === 'clock') return 'clock';
    if (initialDeepLink.view === 'admin') return 'admin';
    if (initialDeepLink.view === 'merchant') return 'website';
    try {
      const saved = localStorage.getItem('savoure_view_mode');
      if (saved === 'admin' || saved === 'website') return saved;
    } catch {}
    return 'website';
  });

  const [clockStationAction, setClockStationAction] = useState<'in' | 'out'>(() =>
    initialDeepLink.actionParam === 'out' ? 'out' : 'in'
  );

  const [deepLinkAdminModule, setDeepLinkAdminModule] = useState<string | null>(() => {
    if (initialDeepLink.view === 'admin' && initialDeepLink.moduleParam) {
      return initialDeepLink.moduleParam;
    }
    if (initialDeepLink.view === 'pos') return 'pos';
    if (initialDeepLink.view === 'scanner') return 'barcode-scanner';
    if (initialDeepLink.view === 'stock') return 'stock';
    return null;
  });

  const [deepLinkAdminSub, setDeepLinkAdminSub] = useState<string | null>(() => {
    return initialDeepLink.view === 'admin' ? initialDeepLink.subParam : null;
  });

  const [deepLinkMerchantTab, setDeepLinkMerchantTab] = useState<string | null>(() => {
    return initialDeepLink.view === 'merchant' ? (initialDeepLink.tabParam || 'my-orders') : null;
  });

  // Listen for Service Worker notification clicks while app is open
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_NAVIGATE' && typeof event.data.url === 'string') {
        const target = parseDeepLinkTarget(event.data.url);
        if (target.view === 'clock') {
          setClockStationAction(target.actionParam === 'out' ? 'out' : 'in');
          setViewMode('clock');
        } else if (target.view === 'admin') {
          setViewMode('admin');
          setDeepLinkAdminModule(target.moduleParam || 'dashboard');
          setDeepLinkAdminSub(target.subParam || null);
        } else if (target.view === 'merchant') {
          setViewMode('website');
          setDeepLinkMerchantTab(target.tabParam || 'my-orders');
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  const handleSetViewMode = (mode: 'website' | 'admin') => {
    setViewMode(mode);
    try {
      localStorage.setItem('savoure_view_mode', mode);
      const url = new URL(window.location.href);
      if (url.searchParams.get('view') === 'clock') {
        url.searchParams.delete('view');
        url.searchParams.delete('action');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
  };

  const handleOpenClockStation = (action: 'in' | 'out') => {
    setClockStationAction(action);
    setViewMode('clock');
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'clock');
      url.searchParams.set('action', action);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  if (viewMode === 'clock') {
    return (
      <WorkerClockStationView
        initialAction={clockStationAction}
        onBackToWebsite={() => handleSetViewMode('website')}
        onOpenAdmin={() => handleSetViewMode('admin')}
      />
    );
  }

  if (viewMode === 'admin') {
    return (
      <MainLayout
        onGoToWebsite={() => handleSetViewMode('website')}
        onOpenClockStation={handleOpenClockStation}
        initialModuleId={deepLinkAdminModule}
        initialSubcategoryId={deepLinkAdminSub}
      />
    );
  }

  return (
    <ShowcaseApp
      onOpenAdmin={() => handleSetViewMode('admin')}
      initialMerchantTab={deepLinkMerchantTab}
    />
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ERPProvider>
        <AppContent />
        <CloudSyncAlertBanner />
      </ERPProvider>
    </ErrorBoundary>
  );
}
