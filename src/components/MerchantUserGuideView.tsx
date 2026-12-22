import React, { useMemo, useState, useEffect } from 'react';
import {
  BookOpen,
  Printer,
  FileText,
  Download,
  Copy,
  Check,
  Search,
  Crown,
  ShoppingBag,
  Layers,
  Store,
  Globe,
  SlidersHorizontal,
  ChevronRight,
  HelpCircle,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  MessageSquare,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  GuideEdition,
  MerchantGuideOptions,
  buildMerchantGuideData,
  buildMerchantGuideHtml,
  buildWhatsAppWelcomeText,
  getEditionMeta,
} from '../utils/merchantGuideBuilder';

interface MerchantUserGuideViewProps {
  initialEdition?: GuideEdition;
  initialFocusDownload?: boolean;
}

interface MerchantStoreGroup {
  key: string;
  storeName: string;
  contactName: string;
  branch: string;
  ceoUsername: string;
  staffUsername: string;
}

export const MerchantUserGuideView: React.FC<MerchantUserGuideViewProps> = ({
  initialEdition = 'complete',
  initialFocusDownload = false,
}) => {
  const { company, merchantSettings, users } = useERP();

  const [edition, setEdition] = useState<GuideEdition>(initialEdition);
  const [selectedStoreKey, setSelectedStoreKey] = useState<string>('GENERIC');
  const [portalUrl, setPortalUrl] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://savoure.co.za';
  });
  const [includeCredentialBox, setIncludeCredentialBox] = useState<boolean>(true);
  const [customWelcomeNote, setCustomWelcomeNote] = useState<string>('');
  const [showPersonalizePanel, setShowPersonalizePanel] = useState<boolean>(initialFocusDownload);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeChapterId, setActiveChapterId] = useState<string>('ALL');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState<boolean>(false);

  useEffect(() => {
    setEdition(initialEdition);
    setActiveChapterId('ALL');
  }, [initialEdition]);

  // Group merchant users by store so admin can personalize the manual for any merchant in 1 click
  const merchantStoreGroups = useMemo<MerchantStoreGroup[]>(() => {
    const merchantUsers = (users || []).filter((u) => u.role === 'merchant');
    const byStore = new Map<string, MerchantStoreGroup>();

    merchantUsers.forEach((u) => {
      const storeName = (u.merchantStoreName || u.name || u.username || 'Merchant Partner').trim();
      const key = storeName.toLowerCase();
      const existing = byStore.get(key) || {
        key,
        storeName,
        contactName: u.name || storeName,
        branch: u.branch || 'Main Branch',
        ceoUsername: '',
        staffUsername: '',
      };

      const isStaff = u.merchantAccessLevel === 'staff';
      const loginIdentifier = u.username || u.email || '';

      if (isStaff) {
        if (!existing.staffUsername && loginIdentifier) {
          existing.staffUsername = loginIdentifier;
        }
      } else {
        if (!existing.ceoUsername && loginIdentifier) {
          existing.ceoUsername = loginIdentifier;
        }
        if (u.name) existing.contactName = u.name;
        if (u.branch) existing.branch = u.branch;
      }

      byStore.set(key, existing);
    });

    return Array.from(byStore.values()).sort((a, b) => a.storeName.localeCompare(b.storeName));
  }, [users]);

  const selectedStore = useMemo(() => {
    if (selectedStoreKey === 'GENERIC') return null;
    return merchantStoreGroups.find((g) => g.key === selectedStoreKey) || null;
  }, [merchantStoreGroups, selectedStoreKey]);

  const guideOptions = useMemo<MerchantGuideOptions>(
    () => ({
      edition,
      portalUrl,
      company,
      merchantSettings,
      storeName: selectedStore?.storeName || '',
      contactName: selectedStore?.contactName || '',
      branch: selectedStore?.branch || '',
      ceoUsername: selectedStore?.ceoUsername || '',
      staffUsername: selectedStore?.staffUsername || '',
      includeCredentialBox,
      customWelcomeNote,
    }),
    [edition, portalUrl, company, merchantSettings, selectedStore, includeCredentialBox, customWelcomeNote]
  );

  const guide = useMemo(() => buildMerchantGuideData(guideOptions), [guideOptions]);
  const editionMeta = getEditionMeta(edition);

  const showTransientNotice = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const buildSafeFilename = (ext: string) => {
    const storeSlug = selectedStore
      ? `${selectedStore.storeName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}-`
      : '';
    return `Savoure-${storeSlug}${editionMeta.fileSlug}.${ext}`;
  };

  // 1. Print / Save as Branded A4 PDF via clean hidden iframe (zero pop-up blockers, no window.open)
  const handlePrintPdf = () => {
    try {
      const html = buildMerchantGuideHtml(guideOptions, 'print');
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const frameDoc = iframe.contentWindow?.document;
      if (!frameDoc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        showTransientNotice('Unable to initialize print frame. Use "Download HTML" or "Download Word (.doc)" instead.');
        return;
      }

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          showTransientNotice('Print dialog opened — choose "Save as PDF" to save and send to your merchant.');
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 2500);
        }
      }, 300);
    } catch {
      showTransientNotice('Could not open print preview. Try downloading the Word (.doc) or HTML guide instead.');
    }
  };

  // 2. Download Microsoft Word (.doc) Guide
  const handleDownloadWord = () => {
    const html = buildMerchantGuideHtml(guideOptions, 'word');
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeFilename('doc');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showTransientNotice(`Downloaded ${buildSafeFilename('doc')} — ready to email or send on WhatsApp.`);
  };

  // 3. Download Standalone Interactive HTML Handbook (.html)
  const handleDownloadHtml = () => {
    const html = buildMerchantGuideHtml(guideOptions, 'standalone');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeFilename('html');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showTransientNotice(`Downloaded ${buildSafeFilename('html')} — opens cleanly on any phone or computer with built-in Print/PDF.`);
  };

  // 4. Copy WhatsApp Welcome + Quick-Start Message
  const handleCopyWhatsApp = async () => {
    const message = buildWhatsAppWelcomeText(guideOptions);
    try {
      await navigator.clipboard.writeText(message);
      setCopiedWhatsApp(true);
      showTransientNotice('WhatsApp welcome message copied! Paste it into your merchant chat along with the downloaded guide.');
      window.setTimeout(() => setCopiedWhatsApp(false), 3000);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = message;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedWhatsApp(true);
      showTransientNotice('WhatsApp welcome message copied to clipboard.');
      window.setTimeout(() => setCopiedWhatsApp(false), 3000);
    }
  };

  // Filter chapters & FAQs when searching
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleChapters = useMemo(() => {
    let list = guide.chapters;
    if (activeChapterId !== 'ALL' && activeChapterId !== 'MATRIX' && activeChapterId !== 'FAQ') {
      list = list.filter((c) => c.id === activeChapterId);
    }
    if (!normalizedQuery) return list;

    return list
      .map((ch) => {
        const chapterMatches =
          ch.title.toLowerCase().includes(normalizedQuery) ||
          ch.subtitle.toLowerCase().includes(normalizedQuery) ||
          ch.overview.toLowerCase().includes(normalizedQuery) ||
          ch.category.toLowerCase().includes(normalizedQuery);

        const matchingSteps = ch.steps.filter(
          (st) =>
            st.title.toLowerCase().includes(normalizedQuery) ||
            st.whereToGo.toLowerCase().includes(normalizedQuery) ||
            st.whatToPress.toLowerCase().includes(normalizedQuery) ||
            st.whatHappens.toLowerCase().includes(normalizedQuery) ||
            st.instructions.some((line) => line.toLowerCase().includes(normalizedQuery)) ||
            (st.proTip && st.proTip.toLowerCase().includes(normalizedQuery))
        );

        if (chapterMatches) return ch;
        if (matchingSteps.length > 0) return { ...ch, steps: matchingSteps };
        return null;
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [guide.chapters, activeChapterId, normalizedQuery]);

  const visibleFaqs = useMemo(() => {
    if (!normalizedQuery) return guide.faqs;
    return guide.faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(normalizedQuery) ||
        f.answer.toLowerCase().includes(normalizedQuery)
    );
  }, [guide.faqs, normalizedQuery]);

  const showAccessMatrixSection =
    (edition === 'complete' || edition === 'ceo') &&
    (activeChapterId === 'ALL' || activeChapterId === 'MATRIX') &&
    !normalizedQuery;

  const showFaqSection =
    (activeChapterId === 'ALL' || activeChapterId === 'FAQ' || Boolean(normalizedQuery)) &&
    visibleFaqs.length > 0;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Top Executive Header & Export Bar */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Admin Distribution Pack · Merchant Onboarding</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1E0F07] tracking-tight">
              Merchant Portal User Manual
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 max-w-2xl leading-relaxed">
              Step-by-step operating instructions from first-time login through every feature, button, and screen. Download and send directly to merchants via WhatsApp or email.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-stone-500 font-medium tabular-nums">
              <span>{guide.chapters.length} Chapters</span>
              <span aria-hidden="true">·</span>
              <span>{guide.totalSteps} Detailed Steps</span>
              <span aria-hidden="true">·</span>
              <span>{guide.faqs.length} Troubleshooting Answers</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#8D5037] font-semibold">Live Ordering &amp; MOQ Rules Included</span>
            </div>
          </div>

          {/* Primary Download & Export Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1E0F07] hover:bg-[#331B0E] text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 text-[#E0A282]" />
              <span>Download PDF / Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#CC8468] hover:bg-[#B86F52] text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              <span>Download Word (.doc)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FBF7F1] text-[#1E0F07] border border-stone-300 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#8D5037]" />
              <span>Download HTML</span>
            </button>

            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FBF7F1] text-[#1E0F07] border border-stone-300 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedWhatsApp ? (
                <Check className="w-4 h-4 text-emerald-700" />
              ) : (
                <Copy className="w-4 h-4 text-[#8D5037]" />
              )}
              <span>{copiedWhatsApp ? 'WhatsApp Copied' : 'Copy WhatsApp Intro'}</span>
            </button>
          </div>
        </div>

        {/* Inline Status Notice */}
        {feedbackBanner && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-[#F4F9F5] border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
        )}

        {/* Edition Selector & Personalize Toggle Row */}
        <div className="mt-5 pt-5 border-t border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Edition Segmented Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'complete', label: 'Complete Manual (Accounts Team + Staff)', icon: Layers },
                { id: 'ceo', label: 'Accounts Team Edition', icon: Crown },
                { id: 'staff', label: 'Staff Ordering Edition', icon: ShoppingBag },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = edition === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEdition(item.id);
                    setActiveChapterId('ALL');
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1E0F07] text-white'
                      : 'bg-[#FBF7F1] text-[#4A2E20] hover:bg-[#F3E9DE] border border-stone-200'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#E0A282]' : 'text-[#8D5037]'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowPersonalizePanel((v) => !v)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-colors cursor-pointer self-start md:self-auto whitespace-nowrap ${
              showPersonalizePanel || selectedStore
                ? 'bg-[#FBF7F1] border-[#CC8468] text-[#1E0F07]'
                : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8D5037]" />
            <span>
              {selectedStore ? `Personalized: ${selectedStore.storeName}` : 'Personalize for a Merchant Store'}
            </span>
          </button>
        </div>

        {/* Optional Personalization & Handover Configuration Drawer */}
        {showPersonalizePanel && (
          <div className="mt-4 pt-4 border-t border-stone-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                Prepare For Merchant Store
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedStoreKey}
                  onChange={(e) => setSelectedStoreKey(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-300 text-xs font-medium text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
                >
                  <option value="GENERIC">Generic Edition (Send to Any Merchant)</option>
                  {merchantStoreGroups.map((store) => (
                    <option key={store.key} value={store.key}>
                      {store.storeName} {store.branch ? `(${store.branch})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selectedStore && (
                <p className="mt-1.5 text-[11px] text-stone-500">
                  {selectedStore.ceoUsername ? `Accounts Team: ${selectedStore.ceoUsername}` : 'Accounts Team username blank'}
                  {' · '}
                  {selectedStore.staffUsername ? `Staff: ${selectedStore.staffUsername}` : 'Staff username blank'}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                Portal Web Address (Printed in Guide)
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={portalUrl}
                  onChange={(e) => setPortalUrl(e.target.value)}
                  placeholder="https://your-portal-link.com"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-white border border-stone-300 text-xs font-mono text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                Custom Welcome Note (Optional)
              </label>
              <div className="relative">
                <MessageSquare className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={customWelcomeNote}
                  onChange={(e) => setCustomWelcomeNote(e.target.value)}
                  placeholder="e.g. Welcome onboard! Your special rates are live."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-white border border-stone-300 text-xs text-[#1E0F07] focus:outline-hidden focus:border-[#CC8468]"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                Login Handover Card (Page 1)
              </label>
              <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-300 flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeCredentialBox}
                  onChange={(e) => setIncludeCredentialBox(e.target.checked)}
                  className="w-4 h-4 accent-[#1E0F07] rounded cursor-pointer"
                />
                <span className="text-xs font-medium text-[#1E0F07]">
                  Include Portal URL &amp; Username Handover Box
                </span>
              </label>
              <p className="mt-1 text-[10.5px] text-stone-500">
                Passwords are never printed automatically for security.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Main Split Workspace: Sticky Chapter Sidebar + Full Interactive Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Navigation Sidebar (3 cols on desktop) */}
        <aside className="lg:col-span-3 lg:sticky lg:top-20 bg-white border border-stone-200 rounded-2xl p-4 space-y-3">
          {/* Live Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search steps, buttons, features..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF7F1] border border-stone-200 text-xs text-[#1E0F07] placeholder:text-stone-400 focus:outline-hidden focus:border-[#CC8468]"
            />
          </div>

          {/* Chapter Filter List */}
          <nav aria-label="Manual chapters" className="space-y-1 max-h-[60vh] lg:max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => setActiveChapterId('ALL')}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                activeChapterId === 'ALL'
                  ? 'bg-[#1E0F07] text-white'
                  : 'text-[#2B150A] hover:bg-[#FBF7F1]'
              }`}
            >
              <span>All Chapters (Full Manual)</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeChapterId === 'ALL' ? 'text-[#E0A282]' : 'text-stone-400'}`}>
                {guide.chapters.length}
              </span>
            </button>

            {(edition === 'complete' || edition === 'ceo') && (
              <button
                type="button"
                onClick={() => setActiveChapterId('MATRIX')}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  activeChapterId === 'MATRIX'
                    ? 'bg-[#1E0F07] text-white'
                    : 'text-stone-700 hover:bg-[#FBF7F1]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#8D5037] shrink-0" />
                  <span className="truncate">Accounts Team vs. Staff Access</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
              </button>
            )}

            <div className="pt-2 pb-1 px-2 text-[10px] font-bold uppercase tracking-widest text-stone-400">
              Step-by-Step Chapters
            </div>

            {guide.chapters.map((ch) => {
              const isSelected = activeChapterId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChapterId(ch.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-start gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'bg-[#1E0F07] text-white font-semibold'
                      : 'text-[#2B150A] hover:bg-[#FBF7F1]'
                  }`}
                >
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums pt-0.5 shrink-0 ${
                      isSelected ? 'text-[#E0A282]' : 'text-[#8D5037]'
                    }`}
                  >
                    {ch.number}
                  </span>
                  <span className="flex-1 leading-snug">{ch.title}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums pt-0.5 shrink-0 ${
                      isSelected ? 'text-stone-300' : 'text-stone-400'
                    }`}
                  >
                    {ch.steps.length}
                  </span>
                </button>
              );
            })}

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setActiveChapterId('FAQ')}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  activeChapterId === 'FAQ'
                    ? 'bg-[#1E0F07] text-white'
                    : 'text-stone-700 hover:bg-[#FBF7F1]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <HelpCircle className="w-3.5 h-3.5 text-[#8D5037]" />
                  <span>Troubleshooting &amp; FAQ</span>
                </span>
                <span className="font-mono text-[10px] tabular-nums opacity-70">{guide.faqs.length}</span>
              </button>
            </div>
          </nav>
        </aside>

        {/* Right Live Handbook Preview (9 cols on desktop) */}
        <main className="lg:col-span-9 space-y-5">
          {/* Document Cover & Live Bakery Policy Summary */}
          <div className="bg-[#1E0F07] text-white rounded-2xl p-6 sm:p-8 border border-[#3B2317]">
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#E0A282]">
              {guide.companyName} · Official Merchant Guide Preview
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold mt-2 leading-tight">
              {guide.editionTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#DFCFC3] mt-2 max-w-3xl leading-relaxed">
              {guide.editionSubtitle}
            </p>

            {selectedStore && (
              <div className="mt-4 pt-4 border-t border-white/15 text-xs text-[#F5E6DC] flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-[#E0A282]">Prepared For:</strong> {selectedStore.storeName}
                </span>
                {selectedStore.branch && (
                  <span>
                    <strong className="text-[#E0A282]">Branch:</strong> {selectedStore.branch}
                  </span>
                )}
                {selectedStore.ceoUsername && edition !== 'staff' && (
                  <span className="font-mono">
                    <strong className="text-[#E0A282] font-sans">Accounts Team Login:</strong> {selectedStore.ceoUsername}
                  </span>
                )}
                {selectedStore.staffUsername && edition !== 'ceo' && (
                  <span className="font-mono">
                    <strong className="text-[#E0A282] font-sans">Staff Login:</strong> {selectedStore.staffUsername}
                  </span>
                )}
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E0A282]">
                  Portal Access Link
                </div>
                <div className="font-mono text-[#FBF7F1] mt-0.5 break-all">{guide.portalUrl}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E0A282]">
                  Live Ordering Policy
                </div>
                <div className="text-[#DFCFC3] mt-0.5">{guide.orderingWindowSummary}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E0A282]">
                  Next-Day Cutoff &amp; Support
                </div>
                <div className="text-[#DFCFC3] mt-0.5">
                  {guide.cutoffSummary} · WhatsApp: {guide.supportWhatsApp}
                </div>
              </div>
            </div>
          </div>

          {/* Accounts Team vs Staff Access Matrix */}
          {showAccessMatrixSection && (
            <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-stone-200 bg-[#FBF7F1]">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
                  Dual-Access Security Overview
                </div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1E0F07] mt-0.5">
                  Accounts Team Login vs. Staff Ordering Login
                </h3>
                <p className="text-xs text-stone-600 mt-1">
                  Both roles use the exact same Merchant Login screen — the username and password automatically control which features open.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[10px] uppercase tracking-wider text-stone-500">
                      <th className="py-3 px-4 font-bold">Portal Feature</th>
                      <th className="py-3 px-4 font-bold">What It Does</th>
                      <th className="py-3 px-4 font-bold whitespace-nowrap">Accounts Team Login</th>
                      <th className="py-3 px-4 font-bold whitespace-nowrap">Staff Ordering Login</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {guide.accessMatrix.map((row) => {
                      const isHiddenForStaff = row.staffAccess.toLowerCase().includes('hidden');
                      return (
                        <tr key={row.feature} className="hover:bg-[#FBF7F1]/60 transition-colors">
                          <td className="py-3 px-4 font-semibold text-[#1E0F07]">{row.feature}</td>
                          <td className="py-3 px-4 text-stone-600 leading-relaxed">{row.whatItDoes}</td>
                          <td className="py-3 px-4 font-semibold text-emerald-800 whitespace-nowrap">
                            {row.ceoAccess}
                          </td>
                          <td
                            className={`py-3 px-4 font-semibold whitespace-nowrap ${
                              isHiddenForStaff ? 'text-rose-700' : 'text-emerald-800'
                            }`}
                          >
                            {row.staffAccess}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Chapters & Detailed Step-by-Step Instructions */}
          {visibleChapters.length === 0 && !showFaqSection && !showAccessMatrixSection ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#1E0F07]">No manual steps match "{searchQuery}".</p>
              <p className="text-xs text-stone-500">
                Try searching for "login", "iPhone", "order", "frozen", "POD", "invoice", "credit note", or "push".
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveChapterId('ALL');
                }}
                className="px-4 py-2 rounded-xl bg-[#1E0F07] text-white text-xs font-semibold cursor-pointer"
              >
                Reset Search &amp; Show All Chapters
              </button>
            </div>
          ) : (
            visibleChapters.map((chapter) => (
              <section
                key={chapter.id}
                className="bg-white border border-stone-200 rounded-2xl overflow-hidden"
              >
                {/* Chapter Header */}
                <div className="px-5 sm:px-6 py-5 border-b border-stone-200 bg-[#FBF7F1]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8D5037]">
                    <span className="font-mono tabular-nums">
                      Chapter {chapter.number} · {chapter.category}
                    </span>
                    <span className="text-stone-600">
                      {chapter.audience === 'ceo'
                        ? 'Accounts Team Login'
                        : chapter.audience === 'staff'
                          ? 'Staff Login'
                          : 'Accounts Team & Staff Logins'}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1E0F07] mt-1">
                    {chapter.title}
                  </h3>
                  <p className="text-xs text-stone-600 mt-1">{chapter.subtitle}</p>
                  <p className="text-xs sm:text-[13px] text-[#3B2216] mt-3 leading-relaxed bg-white border border-stone-200/80 rounded-xl px-4 py-3">
                    {chapter.overview}
                  </p>
                </div>

                {/* Numbered Steps */}
                <div className="divide-y divide-stone-200">
                  {chapter.steps.map((step) => (
                    <article key={`${chapter.id}-${step.stepNumber}`} className="p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs font-bold text-[#8D5037] tabular-nums">
                            STEP {chapter.number}.{step.stepNumber}
                          </span>
                          <h4 className="text-base font-bold text-[#1E0F07]">{step.title}</h4>
                        </div>
                        <span className="text-[11px] font-semibold text-stone-500">
                          {step.audience === 'ceo' ? 'Accounts Team Login Only' : 'All Merchant Logins'}
                        </span>
                      </div>

                      {/* Where to Go & What to Press Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-stone-200 bg-[#FAF7F3] px-4 py-3">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8D5037]">
                            Where to Go
                          </div>
                          <div className="text-xs text-[#2B150A] mt-1 leading-relaxed">
                            {step.whereToGo}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[#E5CFC0] bg-[#FFF9F4] px-4 py-3">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8D5037]">
                            Exact Button / Control to Press
                          </div>
                          <div className="text-xs font-semibold text-[#1E0F07] mt-1 leading-relaxed">
                            {step.whatToPress}
                          </div>
                        </div>
                      </div>

                      {/* Exact Numbered Actions */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-2">
                          Exact Step-by-Step Instructions
                        </div>
                        <ol className="space-y-1.5 pl-5 list-decimal text-xs sm:text-[13px] text-[#2B150A] leading-relaxed">
                          {step.instructions.map((line, idx) => (
                            <li key={idx}>{line}</li>
                          ))}
                        </ol>
                      </div>

                      {/* Outcome & Optional Pro Tip */}
                      <div className="space-y-2">
                        <div className="rounded-xl bg-[#F4F9F5] border border-emerald-200/80 px-4 py-2.5 text-xs text-emerald-950 leading-relaxed flex items-start gap-2">
                          <ArrowRight className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>What happens next:</strong> {step.whatHappens}
                          </span>
                        </div>
                        {step.proTip && (
                          <div className="rounded-xl bg-[#FFFBF2] border border-amber-200/80 px-4 py-2.5 text-xs text-amber-950 leading-relaxed">
                            <strong>Pro Tip:</strong> {step.proTip}
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>

                {/* Chapter Checklist Footer */}
                {chapter.quickChecklist && chapter.quickChecklist.length > 0 && (
                  <div className="px-5 sm:px-6 py-4 bg-[#FBF7F1] border-t border-stone-200">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#8D5037] mb-2">
                      Chapter {chapter.number} Quick Checklist
                    </div>
                    <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                      {chapter.quickChecklist.map((item, idx) => (
                        <li key={idx} className="text-xs text-[#2B150A] flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            ))
          )}

          {/* Troubleshooting & FAQ Section */}
          {showFaqSection && (
            <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-stone-200 bg-[#FBF7F1]">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8D5037]">
                  Quick Answers &amp; Support
                </div>
                <h3 className="font-serif text-xl font-bold text-[#1E0F07] mt-0.5">
                  Frequently Asked Merchant Questions
                </h3>
              </div>
              <div className="divide-y divide-stone-200">
                {visibleFaqs.map((faq, idx) => (
                  <div key={idx} className="px-5 sm:px-6 py-4 space-y-1.5">
                    <div className="text-xs sm:text-sm font-bold text-[#1E0F07]">
                      Q{idx + 1}. {faq.question}
                    </div>
                    <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed">
                      {faq.answer}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
