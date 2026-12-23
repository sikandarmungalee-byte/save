import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useERP } from '../../context/ERPContext';
import { AdminLiveNewsItem, LiveNewsCategory } from '../../types/erp';
import { checkMerchantPortalAccess, evaluateDeliveryScheduleConstraint } from '../../utils/merchantRules';
import {
  Radio,
  Pause,
  Play,
  Plus,
  ChevronUp,
  ChevronDown,
  X,
  ArrowUpRight,
  Trash2,
  Power,
  Search,
  Megaphone,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Newspaper,
} from 'lucide-react';

interface AdminLiveNewsFooterProps {
  onSelectModule: (moduleId: string) => void;
  onSelectSubcategory: (moduleId: string, subcategoryId: string) => void;
}

type FeedFilterCategory =
  | 'ALL'
  | 'NEWS24'
  | 'BULLETIN'
  | 'ORDERS'
  | 'FINANCE'
  | 'DISPATCH'
  | 'STOCK'
  | 'PRODUCTION'
  | 'PORTAL';

interface News24Article {
  id: string;
  title: string;
  summary: string;
  url: string;
  section: string;
  publishedAt: string;
  source: string;
}

interface LiveFeedEntry {
  id: string;
  tag: Exclude<FeedFilterCategory, 'ALL'>;
  priority: 'normal' | 'urgent';
  title: string;
  detail: string;
  timestampIso?: string;
  targetModuleId?: string;
  targetSubcategoryId?: string;
  externalUrl?: string;
  sectionLabel?: string;
  isCustomBulletin?: boolean;
}

const JUMP_MODULE_OPTIONS: Array<{
  label: string;
  moduleId: string;
  subcategoryId?: string;
}> = [
  { label: 'No module link (Info only)', moduleId: '' },
  { label: 'Merchant Orders Inbox', moduleId: 'merchant-orders', subcategoryId: 'orders-all' },
  { label: 'Tax Invoices & Credit Control', moduleId: 'invoices', subcategoryId: 'all-invoices' },
  { label: 'Delivery Notes & Dispatch', moduleId: 'delivery-notes', subcategoryId: 'all-delivery-notes' },
  { label: 'Stock & Inventory Status', moduleId: 'stock', subcategoryId: 'finished-goods-status' },
  { label: 'Production Lines & Batches', moduleId: 'production-line', subcategoryId: 'production-batches' },
  { label: 'Merchant Ordering Hours & MOQ', moduleId: 'merchant-controls', subcategoryId: 'merchant-hours-schedule' },
  { label: 'Payments & Receipts', moduleId: 'payments', subcategoryId: 'all-payments' },
  { label: 'Refunds & Credit Notes', moduleId: 'credit-notes', subcategoryId: 'all-credit-notes' },
];

const formatSouthAfricaTime = (date: Date): string => {
  try {
    return new Intl.DateTimeFormat('en-ZA', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Africa/Johannesburg',
    }).format(date);
  } catch {
    return date.toTimeString().slice(0, 5);
  }
};

const formatRelativeOrTime = (iso?: string): string => {
  if (!iso) return 'Live';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Live';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  try {
    return new Date(ts).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  } catch {
    return 'Recent';
  }
};

const mapBulletinCategoryToTag = (category: LiveNewsCategory): LiveFeedEntry['tag'] => {
  switch (category) {
    case 'DISPATCH':
      return 'DISPATCH';
    case 'FINANCE':
      return 'FINANCE';
    case 'PRODUCTION':
      return 'PRODUCTION';
    case 'ALERT':
      return 'STOCK';
    case 'ANNOUNCEMENT':
    default:
      return 'BULLETIN';
  }
};

const getTagTextColor = (tag: LiveFeedEntry['tag'], priority: 'normal' | 'urgent'): string => {
  if (priority === 'urgent') return 'text-red-400';
  switch (tag) {
    case 'NEWS24':
      return 'text-sky-300';
    case 'ORDERS':
      return 'text-amber-300';
    case 'FINANCE':
      return 'text-red-300';
    case 'DISPATCH':
      return 'text-cyan-300';
    case 'STOCK':
      return 'text-orange-300';
    case 'PRODUCTION':
      return 'text-emerald-300';
    case 'PORTAL':
      return 'text-[#E0A282]';
    case 'BULLETIN':
    default:
      return 'text-[#DE9E74]';
  }
};

const getLightBadgeTextColor = (tag: LiveFeedEntry['tag'], priority: 'normal' | 'urgent'): string => {
  if (priority === 'urgent') return 'text-red-700';
  switch (tag) {
    case 'NEWS24':
      return 'text-sky-700';
    case 'ORDERS':
      return 'text-amber-800';
    case 'FINANCE':
      return 'text-red-700';
    case 'DISPATCH':
      return 'text-cyan-800';
    case 'STOCK':
      return 'text-orange-800';
    case 'PRODUCTION':
      return 'text-emerald-800';
    case 'PORTAL':
      return 'text-[#9d4d32]';
    case 'BULLETIN':
    default:
      return 'text-[#6D3B22]';
  }
};

export const AdminLiveNewsFooter: React.FC<AdminLiveNewsFooterProps> = ({
  onSelectModule,
  onSelectSubcategory,
}) => {
  const {
    merchantOrders,
    invoices,
    deliveryNotes,
    stockItemStatuses,
    products,
    productionBatches,
    payments,
    creditNotes,
    quotations,
    merchantSettings,
    liveNews,
    addLiveNewsItem,
    toggleLiveNewsItem,
    deleteLiveNewsItem,
    syncStatus,
    company,
  } = useERP();

  const currency = company?.currency || 'R';

  const [isPaused, setIsPaused] = useState(false);
  const [tickerSourceMode, setTickerSourceMode] = useState<'ALL' | 'NEWS24' | 'ERP'>('ALL');
  const [activeFilter, setActiveFilter] = useState<FeedFilterCategory>('ALL');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'feed' | 'manage'>('feed');
  const [searchTerm, setSearchTerm] = useState('');
  const [nowClock, setNowClock] = useState(() => new Date());
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  // Live News24 headlines state
  const [news24Articles, setNews24Articles] = useState<News24Article[]>([]);
  const [news24FetchedAt, setNews24FetchedAt] = useState<string | null>(null);
  const [news24Loading, setNews24Loading] = useState(false);
  const [news24Error, setNews24Error] = useState<string | null>(null);

  // Compose bulletin state
  const [titleInput, setTitleInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<LiveNewsCategory>('ANNOUNCEMENT');
  const [priorityInput, setPriorityInput] = useState<'normal' | 'urgent'>('normal');
  const [jumpModuleInput, setJumpModuleInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadNews24Feed = useCallback(async (forceRefresh = false) => {
    setNews24Loading(true);
    setNews24Error(null);
    try {
      const endpoint = forceRefresh ? '/api/news/news24?refresh=1' : '/api/news/news24';
      const res = await fetch(endpoint);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `News24 feed error (${res.status})`);
      }
      if (Array.isArray(data?.articles)) {
        setNews24Articles(data.articles);
      }
      if (data?.fetchedAt) {
        setNews24FetchedAt(data.fetchedAt);
      }
    } catch (err: any) {
      setNews24Error(err?.message || 'Unable to load News24 headlines right now.');
    } finally {
      setNews24Loading(false);
    }
  }, []);

  // Load live News24 feed on mount and refresh every 3 minutes
  useEffect(() => {
    loadNews24Feed(false);
    const newsTimer = window.setInterval(() => {
      loadNews24Feed(false);
    }, 180000);
    return () => window.clearInterval(newsTimer);
  }, [loadNews24Feed]);

  // Keep live SAST clock fresh every 30s
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowClock(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Close drawer with Escape
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen]);

  const timeString = useMemo(() => formatSouthAfricaTime(nowClock), [nowClock]);

  // Build unified live feed: Admin Bulletins + Live ERP Operations + Live News24 Wire
  const liveFeed = useMemo<LiveFeedEntry[]>(() => {
    const erpAndBulletins: LiveFeedEntry[] = [];

    // 1. Admin-published live bulletins (active only)
    const activeBulletins = (liveNews || []).filter((b) => b.active);
    activeBulletins.forEach((b) => {
      erpAndBulletins.push({
        id: b.id,
        tag: mapBulletinCategoryToTag(b.category),
        priority: b.priority,
        title: b.title,
        detail: b.message,
        timestampIso: b.createdAt,
        targetModuleId: b.targetModuleId,
        targetSubcategoryId: b.targetSubcategoryId,
        isCustomBulletin: true,
      });
    });

    // 2. Pending & Preparing Merchant Orders
    const pendingOrders = (merchantOrders || []).filter((o) => o.status === 'PENDING');
    if (pendingOrders.length > 0) {
      const latestPending = pendingOrders[0];
      const pendingValue = pendingOrders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);
      erpAndBulletins.push({
        id: `orders-pending-${pendingOrders.length}`,
        tag: 'ORDERS',
        priority: 'urgent',
        title: `${pendingOrders.length} Pending Merchant Order${pendingOrders.length > 1 ? 's' : ''}`,
        detail: `Latest: ${latestPending.merchantName || 'Merchant'} (${latestPending.orderNumber}) · ${currency}${pendingValue.toLocaleString('en-ZA')}`,
        timestampIso: latestPending.createdAt,
        targetModuleId: 'merchant-orders',
        targetSubcategoryId: 'orders-pending',
      });
    }

    const preparingOrders = (merchantOrders || []).filter((o) => o.status === 'ACCEPTED' || o.status === 'PREPARING');
    if (preparingOrders.length > 0) {
      erpAndBulletins.push({
        id: `orders-prep-${preparingOrders.length}`,
        tag: 'ORDERS',
        priority: 'normal',
        title: `${preparingOrders.length} Merchant Order${preparingOrders.length > 1 ? 's' : ''} in Preparation`,
        detail: `${preparingOrders[0].merchantName || 'Merchant'} (${preparingOrders[0].orderNumber}) queued for bakery fulfillment`,
        timestampIso: preparingOrders[0].createdAt,
        targetModuleId: 'merchant-orders',
        targetSubcategoryId: 'orders-preparing',
      });
    }

    // 3. Module 23 Ordering Window & Next-Day Delivery Cutoff live state
    const accessEval = checkMerchantPortalAccess(merchantSettings, { role: 'merchant' }, nowClock, 'order');
    const nextDayEval = evaluateDeliveryScheduleConstraint({
      settings: merchantSettings,
      user: { role: 'merchant' },
      now: nowClock,
    });
    erpAndBulletins.push({
      id: 'portal-ordering-window',
      tag: 'PORTAL',
      priority: accessEval.orderingAllowed ? 'normal' : 'urgent',
      title: accessEval.orderingAllowed ? 'Merchant Ordering Window OPEN' : 'Merchant Ordering Window CLOSED',
      detail: `${accessEval.todayWindowText} · Next-day cutoff ${nextDayEval.cutoffTime || merchantSettings.nextDayCutoffTime || '14:00'}`,
      targetModuleId: 'merchant-controls',
      targetSubcategoryId: 'merchant-hours-schedule',
    });

    // 4. Overdue & Unpaid Tax Invoices
    const overdueInvoices = (invoices || []).filter((i) => i.status === 'Overdue');
    if (overdueInvoices.length > 0) {
      const overdueTotal = overdueInvoices.reduce((acc, i) => acc + (Number(i.balanceDue) || 0), 0);
      erpAndBulletins.push({
        id: `finance-overdue-${overdueInvoices.length}`,
        tag: 'FINANCE',
        priority: 'urgent',
        title: `${overdueInvoices.length} Overdue Tax Invoice${overdueInvoices.length > 1 ? 's' : ''}`,
        detail: `${currency}${overdueTotal.toLocaleString('en-ZA')} overdue receivables requiring follow-up`,
        timestampIso: overdueInvoices[0].createdAt,
        targetModuleId: 'invoices',
        targetSubcategoryId: 'overdue-invoices',
      });
    }

    const unpaidInvoices = (invoices || []).filter((i) => i.balanceDue > 0 && i.status !== 'Overdue');
    if (unpaidInvoices.length > 0) {
      const unpaidTotal = unpaidInvoices.reduce((acc, i) => acc + (Number(i.balanceDue) || 0), 0);
      erpAndBulletins.push({
        id: `finance-unpaid-${unpaidInvoices.length}`,
        tag: 'FINANCE',
        priority: 'normal',
        title: `${unpaidInvoices.length} Open Receivable${unpaidInvoices.length > 1 ? 's' : ''}`,
        detail: `${currency}${unpaidTotal.toLocaleString('en-ZA')} awaiting settlement across active accounts`,
        timestampIso: unpaidInvoices[0].createdAt,
        targetModuleId: 'invoices',
        targetSubcategoryId: 'unpaid-invoices',
      });
    }

    const activeCredits = (creditNotes || []).filter((cn) => cn.status !== 'Voided');
    if (activeCredits.length > 0) {
      const latestCN = activeCredits[0];
      const totalCredited = activeCredits.reduce((acc, cn) => acc + (Number(cn.grandTotal) || 0), 0);
      erpAndBulletins.push({
        id: `finance-credits-${activeCredits.length}`,
        tag: 'FINANCE',
        priority: 'normal',
        title: `${activeCredits.length} Credit Note${activeCredits.length > 1 ? 's' : ''} / Refund${activeCredits.length > 1 ? 's' : ''} Issued`,
        detail: `Latest: ${latestCN.creditNoteNumber} for ${latestCN.customerName} (-${currency}${latestCN.grandTotal.toFixed(2)}) · Total -${currency}${totalCredited.toLocaleString('en-ZA')}`,
        timestampIso: latestCN.createdAt,
        targetModuleId: 'credit-notes',
        targetSubcategoryId: 'all-credit-notes',
      });
    }

    // 5. Deliveries in Transit
    const inTransit = (deliveryNotes || []).filter((d) => d.status === 'In Transit');
    if (inTransit.length > 0) {
      erpAndBulletins.push({
        id: `dispatch-transit-${inTransit.length}`,
        tag: 'DISPATCH',
        priority: 'normal',
        title: `${inTransit.length} Fleet Dispatch${inTransit.length > 1 ? 'es' : ''} in Transit`,
        detail: `Latest: ${inTransit[0].deliveryNoteNumber} to ${inTransit[0].customerName || 'Store Branch'} awaiting POD`,
        timestampIso: inTransit[0].dispatchDate || inTransit[0].createdAt,
        targetModuleId: 'delivery-notes',
        targetSubcategoryId: 'in-transit-deliveries',
      });
    }

    // 6. Stock Alerts
    const outOfStockStatuses = (stockItemStatuses || []).filter(
      (s) => s.isFinished || Number(s.quantityOnHand) <= 0
    );
    const zeroStockProducts = (products || []).filter((p) => Number(p.stockOnHand) <= 0);
    const totalOutCount = outOfStockStatuses.length + zeroStockProducts.length;
    if (totalOutCount > 0) {
      const sampleName =
        outOfStockStatuses[0]?.name || zeroStockProducts[0]?.name || 'Bakery SKU';
      erpAndBulletins.push({
        id: `stock-out-${totalOutCount}`,
        tag: 'STOCK',
        priority: 'urgent',
        title: `${totalOutCount} Out-of-Stock Alert${totalOutCount > 1 ? 's' : ''}`,
        detail: `${sampleName}${totalOutCount > 1 ? ` and ${totalOutCount - 1} other item(s)` : ''} depleted`,
        targetModuleId: 'stock',
        targetSubcategoryId: 'finished-out-of-stock',
      });
    }

    // 7. Active Production Batches
    const activeBatches = (productionBatches || []).filter(
      (b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED'
    );
    if (activeBatches.length > 0) {
      const topBatch = activeBatches[0];
      erpAndBulletins.push({
        id: `prod-active-${activeBatches.length}`,
        tag: 'PRODUCTION',
        priority: 'normal',
        title: `${activeBatches.length} Active Production Batch${activeBatches.length > 1 ? 'es' : ''}`,
        detail: `${topBatch.batchNumber} · ${topBatch.targetProductName} (${topBatch.plannedQuantity} packs planned)`,
        timestampIso: topBatch.startTime || topBatch.createdAt,
        targetModuleId: 'production-line',
        targetSubcategoryId: 'production-batches',
      });
    }

    // 8. Latest Payment & Pending Quotations
    if ((payments || []).length > 0) {
      const latestPay = payments[0];
      erpAndBulletins.push({
        id: `payment-latest-${latestPay.id}`,
        tag: 'FINANCE',
        priority: 'normal',
        title: `Latest Receipt ${latestPay.paymentNumber}`,
        detail: `${currency}${(Number(latestPay.amount) || 0).toLocaleString('en-ZA')} from ${latestPay.customerName || 'Client'} via ${latestPay.paymentMethod}`,
        timestampIso: latestPay.paymentDate || latestPay.createdAt,
        targetModuleId: 'payments',
        targetSubcategoryId: 'all-payments',
      });
    }

    const pendingQuotes = (quotations || []).filter((q) => q.status === 'Sent' || q.status === 'Accepted');
    if (pendingQuotes.length > 0) {
      erpAndBulletins.push({
        id: `quotes-open-${pendingQuotes.length}`,
        tag: 'FINANCE',
        priority: 'normal',
        title: `${pendingQuotes.length} Open Quotation${pendingQuotes.length > 1 ? 's' : ''}`,
        detail: `Ready for client approval or invoice conversion`,
        timestampIso: pendingQuotes[0].createdAt,
        targetModuleId: 'quotations',
        targetSubcategoryId: 'pending-quotes',
      });
    }

    // Sort ERP & custom bulletins (custom + urgent first)
    erpAndBulletins.sort((a, b) => {
      if (a.isCustomBulletin && !b.isCustomBulletin) return -1;
      if (!a.isCustomBulletin && b.isCustomBulletin) return 1;
      if (a.priority === 'urgent' && b.priority !== 'urgent') return -1;
      if (a.priority !== 'urgent' && b.priority === 'urgent') return 1;
      return 0;
    });

    // 9. Live News24 South Africa Headlines
    const news24Entries: LiveFeedEntry[] = (news24Articles || []).map((art) => ({
      id: art.id,
      tag: 'NEWS24',
      priority: 'normal',
      title: art.title,
      detail: `${art.section} · ${formatRelativeOrTime(art.publishedAt)}`,
      timestampIso: art.publishedAt,
      externalUrl: art.url,
      sectionLabel: art.section,
    }));

    // Prioritize custom bulletins & urgent ERP alerts at the very front, then News24 headlines, then remaining ERP status
    const topPriorityErp = erpAndBulletins.filter((i) => i.isCustomBulletin || i.priority === 'urgent');
    const restErp = erpAndBulletins.filter((i) => !i.isCustomBulletin && i.priority !== 'urgent');

    return [...topPriorityErp, ...news24Entries, ...restErp];
  }, [
    liveNews,
    merchantOrders,
    merchantSettings,
    nowClock,
    invoices,
    deliveryNotes,
    stockItemStatuses,
    products,
    productionBatches,
    payments,
    creditNotes,
    quotations,
    news24Articles,
    currency,
  ]);

  const filteredTickerItems = useMemo(() => {
    if (tickerSourceMode === 'NEWS24') {
      return liveFeed.filter((item) => item.tag === 'NEWS24');
    }
    if (tickerSourceMode === 'ERP') {
      return liveFeed.filter((item) => item.tag !== 'NEWS24');
    }
    return liveFeed;
  }, [liveFeed, tickerSourceMode]);

  const drawerFilteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return liveFeed.filter((item) => {
      if (activeFilter !== 'ALL' && item.tag !== activeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.tag.toLowerCase().includes(q) ||
        (item.sectionLabel || '').toLowerCase().includes(q)
      );
    });
  }, [liveFeed, activeFilter, searchTerm]);

  const handleFeedItemClick = (item: LiveFeedEntry) => {
    if (item.targetModuleId && item.targetSubcategoryId) {
      setIsDrawerOpen(false);
      onSelectSubcategory(item.targetModuleId, item.targetSubcategoryId);
    } else if (item.targetModuleId) {
      setIsDrawerOpen(false);
      onSelectModule(item.targetModuleId);
    } else if (item.tag === 'NEWS24') {
      setActiveFilter('NEWS24');
      setSelectedEntryId(item.id);
      setDrawerTab('feed');
      setIsDrawerOpen(true);
    } else {
      setDrawerTab('feed');
      setIsDrawerOpen(true);
    }
  };

  const handleOpenPostModal = () => {
    setFormFeedback(null);
    setDrawerTab('manage');
    setIsDrawerOpen(true);
  };

  const handlePublishBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim() || !messageInput.trim()) {
      setFormFeedback({ type: 'error', text: 'Headline and bulletin message are required.' });
      return;
    }

    const selectedJump = JUMP_MODULE_OPTIONS.find((opt) => opt.moduleId === jumpModuleInput);
    setIsSubmitting(true);
    setFormFeedback(null);
    try {
      await addLiveNewsItem({
        title: titleInput,
        message: messageInput,
        category: categoryInput,
        priority: priorityInput,
        targetModuleId: selectedJump?.moduleId || undefined,
        targetSubcategoryId: selectedJump?.subcategoryId || undefined,
      });
      setTitleInput('');
      setMessageInput('');
      setCategoryInput('ANNOUNCEMENT');
      setPriorityInput('normal');
      setJumpModuleInput('');
      setFormFeedback({ type: 'success', text: 'Bulletin published live across Admin ERP.' });
    } catch {
      setFormFeedback({ type: 'error', text: 'Unable to publish bulletin right now.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeBulletinsCount = (liveNews || []).filter((b) => b.active).length;
  const syncLabel =
    syncStatus === 'synced' ? 'Synced' : syncStatus === 'syncing' ? 'Syncing' : 'Offline';

  return (
    <>
      <footer
        aria-label="Admin Live News & News24 Ticker"
        className="md:sticky md:bottom-0 z-30 no-print bg-[#1E0F07] text-[#FFF8F0] border-t border-[#3A2215] shadow-[0_-4px_20px_rgba(24,10,4,0.18)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-[1600px] mx-auto min-h-[44px] px-3 sm:px-5 flex items-center gap-2.5 sm:gap-3">
          {/* Left: Live News & News24 Indicator */}
          <button
            type="button"
            onClick={() => {
              setSelectedEntryId(null);
              setDrawerTab('feed');
              setIsDrawerOpen((prev) => !prev);
            }}
            className="shrink-0 flex items-center gap-2 pr-2.5 sm:pr-3 border-r border-[#3A2215] text-left hover:opacity-90 transition-opacity cursor-pointer"
            title="Open Live News24 & ERP Wire"
          >
            <Radio className="w-3.5 h-3.5 text-[#DE9E74] shrink-0" />
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#DE9E74] whitespace-nowrap">
              News24 · Live
            </span>
            <span className="hidden lg:inline text-[11px] text-[#E8D5C4]/75 font-mono tabular-nums whitespace-nowrap">
              · {timeString} SAST · {syncLabel}
            </span>
          </button>

          {/* Compact Source Switcher (Desktop/Tablet) */}
          <div className="hidden md:inline-flex items-center bg-[#2A150B] p-0.5 rounded-md border border-[#3A2215] shrink-0">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'NEWS24', label: 'News24' },
                { id: 'ERP', label: 'ERP' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTickerSourceMode(mode.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tickerSourceMode === mode.id
                    ? 'bg-[#CC8468] text-white'
                    : 'text-[#E8D5C4]/80 hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Center: Continuous Scrolling Live Wire */}
          <div className="flex-1 min-w-0 relative overflow-hidden savoure-news-marquee-wrap">
            <div className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[#1E0F07] to-transparent z-10" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#1E0F07] to-transparent z-10" />

            {filteredTickerItems.length === 0 ? (
              <div className="px-4 text-xs text-[#E8D5C4]/80 truncate">
                {news24Loading && tickerSourceMode === 'NEWS24'
                  ? 'Loading live News24 South Africa headlines...'
                  : 'No active updates in this feed · Switch source or Post a bulletin'}
              </div>
            ) : (
              <div
                className={`savoure-news-marquee ${
                  isPaused ? 'savoure-news-paused' : ''
                }`}
                style={{
                  animationDuration: `${Math.max(
                    110,
                    Math.round(
                      filteredTickerItems.reduce(
                        (sum, item) =>
                          sum +
                          (item.tag?.length || 0) +
                          (item.title?.length || 0) +
                          (item.detail?.length || 0) +
                          14,
                        0
                      ) * 0.22
                    )
                  )}s`,
                }}
              >
                {[0, 1].map((dupIdx) => (
                  <div
                    key={dupIdx}
                    aria-hidden={dupIdx === 1}
                    className="inline-flex items-center shrink-0"
                  >
                    {filteredTickerItems.map((item) => (
                      <button
                        key={`${dupIdx}-${item.id}`}
                        type="button"
                        onClick={() => handleFeedItemClick(item)}
                        tabIndex={dupIdx === 1 ? -1 : 0}
                        className="inline-flex items-center gap-2 px-3 py-1 text-xs text-[#FFF8F0] hover:text-[#DE9E74] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span
                          className={`font-mono text-[10px] font-bold tracking-wider uppercase ${getTagTextColor(
                            item.tag,
                            item.priority
                          )}`}
                        >
                          {item.priority === 'urgent' ? `URGENT · ${item.tag}` : item.tag}
                        </span>
                        <span className="font-semibold">{item.title}</span>
                        <span className="text-[#E8D5C4]/80 font-normal">
                          · {item.detail}
                        </span>
                        <span className="text-[#DE9E74]/40 pl-2" aria-hidden="true">
                          /
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Controls: Pause/Play, Feed Drawer, Broadcast Bulletin */}
          <div className="shrink-0 flex items-center gap-1.5 pl-2 border-l border-[#3A2215]">
            <button
              type="button"
              onClick={() => setIsPaused((prev) => !prev)}
              aria-label={isPaused ? 'Resume live news ticker' : 'Pause live news ticker'}
              title={isPaused ? 'Resume ticker' : 'Pause ticker'}
              className="p-1.5 rounded-lg text-[#E8D5C4] hover:text-white hover:bg-[#2F180C] transition-colors cursor-pointer"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedEntryId(null);
                setDrawerTab('feed');
                setIsDrawerOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2F180C] hover:bg-[#3F2212] border border-[#4E2B19] text-[11px] font-semibold text-[#FFF8F0] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              title="Open full News24 & Admin ERP Live Wire"
            >
              <span className="font-mono tabular-nums text-[#DE9E74]">{liveFeed.length}</span>
              <span className="hidden sm:inline">Wire</span>
              {isDrawerOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#DE9E74]" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-[#DE9E74]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenPostModal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#CC8468] hover:bg-[#b86643] text-[11px] font-semibold text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              title="Publish or manage live admin news bulletins"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Post</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Expandable News24 & Admin Live Wire Console Drawer */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 no-print flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setIsDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="News24 and Admin ERP Live Wire"
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] bg-white text-[#2B150A] rounded-t-2xl sm:rounded-2xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#1E0F07] text-[#FFF8F0] px-5 py-4 flex items-center justify-between gap-4 border-b border-[#3A2215]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Newspaper className="w-4 h-4 text-[#DE9E74] shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-serif text-base font-bold leading-tight truncate">
                    News24 Live & Admin ERP Wire
                  </h2>
                  <p className="text-[11px] text-[#E8D5C4]/80 font-mono tabular-nums truncate">
                    {news24Articles.length} News24 stories · {activeBulletinsCount} bulletin{activeBulletinsCount === 1 ? '' : 's'} · {news24FetchedAt ? `Updated ${formatRelativeOrTime(news24FetchedAt)}` : syncLabel}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => loadNews24Feed(true)}
                  disabled={news24Loading}
                  title="Refresh live News24 feed"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2F180C] hover:bg-[#3F2212] border border-[#4E2B19] text-xs font-semibold text-[#E8D5C4] hover:text-white disabled:opacity-50 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${news24Loading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>

                <div className="flex items-center bg-[#2F180C] p-0.5 rounded-lg border border-[#4E2B19]">
                  <button
                    type="button"
                    onClick={() => setDrawerTab('feed')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      drawerTab === 'feed'
                        ? 'bg-[#CC8468] text-white'
                        : 'text-[#E8D5C4] hover:text-white'
                    }`}
                  >
                    Live Wire
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab('manage')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      drawerTab === 'manage'
                        ? 'bg-[#CC8468] text-white'
                        : 'text-[#E8D5C4] hover:text-white'
                    }`}
                  >
                    Bulletins ({(liveNews || []).length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  aria-label="Close Live News modal"
                  className="p-1.5 rounded-lg text-[#E8D5C4] hover:text-white hover:bg-[#2F180C] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {drawerTab === 'feed' ? (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Filter & Search Bar */}
                <div className="px-5 py-3 border-b border-stone-200 bg-stone-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'NEWS24', label: `News24 (${news24Articles.length})` },
                        { id: 'BULLETIN', label: 'Bulletins' },
                        { id: 'ORDERS', label: 'Orders' },
                        { id: 'FINANCE', label: 'Finance' },
                        { id: 'DISPATCH', label: 'Dispatch' },
                        { id: 'STOCK', label: 'Stock' },
                        { id: 'PRODUCTION', label: 'Production' },
                        { id: 'PORTAL', label: 'Portal' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSelectedEntryId(null);
                          setActiveFilter(tab.id);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          activeFilter === tab.id
                            ? 'bg-[#391E0F] text-white'
                            : 'text-stone-600 hover:bg-stone-200/70'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-48 shrink-0">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Filter wire..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                    />
                  </div>
                </div>

                {news24Error && (activeFilter === 'ALL' || activeFilter === 'NEWS24') && (
                  <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                    <span>{news24Error}</span>
                    <button
                      type="button"
                      onClick={() => loadNews24Feed(true)}
                      className="font-semibold underline hover:no-underline shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Live Feed Items List */}
                <div className="flex-1 overflow-y-auto divide-y divide-stone-200">
                  {drawerFilteredItems.length === 0 ? (
                    <div className="py-12 px-6 text-center space-y-2">
                      <p className="font-serif text-sm font-bold text-[#2B150A]">
                        {news24Loading && activeFilter === 'NEWS24'
                          ? 'Fetching latest News24 stories...'
                          : 'No matching live wire items'}
                      </p>
                      <p className="text-xs text-stone-500">
                        Try switching filters, refreshing the feed, or posting an Admin bulletin.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFilter('ALL');
                          setSearchTerm('');
                          setSelectedEntryId(null);
                        }}
                        className="mt-2 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-[#2B150A] cursor-pointer"
                      >
                        Show All Items
                      </button>
                    </div>
                  ) : (
                    drawerFilteredItems.map((item) => {
                      const isSelected = selectedEntryId === item.id;
                      const matchingArticle =
                        item.tag === 'NEWS24'
                          ? news24Articles.find((a) => a.id === item.id)
                          : undefined;

                      return (
                        <div
                          key={item.id}
                          className={`px-5 py-3.5 transition-colors flex items-start justify-between gap-4 ${
                            isSelected ? 'bg-[#FAF7F2]' : 'hover:bg-stone-50/80'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 text-[11px] flex-wrap">
                              <span
                                className={`font-mono font-bold uppercase tracking-wide ${getLightBadgeTextColor(
                                  item.tag,
                                  item.priority
                                )}`}
                              >
                                {item.priority === 'urgent' ? `Urgent · ${item.tag}` : item.tag}
                              </span>
                              {item.sectionLabel && (
                                <>
                                  <span className="text-stone-400" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-stone-600 font-medium">{item.sectionLabel}</span>
                                </>
                              )}
                              <span className="text-stone-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-stone-500 font-mono tabular-nums">
                                {formatRelativeOrTime(item.timestampIso)}
                              </span>
                              {item.isCustomBulletin && (
                                <>
                                  <span className="text-stone-400" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-[#9d4d32] font-medium">Admin Bulletin</span>
                                </>
                              )}
                            </div>

                            <h3 className="text-sm font-semibold text-[#2B150A] leading-snug">
                              {item.title}
                            </h3>

                            {matchingArticle?.summary ? (
                              <p className="text-xs text-stone-600 leading-relaxed">
                                {matchingArticle.summary}
                              </p>
                            ) : (
                              item.tag !== 'NEWS24' && (
                                <p className="text-xs text-stone-600 leading-relaxed">
                                  {item.detail}
                                </p>
                              )
                            )}
                          </div>

                          {item.targetModuleId ? (
                            <button
                              type="button"
                              onClick={() => handleFeedItemClick(item)}
                              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2] text-xs font-semibold text-[#391E0F] whitespace-nowrap transition-colors cursor-pointer"
                            >
                              <span>Open</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          ) : item.externalUrl ? (
                            <a
                              href={item.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2] text-xs font-semibold text-[#391E0F] whitespace-nowrap transition-colors"
                            >
                              <span>News24</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* Post & Manage Custom Bulletins */
              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                <form
                  onSubmit={handlePublishBulletin}
                  className="bg-[#FAF7F2] border border-stone-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-[#9d4d32]" />
                      <h3 className="font-serif text-sm font-bold text-[#2B150A]">
                        Publish Live Footer Bulletin
                      </h3>
                    </div>
                    <span className="text-[11px] text-stone-500">
                      Synced across Admin ERP sessions
                    </span>
                  </div>

                  {formFeedback && (
                    <div
                      className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 border ${
                        formFeedback.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {formFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{formFeedback.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Headline
                      </label>
                      <input
                        type="text"
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                        placeholder="e.g. Friday Truck 2 Departure Delayed"
                        maxLength={90}
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Category
                        </label>
                        <select
                          value={categoryInput}
                          onChange={(e) => setCategoryInput(e.target.value as LiveNewsCategory)}
                          className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                        >
                          <option value="ANNOUNCEMENT">Announcement</option>
                          <option value="DISPATCH">Dispatch</option>
                          <option value="FINANCE">Finance</option>
                          <option value="PRODUCTION">Production</option>
                          <option value="ALERT">Stock / Alert</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Priority
                        </label>
                        <select
                          value={priorityInput}
                          onChange={(e) => setPriorityInput(e.target.value as 'normal' | 'urgent')}
                          className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                        >
                          <option value="normal">Normal</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Ticker Message
                    </label>
                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder="Concise operational details displayed in the Admin footer..."
                      maxLength={180}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Optional Module Link (on click)
                      </label>
                      <select
                        value={jumpModuleInput}
                        onChange={(e) => setJumpModuleInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#CC8468]"
                      >
                        {JUMP_MODULE_OPTIONS.map((opt) => (
                          <option key={opt.moduleId || 'none'} value={opt.moduleId}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-4 py-2 rounded-lg bg-[#391E0F] hover:bg-[#2B150A] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      {isSubmitting ? 'Publishing...' : 'Publish to Footer'}
                    </button>
                  </div>
                </form>

                {/* Saved Bulletins List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#2B150A] uppercase tracking-wider">
                    Saved Admin Bulletins ({(liveNews || []).length})
                  </h4>
                  {(liveNews || []).length === 0 ? (
                    <p className="text-xs text-stone-500 py-4 border border-dashed border-stone-200 rounded-xl text-center">
                      No custom bulletins posted yet. Live News24 South Africa headlines and ERP updates stream automatically in the footer.
                    </p>
                  ) : (
                    <div className="border border-stone-200 rounded-xl divide-y divide-stone-200 overflow-hidden">
                      {(liveNews || []).map((item: AdminLiveNewsItem) => (
                        <div
                          key={item.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 bg-white"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[11px]">
                              <span
                                className={`font-mono font-bold uppercase ${
                                  item.priority === 'urgent' ? 'text-red-700' : 'text-[#9d4d32]'
                                }`}
                              >
                                {item.priority === 'urgent' ? 'URGENT' : item.category}
                              </span>
                              <span className="text-stone-400">·</span>
                              <span className={item.active ? 'text-emerald-700 font-semibold' : 'text-stone-400'}>
                                {item.active ? 'Broadcasting' : 'Paused'}
                              </span>
                              <span className="text-stone-400">·</span>
                              <span className="text-stone-500 font-mono tabular-nums">
                                {item.createdBy} · {formatRelativeOrTime(item.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#2B150A] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-stone-600 truncate">{item.message}</p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleLiveNewsItem(item.id)}
                              title={item.active ? 'Pause broadcast' : 'Resume broadcast'}
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                item.active
                                  ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  : 'border-stone-200 text-stone-500 hover:bg-stone-100'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteLiveNewsItem(item.id)}
                              title="Delete bulletin"
                              className="p-1.5 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
