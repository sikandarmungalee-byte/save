import React, { useMemo } from 'react';
import {
  ArrowRight,
  Truck,
  Package,
  ShieldCheck,
  Snowflake,
  Scale,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { buildLiveWebsiteProducts, getEffectiveWebsiteProductMoq } from '../showcaseData';

interface WholesalePageProps {
  onNavigate: (page: string) => void;
  onOpenEnquiryModal: (productId?: string) => void;
}

export const WholesalePage: React.FC<WholesalePageProps> = ({
  onNavigate,
  onOpenEnquiryModal,
}) => {
  const { products, showcaseProducts, merchantSettings } = useERP();

  const liveProducts = useMemo(
    () => buildLiveWebsiteProducts(products, showcaseProducts),
    [products, showcaseProducts]
  );

  const orderMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinOrderQty || 0))
    : 0;
  const lineMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinLineQty || 0))
    : 0;

  const productsWithEffectiveMoq = useMemo(
    () =>
      liveProducts
        .map((p) => ({
          product: p,
          moq: getEffectiveWebsiteProductMoq(p, merchantSettings),
        }))
        .filter((entry) => entry.moq > 0),
    [liveProducts, merchantSettings]
  );

  return (
    <div className="bg-[#ead8c6] text-[#3d2117] px-6 sm:px-12 lg:px-20 py-20 lg:py-28 min-h-[700px]">
      <div className="max-w-6xl mx-auto space-y-16">
        {/* Intro */}
        <div className="max-w-2xl space-y-4">
          <div className="flex items-center gap-3 text-[10px] uppercase font-bold tracking-[0.28em] text-[#8d5037]">
            <span className="w-6 h-px bg-[#bd7657] inline-block" />
            <span>For retailers & partners</span>
          </div>

          <h1 className="font-serif text-4xl sm:text-6xl font-normal text-[#3d2117] leading-tight">
            Bring a taste<br />
            of <em className="italic text-[#a95d3f]">tradition</em> to your shelves.
          </h1>

          <p className="text-sm sm:text-base text-[#66483b] leading-relaxed">
            We partner with Restaurants, Retailers, Home Businesses, Businesses, and commercial
            foodservice distributors nationwide — supplying fresh chilled daily batches as well as{' '}
            <strong className="text-[#3d2117]">Frozen Options for Retail Distribution</strong>.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-[#b86643] hover:bg-[#a55635] text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] transition-all hover:-translate-y-0.5 cursor-pointer shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Build Product Enquiry Cart</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('who-we-supply')}
              className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#75412e] hover:text-[#3d2117] border-b border-[#c79176] py-1 transition-colors cursor-pointer"
            >
              <span>Who Do We Supply</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live ERP-Linked MOQ Panel (Strictly Quantities Only — ZERO Prices) */}
        <section className="rounded-3xl bg-white border border-[#bd896e]/40 p-8 sm:p-10 space-y-6 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-[10px] uppercase font-bold tracking-[0.22em] text-[#8d5037]">
                <Scale className="w-3.5 h-3.5" />
                <span>Live Wholesale Minimum Order Quantities (MOQ)</span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#3d2117]">
                Transparent Wholesale MOQ Guidelines
              </h2>
              <p className="text-xs sm:text-sm text-[#3d2117] font-semibold leading-relaxed">
                Customers who wish to purchase smaller quantities than our set MOQ will be
                applicable to standard retail pricing.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 shrink-0">
              <div className="p-4 rounded-2xl bg-[#faf6f1] border border-[#bd896e]/30 min-w-[140px]">
                <div className="text-[10px] uppercase tracking-wider font-bold text-[#8d5037]">
                  Order MOQ
                </div>
                <div className="font-serif text-2xl font-normal text-[#3d2117] mt-1 tabular-nums">
                  {merchantSettings?.enforceMoq && orderMoq > 0 ? `${orderMoq} packs` : 'Flexible'}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#faf6f1] border border-[#bd896e]/30 min-w-[140px]">
                <div className="text-[10px] uppercase tracking-wider font-bold text-[#8d5037]">
                  Per-Product MOQ
                </div>
                <div className="font-serif text-2xl font-normal text-[#3d2117] mt-1 tabular-nums">
                  {merchantSettings?.enforceMoq && lineMoq > 0 ? `${lineMoq} packs` : 'Per SKU'}
                </div>
              </div>
            </div>
          </div>

          {productsWithEffectiveMoq.length > 0 && (
            <div className="pt-4 border-t border-[#bd896e]/20 space-y-3">
              <div className="text-[10px] uppercase font-bold tracking-[0.18em] text-[#8d5037]">
                Live Per-Product Wholesale MOQs (No Prices Displayed)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {productsWithEffectiveMoq.map(({ product, moq }) => (
                  <div
                    key={product.id}
                    className="px-4 py-3 rounded-2xl bg-[#faf6f1] border border-[#bd896e]/25 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#3d2117] truncate">{product.name}</div>
                      <div className="text-[11px] text-[#75412e] truncate">{product.detail}</div>
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-full bg-white border border-[#bd896e]/35 font-bold text-[#3d2117] tabular-nums">
                      MOQ {moq}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4 Wholesale Pillars including Frozen Options for Retail Distribution */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="p-8 rounded-3xl bg-[#3d2117] text-[#fff8f0] border border-[#2b150a] space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-2xl bg-white/10 text-[#d89368] flex items-center justify-center">
              <Snowflake className="w-5 h-5" />
            </div>
            <h3 className="font-serif text-xl font-normal text-white">
              Frozen Options for Retail Distribution
            </h3>
            <p className="text-xs sm:text-sm text-[#dfc4ae] leading-relaxed">
              Blast-frozen immediately after production and packed for retail freezer aisles and
              regional distribution centres. Approved trade accounts can select Frozen Retail
              Distribution directly inside our Merchant Portal.
            </p>
          </div>

          <div className="p-8 rounded-3xl bg-white border border-[#bd896e]/30 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-2xl bg-[#f5eee5] text-[#b86643] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <h3 className="font-serif text-xl font-normal text-[#3d2117]">
              Prompt Nationwide Cold-Chain Delivery
            </h3>
            <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed">
              We run scheduled temperature-controlled delivery routes nationwide across South
              Africa. From Gauteng to the Western Cape, KwaZulu-Natal, and all provinces, your
              pastry reaches your kitchen or depot bakery-fresh.
            </p>
          </div>

          <div className="p-8 rounded-3xl bg-white border border-[#bd896e]/30 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-2xl bg-[#f5eee5] text-[#b86643] flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <h3 className="font-serif text-xl font-normal text-[#3d2117]">
              Custom Dozens & Retail Cartons
            </h3>
            <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed">
              Order in catering dozens or sealed barcoded retail packs ready for grocery and deli
              shelves. Flexible quantities — with smaller-than-MOQ orders accommodated at standard
              retail pricing.
            </p>
          </div>

          <div className="p-8 rounded-3xl bg-white border border-[#bd896e]/30 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-2xl bg-[#f5eee5] text-[#b86643] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-serif text-xl font-normal text-[#3d2117]">
              100% SANHA Halal Certified Kitchen
            </h3>
            <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed">
              Operating under strict non-meat, vegetarian pastry sanitation guidelines. Pure
              vegetable shortenings, zero animal enzymes, and full SANHA compliance documentation.
            </p>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="rounded-3xl bg-[#f5eee5] border border-[#bd896e]/40 p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[#ead8c6] text-[#b86643] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl text-[#3d2117]">
                Ready to discuss wholesale or retail distribution?
              </h3>
              <p className="text-xs sm:text-sm text-[#66483b] mt-1">
                Submit a zero-obligation product enquiry through our cart or speak directly with
                our trade desk.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenEnquiryModal()}
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-white text-[10px] font-bold uppercase tracking-[0.16em] cursor-pointer"
          >
            <span>Start Trade Enquiry</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
