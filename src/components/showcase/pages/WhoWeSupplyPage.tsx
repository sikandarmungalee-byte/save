import React, { useMemo } from 'react';
import {
  ArrowRight,
  UtensilsCrossed,
  Store,
  Home,
  Briefcase,
  Users,
  Snowflake,
  Scale,
  ShoppingBag,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { buildLiveWebsiteProducts } from '../showcaseData';

interface WhoWeSupplyPageProps {
  onNavigate: (page: string) => void;
  onOpenEnquiryModal: (productId?: string) => void;
}

export const WhoWeSupplyPage: React.FC<WhoWeSupplyPageProps> = ({
  onNavigate,
  onOpenEnquiryModal,
}) => {
  const { products, showcaseProducts, merchantSettings } = useERP();

  const liveProducts = useMemo(
    () => buildLiveWebsiteProducts(products, showcaseProducts),
    [products, showcaseProducts]
  );

  const productsWithMoq = useMemo(
    () => liveProducts.filter((p) => (p.moq || 0) > 0),
    [liveProducts]
  );

  const orderMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinOrderQty || 0))
    : 0;
  const lineMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinLineQty || 0))
    : 0;

  const segments = [
    {
      id: 'restaurants',
      number: '01',
      title: 'Restaurants',
      subtitle: 'Kitchens, Cafés & Fine Dining',
      icon: UtensilsCrossed,
      description:
        'Consistent sizing, zero-tear pastry sheets, and reliable morning cold-chain dispatches built for high-volume restaurant prep lines, takeaways, and banquet kitchens.',
      highlights: [
        'Catering dozens & commercial foodservice cartons',
        'Standing weekly delivery slots nationwide',
        'Fresh chilled or frozen backup stock',
      ],
    },
    {
      id: 'retailers',
      number: '02',
      title: 'Retailers',
      subtitle: 'Supermarkets, Delis & Specialty Grocers',
      icon: Store,
      description:
        'Shelf-ready and freezer-ready retail packaging designed for high turnover across independent grocers, farm stalls, regional retail chains, and national distributors.',
      highlights: [
        'Frozen Options for Retail Distribution (-18°C)',
        'Sealed retail packs with crisp shelf presentation',
        'Consistent batch quality & SANHA Halal certification',
      ],
    },
    {
      id: 'home-businesses',
      number: '03',
      title: 'Home Businesses',
      subtitle: 'Home Caterers, Food Makers & Pop-Ups',
      icon: Home,
      description:
        'Supporting entrepreneurial kitchens, weekend food stalls, samoosa makers, and home-based caterers with authentic artisanal pastry that elevates every order.',
      highlights: [
        'Flexible pack quantities for growing food makers',
        'Wholesale MOQ access as your volume scales',
        'Smaller quantities available at standard retail pricing',
      ],
    },
    {
      id: 'businesses',
      number: '04',
      title: 'Businesses',
      subtitle: 'Corporate Canteens, Venues & Institutions',
      icon: Briefcase,
      description:
        'Dependable commercial supply for corporate kitchens, hospitality groups, conference centres, event planners, and workplace catering teams across South Africa.',
      highlights: [
        'Scheduled multi-branch and venue deliveries',
        'Dedicated trade enquiry & account desk',
        'Consistent 100% Halal certified preparation',
      ],
    },
    {
      id: 'individuals',
      number: '05',
      title: 'Individuals',
      subtitle: 'Families, Households & Gatherings',
      icon: Users,
      description:
        'Bringing the warmth of handmade tradition straight to family tables, Eid and festive gatherings, and Sunday lunches — without needing commercial bulk volume.',
      highlights: [
        'Purchase below our wholesale MOQ at standard retail pricing',
        'Easy-to-store chilled or freezer-friendly packs',
        'Quick product enquiry cart with zero obligation',
      ],
    },
  ];

  return (
    <div className="bg-[#f5eee5] text-[#3d2117] px-6 sm:px-12 lg:px-20 py-20 lg:py-28 min-h-[700px]">
      <div className="max-w-7xl mx-auto space-y-20">
        {/* Page Header */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-3 text-[10px] uppercase font-bold tracking-[0.28em] text-[#8d5037]">
              <span className="w-6 h-px bg-[#bd7657] inline-block" />
              <span>About us · Who do we supply</span>
            </div>

            <h1 className="font-serif text-4xl sm:text-6xl font-normal text-[#3d2117] leading-tight">
              Who Do We<br />
              <em className="italic text-[#a95d3f]">Supply.</em>
            </h1>
          </div>

          <div className="lg:col-span-5 text-sm sm:text-base text-[#66483b] leading-relaxed">
            From national retail distribution networks and bustling restaurant kitchens to home
            businesses, corporate venues, and individual family tables — Savouré crafts traditional
            pastries tailored to every scale of demand.
          </div>
        </div>

        {/* 5 Customer Segments Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {segments.map((seg) => {
            const Icon = seg.icon;
            return (
              <article
                key={seg.id}
                className="bg-white rounded-3xl p-8 border border-[#bd896e]/30 flex flex-col justify-between space-y-6 shadow-2xs hover:shadow-md transition-all"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-2xl bg-[#f5eee5] border border-[#bd896e]/30 text-[#b86643] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-[#a95d3f]">{seg.number}</span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase tracking-[0.18em] font-bold text-[#8d5037] block">
                      {seg.subtitle}
                    </span>
                    <h2 className="font-serif text-2xl font-normal text-[#3d2117] mt-1">
                      {seg.title}
                    </h2>
                  </div>

                  <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed">
                    {seg.description}
                  </p>
                </div>

                <ul className="space-y-2 pt-4 border-t border-[#bd896e]/20">
                  {seg.highlights.map((h, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-[#75412e]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#b86643] mt-1.5 shrink-0" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}

          {/* CTA Card completing the 6-slot 3x2 editorial grid */}
          <div className="bg-[#3d2117] text-[#fff8f0] rounded-3xl p-8 border border-[#2b150a] flex flex-col justify-between space-y-6 shadow-sm">
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-white/10 text-[#d89368] flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#d89368] block">
                  Start an enquiry
                </span>
                <h2 className="font-serif text-2xl font-normal text-white mt-1">
                  Build your product enquiry cart.
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#dfc4ae] leading-relaxed">
                Select products and quantities from our live range to submit a no-obligation
                product enquiry directly to our bakery desk.
              </p>
            </div>

            <div className="flex flex-col gap-3 pt-4 border-t border-white/15">
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#b86643] hover:bg-[#a55635] text-white text-[10px] font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
              >
                <span>Browse Products & Enquire</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenEnquiryModal()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-[#fff8f0] text-[10px] font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
              >
                <span>Speak to Wholesale Desk</span>
              </button>
            </div>
          </div>
        </div>

        {/* Frozen Options for Retail Distribution Showcase */}
        <section className="rounded-3xl bg-[#3d2117] text-[#fff8f0] p-8 sm:p-12 lg:p-14 border border-[#2b150a] grid grid-cols-1 lg:grid-cols-12 gap-10 items-center shadow-md">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 text-[10px] uppercase font-bold tracking-[0.24em] text-[#d89368]">
              <Snowflake className="w-3.5 h-3.5" />
              <span>Retail & National Cold-Chain Program</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl font-normal text-white leading-tight">
              Frozen Options for{' '}
              <em className="italic text-[#d89368]">Retail Distribution.</em>
            </h2>
            <p className="text-sm text-[#dfc4ae] leading-relaxed">
              In addition to our fresh daily chilled bakery lines, Savouré offers dedicated{' '}
              <strong className="text-white">Frozen Options for Retail Distribution</strong>.
              Blast-frozen immediately after hand-stretching and sealed in retail-ready packs for
              supermarket freezers, regional distributors, and extended-shelf-life national supply.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-xs font-bold text-[#d89368] uppercase tracking-wider">
                  -18°C Blast Frozen
                </div>
                <p className="text-xs text-[#dfc4ae] mt-1">
                  Locks in delicate flake layers & zero-crack foldability.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-xs font-bold text-[#d89368] uppercase tracking-wider">
                  Retail Ready
                </div>
                <p className="text-xs text-[#dfc4ae] mt-1">
                  Sealed packs suited for retail freezers & regional depots.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-xs font-bold text-[#d89368] uppercase tracking-wider">
                  Merchant Portal
                </div>
                <p className="text-xs text-[#dfc4ae] mt-1">
                  Approved merchants can choose Frozen Retail format right in the portal.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white/10 rounded-2xl p-6 sm:p-8 border border-white/15 space-y-4">
            <div className="flex items-center gap-3 text-xs font-semibold text-[#fff8f0]">
              <Truck className="w-4 h-4 text-[#d89368] shrink-0" />
              <span>Nationwide temperature-controlled logistics</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#fff8f0]">
              <ShieldCheck className="w-4 h-4 text-[#d89368] shrink-0" />
              <span>100% SANHA Halal Certified bakery</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#fff8f0]">
              <Snowflake className="w-4 h-4 text-[#d89368] shrink-0" />
              <span>Select Fresh or Frozen Retail format inside your Enquiry Cart</span>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#b86643] hover:bg-[#a55635] text-white text-[10px] font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
              >
                <span>Enquire About Frozen Retail Supply</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Live ERP-Linked MOQ & Smaller Quantities Retail Pricing Policy */}
        <section className="rounded-3xl bg-[#ead8c6] border border-[#bd896e]/50 p-8 sm:p-12 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-[10px] uppercase font-bold tracking-[0.22em] text-[#8d5037]">
                <Scale className="w-3.5 h-3.5" />
                <span>Wholesale Minimum Order Quantities (MOQ) & Retail Pricing Policy</span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#3d2117]">
                Ordering below our Wholesale MOQ?
              </h2>
              <p className="text-sm text-[#3d2117] font-medium leading-relaxed">
                Customers who wish to purchase smaller quantities than our set MOQ will be
                applicable to standard retail pricing.
              </p>
              <p className="text-xs text-[#66483b] leading-relaxed">
                Whether you are an individual household, a home business testing a new menu, or a
                commercial buyer ordering full wholesale volumes, everyone is welcome to submit an
                enquiry. Our team will confirm the applicable retail or wholesale quotation for
                your requested quantities.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-[#bd896e]/30 min-w-[260px] space-y-3 shadow-2xs">
              <div className="text-[10px] uppercase font-bold tracking-[0.18em] text-[#8d5037]">
                Current Wholesale MOQ Settings
              </div>
              {merchantSettings?.enforceMoq && (orderMoq > 0 || lineMoq > 0 || productsWithMoq.length > 0) ? (
                <div className="space-y-2 text-xs text-[#3d2117]">
                  {orderMoq > 0 && (
                    <div className="flex items-center justify-between border-b border-[#bd896e]/20 pb-1.5">
                      <span className="text-[#66483b]">Minimum Order Total</span>
                      <span className="font-bold tabular-nums">{orderMoq} packs</span>
                    </div>
                  )}
                  {lineMoq > 0 && (
                    <div className="flex items-center justify-between border-b border-[#bd896e]/20 pb-1.5">
                      <span className="text-[#66483b]">Minimum Per Product</span>
                      <span className="font-bold tabular-nums">{lineMoq} packs</span>
                    </div>
                  )}
                  {productsWithMoq.length > 0 && (
                    <div className="text-[11px] text-[#75412e] pt-1">
                      Product-specific MOQs are shown live on each item on our{' '}
                      <button
                        type="button"
                        onClick={() => onNavigate('products')}
                        className="underline font-semibold text-[#a95d3f] cursor-pointer"
                      >
                        Products page
                      </button>
                      .
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#66483b]">
                  Flexible pack quantities currently active. Submit your enquiry cart and our
                  wholesale desk will advise the best supply tier for your volume.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
