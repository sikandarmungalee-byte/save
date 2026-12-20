import React, { useMemo, useState } from 'react';
import { useERP } from '../context/ERPContext';
import {
  CustomerEnquiry,
  EnquiryCustomerType,
  EnquiryStatus,
  SupplyFormatOption,
} from '../types/erp';
import {
  Inbox,
  Search,
  Plus,
  X,
  Eye,
  Trash2,
  Printer,
  Snowflake,
  Leaf,
  Package,
  Building2,
  Mail,
  Phone,
  MapPin,
  CheckCircle2,
  Clock,
  MessageSquare,
  AlertCircle,
  Layers,
  Filter,
} from 'lucide-react';

interface EnquiriesViewProps {
  initialFilter?: 'ALL' | 'NEW' | 'WHOLESALE_MOQ' | 'RETAIL_BELOW_MOQ' | 'FROZEN_RETAIL';
  initialOpenCreate?: boolean;
}

const CUSTOMER_TYPES: EnquiryCustomerType[] = [
  'Restaurant',
  'Retailer',
  'Home Business',
  'Business',
  'Individual',
];

const STATUS_OPTIONS: EnquiryStatus[] = ['NEW', 'REVIEWING', 'CONTACTED', 'QUOTED', 'CLOSED'];

const STATUS_BADGE_MAP: Record<EnquiryStatus, string> = {
  NEW: 'bg-amber-50 text-amber-800 border-amber-200',
  REVIEWING: 'bg-sky-50 text-sky-800 border-sky-200',
  CONTACTED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  QUOTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED: 'bg-stone-100 text-stone-600 border-stone-200',
};

export const EnquiriesView: React.FC<EnquiriesViewProps> = ({
  initialFilter = 'ALL',
  initialOpenCreate = false,
}) => {
  const {
    enquiries,
    products,
    merchantSettings,
    company,
    createEnquiry,
    updateEnquiryStatus,
    updateEnquiryNotes,
    deleteEnquiry,
  } = useERP();

  const [activeFilter, setActiveFilter] = useState<string>(initialFilter);
  const [statusFilter, setStatusFilter] = useState<'ALL' | EnquiryStatus>('ALL');
  const [segmentFilter, setSegmentFilter] = useState<'ALL' | EnquiryCustomerType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string | null>(null);
  const [printingEnquiry, setPrintingEnquiry] = useState<CustomerEnquiry | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Manual enquiry creation modal (strictly zero prices)
  const [showCreateModal, setShowCreateModal] = useState<boolean>(initialOpenCreate);
  const [isSaving, setIsSaving] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [customerType, setCustomerType] = useState<EnquiryCustomerType>('Restaurant');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [preferredFormat, setPreferredFormat] =
    useState<CustomerEnquiry['preferredSupplyFormat']>('Fresh');
  const [message, setMessage] = useState('');
  const [manualItems, setManualItems] = useState<
    Array<{
      productId?: string;
      sku?: string;
      productName: string;
      packSize?: string;
      quantity: number;
      supplyFormat: SupplyFormatOption;
    }>
  >([]);
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerQty, setPickerQty] = useState(10);
  const [pickerFormat, setPickerFormat] = useState<SupplyFormatOption>('Fresh');

  const selectedEnquiry = useMemo(
    () => (enquiries || []).find((e) => e.id === selectedEnquiryId) || null,
    [enquiries, selectedEnquiryId]
  );

  const openEnquiryDetail = (enq: CustomerEnquiry) => {
    setSelectedEnquiryId(enq.id);
    setNotesDraft(enq.staffNotes || '');
    setNotesSavedToast(false);
  };

  // KPI metrics (strictly quantities & counts — zero currency)
  const stats = useMemo(() => {
    const list = enquiries || [];
    const newCount = list.filter((e) => e.status === 'NEW').length;
    const wholesaleMoqCount = list.filter((e) => e.moqStatus === 'WHOLESALE_MOQ_MET').length;
    const belowMoqCount = list.filter((e) => e.moqStatus === 'BELOW_MOQ_RETAIL_PRICING').length;
    const frozenCount = list.filter(
      (e) =>
        e.preferredSupplyFormat === 'Frozen (Retail Distribution)' ||
        e.preferredSupplyFormat === 'Both / Mixed' ||
        e.items.some((i) => i.supplyFormat === 'Frozen (Retail Distribution)')
    ).length;
    const totalPacksRequested = list.reduce((sum, e) => sum + (e.totalPacks || 0), 0);
    return {
      total: list.length,
      newCount,
      wholesaleMoqCount,
      belowMoqCount,
      frozenCount,
      totalPacksRequested,
    };
  }, [enquiries]);

  const filteredEnquiries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return (enquiries || []).filter((e) => {
      if (activeFilter === 'NEW' && e.status !== 'NEW') return false;
      if (activeFilter === 'WHOLESALE_MOQ' && e.moqStatus !== 'WHOLESALE_MOQ_MET') return false;
      if (activeFilter === 'RETAIL_BELOW_MOQ' && e.moqStatus !== 'BELOW_MOQ_RETAIL_PRICING') {
        return false;
      }
      if (
        activeFilter === 'FROZEN_RETAIL' &&
        e.preferredSupplyFormat !== 'Frozen (Retail Distribution)' &&
        e.preferredSupplyFormat !== 'Both / Mixed' &&
        !e.items.some((i) => i.supplyFormat === 'Frozen (Retail Distribution)')
      ) {
        return false;
      }

      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (segmentFilter !== 'ALL' && e.customerType !== segmentFilter) return false;

      if (q) {
        const hay = [
          e.enquiryNumber,
          e.customerName,
          e.companyName,
          e.customerType,
          e.email,
          e.phone,
          e.deliveryArea,
          e.message,
          ...e.items.map((i) => `${i.productName} ${i.sku || ''}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enquiries, activeFilter, statusFilter, segmentFilter, searchQuery]);

  const handleAddManualItem = () => {
    const matched = products.find((p) => p.id === pickerProductId);
    if (!matched) return;
    setManualItems((prev) => [
      ...prev,
      {
        productId: matched.id,
        sku: matched.sku,
        productName: matched.name,
        packSize: matched.packSize,
        quantity: Math.max(1, Number(pickerQty) || 1),
        supplyFormat: pickerFormat,
      },
    ]);
    setPickerProductId('');
    setPickerQty(10);
  };

  const handleCreateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;
    setIsSaving(true);
    try {
      const created = await createEnquiry({
        source: 'Manual Entry',
        customerName: customerName.trim(),
        companyName: companyName.trim(),
        customerType,
        email: email.trim(),
        phone: phone.trim(),
        deliveryArea: deliveryArea.trim(),
        preferredSupplyFormat: preferredFormat,
        items: manualItems,
        message: message.trim(),
      });
      setShowCreateModal(false);
      setCustomerName('');
      setCompanyName('');
      setCustomerType('Restaurant');
      setEmail('');
      setPhone('');
      setDeliveryArea('');
      setPreferredFormat('Fresh');
      setMessage('');
      setManualItems([]);
      openEnquiryDetail(created);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedEnquiry) return;
    await updateEnquiryNotes(selectedEnquiry.id, notesDraft);
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 2200);
  };

  const handlePrintZeroPriceSheet = (enq: CustomerEnquiry) => {
    setPrintingEnquiry(enq);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#b86643]">
            <Inbox className="w-3.5 h-3.5" />
            <span>Website Cart & Trade Enquiries · Zero-Price Queue</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B150A] mt-1">
            Customer Enquiries
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 mt-1">
            Incoming product cart enquiries from Restaurants, Retailers, Home Businesses, Businesses,
            and Individuals. Strictly quantities, supply format, and live ERP MOQ status — no prices displayed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {merchantSettings.enforceMoq && (
            <div className="px-3.5 py-2 rounded-xl bg-[#faf6f1] border border-[#e6d6c6] text-xs text-[#3d2117]">
              <span className="font-semibold">Live ERP MOQ:</span>{' '}
              {merchantSettings.globalMinOrderQty > 0
                ? `${merchantSettings.globalMinOrderQty} total packs`
                : 'No order total cap'}
              {merchantSettings.globalMinLineQty > 0
                ? ` · ${merchantSettings.globalMinLineQty}/line`
                : ''}
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2B150A] text-white text-xs font-semibold hover:bg-[#3d2117] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Log Manual Enquiry</span>
          </button>
        </div>
      </div>

      {/* KPI Strip — Strictly Counts & Quantities (Zero Prices) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Total Enquiries
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-[#2B150A] tabular-nums">{stats.total}</span>
            <span className="text-[11px] text-stone-500 tabular-nums">
              {stats.totalPacksRequested.toLocaleString()} packs
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
            New / Awaiting Review
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-amber-800 tabular-nums">{stats.newCount}</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Wholesale MOQ Met
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-emerald-800 tabular-nums">
              {stats.wholesaleMoqCount}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#b86643]">
            Below MOQ (Retail Pricing)
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-[#2B150A] tabular-nums">
              {stats.belowMoqCount}
            </span>
            <AlertCircle className="w-4 h-4 text-[#b86643]" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
            Frozen Retail Distribution
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-sky-900 tabular-nums">
              {stats.frozenCount}
            </span>
            <Snowflake className="w-4 h-4 text-sky-600" />
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `All (${stats.total})` },
            { id: 'NEW', label: `New (${stats.newCount})` },
            { id: 'WHOLESALE_MOQ', label: `Wholesale MOQ Met (${stats.wholesaleMoqCount})` },
            { id: 'RETAIL_BELOW_MOQ', label: `Below MOQ · Retail Pricing (${stats.belowMoqCount})` },
            { id: 'FROZEN_RETAIL', label: `Frozen Retail Distribution (${stats.frozenCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-[#2B150A] text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by enquiry #, customer, business, area, or product..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <Filter className="w-4 h-4 text-stone-400 shrink-0" />
            <select
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#CC8468]"
            >
              <option value="ALL">All Customer Types</option>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#CC8468]"
            >
              <option value="ALL">All Statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Enquiries Table — Strictly Zero Prices */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        {filteredEnquiries.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#faf6f1] border border-[#e6d6c6] flex items-center justify-center mx-auto text-[#b86643]">
              <Inbox className="w-6 h-6" />
            </div>
            <h3 className="font-serif text-lg font-bold text-[#2B150A]">
              No Customer Enquiries Found
            </h3>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              When customers submit products through the public website Enquiry Cart or Contact
              pages, their enquiries appear here automatically with quantities, Fresh/Frozen supply
              format, and MOQ status — with zero prices shown.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <th className="py-3 px-4">Enquiry #</th>
                  <th className="py-3 px-4">Customer & Type</th>
                  <th className="py-3 px-4">Products Requested</th>
                  <th className="py-3 px-4">Supply Format</th>
                  <th className="py-3 px-4 text-right">Total Packs</th>
                  <th className="py-3 px-4">MOQ / Pricing Tier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {filteredEnquiries.map((enq) => (
                  <tr
                    key={enq.id}
                    className="hover:bg-[#faf7f4]/60 transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-mono font-bold text-[#2B150A]">{enq.enquiryNumber}</div>
                      <div className="text-[11px] text-stone-500 mt-0.5">
                        {new Date(enq.createdAt).toLocaleDateString('en-ZA', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="text-[10px] text-stone-400 mt-0.5">{enq.source}</div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-[#2B150A]">{enq.customerName}</div>
                      {enq.companyName && (
                        <div className="text-[11px] text-stone-600">{enq.companyName}</div>
                      )}
                      <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 text-[10px] font-semibold text-stone-700">
                        <Building2 className="w-3 h-3 text-[#b86643]" />
                        {enq.customerType}
                      </div>
                      {enq.deliveryArea && (
                        <div className="text-[11px] text-stone-500 mt-1 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-stone-400" />
                          {enq.deliveryArea}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top max-w-xs">
                      {enq.items.length === 0 ? (
                        <span className="text-stone-500 italic">General enquiry</span>
                      ) : (
                        <div className="space-y-1">
                          {enq.items.slice(0, 3).map((item) => (
                            <div key={item.id} className="flex items-center justify-between gap-2">
                              <span className="text-stone-800 truncate">{item.productName}</span>
                              <span className="font-mono font-semibold text-[#2B150A] shrink-0 tabular-nums">
                                × {item.quantity}
                              </span>
                            </div>
                          ))}
                          {enq.items.length > 3 && (
                            <div className="text-[10px] text-[#b86643] font-semibold">
                              +{enq.items.length - 3} more products
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {enq.preferredSupplyFormat === 'Frozen (Retail Distribution)' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-semibold">
                          <Snowflake className="w-3.5 h-3.5" />
                          Frozen Retail
                        </span>
                      ) : enq.preferredSupplyFormat === 'Both / Mixed' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 text-[11px] font-semibold">
                          <Layers className="w-3.5 h-3.5" />
                          Fresh & Frozen
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                          <Leaf className="w-3.5 h-3.5" />
                          Fresh Chilled
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right font-mono font-bold text-[#2B150A] tabular-nums">
                      {enq.totalPacks > 0 ? enq.totalPacks.toLocaleString() : '—'}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {enq.moqStatus === 'BELOW_MOQ_RETAIL_PRICING' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                          Below MOQ · Retail Pricing
                        </span>
                      ) : enq.moqStatus === 'WHOLESALE_MOQ_MET' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                          Wholesale MOQ Met
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 text-stone-700 text-[11px] font-medium">
                          General Enquiry
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <select
                        value={enq.status}
                        onChange={(ev) =>
                          updateEnquiryStatus(enq.id, ev.target.value as EnquiryStatus)
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer focus:outline-none ${STATUS_BADGE_MAP[enq.status]}`}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEnquiryDetail(enq)}
                          className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 hover:text-[#2B150A] cursor-pointer"
                          title="Inspect Enquiry"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintZeroPriceSheet(enq)}
                          className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 hover:text-[#2B150A] cursor-pointer"
                          title="Print Zero-Price Enquiry Sheet"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete enquiry ${enq.enquiryNumber}?`)) {
                              deleteEnquiry(enq.id);
                              if (selectedEnquiryId === enq.id) setSelectedEnquiryId(null);
                            }
                          }}
                          className="p-1.5 rounded-lg border border-stone-200 text-stone-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                          title="Delete Enquiry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Enquiry Detail Modal (Strictly Zero Prices) */}
      {selectedEnquiry && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedEnquiryId(null)}
        >
          <div
            className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#2B150A] text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#DE9E74] font-semibold">
                  Zero-Price Product Enquiry · Not a Confirmed Order
                </div>
                <h2 className="font-serif text-xl font-bold mt-0.5">
                  {selectedEnquiry.enquiryNumber} — {selectedEnquiry.customerName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEnquiryId(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Customer & Supply Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[#faf7f4] border border-[#e7d9c9] space-y-1.5 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#b86643]">
                    Customer Profile
                  </div>
                  <div className="text-sm font-bold text-[#2B150A]">
                    {selectedEnquiry.customerName}
                  </div>
                  {selectedEnquiry.companyName && (
                    <div className="text-stone-700 font-medium">{selectedEnquiry.companyName}</div>
                  )}
                  <div className="text-stone-600">
                    Segment: <strong className="text-[#2B150A]">{selectedEnquiry.customerType}</strong>
                  </div>
                  {selectedEnquiry.email && (
                    <div className="flex items-center gap-1.5 text-stone-600">
                      <Mail className="w-3.5 h-3.5 text-[#b86643]" />
                      <span>{selectedEnquiry.email}</span>
                    </div>
                  )}
                  {selectedEnquiry.phone && (
                    <div className="flex items-center gap-1.5 text-stone-600">
                      <Phone className="w-3.5 h-3.5 text-[#b86643]" />
                      <span>{selectedEnquiry.phone}</span>
                    </div>
                  )}
                  {selectedEnquiry.deliveryArea && (
                    <div className="flex items-center gap-1.5 text-stone-600">
                      <MapPin className="w-3.5 h-3.5 text-[#b86643]" />
                      <span>{selectedEnquiry.deliveryArea}</span>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-[#faf7f4] border border-[#e7d9c9] space-y-2 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#b86643]">
                    Enquiry Status & MOQ Classification
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-stone-600">Workflow Status</span>
                    <select
                      value={selectedEnquiry.status}
                      onChange={(e) =>
                        updateEnquiryStatus(selectedEnquiry.id, e.target.value as EnquiryStatus)
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${STATUS_BADGE_MAP[selectedEnquiry.status]}`}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-stone-600">Supply Format</span>
                    <span className="font-semibold text-[#2B150A]">
                      {selectedEnquiry.preferredSupplyFormat}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-stone-600">Total Packs Requested</span>
                    <span className="font-mono font-bold text-[#2B150A] tabular-nums">
                      {selectedEnquiry.totalPacks}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-[#e7d9c9]">
                    {selectedEnquiry.moqStatus === 'BELOW_MOQ_RETAIL_PRICING' ? (
                      <div className="text-[11px] font-semibold text-amber-800">
                        Below ERP MOQ — Applicable to Standard Retail Pricing
                      </div>
                    ) : selectedEnquiry.moqStatus === 'WHOLESALE_MOQ_MET' ? (
                      <div className="text-[11px] font-semibold text-emerald-800">
                        Meets ERP Wholesale MOQ Requirements
                      </div>
                    ) : (
                      <div className="text-[11px] text-stone-600">General Trade Enquiry</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Requested Products Table — Strictly Zero Prices */}
              <div className="rounded-2xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#2B150A] flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#b86643]" />
                    Requested Products (Quantities Only — No Pricing)
                  </span>
                  <span className="text-[11px] text-stone-500 tabular-nums">
                    {selectedEnquiry.items.length} line(s) · {selectedEnquiry.totalPacks} total packs
                  </span>
                </div>
                {selectedEnquiry.items.length === 0 ? (
                  <div className="p-6 text-center text-xs text-stone-500">
                    No itemized cart products attached to this enquiry.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 text-[10px] uppercase tracking-wider text-stone-500">
                          <th className="py-2.5 px-4">Product</th>
                          <th className="py-2.5 px-4">Pack Size</th>
                          <th className="py-2.5 px-4">Supply Format</th>
                          <th className="py-2.5 px-4 text-right">Qty (Packs)</th>
                          <th className="py-2.5 px-4">MOQ Check</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {selectedEnquiry.items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-[#2B150A]">{item.productName}</div>
                              {item.sku && (
                                <div className="text-[10px] text-stone-400 font-mono">
                                  SKU: {item.sku}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-stone-600">
                              {item.packSize || 'Standard Pack'}
                            </td>
                            <td className="py-2.5 px-4">
                              {item.supplyFormat === 'Frozen (Retail Distribution)' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                                  <Snowflake className="w-3 h-3" />
                                  Frozen Retail
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                                  <Leaf className="w-3 h-3" />
                                  Fresh Chilled
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-[#2B150A] tabular-nums">
                              {item.quantity}
                            </td>
                            <td className="py-2.5 px-4">
                              {item.moqApplied ? (
                                item.belowMoq ? (
                                  <span className="text-[11px] font-semibold text-amber-800">
                                    Below MOQ ({item.moqApplied}) · Retail Pricing
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-emerald-700">
                                    Meets MOQ ({item.moqApplied})
                                  </span>
                                )
                              ) : (
                                <span className="text-[11px] text-stone-500">Standard</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedEnquiry.message && (
                <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#b86643]" />
                    Customer Notes / Delivery Requirements
                  </div>
                  <p className="text-stone-700 whitespace-pre-wrap">{selectedEnquiry.message}</p>
                </div>
              )}

              {/* Internal Staff Notes */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#2B150A] block">
                  Internal Sales Team Notes
                </label>
                <textarea
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  rows={3}
                  placeholder="Record follow-up calls, sample dispatch notes, or quotation references..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs focus:outline-none focus:border-[#CC8468]"
                />
                <div className="flex items-center justify-between">
                  {notesSavedToast ? (
                    <span className="text-xs font-semibold text-emerald-700">
                      Notes saved to cloud ERP.
                    </span>
                  ) : (
                    <span className="text-[11px] text-stone-400">
                      Synced across devices in real time.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveNotes}
                    className="px-4 py-2 rounded-xl bg-[#CC8468] text-white text-xs font-semibold hover:bg-[#b86643] cursor-pointer"
                  >
                    Save Notes
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handlePrintZeroPriceSheet(selectedEnquiry)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#2B150A] hover:bg-stone-100 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Zero-Price Enquiry Sheet
              </button>
              <button
                type="button"
                onClick={() => setSelectedEnquiryId(null)}
                className="px-4 py-2 rounded-xl bg-[#2B150A] text-white text-xs font-semibold hover:bg-[#3d2117] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Enquiry Creation Modal (Strictly Zero Prices) */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#2B150A] text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#DE9E74] font-semibold">
                  New Customer Product Enquiry
                </div>
                <h2 className="font-serif text-xl font-bold mt-0.5">
                  Log Enquiry (Zero Prices)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEnquiry} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                    Contact Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                    Business / Store Name
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Optional for individuals"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                    Customer Type *
                  </label>
                  <select
                    value={customerType}
                    onChange={(e) => setCustomerType(e.target.value as EnquiryCustomerType)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#CC8468]"
                  >
                    {CUSTOMER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                    Supply Format Preference
                  </label>
                  <select
                    value={preferredFormat}
                    onChange={(e) =>
                      setPreferredFormat(e.target.value as CustomerEnquiry['preferredSupplyFormat'])
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#CC8468]"
                  >
                    <option value="Fresh">Fresh Chilled</option>
                    <option value="Frozen (Retail Distribution)">
                      Frozen (Retail Distribution)
                    </option>
                    <option value="Both / Mixed">Both / Mixed</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="customer@example.co.za"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Customer contact number"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                  Delivery Area / Suburb
                </label>
                <input
                  type="text"
                  value={deliveryArea}
                  onChange={(e) => setDeliveryArea(e.target.value)}
                  placeholder="e.g. Sandton, Durban North, Pretoria"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                />
              </div>

              {/* Add Products (Quantities Only — No Prices) */}
              <div className="p-4 rounded-2xl bg-[#faf7f4] border border-[#e7d9c9] space-y-3">
                <div className="text-xs font-bold text-[#2B150A]">
                  Requested Products (Quantities Only)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={pickerProductId}
                    onChange={(e) => setPickerProductId(e.target.value)}
                    className="sm:col-span-5 px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white"
                  >
                    <option value="">Select ERP product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.packSize})
                      </option>
                    ))}
                  </select>
                  <select
                    value={pickerFormat}
                    onChange={(e) => setPickerFormat(e.target.value as SupplyFormatOption)}
                    className="sm:col-span-3 px-2.5 py-2 text-xs rounded-xl border border-stone-200 bg-white"
                  >
                    <option value="Fresh">Fresh</option>
                    <option value="Frozen (Retail Distribution)">Frozen Retail</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={pickerQty}
                    onChange={(e) => setPickerQty(Math.max(1, Number(e.target.value) || 1))}
                    className="sm:col-span-2 px-2.5 py-2 text-xs rounded-xl border border-stone-200 bg-white tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualItem}
                    disabled={!pickerProductId}
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#2B150A] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                {manualItems.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {manualItems.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#2B150A]">{it.productName}</span>
                          <span className="text-stone-500 ml-2">· {it.supplyFormat}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold tabular-nums">{it.quantity} packs</span>
                          <button
                            type="button"
                            onClick={() =>
                              setManualItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-stone-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2B150A] block mb-1">
                  Enquiry Notes / Requirements
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Preferred delivery cadence, frozen retail barcode needs, or questions..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-[#CC8468]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-[#CC8468] text-white text-xs font-semibold hover:bg-[#b86643] disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Saving...' : 'Save Enquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe React-Rendered Zero-Price Printable Enquiry Sheet Modal (No raw HTML injection) */}
      {printingEnquiry && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden my-8">
            <div className="px-6 py-4 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-3 print:hidden">
              <div>
                <h3 className="font-serif text-base font-bold text-[#2B150A]">
                  Zero-Price Enquiry Sheet · {printingEnquiry.enquiryNumber}
                </h3>
                <p className="text-xs text-stone-500">
                  Safely formatted printable enquiry sheet (no prices shown).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-[#2B150A] hover:bg-[#3e2011] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Sheet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintingEnquiry(null)}
                  className="p-2 rounded-xl text-stone-500 hover:text-stone-800 hover:bg-stone-200 cursor-pointer"
                  aria-label="Close print preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-8 text-[#2B150A] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[#2B150A] pb-4">
                <div>
                  <div className="text-2xl font-serif font-bold">
                    {company?.companyName || 'Savouré'}
                  </div>
                  <div className="text-[11px] uppercase tracking-wider text-stone-500 mt-1">
                    Customer Product Enquiry Sheet (No Pricing / Not a Confirmed Order)
                  </div>
                </div>
                <div className="sm:text-right">
                  <div className="text-lg font-bold font-mono">{printingEnquiry.enquiryNumber}</div>
                  <div className="text-xs text-stone-500">
                    Date: {new Date(printingEnquiry.createdAt).toLocaleDateString('en-ZA')}
                  </div>
                  <div className="text-xs text-stone-500">Status: {printingEnquiry.status}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#faf7f4] p-4 rounded-xl space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                    Enquirer Details
                  </div>
                  <div className="font-bold text-sm">{printingEnquiry.customerName}</div>
                  {printingEnquiry.companyName && <div>{printingEnquiry.companyName}</div>}
                  <div>Customer Type: {printingEnquiry.customerType}</div>
                  {printingEnquiry.email && <div>Email: {printingEnquiry.email}</div>}
                  {printingEnquiry.phone && <div>Phone: {printingEnquiry.phone}</div>}
                  {printingEnquiry.deliveryArea && (
                    <div>Delivery Area: {printingEnquiry.deliveryArea}</div>
                  )}
                </div>

                <div className="bg-[#faf7f4] p-4 rounded-xl space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                    Supply &amp; MOQ Summary
                  </div>
                  <div>Source: {printingEnquiry.source}</div>
                  <div>Preferred Format: {printingEnquiry.preferredSupplyFormat}</div>
                  <div>
                    Total Packs Requested:{' '}
                    <strong className="tabular-nums">{printingEnquiry.totalPacks}</strong>
                  </div>
                  <div>
                    MOQ Classification:{' '}
                    <strong>
                      {printingEnquiry.moqStatus === 'BELOW_MOQ_RETAIL_PRICING'
                        ? 'Below MOQ — Applicable to Standard Retail Pricing'
                        : printingEnquiry.moqStatus === 'WHOLESALE_MOQ_MET'
                          ? 'Wholesale MOQ Met'
                          : 'General Enquiry'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#faf7f4] border-b-2 border-[#d6c5b3] text-left text-[10px] uppercase tracking-wider text-stone-600">
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Pack Size</th>
                      <th className="py-2.5 px-3">Supply Format</th>
                      <th className="py-2.5 px-3 text-right">Qty (Packs)</th>
                      <th className="py-2.5 px-3">MOQ Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printingEnquiry.items.length > 0 ? (
                      printingEnquiry.items.map((item, idx) => (
                        <tr key={idx} className="border-b border-stone-200">
                          <td className="py-2.5 px-3 font-mono">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold">{item.productName}</div>
                            {item.sku && (
                              <div className="text-[10px] text-stone-500 font-mono">
                                SKU: {item.sku}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">{item.packSize || 'Standard Pack'}</td>
                          <td className="py-2.5 px-3">{item.supplyFormat}</td>
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-3">
                            {item.moqApplied
                              ? item.belowMoq
                                ? `Below MOQ (${item.moqApplied}) — Standard Retail Pricing`
                                : `Meets MOQ (${item.moqApplied})`
                              : 'Standard Enquiry'}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-stone-500">
                          General enquiry — no specific line items listed.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {printingEnquiry.message && (
                <div className="p-3.5 rounded-xl bg-[#faf7f4] text-xs">
                  <strong>Customer Notes:</strong> {printingEnquiry.message}
                </div>
              )}

              <div className="pt-3 border-t border-stone-200 text-[11px] text-stone-500">
                Notice: This enquiry document confirms receipt of product interest only and does not
                constitute a confirmed order or tax invoice. No prices are shown on enquiry sheets.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
