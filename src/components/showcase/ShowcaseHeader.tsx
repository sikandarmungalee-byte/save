import React, { useState } from 'react';
import { ArrowRight, Search, X, Menu, ChevronDown, ShoppingBag } from 'lucide-react';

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
}) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAboutMenuOpen, setIsAboutMenuOpen] = useState(false);

  const handleNavClick = (pageId: string) => {
    onNavigate(pageId);
    setIsMobileMenuOpen(false);
    setIsAboutMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isAboutBranchActive = currentPage === 'about' || currentPage === 'who-we-supply';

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
        <nav className="hidden lg:flex items-center gap-8 text-[11px] font-bold uppercase tracking-[0.18em] text-[#66483b]">
          <button
            onClick={() => handleNavClick('home')}
            className={`py-2 relative transition-colors cursor-pointer ${
              currentPage === 'home' ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
            }`}
          >
            <span>Home</span>
            {currentPage === 'home' && (
              <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
            )}
          </button>

          <button
            onClick={() => handleNavClick('products')}
            className={`py-2 relative transition-colors cursor-pointer ${
              currentPage === 'products' ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
            }`}
          >
            <span>Our products</span>
            {currentPage === 'products' && (
              <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
            )}
          </button>

          {/* About us with "Who do we supply" directly underneath */}
          <div
            className="relative"
            onMouseEnter={() => setIsAboutMenuOpen(true)}
            onMouseLeave={() => setIsAboutMenuOpen(false)}
          >
            <button
              type="button"
              onClick={() => handleNavClick('about')}
              className={`py-2 relative inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isAboutBranchActive ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
              }`}
            >
              <span>About us</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isAboutMenuOpen ? 'rotate-180' : ''
                }`}
              />
              {isAboutBranchActive && (
                <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
              )}
            </button>

            {isAboutMenuOpen && (
              <div className="absolute top-full left-0 pt-2 w-60 z-50">
                <div className="bg-white rounded-2xl border border-[#bd896e]/35 shadow-lg p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => handleNavClick('about')}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                      currentPage === 'about'
                        ? 'bg-[#f5eee5] text-[#b86643]'
                        : 'text-[#3d2117] hover:bg-[#faf6f1]'
                    }`}
                  >
                    Our Story
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavClick('who-we-supply')}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer block ${
                      currentPage === 'who-we-supply'
                        ? 'bg-[#f5eee5] text-[#b86643]'
                        : 'text-[#3d2117] hover:bg-[#faf6f1]'
                    }`}
                  >
                    <span>Who Do We Supply</span>
                    <span className="block text-[9px] font-normal normal-case tracking-normal text-[#75412e] mt-0.5">
                      Restaurants, Retailers, Home Businesses, Businesses & Individuals
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => handleNavClick('wholesale')}
            className={`py-2 relative transition-colors cursor-pointer ${
              currentPage === 'wholesale' ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
            }`}
          >
            <span>Wholesale</span>
            {currentPage === 'wholesale' && (
              <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
            )}
          </button>

          <button
            onClick={() => handleNavClick('contact')}
            className={`py-2 relative transition-colors cursor-pointer ${
              currentPage === 'contact' ? 'text-[#3d2117]' : 'hover:text-[#3d2117]'
            }`}
          >
            <span>Contact</span>
            {currentPage === 'contact' && (
              <span className="absolute bottom-0 left-0 right-0 h-px bg-[#b86643]" />
            )}
          </button>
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

      {/* Dropdown Search Panel */}
      {isSearchOpen && (
        <div className="bg-white border-b border-[#bd896e]/30 px-6 sm:px-12 py-4">
          <div className="max-w-xl mx-auto flex items-center gap-3">
            <Search className="w-4 h-4 text-[#8d5037]" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search roti, samosa pastry, tortilla wraps, spring roll sheets..."
              className="w-full text-xs text-[#3d2117] outline-none placeholder:text-stone-400"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onNavigate('products');
                  setIsSearchOpen(false);
                }
              }}
            />
            <button
              onClick={() => setIsSearchOpen(false)}
              className="text-stone-400 hover:text-stone-700 cursor-pointer text-xs"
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
            <button
              onClick={() => handleNavClick('home')}
              className={`text-left py-2 ${currentPage === 'home' ? 'text-[#b86643]' : ''}`}
            >
              Home
            </button>
            <button
              onClick={() => handleNavClick('products')}
              className={`text-left py-2 ${currentPage === 'products' ? 'text-[#b86643]' : ''}`}
            >
              Our products
            </button>
            <button
              onClick={() => handleNavClick('about')}
              className={`text-left py-2 ${currentPage === 'about' ? 'text-[#b86643]' : ''}`}
            >
              About us
            </button>
            {/* Directly underneath About us */}
            <button
              onClick={() => handleNavClick('who-we-supply')}
              className={`text-left py-2 pl-4 border-l-2 border-[#bd896e]/50 ${
                currentPage === 'who-we-supply' ? 'text-[#b86643]' : 'text-[#8d5037]'
              }`}
            >
              Who Do We Supply
            </button>
            <button
              onClick={() => handleNavClick('wholesale')}
              className={`text-left py-2 ${currentPage === 'wholesale' ? 'text-[#b86643]' : ''}`}
            >
              Wholesale
            </button>
            <button
              onClick={() => handleNavClick('contact')}
              className={`text-left py-2 ${currentPage === 'contact' ? 'text-[#b86643]' : ''}`}
            >
              Contact
            </button>
            <button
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
