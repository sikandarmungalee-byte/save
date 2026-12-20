import React, { useState } from 'react';
import { ArrowRight, Search, X, Menu, ShoppingBag, ChevronDown, Layers } from 'lucide-react';
import type { ProductCollectionGroup } from './showcaseData';

interface ShowcaseHeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
  onOpenMerchantLogin: () => void;
  onOpenEnquiryModal: () => void;
  onOpenAdmin?: () => void;
  isMerchantLoggedIn?: boolean;
  onOpenMerchantPortal?: () => void;
  cartItemCount?: number;
  cartLineCount?: number;
  onOpenCart?: () => void;
  collections?: ProductCollectionGroup[];
  totalLiveProducts?: number;
  selectedCollection?: string;
  onSelectCollection?: (collectionName: string) => void;
  onSearchSubmit?: (query: string) => void;
}

export const ShowcaseHeader: React.FC<ShowcaseHeaderProps> = ({
  currentPage,
  onNavigate,
  onOpenMerchantLogin,
  onOpenEnquiryModal,
  isMerchantLoggedIn,
  onOpenMerchantPortal,
  cartItemCount = 0,
  cartLineCount = 0,
  onOpenCart,
  collections = [],
  totalLiveProducts = 0,
  selectedCollection = 'ALL',
  onSelectCollection,
  onSearchSubmit,
}) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProductsDropdownOpen, setIsProductsDropdownOpen] = useState(false);

  const handleNavClick = (pageId: string) => {
    onNavigate(pageId);
    setIsMobileMenuOpen(false);
    setIsProductsDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCollectionPick = (collectionName: string) => {
    if (onSelectCollection) {
      onSelectCollection(collectionName);
    } else {
      onNavigate('products');
    }
    setIsProductsDropdownOpen(false);
    setIsMobileMenuOpen(false);
  };

  const triggerSearch = () => {
    if (onSearchSubmit) {
      onSearchSubmit(searchQuery.trim());
    } else {
      onNavigate('products');
    }
    setIsSearchOpen(false);
  };

  const navTabs = [
    { id: 'home', label: 'Home' },
    { id: 'products', label: 'Our products' },
    { id: 'about', label: 'About us' },
    { id: 'who-we-supply', label: 'Who we supply' },
    { id: 'wholesale', label: 'Wholesale' },
    { id: 'contact', label: 'Contact' },
  ];

  const isCollectionActive = (name: string) =>
    currentPage === 'products' &&
    selectedCollection.toLowerCase() === name.toLowerCase();

  return (
    <header className="sticky top-0 z-50 bg-[#f5eee5]/95 backdrop-blur-md border-b border-[#bd896e]/20 transition-all">
      {/* MAIN SITE HEADER */}
      <div className="max-w-7xl mx-auto px-6 sm:px-12 flex h-20 items-center justify-between gap-4">
        {/* Brand Logo & Wordmark */}
        <button
          onClick={() => handleNavClick('home')}
          aria-label="Savouré home"
          className="text-left flex items-center gap-3 cursor-pointer group shrink-0"
        >
          <div className="flex flex-col">
            <span className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-[#3d2117] group-hover:text-[#b86643] transition-colors leading-none">
              Savouré
            </span>
            <span className="text-[7px] uppercase tracking-[0.3em] text-[#a86644] font-semibold mt-1 leading-none">
              — A Taste of Tradition —
            </span>
          </div>
        </button>

        {/* Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-5 xl:gap-7 text-[11px] font-bold uppercase tracking-[0.16em] text-[#66483b]">
          {navTabs.map((tab) => {
            const isActive = currentPage === tab.id;
            if (tab.id === 'products') {
              return (
                <div
                  key={tab.id}
                  className="relative"
                  onMouseEnter={() => setIsProductsDropdownOpen(true)}
                  onMouseLeave={() => setIsProductsDropdownOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => handleCollectionPick('ALL')}
                    className={`py-2 relative whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                      isActive ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${
                        isProductsDropdownOpen ? 'rotate-180 text-[#b86643]' : 'text-[#8d5037]'
                      }`}
                    />
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
                    )}
                  </button>

                  {/* Product Collections Subtab Dropdown */}
                  {isProductsDropdownOpen && (
                    <div className="absolute left-0 top-full pt-2 w-72 z-50">
                      <div className="rounded-2xl bg-[#fffaf4] border border-[#bd896e]/35 shadow-xl p-2 space-y-1 normal-case tracking-normal">
                        <div className="px-3 py-1.5 flex items-center justify-between border-b border-[#bd896e]/20 mb-1">
                          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#8d5037] inline-flex items-center gap-1.5">
                            <Layers className="w-3 h-3" />
                            Product Collections
                          </span>
                          <span className="text-[10px] font-mono text-[#75412e] tabular-nums">
                            {collections.length} {collections.length === 1 ? 'group' : 'groups'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCollectionPick('ALL')}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                            isCollectionActive('ALL')
                              ? 'bg-[#3d2117] text-[#fff8f0]'
                              : 'text-[#3d2117] hover:bg-[#ead8c6]/70'
                          }`}
                        >
                          <span>All Collections</span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full tabular-nums ${
                              isCollectionActive('ALL')
                                ? 'bg-white/15 text-[#f5eee5]'
                                : 'bg-[#ead8c6] text-[#75412e]'
                            }`}
                          >
                            {totalLiveProducts}
                          </span>
                        </button>

                        {collections.length === 0 ? (
                          <div className="px-3 py-2.5 text-[11px] text-[#75412e] leading-relaxed">
                            Collections appear here automatically as products are added in your ERP
                            catalogue.
                          </div>
                        ) : (
                          <div className="max-h-72 overflow-y-auto space-y-0.5 pt-0.5">
                            {collections.map((col) => {
                              const active = isCollectionActive(col.name);
                              return (
                                <button
                                  key={col.slug}
                                  type="button"
                                  onClick={() => handleCollectionPick(col.name)}
                                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#b86643] text-white font-semibold'
                                      : 'text-[#3d2117] hover:bg-[#ead8c6]/60'
                                  }`}
                                >
                                  <span className="truncate">{col.name}</span>
                                  <span
                                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 tabular-nums ${
                                      active
                                        ? 'bg-white/20 text-white'
                                        : 'bg-[#f5eee5] text-[#75412e] border border-[#bd896e]/25'
                                    }`}
                                  >
                                    {col.count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleNavClick(tab.id)}
                className={`py-2 relative whitespace-nowrap transition-colors cursor-pointer ${
                  isActive ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Actions Zone */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Search Button */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            className="w-9 h-9 rounded-full hover:bg-[#ead8c6] text-[#75412e] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Search"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Enquiry Cart Button */}
          {onOpenCart && (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label="Open Enquiry Cart"
              className="relative inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white hover:bg-[#ead8c6] border border-[#bd896e]/40 text-[#3d2117] text-[10px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer shadow-2xs"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#b86643]" />
              <span className="hidden md:inline">Enquiry Cart</span>
              {cartLineCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#b86643] text-white text-[10px] font-bold leading-none tabular-nums">
                  {cartItemCount}
                </span>
              )}
            </button>
          )}

          {/* Merchant Portal */}
          <button
            type="button"
            onClick={isMerchantLoggedIn && onOpenMerchantPortal ? onOpenMerchantPortal : onOpenMerchantLogin}
            className={`hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em] px-4 py-2.5 rounded-full border transition-all cursor-pointer shadow-2xs ${
              isMerchantLoggedIn
                ? 'bg-[#2b150a] hover:bg-[#1e0f07] text-[#fff8f0] border-[#2b150a]'
                : 'bg-[#4a291d] hover:bg-[#3d2117] text-[#fff8f0] border-[#3d2117]'
            }`}
          >
            <span>{isMerchantLoggedIn ? 'My Merchant Desk' : 'Merchant Portal'}</span>
          </button>

          {/* Primary Action Button: ENQUIRE NOW */}
          <button
            type="button"
            onClick={onOpenEnquiryModal}
            className="hidden xl:inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[#2b150a] bg-[#3d2117] hover:bg-[#2b150a] text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] transition-all hover:-translate-y-0.5 cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <span>Enquire now</span>
            <ArrowRight className="w-3 h-3" />
          </button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden p-2 text-[#75412e] hover:text-[#3d2117] cursor-pointer"
            aria-label="Toggle menu"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* PRODUCT COLLECTIONS SUBTAB BAR (visible directly beneath header on Products page & whenever collections exist) */}
      {collections.length > 0 && currentPage === 'products' && (
        <div className="bg-[#efe4d6]/95 border-t border-[#bd896e]/25">
          <div className="max-w-7xl mx-auto px-6 sm:px-12 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#8d5037] shrink-0 mr-1 inline-flex items-center gap-1.5">
              <Layers className="w-3 h-3" />
              Collections:
            </span>
            <button
              type="button"
              onClick={() => handleCollectionPick('ALL')}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                isCollectionActive('ALL')
                  ? 'bg-[#3d2117] text-[#fff8f0] shadow-xs'
                  : 'bg-white/80 hover:bg-white text-[#66483b] border border-[#bd896e]/30'
              }`}
            >
              <span>All Collections</span>
              <span
                className={`text-[10px] font-mono tabular-nums ${
                  isCollectionActive('ALL') ? 'text-[#dfc4ae]' : 'text-[#8d5037]'
                }`}
              >
                ({totalLiveProducts})
              </span>
            </button>

            {collections.map((col) => {
              const active = isCollectionActive(col.name);
              return (
                <button
                  key={col.slug}
                  type="button"
                  onClick={() => handleCollectionPick(col.name)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#b86643] text-white shadow-xs'
                      : 'bg-white/80 hover:bg-white text-[#66483b] border border-[#bd896e]/30'
                  }`}
                >
                  <span>{col.name}</span>
                  <span
                    className={`text-[10px] font-mono tabular-nums ${
                      active ? 'text-[#fff0e6]' : 'text-[#8d5037]'
                    }`}
                  >
                    ({col.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dropdown Search Panel */}
      {isSearchOpen && (
        <div className="bg-white border-b border-[#bd896e]/30 px-6 sm:px-12 py-4">
          <div className="max-w-xl mx-auto flex items-center gap-3">
            <Search className="w-4 h-4 text-[#8d5037] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products or collections (e.g. roti, samosa pastry, wraps)..."
              className="w-full text-xs text-[#3d2117] outline-none placeholder:text-stone-400"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  triggerSearch();
                }
              }}
            />
            <button
              type="button"
              onClick={triggerSearch}
              className="px-3.5 py-1.5 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-[#fff8f0] text-[10px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setIsSearchOpen(false)}
              className="text-stone-400 hover:text-stone-700 cursor-pointer text-xs shrink-0"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Mobile Nav Drawer */}
      {isMobileMenuOpen && (
        <div className="lg:hidden bg-[#f5eee5] border-b border-[#bd896e]/30 px-6 py-6 space-y-4">
          <div className="flex flex-col space-y-2 text-xs font-bold uppercase tracking-[0.18em] text-[#66483b]">
            {navTabs.map((tab) => (
              <div key={tab.id}>
                <button
                  type="button"
                  onClick={() =>
                    tab.id === 'products' ? handleCollectionPick('ALL') : handleNavClick(tab.id)
                  }
                  className={`text-left py-2 w-full ${currentPage === tab.id ? 'text-[#b86643]' : ''}`}
                >
                  {tab.label}
                </button>

                {/* Mobile Product Collections Subtabs directly under Our products */}
                {tab.id === 'products' && collections.length > 0 && (
                  <div className="pl-4 pb-2 pt-0.5 flex flex-col space-y-1.5 border-l-2 border-[#bd896e]/35 ml-1">
                    <span className="text-[9px] uppercase tracking-[0.2em] text-[#8d5037]">
                      Collections
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCollectionPick('ALL')}
                      className={`text-left text-[11px] normal-case tracking-normal font-semibold py-0.5 ${
                        isCollectionActive('ALL') ? 'text-[#b86643]' : 'text-[#66483b]'
                      }`}
                    >
                      All Collections ({totalLiveProducts})
                    </button>
                    {collections.map((col) => (
                      <button
                        key={col.slug}
                        type="button"
                        onClick={() => handleCollectionPick(col.name)}
                        className={`text-left text-[11px] normal-case tracking-normal font-medium py-0.5 ${
                          isCollectionActive(col.name)
                            ? 'text-[#b86643] font-semibold'
                            : 'text-[#66483b]'
                        }`}
                      >
                        {col.name} ({col.count})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                if (isMerchantLoggedIn && onOpenMerchantPortal) {
                  onOpenMerchantPortal();
                } else {
                  onOpenMerchantLogin();
                }
                setIsMobileMenuOpen(false);
              }}
              className="text-left py-2 text-[#75412e]"
            >
              {isMerchantLoggedIn ? 'My Merchant Desk' : 'Merchant Portal'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
