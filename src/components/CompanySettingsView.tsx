import React, { useState } from 'react';
import { useERP } from '../context/ERPContext';
import { CompanySettings } from '../types/erp';
import { compressImageFileForCloud } from '../utils/cloudImageHelper';
import {
  Building2,
  Save,
  CreditCard,
  Lock,
  CheckCircle2,
  AlertCircle,
  Upload,
  Image as ImageIcon,
  Bell,
  Fingerprint,
} from 'lucide-react';

import { PushNotificationPanel } from './PushNotificationPanel';
import { AdminTotpSetupPanel } from './AdminTotpSetupPanel';

export const CompanySettingsView: React.FC = () => {
  const { company, updateCompany, currentUser } = useERP();

  const [form, setForm] = useState<CompanySettings>({ ...company });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const brandLogos = [
    { name: 'Savouré Master Emblem', url: '/src/assets/images/savoure_master_logo_1790775722136.jpg' },
    { name: 'Savouré Brand Crest', url: '/src/assets/images/savoure_brand_logo_1790775476411.jpg' },
    { name: 'Savouré Script Logo', url: '/src/assets/images/savoure_logo_1790774642893.jpg' },
    { name: 'Apex Artisanal Logo', url: '/src/assets/images/apex_bakery_logo_1790773495656.jpg' },
  ];

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileForCloud(file, {
        maxDimension: 512,
        quality: 0.8,
        maxDataUrlChars: 60_000,
        preferPngForTransparency: true,
      });
      setForm(prev => ({ ...prev, logoUrl: compressed }));
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Please upload a valid JPG, PNG, or WebP image file.');
      setTimeout(() => setErrorMsg(null), 5000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      await updateCompany(form);
      setStatusMsg('Company profile and banking configuration successfully updated.');
      setTimeout(() => setStatusMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg('Failed to save settings: ' + (err?.message || 'Unexpected error'));
    } finally {
      setLoading(false);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Consistent input styling: 16px (text-base) on phone to prevent iOS Safari auto-zoom, crisp text-xs on desktop (sm:)
  const fieldInputClass =
    'w-full px-3.5 sm:px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-base sm:text-xs bg-neutral-800 border border-neutral-700 focus:border-[#C98A5B] focus:outline-none rounded-lg text-white transition-colors';
  const monoFieldInputClass = `${fieldInputClass} font-mono`;

  return (
    <div className="space-y-4 sm:space-y-6 max-w-4xl mx-auto sm:mx-0 pb-10 sm:pb-0">
      {/* Top Banner */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-xl p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
            <img
              src={form.logoUrl || "/src/assets/images/savoure_master_logo_1790775722136.jpg"}
              alt="Savouré Logo"
              className="w-12 h-12 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-[#C98A5B]/60 shadow-md shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-1">
                <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#DE9E74]">
                  Savouré Enterprise Configuration
                </span>
                <span className="text-[#3A2D25] hidden sm:inline">·</span>
                <span className="text-xs text-[#A69385] font-serif italic hidden sm:inline">A Taste of Tradition</span>
              </div>
              <h1 className="text-lg sm:text-xl font-serif font-bold text-white tracking-tight leading-snug">
                Company Profile &amp; Banking Settings
              </h1>
              <p className="text-xs text-[#A69385] mt-1 leading-relaxed">
                Configure legal registration credentials, banking EFT settlement accounts, tax rates, PIN lock security, and phone push notifications.
              </p>
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg bg-rose-950/50 border border-rose-800/60 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Mobile-Only Quick Jump Bar (Desktop layout remains completely unchanged) */}
      <div className="sm:hidden sticky top-12 z-20 -mx-1 px-1 py-1.5 bg-white/95 backdrop-blur-md border-b border-stone-200/80">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'settings-logo', label: 'Logo', icon: ImageIcon },
            { id: 'settings-company', label: 'Company', icon: Building2 },
            { id: 'settings-banking', label: 'Banking', icon: CreditCard },
            { id: 'settings-security', label: 'PIN Lock', icon: Lock },
            ...(currentUser && currentUser.role !== 'merchant'
              ? [
                  { id: 'settings-biometrics', label: '2FA & Biometrics', icon: Fingerprint },
                  { id: 'settings-push', label: 'Push Alerts', icon: Bell },
                ]
              : []),
          ].map((sec) => {
            const Icon = sec.icon;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171311] text-[#FFF9F0] border border-[#3A2D25] text-xs font-semibold active:scale-95 transition-transform"
              >
                <Icon className="w-3.5 h-3.5 text-[#DE9E74]" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
        {/* Card 0: Brand Logo & Emblem Management */}
        <div id="settings-logo" className="scroll-mt-28 sm:scroll-mt-20 bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-[#DE9E74]">
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>Official Business Logo &amp; Emblem</span>
            </h2>
            <span className="text-[11px] text-[#A69385]">Applied to all invoices &amp; headers</span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 p-3.5 sm:p-4 rounded-xl bg-neutral-950/60 border border-neutral-800">
            <div className="relative group shrink-0">
              <img
                src={form.logoUrl || "/src/assets/images/savoure_master_logo_1790775722136.jpg"}
                alt="Current Logo"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-[#C98A5B] shadow-lg"
              />
              <span className="absolute -bottom-2 -right-2 px-2 py-0.5 rounded-full bg-[#C98A5B] text-[#120F0D] text-[9px] font-bold uppercase">
                Active
              </span>
            </div>

            <div className="flex-1 w-full space-y-3 text-left">
              <div>
                <div className="text-xs font-semibold text-white mb-1.5">Upload Custom Brand Logo</div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    id="company-logo-file-input"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <label
                    htmlFor="company-logo-file-input"
                    className="cursor-pointer px-3.5 py-2.5 sm:py-1.5 min-h-[44px] sm:min-h-0 rounded-lg bg-[#221B17] hover:bg-[#2C211B] text-xs font-semibold text-[#DE9E74] border border-[#3A2D25] flex items-center justify-center sm:justify-start gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo Image</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setForm({ ...form, logoUrl: '/src/assets/images/savoure_master_logo_1790775722136.jpg' })}
                    className="px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs text-neutral-400 hover:text-white border border-neutral-800 sm:border-transparent text-center"
                  >
                    Reset to Default Emblem
                  </button>
                </div>
              </div>

              {/* Ready Brand Logo Presets */}
              <div>
                <span className="text-[10px] text-[#8A776B] uppercase font-mono block mb-1.5">
                  Or Select Official Brand Presets:
                </span>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                  {brandLogos.map((logo) => (
                    <button
                      key={logo.name}
                      type="button"
                      onClick={() => setForm({ ...form, logoUrl: logo.url })}
                      className={`flex items-center gap-2 px-3 sm:px-2.5 py-2 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-xs border transition-all ${
                        form.logoUrl === logo.url
                          ? 'bg-[#C98A5B]/20 border-[#C98A5B] text-white font-medium'
                          : 'bg-neutral-800 border-neutral-700 text-neutral-300 hover:text-white'
                      }`}
                    >
                      <img src={logo.url} alt={logo.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                      <span className="truncate">{logo.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Card 1: Legal Registration & Branding */}
        <div id="settings-company" className="scroll-mt-28 sm:scroll-mt-20 bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-[#DE9E74]">
            <Building2 className="w-4 h-4 shrink-0" />
            <span>Company Legal Registration &amp; Address</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                Registered Company Legal Name
              </label>
              <input
                type="text"
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className={fieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                Trading Name (Display on Invoices)
              </label>
              <input
                type="text"
                value={form.tradingName}
                onChange={(e) => setForm({ ...form, tradingName: e.target.value })}
                className={fieldInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                Company Registration No.
              </label>
              <input
                type="text"
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                SARS VAT Registration No.
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={form.vatNumber}
                onChange={(e) => setForm({ ...form, vatNumber: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                Standard VAT Rate (%)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                value={form.vatRate}
                onChange={(e) => setForm({ ...form, vatRate: Number(e.target.value) })}
                className={monoFieldInputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
              Physical Business / Factory Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className={fieldInputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Contact Phone</label>
              <input
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Accounts Email</label>
              <input
                type="email"
                inputMode="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={fieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
                Currency Symbol
              </label>
              <input
                type="text"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                placeholder="R"
                className={monoFieldInputClass}
              />
            </div>
          </div>
        </div>

        {/* Card 2: Banking Details for EFT Payments */}
        <div id="settings-banking" className="scroll-mt-28 sm:scroll-mt-20 bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-[#DE9E74]">
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Bank Account Details for Direct EFT Settlements</span>
          </h2>
          <p className="text-xs text-neutral-400 leading-relaxed">
            These banking credentials appear prominently on all generated Tax Invoices so customers can settle via electronic funds transfer without delay.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Bank Name</label>
              <input
                type="text"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                placeholder="e.g. First National Bank (FNB)"
                className={fieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Account Holder</label>
              <input
                type="text"
                value={form.accountHolder}
                onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
                className={fieldInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Account Number</label>
              <input
                type="text"
                inputMode="numeric"
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">Branch Code</label>
              <input
                type="text"
                inputMode="numeric"
                value={form.branchCode}
                onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">SWIFT Code</label>
              <input
                type="text"
                value={form.swiftCode}
                onChange={(e) => setForm({ ...form, swiftCode: e.target.value })}
                className={monoFieldInputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
              Standard Payment Terms &amp; Statement Instructions
            </label>
            <textarea
              rows={3}
              value={form.defaultPaymentTerms}
              onChange={(e) => setForm({ ...form, defaultPaymentTerms: e.target.value })}
              className="w-full px-3.5 sm:px-3 py-2.5 sm:py-2 text-base sm:text-xs bg-neutral-800 border border-neutral-700 focus:border-[#C98A5B] focus:outline-none rounded-lg text-white transition-colors"
            />
          </div>
        </div>

        {/* Card 3: Security PIN Lock Settings */}
        <div id="settings-security" className="scroll-mt-28 sm:scroll-mt-20 bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-[#DE9E74]">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Confidential Access Security PIN</span>
          </h2>
          <p className="text-xs text-neutral-400 leading-relaxed">
            Set your master 4-digit PIN for screen lock protection against shoulder-surfing on floor terminals and shared devices.
          </p>

          <div className="w-full sm:max-w-xs">
            <label className="block text-xs font-medium text-neutral-300 mb-1.5 sm:mb-1">
              4-Digit Security Master PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={form.pinCode}
              onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
              placeholder="1234"
              className="w-full px-3.5 sm:px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 bg-neutral-800 border border-neutral-700 focus:border-[#C98A5B] focus:outline-none rounded-lg text-white font-mono tracking-widest text-center text-base"
            />
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto px-6 py-3.5 sm:py-2.5 min-h-[48px] sm:min-h-0 rounded-xl sm:rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] active:scale-[0.99] text-neutral-950 font-semibold text-sm sm:text-xs transition-all flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? 'Saving Changes...' : 'Save Company Configuration'}</span>
          </button>
        </div>
      </form>

      {/* Admin Login Security: Google Authenticator (2FA) & Face ID / Fingerprint */}
      {currentUser && currentUser.role !== 'merchant' && (
        <div id="settings-biometrics" className="scroll-mt-28 sm:scroll-mt-20">
          <AdminTotpSetupPanel />
        </div>
      )}

      {/* Real Device Push Notifications (Admin Devices, Event Preferences & TEST PUSH NOTIFICATION) */}
      {currentUser && currentUser.role !== 'merchant' && (
        <div id="settings-push" className="scroll-mt-28 sm:scroll-mt-20">
          <PushNotificationPanel
            audience="admin"
            userId={currentUser.id}
            userName={currentUser.name}
            userEmail={currentUser.email}
            theme="dark"
          />
        </div>
      )}
    </div>
  );
};
