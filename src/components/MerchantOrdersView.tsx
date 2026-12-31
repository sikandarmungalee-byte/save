import React, { useState, useMemo } from 'react';
import { useERP } from '../context/ERPContext';
import { MerchantOrder } from '../types/erp';
import {
  ShoppingBag,
  Bell,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Truck,
  ArrowRight,
  Printer,
  MessageCircle,
  FileText,
  AlertCircle,
  Volume2,
  Sparkles,
  Smartphone,
  Check,
  X,
  Store,
  MapPin,
  Calendar,
  Send,
  Download,
  RotateCcw,
  Snowflake,
  Trash2,
  Loader2
} from 'lucide-react';
import {
  playOrderNotificationChime,
  triggerMobileVibration
} from '../lib/fcmNotifications';
import { registerDeviceForPush, sendAdminTestPush } from '../lib/pushClient';

interface MerchantOrdersViewProps {
  initialStatusFilter?: string;
  onIssueCreditNote?: (merchantOrderId: string) => void;
}

export const MerchantOrdersView: React.FC<MerchantOrdersViewProps> = ({
  initialStatusFilter = 'ALL',
  onIssueCreditNote,
}) => {
  const {
    currentUser,
    merchantOrders,
    creditNotes,
    updateMerchantOrderStatus,
    deleteMerchantOrder,
    convertOrderToInvoice,
    users,
    customers
  } = useERP();

  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [search, setSearch] = useState<string>('');
  const [selectedOrder, setSelectedOrder] = useState<MerchantOrder | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<MerchantOrder | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notificationStatus, setNotificationStatus] = useState<string | null>(null);
  const [isRequestingPermission, setIsRequestingPermission] = useState<boolean>(false);
  const canDeleteOrders = currentUser?.role !== 'merchant';

  // Statistics
  const totalOrders = merchantOrders.length;
  const pendingOrders = merchantOrders.filter((o) => o.status === 'PENDING').length;
  const preparingOrders = merchantOrders.filter((o) => o.status === 'PREPARING' || o.status === 'ACCEPTED').length;
  const dispatchedOrders = merchantOrders.filter((o) => o.status === 'DISPATCHED').length;
  const totalValue = merchantOrders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return merchantOrders.filter((o) => {
      const matchStatus = statusFilter === 'ALL' || o.status === statusFilter;
      const q = search.toLowerCase().trim();
      const matchSearch =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.merchantName.toLowerCase().includes(q) ||
        (o.merchantStoreName && o.merchantStoreName.toLowerCase().includes(q)) ||
        o.branch.toLowerCase().includes(q) ||
        (o.deliveryAddress && o.deliveryAddress.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [merchantOrders, statusFilter, search]);

  const handleTestChimeAndNotification = async () => {
    playOrderNotificationChime();
    triggerMobileVibration();
    try {
      const res = await sendAdminTestPush({
        userId: currentUser?.id || 'usr_master_savoure',
        includeAllAdminDevices: true,
      });
      if (res.ok) {
        setNotificationStatus(`✅ ${res.message || `Real OS push notification sent to ${res.sent} registered admin device(s)!`}`);
      } else {
        setNotificationStatus(`⚠️ ${res.error || res.message || 'No admin device registered yet. Enable Push first.'}`);
      }
    } catch (e: any) {
      setNotificationStatus(`⚠️ Test push failed: ${e?.message}`);
    }
    setTimeout(() => setNotificationStatus(null), 6000);
  };

  const handleEnablePushNotifications = async () => {
    setIsRequestingPermission(true);
    try {
      const res = await registerDeviceForPush({
        userId: currentUser?.id || 'usr_master_savoure',
        userName: currentUser?.name,
        userEmail: currentUser?.email,
        audience: 'admin',
      });
      if (res.ok) {
        playOrderNotificationChime();
        setNotificationStatus(`✅ Real device push notifications enabled (${res.deviceLabel || 'This device'})!`);
      } else {
        setNotificationStatus(`⚠️ ${res.error || 'Notification permission denied'}`);
      }
    } catch (e: any) {
      setNotificationStatus(`Error: ${e?.message}`);
    } finally {
      setIsRequestingPermission(false);
      setTimeout(() => setNotificationStatus(null), 6000);
    }
  };

  const handleConvertToInvoice = async (orderId: string) => {
    setConvertingId(orderId);
    try {
      const inv = await convertOrderToInvoice(orderId);
      setNotificationStatus(`🎉 Tax Invoice ${inv.invoiceNumber} successfully created and linked to this order!`);
      setTimeout(() => setNotificationStatus(null), 6000);
    } catch (err: any) {
      setNotificationStatus(err?.message || 'Failed to generate invoice');
      setTimeout(() => setNotificationStatus(null), 6000);
    } finally {
      setConvertingId(null);
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!orderToDelete || deletingId) return;
    const target = orderToDelete;
    setDeletingId(target.id);
    try {
      await deleteMerchantOrder(target.id);
      if (selectedOrder?.id === target.id) {
        setSelectedOrder(null);
      }
      setOrderToDelete(null);
      setNotificationStatus(`🗑️ Order ${target.orderNumber} deleted and synced to cloud.`);
      setTimeout(() => setNotificationStatus(null), 6000);
    } catch (err: any) {
      setNotificationStatus(`⚠️ Failed to delete order ${target.orderNumber}: ${err?.message || 'Unknown error'}`);
      setTimeout(() => setNotificationStatus(null), 6000);
    } finally {
      setDeletingId(null);
    }
  };

  const escapeHtml = (value: string) =>
    String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const handlePrintOrder = (order: MerchantOrder) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    const linkedUser = (users || []).find((u) => u.id === order.merchantId);
    const linkedCustomer = (customers || []).find(
      (c) =>
        (linkedUser?.customerId && c.id === linkedUser.customerId) ||
        (order.merchantStoreName &&
          (c.registeredName?.toLowerCase() === order.merchantStoreName.toLowerCase() ||
            c.tradingName?.toLowerCase() === order.merchantStoreName.toLowerCase()))
    );

    const customerName = (order.merchantName || linkedUser?.name || linkedCustomer?.primaryContact || '').trim();
    const companyName = (
      order.merchantStoreName ||
      linkedCustomer?.registeredName ||
      linkedCustomer?.tradingName ||
      linkedUser?.customerName ||
      linkedUser?.merchantStoreName ||
      ''
    ).trim();

    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Packing Slip</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 32px; color: #1E0F07; }
          .header { border-bottom: 2px solid #2B150A; padding-bottom: 14px; margin-bottom: 22px; }
          h1 { margin: 0 0 12px 0; font-size: 22px; letter-spacing: 0.06em; text-transform: uppercase; color: #1E0F07; }
          .customer-row { font-size: 14px; color: #1E0F07; margin-top: 4px; }
          .customer-label { color: #66483B; font-weight: 600; display: inline-block; min-width: 90px; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          th { background: #FBF7F1; border-bottom: 2px solid #2B150A; padding: 10px 12px; text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
          th.qty, td.qty { text-align: right; width: 120px; font-variant-numeric: tabular-nums; }
          td { border-bottom: 1px solid #E5DDD5; padding: 10px 12px; font-size: 14px; }
          .pack-spec { font-size: 12px; color: #66483B; font-weight: normal; margin-left: 6px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Packing Slip</h1>
          ${customerName ? `<div class="customer-row"><span class="customer-label">Customer:</span> <strong>${escapeHtml(customerName)}</strong></div>` : ''}
          ${companyName ? `<div class="customer-row"><span class="customer-label">Company:</span> <strong>${escapeHtml(companyName)}</strong></div>` : ''}
        </div>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th class="qty">Quantity</th>
            </tr>
          </thead>
          <tbody>
            ${order.items.map((it) => `
              <tr>
                <td>
                  <strong>${escapeHtml(it.productName)}</strong>
                  ${it.packSize ? `<span class="pack-spec">(${escapeHtml(it.packSize)})</span>` : ''}
                </td>
                <td class="qty"><strong>${Number(it.quantity) || 0}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body>
      </html>
    `);
    doc.close();
    iframe.contentWindow?.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      document.body.removeChild(iframe);
    }, 400);
  };

  const statusBadge = (status: MerchantOrder['status']) => {
    switch (status) {
      case 'PENDING':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-900 border border-amber-300">Pending Review</span>;
      case 'ACCEPTED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-100 text-blue-900 border border-blue-300">Accepted</span>;
      case 'PREPARING':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-purple-100 text-purple-900 border border-purple-300">In Bakery Oven</span>;
      case 'DISPATCHED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-900 border border-indigo-300">Dispatched</span>;
      case 'DELIVERED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-900 border border-emerald-300">Delivered</span>;
      case 'CANCELLED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-100 text-rose-900 border border-rose-300">Cancelled</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-stone-100 text-stone-800">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. EXECUTIVE BANNER WITH FCM PUSH CONTROLS */}
      <div className="bg-[#1E0F07] text-white border border-[#3A2215] rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-[radial-gradient(ellipse_at_80%_20%,#CC8468_0,transparent_60%)] opacity-15 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-1">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-widest text-[#E0A282] px-2.5 py-0.5 rounded-full bg-[#CC8468]/20 border border-[#CC8468]/30">
                Live Dispatch & Push Desk
              </span>
              <span className="text-[#A69385]">·</span>
              <span className="text-xs text-[#C5B7AC] font-mono">FCM Web & Mobile Integration</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight">
              Merchant Orders & Bakery Consignments
            </h1>

            <p className="text-xs sm:text-sm text-[#C5B7AC] max-w-2xl leading-relaxed">
              Real-time ordering console for commercial delis, supermarkets, and restaurants. Orders trigger instant push notifications to mobile and desktop devices with audible bakery chimes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleEnablePushNotifications}
              disabled={isRequestingPermission}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#CC8468] hover:bg-[#B86643] text-[#1E0F07] font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            >
              <Smartphone className="w-4 h-4" />
              <span>Enable Phone & Web Push</span>
            </button>

            <button
              type="button"
              onClick={handleTestChimeAndNotification}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border border-white/20"
              title="Test audio chime and vibration"
            >
              <Volume2 className="w-4 h-4 text-[#E0A282]" />
              <span>Test Chime</span>
            </button>
          </div>
        </div>

        {notificationStatus && (
          <div className="mt-4 p-3 rounded-xl bg-white/10 text-white text-xs border border-white/20 animate-fade-in flex items-center justify-between">
            <span>{notificationStatus}</span>
            <button onClick={() => setNotificationStatus(null)} className="text-stone-300 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* 2. STATS KPI TILES */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-[#E8D9CD] shadow-sm">
          <span className="text-[10px] uppercase font-bold tracking-wider text-[#8D5037] block">
            Total Orders
          </span>
          <div className="text-2xl font-serif font-bold text-[#2B150A] mt-2">
            {totalOrders}
          </div>
          <span className="text-[11px] text-[#7A6458]">All merchant submissions</span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E8D9CD] shadow-sm">
          <span className="text-[10px] uppercase font-bold tracking-wider text-amber-700 block">
            Pending Review
          </span>
          <div className="text-2xl font-serif font-bold text-amber-800 mt-2">
            {pendingOrders}
          </div>
          <span className="text-[11px] text-[#7A6458]">Awaiting bakery acceptance</span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E8D9CD] shadow-sm">
          <span className="text-[10px] uppercase font-bold tracking-wider text-purple-700 block">
            In Bakery Oven
          </span>
          <div className="text-2xl font-serif font-bold text-purple-800 mt-2">
            {preparingOrders}
          </div>
          <span className="text-[11px] text-[#7A6458]">Production in progress</span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E8D9CD] shadow-sm">
          <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-700 block">
            Out for Delivery
          </span>
          <div className="text-2xl font-serif font-bold text-indigo-800 mt-2">
            {dispatchedOrders}
          </div>
          <span className="text-[11px] text-[#7A6458]">Nationwide fleet</span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E8D9CD] shadow-sm col-span-2 lg:col-span-1">
          <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-700 block">
            Gross Order Value
          </span>
          <div className="text-2xl font-serif font-bold text-emerald-800 mt-2">
            R {totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-[#7A6458]">Total wholesale revenue</span>
        </div>
      </div>

      {/* 3. CONTROLS & FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8D5037] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order #, merchant, store, or branch..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E8D9CD] rounded-xl text-[#2B150A] placeholder-stone-400 focus:outline-hidden focus:border-[#CC8468]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E8D9CD] rounded-xl overflow-x-auto">
          {[
            { id: 'ALL', label: 'All Orders' },
            { id: 'PENDING', label: 'Pending' },
            { id: 'ACCEPTED', label: 'Accepted' },
            { id: 'PREPARING', label: 'In Production' },
            { id: 'DISPATCHED', label: 'Dispatched' },
            { id: 'DELIVERED', label: 'Delivered' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#CC8468] text-white shadow-2xs'
                  : 'text-[#66483B] hover:text-[#2B150A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4. ORDERS LIST */}
      <div className="bg-white rounded-3xl border border-[#E8D9CD] overflow-hidden shadow-sm">
        {filteredOrders.length === 0 ? (
          <div className="py-16 text-center text-xs text-[#7A6458] space-y-2">
            <ShoppingBag className="w-12 h-12 text-stone-300 mx-auto" />
            <p className="font-semibold text-[#2B150A]">No merchant orders found matching criteria.</p>
            <p className="text-[11px] text-[#A69385]">Orders submitted from the Merchant Portal will appear here live.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8D9CD]/60">
            {filteredOrders.map((ord) => {
              const isConverting = convertingId === ord.id;

              return (
                <div
                  key={ord.id}
                  className="p-6 hover:bg-[#FBF7F1]/50 transition-colors space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-base font-bold text-[#2B150A]">
                          {ord.orderNumber}
                        </span>
                        {statusBadge(ord.status)}
                        {ord.distributionMode && ord.distributionMode !== 'Fresh' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-300">
                            <Snowflake className="w-3 h-3" />
                            <span>{ord.distributionMode}</span>
                          </span>
                        )}
                        {ord.invoiceId && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300">
                            Invoice Linked
                          </span>
                        )}
                        {(() => {
                          const linkedCNs = (creditNotes || []).filter(
                            (cn) =>
                              cn.status !== 'Voided' &&
                              (cn.merchantOrderId === ord.id || (ord.invoiceId && cn.invoiceId === ord.invoiceId))
                          );
                          if (linkedCNs.length === 0) return null;
                          const cnSum = linkedCNs.reduce((acc, c) => acc + c.grandTotal, 0);
                          return (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                              Credited -R {cnSum.toFixed(2)}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="text-xs text-[#66483B] flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#2B150A]">
                          {ord.merchantStoreName || ord.merchantName}
                        </span>
                        <span>·</span>
                        <span>Phone: {ord.merchantPhone}</span>
                        <span>·</span>
                        <span>Branch: {ord.branch}</span>
                        <span>·</span>
                        <span className="text-stone-400">Placed: {new Date(ord.createdAt).toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-center">
                      <div className="text-right">
                        <span className="text-[10px] text-[#7A6458] block">Consignment Total</span>
                        <span className="font-mono text-xl font-bold text-[#8D5037]">
                          R {ord.total.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Consignment Items */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                    {ord.items.map((it, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-[#FBF7F1] border border-[#E8D9CD]/70 text-xs space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="font-semibold text-[#2B150A] truncate">{it.productName}</div>
                          {it.supplyFormat === 'Frozen (Retail Distribution)' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-sky-100 text-sky-900 border border-sky-200 text-[9px] font-bold shrink-0">
                              <Snowflake className="w-2.5 h-2.5" />
                              Frozen Retail
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7A6458] flex justify-between">
                          <span>{it.quantity} packs ({it.packSize})</span>
                          <span className="font-mono font-bold">R {it.lineTotal.toFixed(2)}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Meta & Actions Bar */}
                  <div className="pt-3 border-t border-[#E8D9CD]/60 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-[#7A6458]">
                        <Calendar className="w-3.5 h-3.5 text-[#8D5037]" />
                        <span>Target Delivery Date: <strong>{ord.requestedDeliveryDate}</strong></span>
                        <span>·</span>
                        <MapPin className="w-3.5 h-3.5 text-[#8D5037]" />
                        <span className="truncate max-w-sm">{ord.deliveryAddress || 'Standard drop-off location'}</span>
                      </div>
                      {ord.specialInstructions && (
                        <div className="text-[11px] text-[#8D5037] italic">
                          "{ord.specialInstructions}"
                        </div>
                      )}
                    </div>

                    {/* Operational Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {ord.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => updateMerchantOrderStatus(ord.id, 'ACCEPTED')}
                          className="px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer shadow-2xs"
                        >
                          Accept Order
                        </button>
                      )}

                      {ord.status === 'ACCEPTED' && (
                        <button
                          type="button"
                          onClick={() => updateMerchantOrderStatus(ord.id, 'PREPARING')}
                          className="px-3.5 py-1.5 rounded-full bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] cursor-pointer shadow-2xs"
                        >
                          Send to Oven Queue
                        </button>
                      )}

                      {ord.status === 'PREPARING' && (
                        <button
                          type="button"
                          onClick={() => updateMerchantOrderStatus(ord.id, 'DISPATCHED')}
                          className="px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer shadow-2xs"
                        >
                          Mark Dispatched
                        </button>
                      )}

                      {ord.status === 'DISPATCHED' && (
                        <button
                          type="button"
                          onClick={() => updateMerchantOrderStatus(ord.id, 'DELIVERED')}
                          className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer shadow-2xs"
                        >
                          Mark Delivered
                        </button>
                      )}

                      {!ord.invoiceId && (
                        <button
                          type="button"
                          disabled={isConverting}
                          onClick={() => handleConvertToInvoice(ord.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#CC8468] hover:bg-[#B86643] text-white font-bold text-[11px] cursor-pointer shadow-2xs"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{isConverting ? 'Generating...' : 'Convert to Invoice'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handlePrintOrder(ord)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FBF7F1] hover:bg-[#EAD8C6] text-[#2B150A] border border-[#BD896E]/30 font-semibold text-[11px] cursor-pointer"
                        title="Print Packing Slip"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#8D5037]" />
                        <span>Packing Slip</span>
                      </button>

                      {onIssueCreditNote && (
                        <button
                          type="button"
                          onClick={() => onIssueCreditNote(ord.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-semibold text-[11px] cursor-pointer"
                          title="Issue Credit Note or Refund for this Order"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-rose-700" />
                          <span>Credit / Refund</span>
                        </button>
                      )}

                      <a
                        href={`https://wa.me/${ord.merchantPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                          `Hello ${ord.merchantName}, Savouré Bakery Desk has an update regarding your order ${ord.orderNumber}...`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-full bg-[#25D366] text-white hover:bg-[#20ba59] cursor-pointer"
                        title="Contact Merchant on WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5 fill-white" />
                      </a>

                      {canDeleteOrders && (
                        <button
                          type="button"
                          onClick={() => setOrderToDelete(ord)}
                          disabled={deletingId === ord.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                          title={`Delete order ${ord.orderNumber}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Order Confirmation Modal */}
      {orderToDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-modal-title"
          onClick={() => {
            if (!deletingId) setOrderToDelete(null);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#E8D9CD] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="space-y-1 flex-1 min-w-0">
                  <h2 id="delete-order-modal-title" className="font-serif text-lg font-bold text-[#2B150A]">
                    Delete Order {orderToDelete.orderNumber}?
                  </h2>
                  <p className="text-xs text-[#66483B] leading-relaxed">
                    This will permanently remove this order record from the orders list and Cloud Firestore.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FBF7F1] border border-[#E8D9CD] text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7A6458]">Customer / Store</span>
                  <span className="font-semibold text-[#2B150A] truncate">
                    {orderToDelete.merchantStoreName || orderToDelete.merchantName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7A6458]">Status</span>
                  <span className="font-semibold text-[#2B150A]">{orderToDelete.status}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7A6458]">Items</span>
                  <span className="font-mono text-[#2B150A]">{orderToDelete.items?.length || 0}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E8D9CD]/70">
                  <span className="text-[#7A6458] font-semibold">Order Total</span>
                  <span className="font-mono font-bold text-[#8D5037]">
                    R {(Number(orderToDelete.total) || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              {orderToDelete.invoiceId && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2 leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    This order is linked to an invoice. Deleting it only removes the order record — any invoices, payments, or credit notes remain untouched.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => setOrderToDelete(null)}
                  className="px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-[#2B150A] font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={handleConfirmDeleteOrder}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {deletingId === orderToDelete.id ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Order</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
