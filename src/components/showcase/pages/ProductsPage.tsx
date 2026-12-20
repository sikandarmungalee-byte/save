import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Package,
  ShoppingBag,
  Plus,
  Minus,
  Check,
  Snowflake,
  Leaf,
  Scale,
  Info,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  Layers,
  LayoutGrid,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  buildLiveWebsiteProducts,
  buildProductCollections,
  getEffectiveWebsiteProductMoq,
  ShowcaseProductItem,
} from '../showcaseData';
import { WebsiteEnquiryCartItem } from '../EnquiryCartDrawer';
import { useERP } from '../../../context/ERPContext';
import { SupplyFormatOption } from '../../../types/erp';

type WebsiteSortOption =
  | 'collection-default'
  | 'name-asc'
  | 'name-desc'
  | 'collection-asc'
  | 'moq-asc'
  | 'moq-desc';

type WebsiteAttributeFilter =
  | 'ALL'
  | 'FROZEN_READY'
  | 'MOQ_SET'
  | 'DOZEN'
  | 'PACK'
  | 'CARTON';

interface ProductsPageProps {
  onNavigate: (page: string) => void;
  onOpenEnquiryModal: (productId?: string) => void;
  cartItems: WebsiteEnquiryCartItem[];
  onAddToCart: (
    product: ShowcaseProductItem,
    quantity: number,
    supplyFormat: SupplyFormatOption
  ) => void;
  onOpenCart: () => void;
  selectedCollection?: string;
  onSelectCollection?: (collectionName: string) => void;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({
  onNavigate,
  onOpenEnquiryModal,
  cartItems,
  onAddToCart,
  onOpenCart,
  selectedCollection = 'ALL',
  onSelectCollection,
  searchQuery = '',
  onSearchQueryChange,
}) => {
  const { products, showcaseProducts, categories, merchantSettings } = useERP();
  const productList = useMemo(
    () => buildLiveWebsiteProducts(products, showcaseProducts),
    [products, showcaseProducts]
  );

  const allCollections = useMemo(
    () => buildProductCollections(productList, categories),
    [productList, categories]
  );

  // Local fallback state if parent does not control collection/search
  const [localCollection, setLocalCollection] = useState<string>('ALL');
  const [localSearch, setLocalSearch] = useState<string>('');
  const activeCollection = onSelectCollection ? selectedCollection : localCollection;
  const setActiveCollection = (next: string) => {
    if (onSelectCollection) {
      onSelectCollection(next);
    } else {
      setLocalCollection(next);
    }
  };
  const activeSearch = onSearchQueryChange ? searchQuery : localSearch;
  const setActiveSearch = (next: string) => {
    if (onSearchQueryChange) {
      onSearchQueryChange(next);
    } else {
      setLocalSearch(next);
    }
  };

  // Zero-price Sort, Filter & View Mode state
  const [attributeFilter, setAttributeFilter] = useState<WebsiteAttributeFilter>('ALL');
  const [sortBy, setSortBy] = useState<WebsiteSortOption>('collection-default');
  const [viewMode, setViewMode] = useState<'collections' | 'grid'>('collections');

  // Per-product interactive quantity & Fresh vs Frozen Retail Distribution selector state
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [selectedFormat, setSelectedFormat] = useState<Record<string, SupplyFormatOption>>({});
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const orderMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinOrderQty || 0))
    : 0;
  const lineMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinLineQty || 0))
    : 0;

  const totalCartPacks = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const filteredAndSortedProducts = useMemo(() => {
    const term = activeSearch.trim().toLowerCase();

    const filtered = productList.filter((item) => {
      // Collection filter
      if (
        activeCollection !== 'ALL' &&
        (item.category || '').trim().toLowerCase() !== activeCollection.trim().toLowerCase()
      ) {
        return false;
      }

      // Attribute / Pack Format filter (ZERO PRICES)
      if (attributeFilter === 'FROZEN_READY' && item.frozenAvailable === false) {
        return false;
      }
      if (attributeFilter === 'MOQ_SET') {
        const effMoq = getEffectiveWebsiteProductMoq(item, merchantSettings);
        if (effMoq <= 0) return false;
      }
      if (attributeFilter === 'DOZEN') {
        const isDozen =
          item.packagingType === 'dozen' ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('dozen') ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('12');
        if (!isDozen) return false;
      }
      if (attributeFilter === 'PACK') {
        const isPack =
          item.packagingType === 'pack' ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('pack') ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('strip') ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('sheet');
        if (!isPack) return false;
      }
      if (attributeFilter === 'CARTON') {
        const isCarton =
          item.packagingType === 'carton' ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('carton') ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('box') ||
          `${item.packSpec} ${item.detail}`.toLowerCase().includes('crate');
        if (!isCarton) return false;
      }

      // Search filter
      if (term) {
        const haystack = [
          item.name,
          item.sku || '',
          item.category,
          item.detail,
          item.description,
          item.packSpec,
          item.sizeSpec,
          ...(item.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }

      return true;
    });

    const compareProducts = (a: ShowcaseProductItem, b: ShowcaseProductItem) => {
      switch (sortBy) {
        case 'name-asc':
          return a.name.localeCompare(b.name);
        case 'name-desc':
          return b.name.localeCompare(a.name);
        case 'collection-asc': {
          const catCmp = (a.category || '').localeCompare(b.category || '');
          return catCmp !== 0 ? catCmp : a.name.localeCompare(b.name);
        }
        case 'moq-asc': {
          const moqA = getEffectiveWebsiteProductMoq(a, merchantSettings);
          const moqB = getEffectiveWebsiteProductMoq(b, merchantSettings);
          if (moqA === moqB) return a.name.localeCompare(b.name);
          if (moqA === 0) return 1;
          if (moqB === 0) return -1;
          return moqA - moqB;
        }
        case 'moq-desc': {
          const moqA = getEffectiveWebsiteProductMoq(a, merchantSettings);
          const moqB = getEffectiveWebsiteProductMoq(b, merchantSettings);
          if (moqA === moqB) return a.name.localeCompare(b.name);
          return moqB - moqA;
        }
        case 'collection-default':
        default:
          return 0;
      }
    };

    if (sortBy === 'collection-default') {
      return filtered;
    }
    return [...filtered].sort(compareProducts);
  }, [productList, activeCollection, attributeFilter, activeSearch, sortBy, merchantSettings]);

  const groupedVisibleCollections = useMemo(() => {
    const groups = buildProductCollections(filteredAndSortedProducts, categories);
    if (sortBy === 'collection-asc') {
      return [...groups].sort((a, b) => a.name.localeCompare(b.name));
    }
    return groups;
  }, [filteredAndSortedProducts, categories, sortBy]);

  const hasActiveFilters =
    activeCollection !== 'ALL' ||
    attributeFilter !== 'ALL' ||
    activeSearch.trim() !== '' ||
    sortBy !== 'collection-default';

  const handleResetFilters = () => {
    setActiveCollection('ALL');
    setAttributeFilter('ALL');
    setActiveSearch('');
    setSortBy('collection-default');
    setViewMode('collections');
  };

  const getProductQty = (product: ShowcaseProductItem) => {
    if (selectedQty[product.id] !== undefined) return selectedQty[product.id];
    const moq = getEffectiveWebsiteProductMoq(product, merchantSettings);
    return moq > 0 ? moq : 1;
  };

  const getProductFormat = (product: ShowcaseProductItem): SupplyFormatOption =>
    selectedFormat[product.id] || 'Fresh';

  const handleAdd = (product: ShowcaseProductItem) => {
    const qty = Math.max(1, getProductQty(product));
    const fmt = getProductFormat(product);
    onAddToCart(product, qty, fmt);
    setJustAddedId(product.id);
    setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1600);
  };

  const toneBackdrops: Record<string, string> = {
    roti: 'from-[#fcf6f0] via-[#faebd9] to-[#ebd0ba]',
    wrap: 'from-[#fcf8f0] via-[#faeed4] to-[#ebd7b4]',
    samosa: 'from-[#fcf5ef] via-[#fae6d3] to-[#eacdb4]',
    springroll: 'from-[#fcf6f0] via-[#fae8d8] to-[#ebceb9]',
  };

  const renderProductCard = (product: ShowcaseProductItem, idx: number) => {
    const effectiveMoq = getEffectiveWebsiteProductMoq(product, merchantSettings);
    const qty = getProductQty(product);
    const fmt = getProductFormat(product);
    const isBelowMoq = effectiveMoq > 0 && qty < effectiveMoq;
    const inCartCount = cartItems
      .filter((c) => c.product.id === product.id)
      .reduce((s, c) => s + c.quantity, 0);
    const isJustAdded = justAddedId === product.id;

    return (
      <article
        key={product.id}
        className="bg-white rounded-3xl border border-[#bd896e]/30 overflow-hidden flex flex-col group shadow-sm hover:shadow-md transition-all"
      >
        {/* Product Art Canvas */}
        <div
          className={`h-72 sm:h-80 bg-gradient-to-b ${
            toneBackdrops[product.tone] || 'from-[#fcf6f0] via-[#faebd9] to-[#ebd0ba]'
          } relative flex flex-col items-center justify-center overflow-hidden border-b border-[#bd896e]/30 transition-all duration-500`}
        >
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-[130%] h-[130%] rounded-full border border-[#bd896e]/25 transform -rotate-15" />
            <div className="w-72 h-72 rounded-full bg-white/40 blur-xl pointer-events-none" />
          </div>

          {/* Top-left Collection & MOQ stack (Zero Prices) */}
          <div className="absolute top-4 left-5 z-10 flex flex-col items-start gap-1.5 max-w-[70%]">
            <button
              type="button"
              onClick={() => setActiveCollection(product.category)}
              className="px-3 py-1 rounded-full bg-[#3d2117]/90 hover:bg-[#b86643] text-[#fff8f0] text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer truncate max-w-full"
            >
              {product.category}
            </button>
            {effectiveMoq > 0 && (
              <div className="px-3 py-1 rounded-full bg-white/90 border border-[#bd896e]/40 text-[10px] font-bold uppercase tracking-wider text-[#3d2117] tabular-nums shadow-2xs">
                Wholesale MOQ: {effectiveMoq} packs
              </div>
            )}
          </div>

          {/* Top-right 100% Halal Stamp */}
          <div className="absolute top-4 right-5 w-14 h-14 rounded-full border border-[#ae7057] text-[#9d5a40] text-[10px] flex flex-col items-center justify-center font-serif rotate-12 bg-[#f5eee5]/75 backdrop-blur-xs z-10">
            <span className="font-bold leading-none">100%</span>
            <span className="text-[7px] uppercase tracking-wider mt-0.5">Halal</span>
          </div>

          <div className="relative z-1 w-52 h-52 sm:w-64 sm:h-64 flex items-center justify-center group-hover:scale-105 transition-transform duration-500">
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-full object-contain drop-shadow-xl"
            />
          </div>

          <div className="relative z-1 w-44 sm:w-52 h-4 rounded-full bg-[#522919]/20 blur-md -mt-4 pointer-events-none" />

          <div className="absolute bottom-4 left-6 font-mono text-xs uppercase tracking-widest text-[#75412e] z-10">
            {String(idx + 1).padStart(2, '0')} · {product.mark}
          </div>

          {inCartCount > 0 && (
            <div className="absolute bottom-4 right-5 z-10 px-2.5 py-1 rounded-full bg-[#3d2117] text-[#fff8f0] text-[10px] font-bold tabular-nums">
              {inCartCount} in cart
            </div>
          )}
        </div>

        {/* Product Tile Info & Interactive Enquiry Cart Controls (ZERO PRICES) */}
        <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <span className="text-xs uppercase tracking-widest text-[#a95d3f] font-semibold block">
              {product.detail}
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#3d2117] group-hover:text-[#a95d3f] transition-colors">
              {product.name}
            </h2>
            <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed">
              {product.description}
            </p>

            {/* Highlights */}
            <div className="pt-1 space-y-1">
              {product.highlights.map((h, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-[#75412e]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#b86643]" />
                  <span>{h}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Supply Format + Quantity + Add to Enquiry Cart */}
          <div className="pt-4 border-t border-[#bd896e]/25 space-y-4">
            {/* Format Toggle */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase font-bold tracking-[0.16em] text-[#8d5037] block">
                Supply Format
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['Fresh', 'Frozen (Retail Distribution)'] as SupplyFormatOption[]).map(
                  (option) => {
                    const active = fmt === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() =>
                          setSelectedFormat((prev) => ({
                            ...prev,
                            [product.id]: option,
                          }))
                        }
                        className={`px-3 py-2 rounded-xl text-[11px] font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? option === 'Frozen (Retail Distribution)'
                              ? 'bg-sky-700 text-white border-sky-700'
                              : 'bg-[#3d2117] text-white border-[#3d2117]'
                            : 'bg-[#faf6f1] text-[#66483b] border-[#bd896e]/30 hover:border-[#b86643]'
                        }`}
                      >
                        {option === 'Frozen (Retail Distribution)' ? (
                          <Snowflake className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Leaf className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {option === 'Frozen (Retail Distribution)'
                            ? 'Frozen (Retail Dist.)'
                            : 'Fresh Chilled'}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Quantity Stepper + Add to Enquiry Cart Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center justify-between sm:justify-start gap-2 rounded-full bg-[#f5eee5] border border-[#bd896e]/40 p-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedQty((prev) => ({
                      ...prev,
                      [product.id]: Math.max(1, qty - 1),
                    }))
                  }
                  aria-label="Decrease packs"
                  className="w-8 h-8 rounded-full bg-white text-[#3d2117] hover:bg-[#ead8c6] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-1 px-1">
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) =>
                      setSelectedQty((prev) => ({
                        ...prev,
                        [product.id]: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-12 text-center bg-transparent text-xs font-bold text-[#3d2117] tabular-nums focus:outline-none"
                  />
                  <span className="text-[10px] font-semibold text-[#75412e] pr-1">packs</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedQty((prev) => ({
                      ...prev,
                      [product.id]: qty + 1,
                    }))
                  }
                  aria-label="Increase packs"
                  className="w-8 h-8 rounded-full bg-white text-[#3d2117] hover:bg-[#ead8c6] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleAdd(product)}
                className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-[10px] font-bold uppercase tracking-[0.15em] transition-all cursor-pointer shadow-xs whitespace-nowrap ${
                  isJustAdded
                    ? 'bg-emerald-700 text-white'
                    : 'bg-[#b86643] hover:bg-[#a55635] text-[#fff8f0]'
                }`}
              >
                {isJustAdded ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Added to Enquiry Cart</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Add to Enquiry Cart</span>
                  </>
                )}
              </button>
            </div>

            {/* Inline MOQ notice per item */}
            {isBelowMoq && (
              <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Below Wholesale MOQ ({effectiveMoq} packs) — standard retail pricing applies.
                </span>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="bg-[#f5eee5] text-[#3d2117] px-6 sm:px-12 lg:px-20 py-16 lg:py-24 min-h-[700px]">
      <div className="max-w-7xl mx-auto space-y-12">
        {/* Page Heading + Live Enquiry Cart Summary */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="max-w-2xl space-y-4">
            <div className="flex items-center gap-3 text-[10px] uppercase font-bold tracking-[0.28em] text-[#8d5037]">
              <span className="w-6 h-px bg-[#bd7657] inline-block" />
              <span>
                {activeCollection === 'ALL'
                  ? 'The Savouré collections'
                  : `Collection · ${activeCollection}`}
              </span>
            </div>

            <h1 className="font-serif text-4xl sm:text-6xl font-normal text-[#3d2117] leading-tight">
              {activeCollection === 'ALL' ? (
                <>
                  Good things,<br />
                  made <em className="italic text-[#a95d3f]">simply.</em>
                </>
              ) : (
                <>
                  {activeCollection}{' '}
                  <em className="italic text-[#a95d3f]">collection.</em>
                </>
              )}
            </h1>

            <p className="text-sm sm:text-base text-[#66483b] leading-relaxed">
              Browse by product collection, filter or sort our range, and add your chosen pack
              quantities to your <strong className="text-[#3d2117]">Enquiry Cart</strong>. Available
              Fresh Chilled daily or{' '}
              <strong className="text-[#3d2117]">Frozen for Retail Distribution</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeCollection !== 'ALL' && (
              <button
                type="button"
                onClick={() => setActiveCollection('ALL')}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full bg-white hover:bg-[#ead8c6] border border-[#bd896e]/40 text-[#3d2117] text-[10px] font-bold uppercase tracking-[0.16em] transition-all cursor-pointer"
              >
                <span>All Collections</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] transition-all cursor-pointer shadow-sm"
            >
              <ShoppingBag className="w-4 h-4 text-[#d89368]" />
              <span>View Enquiry Cart ({totalCartPacks} packs)</span>
            </button>
          </div>
        </div>

        {/* Live ERP MOQ & Retail Pricing Policy + Frozen Retail Distribution Banner (ZERO PRICES) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-6 rounded-3xl bg-[#ead8c6] border border-[#bd896e]/50 space-y-2.5">
            <div className="flex items-center gap-2 text-[10px] uppercase font-bold tracking-[0.2em] text-[#8d5037]">
              <Scale className="w-3.5 h-3.5" />
              <span>Live Wholesale MOQ & Retail Pricing Policy</span>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-[#3d2117] leading-relaxed">
              Customers who wish to purchase smaller quantities than our set MOQ will be applicable
              to standard retail pricing.
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#66483b] pt-1">
              {merchantSettings?.enforceMoq && orderMoq > 0 && (
                <span className="px-3 py-1 rounded-full bg-white/80 border border-[#bd896e]/35 font-semibold text-[#3d2117] tabular-nums">
                  Wholesale Order MOQ: {orderMoq} total packs
                </span>
              )}
              {merchantSettings?.enforceMoq && lineMoq > 0 && (
                <span className="px-3 py-1 rounded-full bg-white/80 border border-[#bd896e]/35 font-semibold text-[#3d2117] tabular-nums">
                  Minimum Per Product: {lineMoq} packs
                </span>
              )}
              {(!merchantSettings?.enforceMoq || (orderMoq === 0 && lineMoq === 0)) && (
                <span className="px-3 py-1 rounded-full bg-white/80 border border-[#bd896e]/35 font-medium text-[#3d2117]">
                  Product MOQs linked directly to our live bakery catalogue
                </span>
              )}
              <button
                type="button"
                onClick={() => onNavigate('who-we-supply')}
                className="underline font-semibold text-[#a95d3f] hover:text-[#3d2117] cursor-pointer"
              >
                See Who We Supply
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 p-6 rounded-3xl bg-[#3d2117] text-[#fff8f0] border border-[#2b150a] space-y-2.5">
            <div className="flex items-center gap-2 text-[10px] uppercase font-bold tracking-[0.2em] text-[#d89368]">
              <Snowflake className="w-3.5 h-3.5" />
              <span>Frozen Options for Retail Distribution</span>
            </div>
            <p className="text-xs sm:text-sm text-[#dfc4ae] leading-relaxed">
              We also supply{' '}
              <strong className="text-white">Frozen Options for Retail Distribution</strong> (-18°C
              blast-frozen retail-ready packs). Toggle any product below between{' '}
              <strong className="text-white">Fresh Chilled</strong> and{' '}
              <strong className="text-white">Frozen (Retail Distribution)</strong> before adding to
              your enquiry cart.
            </p>
          </div>
        </div>

        {/* PRODUCT COLLECTIONS SUBTAB + ZERO-PRICE SORT & FILTER CONTROLS */}
        {productList.length > 0 && (
          <section className="rounded-3xl bg-white border border-[#bd896e]/30 p-5 sm:p-6 shadow-xs space-y-5">
            {/* Collection Subtab Strip */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#8d5037] inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Product Collections ({allCollections.length})</span>
                </span>

                {/* Grouped by Collection vs Grid Toggle */}
                <div className="inline-flex items-center rounded-full bg-[#f5eee5] border border-[#bd896e]/30 p-0.5 text-[10px] font-bold uppercase tracking-wider">
                  <button
                    type="button"
                    onClick={() => setViewMode('collections')}
                    className={`px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      viewMode === 'collections'
                        ? 'bg-[#3d2117] text-[#fff8f0]'
                        : 'text-[#66483b] hover:text-[#3d2117]'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span className="hidden sm:inline">By Collection</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-[#3d2117] text-[#fff8f0]'
                        : 'text-[#66483b] hover:text-[#3d2117]'
                    }`}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span className="hidden sm:inline">All Grid</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCollection('ALL')}
                  className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    activeCollection === 'ALL'
                      ? 'bg-[#3d2117] text-[#fff8f0] shadow-xs'
                      : 'bg-[#f5eee5] hover:bg-[#ead8c6] text-[#66483b] border border-[#bd896e]/30'
                  }`}
                >
                  <span>All Collections</span>
                  <span
                    className={`text-[10px] font-mono tabular-nums ${
                      activeCollection === 'ALL' ? 'text-[#dfc4ae]' : 'text-[#8d5037]'
                    }`}
                  >
                    {productList.length}
                  </span>
                </button>

                {allCollections.map((col) => {
                  const isActive =
                    activeCollection.toLowerCase() === col.name.toLowerCase();
                  return (
                    <button
                      key={col.slug}
                      type="button"
                      onClick={() => setActiveCollection(col.name)}
                      className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-[#b86643] text-white shadow-xs'
                          : 'bg-[#f5eee5] hover:bg-[#ead8c6] text-[#66483b] border border-[#bd896e]/30'
                      }`}
                    >
                      <span>{col.name}</span>
                      <span
                        className={`text-[10px] font-mono tabular-nums ${
                          isActive ? 'text-[#fff0e6]' : 'text-[#8d5037]'
                        }`}
                      >
                        {col.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search, Filter & Sort Controls Row (STRICTLY ZERO PRICES) */}
            <div className="pt-4 border-t border-[#bd896e]/20 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              {/* Search Box */}
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-[#8d5037] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={activeSearch}
                  onChange={(e) => setActiveSearch(e.target.value)}
                  placeholder="Search by product name, collection, or pack size..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-full bg-[#faf6f1] border border-[#bd896e]/35 text-xs text-[#3d2117] placeholder:text-[#9c7b6b] focus:outline-none focus:border-[#b86643]"
                />
                {activeSearch && (
                  <button
                    type="button"
                    onClick={() => setActiveSearch('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8d5037] hover:text-[#3d2117] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Filter Selector */}
              <div className="md:col-span-4 relative">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#8d5037] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Filter products"
                  value={attributeFilter}
                  onChange={(e) => setAttributeFilter(e.target.value as WebsiteAttributeFilter)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-full bg-[#faf6f1] border border-[#bd896e]/35 text-xs font-medium text-[#3d2117] focus:outline-none focus:border-[#b86643] cursor-pointer"
                >
                  <option value="ALL">Filter: All Pack & Supply Formats</option>
                  <option value="FROZEN_READY">Filter: Frozen Retail Distribution Ready</option>
                  <option value="MOQ_SET">Filter: Wholesale MOQ Specified</option>
                  <option value="DOZEN">Filter: Dozens (12s)</option>
                  <option value="PACK">Filter: Commercial Packs & Sheets</option>
                  <option value="CARTON">Filter: Wholesale Cartons & Crates</option>
                </select>
              </div>

              {/* Sort Selector (Zero-Price Sorts Only) */}
              <div className="md:col-span-3 relative">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#8d5037] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Sort products"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as WebsiteSortOption)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-full bg-[#faf6f1] border border-[#bd896e]/35 text-xs font-medium text-[#3d2117] focus:outline-none focus:border-[#b86643] cursor-pointer"
                >
                  <option value="collection-default">Sort: Collection Order</option>
                  <option value="name-asc">Sort: Name (A → Z)</option>
                  <option value="name-desc">Sort: Name (Z → A)</option>
                  <option value="collection-asc">Sort: Collection (A → Z)</option>
                  <option value="moq-asc">Sort: MOQ (Low → High)</option>
                  <option value="moq-desc">Sort: MOQ (High → Low)</option>
                </select>
              </div>
            </div>

            {/* Active Result Summary + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#75412e] pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Showing{' '}
                  <strong className="text-[#3d2117] tabular-nums">
                    {filteredAndSortedProducts.length}
                  </strong>{' '}
                  of{' '}
                  <strong className="text-[#3d2117] tabular-nums">{productList.length}</strong>{' '}
                  product{productList.length === 1 ? '' : 's'}
                </span>
                {activeCollection !== 'ALL' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ead8c6] text-[#3d2117] text-[11px] font-semibold">
                    Collection: {activeCollection}
                  </span>
                )}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b86643] hover:text-[#3d2117] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* Products Display: Empty Catalogue, Empty Filter State, Grouped by Collection, or Flat Sorted Grid */}
        {productList.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#bd896e]/30 p-10 sm:p-16 text-center max-w-3xl mx-auto space-y-5 shadow-xs">
            <div className="w-16 h-16 rounded-full bg-[#ead8c6] text-[#8d5037] border border-[#bd896e]/40 flex items-center justify-center mx-auto">
              <Package className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <span className="text-[10px] uppercase font-bold tracking-[0.22em] text-[#8d5037] block">
                0 products live
              </span>
              <h2 className="font-serif text-2xl sm:text-4xl font-normal text-[#3d2117]">
                No products published yet.
              </h2>
              <p className="text-sm text-[#66483b] max-w-lg mx-auto leading-relaxed">
                This showcase stays synchronized with your live Savouré ERP Bakery Catalogue. When
                products are added and unhidden in Admin ERP, they will appear here organized by
                their Product Collections so visitors can filter, sort, and add them to their
                Enquiry Cart.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => onOpenEnquiryModal()}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-[#b86643] hover:bg-[#a55635] text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] transition-all cursor-pointer shadow-sm"
              >
                <span>Send general enquiry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('who-we-supply')}
                className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#75412e] hover:text-[#3d2117] border-b border-[#c79176] py-1 transition-colors cursor-pointer"
              >
                <span>Who do we supply</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : filteredAndSortedProducts.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#bd896e]/30 p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-4 shadow-xs">
            <div className="w-14 h-14 rounded-full bg-[#ead8c6] text-[#8d5037] flex items-center justify-center mx-auto">
              <Search className="w-6 h-6" />
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#3d2117]">
              No matching products found.
            </h2>
            <p className="text-sm text-[#66483b]">
              Try adjusting your collection, pack format filter, or search term to view more of our
              artisanal bakery range.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Show All Products</span>
            </button>
          </div>
        ) : viewMode === 'collections' && activeCollection === 'ALL' ? (
          <div className="space-y-16">
            {groupedVisibleCollections.map((group, groupIndex) => (
              <section key={group.slug} className="space-y-7">
                {/* Collection Editorial Section Header */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#bd896e]/35">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 text-[10px] uppercase font-bold tracking-[0.24em] text-[#8d5037]">
                      <span className="font-mono">
                        Collection {String(groupIndex + 1).padStart(2, '0')}
                      </span>
                      <span className="w-5 h-px bg-[#bd7657]" />
                      <span>
                        {group.count} {group.count === 1 ? 'product' : 'products'}
                      </span>
                    </div>
                    <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#3d2117]">
                      {group.name}
                    </h2>
                  </div>

                  {groupedVisibleCollections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveCollection(group.name)}
                      className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#a95d3f] hover:text-[#3d2117] cursor-pointer self-start sm:self-auto"
                    >
                      <span>View only {group.name}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Products Grid inside this Collection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
                  {group.items.map((product, idx) => renderProductCard(product, idx))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
            {filteredAndSortedProducts.map((product, idx) => renderProductCard(product, idx))}
          </div>
        )}

        {/* Sticky / Bottom Cart Strip when items are in cart */}
        {cartItems.length > 0 && (
          <div className="sticky bottom-5 z-30 rounded-2xl bg-[#3d2117] text-[#fff8f0] border border-[#d89368]/40 px-5 py-4 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-center sm:text-left">
              <div className="text-xs font-bold">
                {cartItems.length} product{cartItems.length !== 1 ? 's' : ''} · {totalCartPacks}{' '}
                packs in your Enquiry Cart
              </div>
              <div className="text-[11px] text-[#dfc4ae]">
                Checkout submits a product enquiry only — not a confirmed order (no prices shown).
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenCart}
              className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#b86643] hover:bg-[#a55635] text-white text-[10px] font-bold uppercase tracking-[0.16em] cursor-pointer"
            >
              <span>Review & Submit Enquiry</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Custom bulk orders callout */}
        <div className="p-8 rounded-3xl bg-[#ead8c6] border border-[#bd896e]/40 flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
          <div className="space-y-1 max-w-xl">
            <h3 className="font-serif text-xl sm:text-2xl font-normal text-[#3d2117]">
              Need custom pallet quantities or proprietary retail packaging?
            </h3>
            <p className="text-xs sm:text-sm text-[#66483b]">
              We supply Restaurants, Retailers, Home Businesses, Businesses, and Individuals — with
              both fresh daily lines and Frozen Options for Retail Distribution.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('who-we-supply')}
            className="shrink-0 px-6 py-3.5 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-white text-[10px] font-bold uppercase tracking-[0.16em] transition-all cursor-pointer whitespace-nowrap"
          >
            <span>See Who We Supply</span>
          </button>
        </div>
      </div>
    </div>
  );
};
