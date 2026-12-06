import React, { useMemo, useState } from 'react';
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Snowflake,
  Leaf,
  AlertCircle,
  CheckCircle2,
  Send,
  MessageCircle,
  ArrowRight,
  Info,
} from 'lucide-react';
import {
  EnquiryCustomerType,
  SupplyFormatOption,
} from '../../types/erp';
import { useERP } from '../../context/ERPContext';
import { SHOWCASE_CONTACT, ShowcaseProductItem, getEffectiveWebsiteProductMoq } from './showcaseData';

export interface WebsiteEnquiryCartItem {
  key: string;
  product: ShowcaseProductItem;
  quantity: number;
  supplyFormat: SupplyFormatOption;
}

interface EnquiryCartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: WebsiteEnquiryCartItem[];
  onUpdateQty: (key: string, nextQty: number) => void;
  onToggleFormat: (key: string, nextFormat: SupplyFormatOption) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onBrowseProducts: () => void;
}

const CUSTOMER_SEGMENTS: EnquiryCustomerType[] = [
  'Restaurant',
  'Retailer',
  'Home Business',
  'Business',
  'Individual',
];

export const EnquiryCartDrawer: React.FC<EnquiryCartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQty,
  onToggleFormat,
  onRemoveItem,
  onClearCart,
  onBrowseProducts,
}) => {
  const { merchantSettings, createEnquiry, createLead } = useERP();

  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [customerType, setCustomerType] = useState<EnquiryCustomerType>('Restaurant');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedRef, setConfirmedRef] = useState<string>('');
  const [confirmedSummary, setConfirmedSummary] = useState<string>('');

  const orderMoq = merchantSettings?.enforceMoq
    ? Math.max(0, Number(merchantSettings.globalMinOrderQty || 0))
    : 0;

  const totalPacks = useMemo(
    () => items.reduce((sum, it) => sum + it.quantity, 0),
    [items]
  );

  const moqAssessment = useMemo(() => {
    const belowLines = items.filter((it) => {
      const effectiveMoq = getEffectiveWebsiteProductMoq(it.product, merchantSettings);
      return effectiveMoq > 0 && it.quantity < effectiveMoq;
    });
    const belowOrderMoq = orderMoq > 0 && totalPacks > 0 && totalPacks < orderMoq;
    return {
      isBelowMoq: belowLines.length > 0 || belowOrderMoq,
      belowOrderMoq,
      belowLinesCount: belowLines.length,
    };
  }, [items, merchantSettings, orderMoq, totalPacks]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (step === 'confirmed') {
      setStep('cart');
    }
    setFormError(null);
    onClose();
  };

  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerName.trim()) {
      setFormError('Please enter your name so our team knows who to contact.');
      return;
    }
    if (!email.trim() && !phone.trim()) {
      setFormError('Please enter either an email address or contact number so we can respond.');
      return;
    }
    if (items.length === 0) {
      setFormError('Your enquiry cart is empty. Please add at least one product.');
      return;
    }

    setIsSubmitting(true);
    try {
      const enquiryItems = items.map((it) => {
        const effectiveMoq = getEffectiveWebsiteProductMoq(it.product, merchantSettings);
        return {
          productId: it.product.id,
          sku: it.product.sku,
          productName: it.product.name,
          category: it.product.category,
          packSize: it.product.packSpec || it.product.detail,
          quantity: it.quantity,
          supplyFormat: it.supplyFormat,
          moqApplied: effectiveMoq > 0 ? effectiveMoq : undefined,
          belowMoq: effectiveMoq > 0 ? it.quantity < effectiveMoq : false,
        };
      });

      const created = await createEnquiry({
        source: 'Website Cart',
        customerName: customerName.trim(),
        companyName: companyName.trim(),
        customerType,
        email: email.trim(),
        phone: phone.trim(),
        deliveryArea: deliveryArea.trim(),
        items: enquiryItems,
        message: message.trim(),
      });

      // Also mirror into CRM leads cleanly (no prices)
      try {
        await createLead({
          name: customerName.trim(),
          companyName: companyName.trim() || `${customerType} Enquiry`,
          email: email.trim(),
          phone: phone.trim(),
          status: 'NEW',
          source: 'WEBSITE',
          notes: `Enquiry ${created.enquiryNumber} (${customerType}): ${items
            .map((i) => `${i.product.name} [${i.supplyFormat}] × ${i.quantity}`)
            .join(', ')}. Area: ${deliveryArea.trim() || 'Nationwide'}.`,
        });
      } catch {}

      const summaryLines = [
        `*Savouré Product Enquiry — ${created.enquiryNumber}*`,
        `_(This is a product enquiry only — not a confirmed order)_`,
        ``,
        `*Name:* ${customerName.trim()}`,
        companyName.trim() ? `*Business:* ${companyName.trim()}` : '',
        `*Customer Type:* ${customerType}`,
        deliveryArea.trim() ? `*Delivery Area:* ${deliveryArea.trim()}` : '',
        ``,
        `*Requested Products:*`,
        ...items.map(
          (i) => `• ${i.product.name} (${i.supplyFormat}) — ${i.quantity} pack(s)`
        ),
        ``,
        `Total Packs: ${totalPacks}`,
        moqAssessment.isBelowMoq
          ? `Note: Below wholesale MOQ — standard retail pricing applies.`
          : `Note: Wholesale MOQ enquiry.`,
        message.trim() ? `Notes: ${message.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      setConfirmedRef(created.enquiryNumber);
      setConfirmedSummary(summaryLines);
      onClearCart();
      setStep('confirmed');
    } catch (err: any) {
      setFormError(err?.message || 'Unable to submit enquiry right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2b150a]/60 backdrop-blur-xs flex justify-end"
      onClick={handleClose}
    >
      <aside
        className="w-full max-w-lg bg-[#f5eee5] text-[#3d2117] h-full shadow-2xl border-l border-[#bd896e]/40 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-6 py-5 bg-[#ead8c6] border-b border-[#bd896e]/35 flex items-center justify-between shrink-0">
          <div>
            <div className="text-[10px] uppercase font-bold tracking-[0.22em] text-[#8d5037]">
              Zero-Price Product Enquiry
            </div>
            <h2 className="font-serif text-2xl font-normal text-[#3d2117] flex items-center gap-2 mt-0.5">
              <ShoppingBag className="w-5 h-5 text-[#b86643]" />
              <span>
                {step === 'cart'
                  ? 'Enquiry Cart'
                  : step === 'checkout'
                    ? 'Submit Product Enquiry'
                    : 'Enquiry Submitted'}
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close enquiry cart"
            className="p-2 rounded-full text-[#75412e] hover:bg-[#dfc4ae] cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mandatory Disclaimer Banner (Always Visible in Cart & Checkout) */}
        {step !== 'confirmed' && (
          <div className="px-6 py-3 bg-[#3d2117] text-[#fff8f0] text-xs flex items-start gap-2.5 shrink-0">
            <Info className="w-4 h-4 text-[#d89368] shrink-0 mt-0.5" />
            <p className="leading-snug">
              <strong className="text-[#f3d2bf]">Important:</strong> Submitting this cart is{' '}
              <strong className="underline">not confirming an order — this is an enquiry only</strong>.
              No prices or charges are applied here.
            </p>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {step === 'confirmed' ? (
            <div className="py-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-2">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#8d5037] block">
                  Reference {confirmedRef}
                </span>
                <h3 className="font-serif text-2xl sm:text-3xl font-normal text-[#3d2117]">
                  Your Enquiry Has Been Received
                </h3>
                <p className="text-xs sm:text-sm text-[#66483b] leading-relaxed max-w-sm mx-auto">
                  Please note that <strong>this is not confirming an order — this is an enquiry only</strong>.
                  Our Savouré sales desk has logged your product selection and will reply with
                  availability and your applicable quotation.
                </p>
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <a
                  href={`https://wa.me/${SHOWCASE_CONTACT.whatsappNumber}?text=${encodeURIComponent(
                    confirmedSummary
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#25D366] hover:bg-[#20ba59] text-white text-[11px] font-bold uppercase tracking-wider shadow-xs transition-colors"
                >
                  <MessageCircle className="w-4 h-4 fill-white" />
                  <span>Also Send Summary via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full px-5 py-3 rounded-full bg-white border border-[#bd896e]/40 text-[#3d2117] text-[11px] font-bold uppercase tracking-wider hover:bg-[#ead8c6] transition-colors cursor-pointer"
                >
                  Continue Browsing
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#ead8c6] text-[#8d5037] flex items-center justify-center mx-auto">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-2xl text-[#3d2117]">Your enquiry cart is empty</h3>
              <p className="text-xs sm:text-sm text-[#66483b] max-w-xs mx-auto leading-relaxed">
                Click any product in our live range to select your quantities and Fresh or Frozen
                Retail Distribution format, then submit your enquiry.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowseProducts();
                }}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#b86643] hover:bg-[#a55635] text-white text-[10px] font-bold uppercase tracking-[0.16em] cursor-pointer"
              >
                <span>Browse Products</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : step === 'cart' ? (
            <>
              {/* Live ERP MOQ Notice */}
              {moqAssessment.isBelowMoq ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">Smaller Quantity Notice — Standard Retail Pricing</div>
                    <p className="leading-relaxed">
                      Customers who wish to purchase smaller quantities than our set MOQ will be
                      applicable to standard retail pricing. You are still welcome to submit this
                      enquiry.
                    </p>
                    {orderMoq > 0 && (
                      <div className="text-[11px] font-semibold text-amber-900">
                        Current Wholesale Order MOQ: {orderMoq} total packs (Your cart: {totalPacks})
                      </div>
                    )}
                  </div>
                </div>
              ) : orderMoq > 0 ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Wholesale MOQ met ({totalPacks} packs requested · Order MOQ: {orderMoq} packs).
                  </span>
                </div>
              ) : null}

              {/* Cart Items (Strictly Zero Prices) */}
              <div className="space-y-3">
                {items.map((item) => {
                  const effectiveMoq = getEffectiveWebsiteProductMoq(item.product, merchantSettings);
                  const isLineBelowMoq = effectiveMoq > 0 && item.quantity < effectiveMoq;
                  return (
                    <div
                      key={item.key}
                      className="p-4 rounded-2xl bg-white border border-[#bd896e]/30 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-16 h-16 rounded-xl bg-[#faf4ed] border border-[#bd896e]/25 flex items-center justify-center shrink-0 p-1.5">
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="font-serif text-base font-normal text-[#3d2117] leading-snug">
                                {item.product.name}
                              </h4>
                              <p className="text-[11px] text-[#75412e]">{item.product.detail}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.key)}
                              aria-label={`Remove ${item.product.name}`}
                              className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Fresh vs Frozen Retail Distribution Toggle */}
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {(['Fresh', 'Frozen (Retail Distribution)'] as SupplyFormatOption[]).map(
                              (fmt) => {
                                const active = item.supplyFormat === fmt;
                                return (
                                  <button
                                    key={fmt}
                                    type="button"
                                    onClick={() => onToggleFormat(item.key, fmt)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                                      active
                                        ? fmt === 'Frozen (Retail Distribution)'
                                          ? 'bg-sky-700 text-white border-sky-700'
                                          : 'bg-[#3d2117] text-white border-[#3d2117]'
                                        : 'bg-[#f5eee5] text-[#66483b] border-[#bd896e]/30 hover:border-[#b86643]'
                                    }`}
                                  >
                                    {fmt === 'Frozen (Retail Distribution)' ? (
                                      <Snowflake className="w-3 h-3" />
                                    ) : (
                                      <Leaf className="w-3 h-3" />
                                    )}
                                    <span>
                                      {fmt === 'Frozen (Retail Distribution)'
                                        ? 'Frozen (Retail Dist.)'
                                        : 'Fresh Chilled'}
                                    </span>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quantity Stepper & MOQ Status */}
                      <div className="flex items-center justify-between pt-2 border-t border-[#bd896e]/20">
                        <div className="text-[11px]">
                          {effectiveMoq > 0 ? (
                            isLineBelowMoq ? (
                              <span className="text-amber-800 font-semibold">
                                Below MOQ ({effectiveMoq}) · Retail pricing applies
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">
                                Meets MOQ ({effectiveMoq} packs)
                              </span>
                            )
                          ) : (
                            <span className="text-[#75412e]">Pack quantity</span>
                          )}
                        </div>

                        <div className="inline-flex items-center gap-1 rounded-full bg-[#f5eee5] border border-[#bd896e]/40 p-1">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, item.quantity - 1)}
                            className="w-7 h-7 rounded-full bg-white text-[#3d2117] hover:bg-[#ead8c6] flex items-center justify-center cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              onUpdateQty(item.key, Math.max(1, Number(e.target.value) || 1))
                            }
                            className="w-12 text-center bg-transparent text-xs font-bold text-[#3d2117] tabular-nums focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, item.quantity + 1)}
                            className="w-7 h-7 rounded-full bg-white text-[#3d2117] hover:bg-[#ead8c6] flex items-center justify-center cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Checkout Step (Strictly Enquiry Submission — Zero Prices) */
            <form id="enquiry-checkout-form" onSubmit={handleSubmitEnquiry} className="space-y-4">
              {/* Highlighted Checkout Notice */}
              <div className="p-4 rounded-2xl bg-[#ead8c6] border border-[#b86643]/50 space-y-1.5">
                <div className="text-xs font-bold text-[#3d2117] uppercase tracking-wider">
                  Enquiry Checkout — Not a Confirmed Order
                </div>
                <p className="text-xs text-[#66483b] leading-relaxed">
                  <strong>This is not confirming an order, this is an enquiry only.</strong> Your
                  selected products ({items.length} item{items.length !== 1 ? 's' : ''},{' '}
                  {totalPacks} total packs) will be sent to our Savouré team with zero prices or
                  payment obligations.
                </p>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                  Who Are You Enquiring For? *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CUSTOMER_SEGMENTS.map((seg) => (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setCustomerType(seg)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        customerType === seg
                          ? 'bg-[#3d2117] text-white border-[#3d2117]'
                          : 'bg-white text-[#66483b] border-[#bd896e]/30 hover:border-[#b86643]'
                      }`}
                    >
                      {seg}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                    Your Full Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Fatima Patel"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                    Business / Store Name
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Optional for individuals"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.co.za"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Your contact number"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                  Delivery Suburb / City
                </label>
                <input
                  type="text"
                  value={deliveryArea}
                  onChange={(e) => setDeliveryArea(e.target.value)}
                  placeholder="e.g. Johannesburg, Durban, Cape Town, Pretoria"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3d2117] mb-1">
                  Additional Notes / Preferred Delivery Schedule
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Any notes on weekly schedule, retail freezer distribution, or event date..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#bd896e]/35 text-xs focus:outline-none focus:border-[#b86643]"
                />
              </div>

              {/* Compact Summary of Items (Zero Prices) */}
              <div className="p-3.5 rounded-2xl bg-white border border-[#bd896e]/30 space-y-1.5 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#8d5037]">
                  Enquiry Summary ({totalPacks} total packs · No Prices)
                </div>
                {items.map((it) => (
                  <div key={it.key} className="flex items-center justify-between text-[#3d2117]">
                    <span className="truncate pr-2">
                      {it.product.name}{' '}
                      <span className="text-[11px] text-[#75412e]">({it.supplyFormat})</span>
                    </span>
                    <span className="font-mono font-bold shrink-0 tabular-nums">
                      × {it.quantity}
                    </span>
                  </div>
                ))}
              </div>
            </form>
          )}
        </div>

        {/* Drawer Footer */}
        {step !== 'confirmed' && items.length > 0 && (
          <div className="px-6 py-4 bg-[#ead8c6] border-t border-[#bd896e]/35 space-y-3 shrink-0">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#66483b] font-medium">
                {items.length} product{items.length !== 1 ? 's' : ''} selected
              </span>
              <span className="font-bold text-[#3d2117] tabular-nums">
                {totalPacks} total packs · No Pricing Shown
              </span>
            </div>

            {step === 'cart' ? (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClearCart}
                  className="px-4 py-3 rounded-full bg-white border border-[#bd896e]/40 text-[#75412e] hover:text-rose-700 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setStep('checkout')}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#3d2117] hover:bg-[#2b150a] text-white text-[10px] font-bold uppercase tracking-[0.16em] cursor-pointer shadow-xs"
                >
                  <span>Proceed to Enquiry Checkout</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="px-4 py-3 rounded-full bg-white border border-[#bd896e]/40 text-[#3d2117] text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="enquiry-checkout-form"
                  disabled={isSubmitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#b86643] hover:bg-[#a55635] text-white text-[10px] font-bold uppercase tracking-[0.16em] disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Submitting Enquiry...' : 'Submit Enquiry Only'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
