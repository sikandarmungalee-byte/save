import React, { useEffect, useMemo, useState } from 'react';
import { ShowcaseHeader } from './ShowcaseHeader';
import { ShowcaseFooter } from './ShowcaseFooter';
import { HomePage } from './pages/HomePage';
import { ProductsPage } from './pages/ProductsPage';
import { AboutPage } from './pages/AboutPage';
import { WhoWeSupplyPage } from './pages/WhoWeSupplyPage';
import { WholesalePage } from './pages/WholesalePage';
import { ContactPage } from './pages/ContactPage';
import { ShowcaseMerchantLoginPage } from './ShowcaseMerchantLoginPage';
import { FloatingWhatsAppButton } from './FloatingWhatsAppButton';
import { WhatsAppEnquiryModal } from './WhatsAppEnquiryModal';
import { EnquiryCartDrawer, WebsiteEnquiryCartItem } from './EnquiryCartDrawer';
import { MerchantPortal } from '../merchant/MerchantPortal';
import { useERP } from '../../context/ERPContext';
import {
  buildLiveWebsiteProducts,
  buildProductCollections,
  ShowcaseProductItem,
} from './showcaseData';
import { SupplyFormatOption } from '../../types/erp';

const CART_STORAGE_KEY = 'savoure_website_enquiry_cart_v1';

interface ShowcaseAppProps {
  onOpenAdmin: () => void;
  initialMerchantTab?: string | null;
}

export const ShowcaseApp: React.FC<ShowcaseAppProps> = ({ onOpenAdmin, initialMerchantTab }) => {
  const { currentUser, products, showcaseProducts, categories } = useERP();
  const [currentPage, setCurrentPage] = useState<string>(() =>
    initialMerchantTab ? 'merchant-login' : 'home'
  );
  const [selectedCollection, setSelectedCollection] = useState<string>('ALL');
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [isEnquiryModalOpen, setIsEnquiryModalOpen] = useState(false);
  const [selectedEnquiryProduct, setSelectedEnquiryProduct] = useState<string | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const liveWebsiteProducts = useMemo(
    () => buildLiveWebsiteProducts(products, showcaseProducts),
    [products, showcaseProducts]
  );

  const productCollections = useMemo(
    () => buildProductCollections(liveWebsiteProducts, categories),
    [liveWebsiteProducts, categories]
  );

  // If the currently selected collection disappears (e.g. products hidden), reset to ALL
  useEffect(() => {
    if (
      selectedCollection !== 'ALL' &&
      !productCollections.some(
        (c) => c.name.toLowerCase() === selectedCollection.toLowerCase()
      )
    ) {
      setSelectedCollection('ALL');
    }
  }, [productCollections, selectedCollection]);

  const [enquiryCart, setEnquiryCart] = useState<WebsiteEnquiryCartItem[]>(() => {
    try {
      const raw = sessionStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(enquiryCart));
    } catch {}
  }, [enquiryCart]);

  // Allow merchants to view either their portal or browse the public website
  const [isViewingPortal, setIsViewingPortal] = useState<boolean>(() => Boolean(initialMerchantTab));

  useEffect(() => {
    if (initialMerchantTab) {
      if (currentUser && currentUser.role === 'merchant') {
        setIsViewingPortal(true);
      } else {
        setCurrentPage('merchant-login');
      }
    }
  }, [initialMerchantTab, currentUser]);

  // If merchant explicitly chooses to view their ordering desk, show MerchantPortal
  if (isViewingPortal && currentUser && currentUser.role === 'merchant') {
    const validTabs = ['place-order', 'my-orders', 'reports', 'invoices', 'credit-notes', 'delivery-notes'] as const;
    const resolvedTab = validTabs.find((t) => t === initialMerchantTab);
    return (
      <MerchantPortal
        initialTab={resolvedTab}
        onBackToWebsite={() => {
          setIsViewingPortal(false);
          setCurrentPage('home');
        }}
      />
    );
  }

  const handleOpenEnquiryModal = (productId?: string) => {
    setSelectedEnquiryProduct(productId || null);
    setIsEnquiryModalOpen(true);
  };

  const handleNavigate = (page: string) => {
    if (page === 'products' && currentPage !== 'products') {
      setSelectedCollection('ALL');
    }
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCollection = (collectionName: string) => {
    setSelectedCollection(collectionName || 'ALL');
    setCurrentPage('products');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHeaderSearch = (query: string) => {
    setProductSearchQuery(query);
    setSelectedCollection('ALL');
    setCurrentPage('products');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToEnquiryCart = (
    product: ShowcaseProductItem,
    quantity: number,
    supplyFormat: SupplyFormatOption = 'Fresh'
  ) => {
    const qty = Math.max(1, Number(quantity) || 1);
    const key = `${product.id}__${supplyFormat}`;
    setEnquiryCart((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, product, quantity: it.quantity + qty } : it
        );
      }
      return [...prev, { key, product, quantity: qty, supplyFormat }];
    });
  };

  const handleUpdateCartQty = (key: string, nextQty: number) => {
    if (nextQty <= 0) {
      setEnquiryCart((prev) => prev.filter((it) => it.key !== key));
      return;
    }
    setEnquiryCart((prev) =>
      prev.map((it) => (it.key === key ? { ...it, quantity: nextQty } : it))
    );
  };

  const handleToggleCartItemFormat = (key: string, nextFormat: SupplyFormatOption) => {
    setEnquiryCart((prev) => {
      const target = prev.find((it) => it.key === key);
      if (!target || target.supplyFormat === nextFormat) return prev;
      const newKey = `${target.product.id}__${nextFormat}`;
      const existingSameFormat = prev.find((it) => it.key === newKey);
      if (existingSameFormat) {
        return prev
          .filter((it) => it.key !== key)
          .map((it) =>
            it.key === newKey
              ? { ...it, quantity: it.quantity + target.quantity }
              : it
          );
      }
      return prev.map((it) =>
        it.key === key ? { ...it, key: newKey, supplyFormat: nextFormat } : it
      );
    });
  };

  const handleRemoveCartItem = (key: string) => {
    setEnquiryCart((prev) => prev.filter((it) => it.key !== key));
  };

  const handleClearCart = () => {
    setEnquiryCart([]);
  };

  const totalCartItems = enquiryCart.reduce((sum, it) => sum + it.quantity, 0);

  const renderPage = () => {
    switch (currentPage) {
      case 'merchant-login':
        return (
          <ShowcaseMerchantLoginPage
            onNavigate={handleNavigate}
            onLoginSuccess={(loggedInUser) => {
              if (loggedInUser && loggedInUser.role === 'merchant') {
                setIsViewingPortal(true);
              } else if (loggedInUser) {
                onOpenAdmin();
              }
            }}
          />
        );
      case 'products':
        return (
          <ProductsPage
            onNavigate={handleNavigate}
            onOpenEnquiryModal={handleOpenEnquiryModal}
            cartItems={enquiryCart}
            onAddToCart={handleAddToEnquiryCart}
            onOpenCart={() => setIsCartOpen(true)}
            selectedCollection={selectedCollection}
            onSelectCollection={handleSelectCollection}
            searchQuery={productSearchQuery}
            onSearchQueryChange={setProductSearchQuery}
          />
        );
      case 'about':
        return <AboutPage onNavigate={handleNavigate} />;
      case 'who-we-supply':
        return (
          <WhoWeSupplyPage
            onNavigate={handleNavigate}
            onOpenEnquiryModal={handleOpenEnquiryModal}
          />
        );
      case 'wholesale':
        return (
          <WholesalePage
            onNavigate={handleNavigate}
            onOpenEnquiryModal={handleOpenEnquiryModal}
          />
        );
      case 'contact':
        return <ContactPage onNavigate={handleNavigate} />;
      case 'home':
      default:
        return (
          <HomePage
            onNavigate={handleNavigate}
            onOpenEnquiryModal={handleOpenEnquiryModal}
            onAddToCart={(product, qty, fmt) => {
              handleAddToEnquiryCart(product, qty, fmt);
              setIsCartOpen(true);
            }}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#f5eee5] text-[#3d2117] flex flex-col font-sans selection:bg-[#b86643] selection:text-white">
      {/* Header with Savouré Wordmark, Page Tabs, Product Collections Subtab, Enquiry Cart & Merchant Portal */}
      <ShowcaseHeader
        currentPage={currentPage}
        onNavigate={handleNavigate}
        onOpenMerchantLogin={() => {
          if (currentUser?.role === 'merchant') {
            setIsViewingPortal(true);
          } else {
            handleNavigate('merchant-login');
          }
        }}
        onOpenEnquiryModal={() => handleOpenEnquiryModal()}
        onOpenAdmin={onOpenAdmin}
        isMerchantLoggedIn={currentUser?.role === 'merchant'}
        onOpenMerchantPortal={() => setIsViewingPortal(true)}
        cartItemCount={totalCartItems}
        cartLineCount={enquiryCart.length}
        onOpenCart={() => setIsCartOpen(true)}
        collections={productCollections}
        totalLiveProducts={liveWebsiteProducts.length}
        selectedCollection={selectedCollection}
        onSelectCollection={handleSelectCollection}
        onSearchSubmit={handleHeaderSearch}
      />

      {/* Main Viewport */}
      <main className="flex-1">{renderPage()}</main>

      {/* Footer with Brand Info, Navigation, and discrete Admin Entrypoint */}
      <ShowcaseFooter
        onNavigate={handleNavigate}
        onOpenEnquiryModal={() => handleOpenEnquiryModal()}
        onOpenAdmin={onOpenAdmin}
      />

      {/* Floating WhatsApp Action Widget */}
      <FloatingWhatsAppButton />

      {/* Interactive Zero-Price Enquiry Cart Drawer */}
      <EnquiryCartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={enquiryCart}
        onUpdateQty={handleUpdateCartQty}
        onToggleFormat={handleToggleCartItemFormat}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onBrowseProducts={() => handleNavigate('products')}
      />

      {/* Interactive WhatsApp / CRM Enquiry Modal */}
      <WhatsAppEnquiryModal
        isOpen={isEnquiryModalOpen}
        onClose={() => setIsEnquiryModalOpen(false)}
        selectedSpecialtyId={selectedEnquiryProduct}
      />
    </div>
  );
};
