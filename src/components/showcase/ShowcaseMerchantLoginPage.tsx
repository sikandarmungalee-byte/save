import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Lock,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  Store,
  ShieldCheck,
  Truck,
  Mail,
  MessageCircle,
  CheckCircle2,
  Scale,
  Crown,
  ShoppingBag,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { SHOWCASE_CONTACT } from './showcaseData';
import {
  checkMerchantPortalAccess,
  evaluateDeliveryScheduleConstraint,
  normalizeMerchantSettings,
} from '../../utils/merchantRules';

interface ShowcaseMerchantLoginPageProps {
  onNavigate: (tab: string) => void;
  onLoginSuccess: (user?: any) => void;
}

export const ShowcaseMerchantLoginPage: React.FC<ShowcaseMerchantLoginPageProps> = ({
  onNavigate,
  onLoginSuccess,
}) => {
  const { login, merchantSettings } = useERP();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const normalizedSettings = normalizeMerchantSettings(merchantSettings);
  const portalAccess = checkMerchantPortalAccess(normalizedSettings, null, nowTick, 'order');
  const deliveryConstraint = evaluateDeliveryScheduleConstraint({
    settings: normalizedSettings,
    now: nowTick,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError('Please enter your merchant username or email and password.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const authenticatedUser = await login(identifier.trim(), password.trim(), { portal: 'merchant' });
      onLoginSuccess(authenticatedUser);
    } catch (err: any) {
      setError(
        err.message ||
          'Invalid merchant credentials. Please verify your username/password or contact our wholesale dispatch desk.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="min-h-[85vh] bg-gradient-to-b from-[#FBF7F1] via-[#F6EDE2] to-[#ECE1D3] py-10 sm:py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
      <div className="w-full max-w-4xl bg-white border border-[#E8D9CD] shadow-2xl rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-all">
        {/* Left Column: Brand Heritage & Dual Access Info (5 cols) */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#2D160A] via-[#221007] to-[#170B05] text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          {/* Subtle warm ambient glow */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#CC8468]/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-[#E0A282]/10 rounded-full blur-2xl pointer-events-none" />

          {/* Top Brand Lockup */}
          <div className="relative z-10 space-y-6">
            <div className="flex items-center gap-3">
              <img
                src="/showcase/savoure-logo.png"
                alt="Savouré Artisanal Pastry"
                className="w-12 h-12 rounded-2xl object-contain bg-white/10 p-1.5 border border-[#CC8468]/40 shadow-sm"
              />
              <div>
                <span className="font-serif text-2xl font-black tracking-wider text-white block leading-none">
                  Savouré
                </span>
                <span className="text-[9px] uppercase tracking-[0.26em] text-[#DE9E74] font-semibold block mt-1">
                  A Taste of Tradition
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center gap-1.5 text-[#E0A282] text-[11px] font-bold uppercase tracking-wider">
                <Store className="w-3.5 h-3.5" />
                <span>Commercial Merchant Desk</span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-tight leading-snug">
                Artisanal wholesale ordering made seamless.
              </h2>
              <p className="text-xs text-[#D8C7BC] leading-relaxed">
                Sign in with your assigned credentials — Accounts Team logins unlock full ordering, invoices, payments, and statements, while Staff logins open ordering and live order tracking only.
              </p>
            </div>
          </div>

          {/* Middle: Role Access Separation Overview */}
          <div className="relative z-10 py-7 space-y-3.5 border-y border-white/10 my-6">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-white/10 text-[#E0A282] flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4 text-[#DE9E74]" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-white">Accounts Team Access</div>
                <div className="text-[11px] text-[#C5B7AC]">
                  Everything: ordering, tracking, invoices, payments, balances, credit notes &amp; reports.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-white/10 text-[#E0A282] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 text-[#DE9E74]" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-white">Staff Ordering Access</div>
                <div className="text-[11px] text-[#C5B7AC]">
                  Ordering &amp; live order tracking only. Invoices and balances remain hidden.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-white/10 text-[#E0A282] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#DE9E74]" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-white">100% Halal Certified · Cold-Chain Fleet</div>
                <div className="text-[11px] text-[#C5B7AC]">
                  Orders route live into our bakery production queue across South Africa.
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Desk Contact */}
          <div className="relative z-10 pt-2 flex items-center justify-between text-xs text-[#D8C7BC]">
            <a
              href={SHOWCASE_CONTACT.emailHref}
              className="flex items-center gap-2 hover:text-white transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[#DE9E74]" />
              <span>{SHOWCASE_CONTACT.email}</span>
            </a>
            <a
              href={SHOWCASE_CONTACT.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#DE9E74] hover:text-white flex items-center gap-1 font-semibold transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
              <span>WhatsApp Desk</span>
            </a>
          </div>
        </div>

        {/* Right Column: Unified Merchant Sign-In Form (7 cols) */}
        <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-between space-y-6">
          <div className="space-y-6">
            {/* Header */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase font-bold tracking-widest text-[#8D5037]">
                  Merchant Sign-in
                </span>
                <span className="text-xs text-stone-400 font-mono">B2B Portal</span>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B150A] mt-1 tracking-tight">
                Welcome back to your wholesale desk
              </h1>
              <p className="text-xs text-[#66483B] mt-1">
                Enter your username or email and password. Your account automatically opens the right Accounts Team or Staff workspace.
              </p>
            </div>

            {/* Compact Test Mode Notice */}
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-red-600 text-white border border-red-700 text-xs flex items-start sm:items-center gap-2 shadow-xs"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-red-100 mt-0.5 sm:mt-0" />
              <span className="leading-snug">
                <strong className="font-bold uppercase tracking-wide">Test Mode:</strong>{' '}
                This portal is currently in test mode — any changes or orders made are null and void.
              </span>
            </div>

            {/* Live Portal Access, Ordering Window, Cutoff & MOQ Notice */}
            <div className="p-3.5 rounded-2xl border text-xs flex flex-col gap-1.5 bg-[#FBF7F1] border-[#E8D9CD] text-[#4C2A1A]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Portal Open 24/7</span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#75412E] tabular-nums">
                  {portalAccess.reasonCode === 'MANUAL_LOCKDOWN'
                    ? 'Order Submissions Paused'
                    : portalAccess.orderingAllowed
                    ? `Ordering Open · ${portalAccess.todayWindowText}`
                    : `Ordering Closed${portalAccess.nextOpenText ? ` · Opens ${portalAccess.nextOpenText}` : ''}`}
                </span>
              </div>
              {!portalAccess.orderingAllowed && (
                <p className="text-[11px] text-[#66483B] leading-relaxed">
                  Sign in anytime to track orders, prepare draft carts, or review account documents.
                  {portalAccess.reasonCode !== 'MANUAL_LOCKDOWN' && (
                    <>
                      {' '}Today&apos;s order submission window ({portalAccess.currentDayLabel}):{' '}
                      <strong className="font-mono">{portalAccess.todayWindowText}</strong>.
                    </>
                  )}
                </p>
              )}
              {normalizedSettings.enforceNextDayCutoff && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#75412E] pt-1 border-t border-[#E8D9CD]/70">
                  <Truck className="w-3.5 h-3.5 text-[#CC8468] shrink-0" />
                  <span>
                    Next-Day Delivery Cutoff: <strong className="font-mono">{normalizedSettings.nextDayCutoffTime}</strong>
                    {' · '}
                    {deliveryConstraint.isTomorrowAvailable
                      ? `Order before ${normalizedSettings.nextDayCutoffTime} for tomorrow`
                      : `Earliest delivery: ${deliveryConstraint.minAllowedDate}`}
                  </span>
                </div>
              )}
              {normalizedSettings.enforceMoq && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#75412E] pt-1 border-t border-[#E8D9CD]/70">
                  <Scale className="w-3.5 h-3.5 text-[#CC8468] shrink-0" />
                  <span>
                    Wholesale MOQ Policy Active
                    {normalizedSettings.globalMinOrderQty > 0
                      ? ` · Min ${normalizedSettings.globalMinOrderQty} packs`
                      : ''}
                    {normalizedSettings.globalMinOrderValue > 0
                      ? ` · Min R ${normalizedSettings.globalMinOrderValue.toFixed(0)}`
                      : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Error Banner */}
            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5 shadow-2xs animate-fade-in">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#75412E] mb-1.5">
                  Merchant Username or Email
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter your username or email"
                    autoComplete="username"
                    className="w-full h-12 px-4 rounded-xl bg-[#FBF7F1] border border-stone-200 focus:bg-white focus:border-[#CC8468] text-base sm:text-sm text-[#2B150A] placeholder-stone-400 outline-none transition-all shadow-2xs font-sans"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#75412E]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[11px] text-[#8D5037] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your confidential merchant password"
                    autoComplete="current-password"
                    className="w-full h-12 px-4 rounded-xl bg-[#FBF7F1] border border-stone-200 focus:bg-white focus:border-[#CC8468] text-base sm:text-sm text-[#2B150A] placeholder-stone-400 outline-none transition-all shadow-2xs font-sans"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#66483B]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-[#391E0F] focus:ring-[#CC8468]"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="text-xs text-[#8D5037] hover:underline font-semibold cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#391E0F] via-[#2B150A] to-[#1C1008] hover:from-[#4C2814] hover:to-[#381B0C] text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer active:scale-[0.99]"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#DE9E74]" />
                    <span>Verifying Wholesale Account...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-[#DE9E74]" />
                    <span>Access Merchant Portal</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Footer Assistance */}
          <div className="pt-4 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7A6458]">
            <p>
              New wholesale account?{' '}
              <button
                onClick={() => onNavigate('wholesale')}
                className="font-bold text-[#8D5037] hover:underline cursor-pointer"
              >
                Apply for wholesale terms
              </button>
            </p>

            <button
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#2B150A] font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Savouré Website</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
