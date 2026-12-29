import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPModule, ModuleSubcategory, ERP_MODULES } from './moduleRegistry';
import {
  ArrowLeft,
  ChevronRight,
  LayoutGrid,
  Search,
  Bell,
  User as UserIcon,
  ChevronDown,
  Lock,
  LogOut,
  Smartphone,
  Globe,
  RefreshCw,
  X,
  Layers,
  ArrowRight,
  Cloud,
  Download,
  Fingerprint
} from 'lucide-react';
import { openUniversalInstallModal } from '../UniversalInstallModal';
import { PushNotificationModal } from '../PushNotificationPanel';

interface CompactTopNavProps {
  currentModule: ERPModule;
  currentSubcategory: ModuleSubcategory | null;
  onBackToDashboard: () => void;
  onBackToSubcategoriesGrid: () => void;
  onSelectModule: (moduleId: string) => void;
  onSelectSubcategory: (moduleId: string, subcategoryId: string) => void;
  onOpenLoginModal: () => void;
  onGoToWebsite?: () => void;
}

export const CompactTopNav: React.FC<CompactTopNavProps> = ({
  currentModule,
  currentSubcategory,
  onBackToDashboard,
  onBackToSubcategoriesGrid,
  onSelectModule,
  onSelectSubcategory,
  onOpenLoginModal,
  onGoToWebsite,
}) => {
  const erp = useERP();
  const { currentUser, lockApp, logout, refreshData, syncStatus, lastSynced } = erp;

  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showModuleSwitcher, setShowModuleSwitcher] = useState(false);
  const [showPushModal, setShowPushModal] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const isStandalonePWA =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  const userName = currentUser?.name || 'Master Admin';

  const ModuleIcon = currentModule.icon;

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
      case 'credit-notes':
        return Boolean(perms.creditNotes ?? perms.invoices ?? perms.payments);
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
      case 'users':
        return Boolean(perms.manageUsers);
      case 'merchants':
        return Boolean(perms.merchants ?? perms.manageUsers);
      case 'merchant-controls':
        return Boolean(perms.manageUsers ?? perms.merchantOrders);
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

  const allowedModules = ERP_MODULES.filter((m) => isModuleAllowed(m.id));

  // Search filtered modules & subcategories
  const searchResults = searchQuery
    ? allowedModules.flatMap((mod) =>
        mod.subcategories
          .filter(
            (sub) =>
              sub.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
              sub.subtitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
              mod.title.toLowerCase().includes(searchQuery.toLowerCase())
          )
          .map((sub) => ({ module: mod, subcategory: sub }))
      ).slice(0, 8)
    : [];

  return (
    <nav className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200 px-3 sm:px-6 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 sm:py-2.5 shadow-xs shrink-0">
      <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
        {/* Left Zone: Back-to-Dashboard + Breadcrumbs */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          {/* Back to Dashboard Button */}
          <button
            onClick={onBackToDashboard}
            title="Return to Home Dashboard"
            className="flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#391E0F] hover:text-[#2B150A] border border-stone-200 hover:border-[#CC8468] transition-all text-xs font-semibold shrink-0 group shadow-2xs"
          >
            <LayoutGrid className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#CC8468] group-hover:scale-110 transition-transform" />
            <span className="hidden sm:inline">Home</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-[#CC8468]/40 shrink-0" />

          {/* Module Selector / Breadcrumb */}
          <div className="relative min-w-0">
            <button
              onClick={() => {
                setShowModuleSwitcher(!showModuleSwitcher);
                setSearchOpen(false);
                setShowProfileMenu(false);
              }}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-stone-50 text-xs font-serif font-bold text-[#2B150A] transition-colors max-w-[155px] sm:max-w-[240px]"
            >
              <ModuleIcon className="w-3.5 h-3.5 text-[#CC8468] shrink-0" />
              <span className="truncate">{currentModule.shortTitle || currentModule.title}</span>
              <ChevronDown className="w-3 h-3 text-[#CC8468] shrink-0" />
            </button>

            {/* Quick Module Switcher Dropdown */}
            {showModuleSwitcher && (
              <div className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:left-0 sm:mt-2 sm:w-72 bg-white border border-stone-200 rounded-2xl shadow-xl p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150 max-h-[70dvh] sm:max-h-96 overflow-y-auto overscroll-contain">
                <div className="px-3 py-2 text-[11px] font-sans uppercase font-bold text-[#391E0F] border-b border-stone-100">
                  Switch Module
                </div>
                <div className="space-y-0.5 mt-1">
                  {allowedModules.map((mod) => {
                    const Icon = mod.icon;
                    const isActive = mod.id === currentModule.id;
                    return (
                      <button
                        key={mod.id}
                        onClick={() => {
                          setShowModuleSwitcher(false);
                          onSelectModule(mod.id);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-colors ${
                          isActive
                            ? 'bg-stone-100 text-[#391E0F] font-bold border border-stone-200'
                            : 'text-[#2B150A] hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Icon className="w-3.5 h-3.5 text-[#CC8468]" />
                          <span className="truncate">{mod.title}</span>
                        </div>
                        <span className="text-[10px] font-mono text-stone-400">
                          {String(mod.number).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Subcategory Breadcrumb (if active) */}
          {currentSubcategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#CC8468]/40 shrink-0 hidden sm:inline" />
              <button
                onClick={onBackToSubcategoriesGrid}
                className="hidden sm:flex items-center gap-1 text-xs text-[#CC8468] hover:text-[#391E0F] font-semibold truncate max-w-[200px]"
                title="Click to view all subcategories in this module"
              >
                <span className="truncate">{currentSubcategory.title}</span>
              </button>
            </>
          )}
        </div>

        {/* Right Zone: Search, Notifications, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Search Button / Popover */}
          <div className="relative">
            <button
              onClick={() => setSearchOpen(!searchOpen)}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#391E0F] border border-stone-200 text-xs flex items-center gap-1.5 transition-colors shadow-2xs font-medium"
              title="Search modules and subcategories"
            >
              <Search className="w-3.5 h-3.5 text-[#CC8468]" />
              <span className="hidden md:inline text-[11px]">Search</span>
            </button>

            {searchOpen && (
              <div className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-80 bg-white border border-stone-200 rounded-2xl shadow-xl p-2.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="relative mb-2">
                  <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#CC8468]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search anything in ERP..."
                    autoFocus
                    className="w-full bg-stone-50 border border-stone-200 focus:bg-white focus:border-[#CC8468] rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-base sm:text-xs text-[#2B150A] placeholder-stone-400 outline-none"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-[#2B150A]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="max-h-60 overflow-y-auto overscroll-contain space-y-1">
                  {searchResults.map(({ module: mod, subcategory: sub }) => (
                    <button
                      key={`${mod.id}-${sub.id}`}
                      onClick={() => {
                        onSelectSubcategory(mod.id, sub.id);
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full text-left p-2 rounded-xl hover:bg-stone-50 text-xs flex items-center justify-between text-[#2B150A]"
                    >
                      <div>
                        <div className="font-semibold text-[#391E0F]">{sub.title}</div>
                        <div className="text-[10px] text-stone-500">{mod.title}</div>
                      </div>
                      <ArrowRight className="w-3 h-3 text-[#CC8468]" />
                    </button>
                  ))}
                  {searchQuery && searchResults.length === 0 && (
                    <div className="p-3 text-center text-xs text-stone-500">
                      No matching records found.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Cloud Sync Status & Refresh Button */}
          <div className="flex items-center gap-1 sm:gap-1.5 p-1 sm:px-2.5 sm:py-1 rounded-xl bg-white border border-stone-200 shadow-2xs">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncStatus === 'syncing'
                  ? 'bg-amber-500 animate-ping'
                  : syncStatus === 'offline'
                  ? 'bg-stone-400'
                  : 'bg-emerald-500'
              }`}
            />
            <div className="hidden sm:flex items-center gap-1">
              <Cloud className="w-3.5 h-3.5 text-[#75412e]" />
              <span className="text-[11px] font-semibold text-[#391E0F]">
                {syncStatus === 'syncing' ? 'Syncing...' : 'Cloud Live'}
              </span>
            </div>
            <button
              onClick={() => refreshData()}
              className="p-1 rounded-lg hover:bg-stone-100 text-[#75412e] transition-colors"
              title={lastSynced ? `Google Cloud Firestore Connected. Last synced at ${lastSynced}. Click to refresh.` : 'Google Cloud Firestore Connected. Click to sync.'}
            >
              <RefreshCw className={`w-3 h-3 text-[#CC8468] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Public Website Button */}
          {onGoToWebsite && (
            <button
              onClick={onGoToWebsite}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#391E0F] border border-stone-200 text-xs hidden md:flex items-center gap-1.5 transition-colors font-medium shadow-2xs cursor-pointer"
              title="Public Savouré Website"
            >
              <Globe className="w-3.5 h-3.5 text-[#CC8468]" />
              <span>Website</span>
            </button>
          )}

          {/* Prominent Download App Button (hidden when already installed in standalone mode) */}
          {!isStandalonePWA && (
            <button
              onClick={openUniversalInstallModal}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#391E0F] via-[#2B150A] to-[#1C1008] hover:from-[#4C2814] hover:to-[#381B0C] border border-[#DE9E74]/60 text-[#FFF9F0] text-xs font-bold shadow-xs transition-all cursor-pointer"
              title="Download & Install Savouré ERP App on Desktop / Mobile"
            >
              <Download className="w-3.5 h-3.5 text-[#DE9E74]" />
              <span className="font-serif tracking-wide">Download App</span>
            </button>
          )}

          {/* Admin Real Device Push Notifications Button */}
          {currentUser && currentUser.role !== 'merchant' && (
            <>
              <button
                type="button"
                onClick={() => setShowPushModal(true)}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#391E0F] border border-stone-200 hover:border-[#CC8468] text-xs flex items-center gap-1.5 transition-colors shadow-2xs font-medium cursor-pointer"
                title="Administrator Device Push Notifications & Test Push"
              >
                <Bell className="w-3.5 h-3.5 text-[#CC8468]" />
                <span className="hidden lg:inline text-[11px]">Push Alerts</span>
              </button>
              <PushNotificationModal
                isOpen={showPushModal}
                onClose={() => setShowPushModal(false)}
                audience="admin"
                userId={currentUser.id}
                userName={currentUser.name}
                userEmail={currentUser.email}
              />
            </>
          )}

          {/* Profile Button */}
          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-1.5 p-1 sm:px-2 sm:py-1 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 transition-all text-xs shadow-2xs"
            >
              <div className="w-6 h-6 rounded-lg bg-[#391E0F] text-[#E0A282] flex items-center justify-center font-serif font-bold text-xs uppercase overflow-hidden shrink-0">
                {currentUser?.avatar ? (
                  <img src={currentUser.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  userName.charAt(0)
                )}
              </div>
              <span className="hidden sm:inline font-semibold text-[#2B150A] truncate max-w-[90px]">
                {userName}
              </span>
              <ChevronDown className="w-3 h-3 text-[#CC8468]" />
            </button>

            {/* Profile Menu */}
            {showProfileMenu && (
              <div className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-60 bg-white border border-stone-200 rounded-2xl shadow-xl p-1 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-3 py-2 border-b border-stone-100">
                  <div className="text-xs font-serif font-bold text-[#2B150A] truncate">{userName}</div>
                  <div className="text-[10px] text-stone-500 uppercase">{currentUser?.role || 'Admin'}</div>
                </div>

                <div className="space-y-0.5 mt-1">
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onBackToDashboard();
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-lg flex items-center gap-2 font-medium"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Home Dashboard Tiles</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      if (window.confirm('Lock ERP screen with PIN? (Default PIN: 1234)')) {
                        lockApp();
                      }
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-lg flex items-center gap-2 font-medium"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Lock Screen PIN</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onSelectSubcategory('users', 'admin-google-authenticator');
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-lg flex items-center gap-2 font-medium"
                  >
                    <Fingerprint className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Face ID / Fingerprint &amp; 2FA</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onOpenLoginModal();
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-lg flex items-center gap-2 font-medium"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Switch Account</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      openUniversalInstallModal();
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-[#2B150A] hover:bg-stone-50 rounded-lg flex items-center gap-2 font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Download App (Desktop / Mobile)</span>
                  </button>

                  <div className="border-t border-stone-100 pt-1 mt-1">
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        logout();
                        onOpenLoginModal();
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg flex items-center gap-2 font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-500" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};
