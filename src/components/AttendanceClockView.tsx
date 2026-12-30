import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import { withApiAuthHeaders } from '../lib/apiAuth';
import {
  Clock,
  QrCode,
  FileBarChart2,
  LogIn,
  LogOut,
  Download,
  Printer,
  Copy,
  Check,
  RefreshCw,
  Bell,
  Users,
  Search,
  Trash2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Loader2,
  Building2,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  getSouthAfricaTimestamp,
  getCurrentSouthAfricaMonth,
  formatSouthAfricaMonthLabel,
  formatDurationHM,
  formatHoursDecimal,
  buildMonthlyAttendanceReport,
} from '../utils/southAfricaTime';

export type AttendanceTabId = 'live-register' | 'qr-codes' | 'monthly-reports';

interface AttendanceClockViewProps {
  initialTab?: AttendanceTabId;
  onOpenKiosk?: (action: 'in' | 'out') => void;
  onNavigateToStaff?: () => void;
}

function csvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatZar(amount: number): string {
  return `R ${amount.toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const AttendanceClockView: React.FC<AttendanceClockViewProps> = ({
  initialTab = 'live-register',
  onOpenKiosk,
  onNavigateToStaff,
}) => {
  const {
    staff,
    attendanceRecords,
    company,
    adminManualClockOut,
    deleteAttendanceRecord,
    refreshAttendanceFromServer,
  } = useERP();

  const [activeTab, setActiveTab] = useState<AttendanceTabId>(initialTab);
  const [saNow, setSaNow] = useState(() => getSouthAfricaTimestamp());
  const [refreshing, setRefreshing] = useState(false);

  // Live Register filters & inline confirmation states
  const [registerSearch, setRegisterSearch] = useState('');
  const [registerStatusFilter, setRegisterStatusFilter] = useState<'ALL' | 'CLOCKED_IN' | 'COMPLETED'>('ALL');
  const [confirmClockOutId, setConfirmClockOutId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);

  // QR Codes state
  const [baseUrl, setBaseUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [clockInQrDataUrl, setClockInQrDataUrl] = useState<string>('');
  const [clockOutQrDataUrl, setClockOutQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'in' | 'out' | null>(null);
  const [printMode, setPrintMode] = useState<'none' | 'posters' | 'monthly-report'>('none');

  // Monthly Reports state
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentSouthAfricaMonth());
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [reportSearch, setReportSearch] = useState<string>('');
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);
  const [pushingMonthlyReport, setPushingMonthlyReport] = useState(false);
  const [reportBanner, setReportBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Pull latest server attendance records on mount (catches fresh worker phone QR scans)
  useEffect(() => {
    refreshAttendanceFromServer().catch(() => {});
  }, [refreshAttendanceFromServer]);

  // Live ticking SAST clock
  useEffect(() => {
    const t = window.setInterval(() => {
      setSaNow(getSouthAfricaTimestamp());
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const normalizedBaseUrl = useMemo(() => {
    const clean = (baseUrl || '').trim().replace(/\/+$/, '');
    return clean || (typeof window !== 'undefined' ? window.location.origin : '');
  }, [baseUrl]);

  const clockInUrl = `${normalizedBaseUrl}/?view=clock&action=in`;
  const clockOutUrl = `${normalizedBaseUrl}/?view=clock&action=out`;

  // Generate both distinct high-contrast QR codes whenever base URL changes
  useEffect(() => {
    let cancelled = false;
    if (!normalizedBaseUrl) return;

    Promise.all([
      QRCode.toDataURL(clockInUrl, {
        width: 520,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#064E3B', light: '#FFFFFF' },
      }),
      QRCode.toDataURL(clockOutUrl, {
        width: 520,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#7C2D12', light: '#FFFFFF' },
      }),
    ])
      .then(([inData, outData]) => {
        if (!cancelled) {
          setClockInQrDataUrl(inData);
          setClockOutQrDataUrl(outData);
        }
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedBaseUrl, clockInUrl, clockOutUrl]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAttendanceFromServer();
    } finally {
      setRefreshing(false);
    }
  };

  // Trigger clean window.print for posters or monthly report
  const triggerPrint = (mode: 'posters' | 'monthly-report') => {
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
    }, 160);
  };

  useEffect(() => {
    const onAfterPrint = () => setPrintMode('none');
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  // Build branded downloadable PNG poster using canvas
  const handleDownloadPosterPng = async (kind: 'in' | 'out') => {
    const qrData = kind === 'in' ? clockInQrDataUrl : clockOutQrDataUrl;
    if (!qrData) return;

    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1220;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accent = kind === 'in' ? '#059669' : '#B85D3B';
    const title = kind === 'in' ? 'CLOCK IN' : 'CLOCK OUT';
    const subtitle = kind === 'in' ? 'SCAN TO START YOUR SHIFT' : 'SCAN TO END YOUR SHIFT';

    // Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top accent bar
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, canvas.width, 210);

    // Company name
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText((company?.tradingName || company?.companyName || 'SAVOURÉ ARTISANAL BAKERY').toUpperCase(), 450, 72);

    // Main title
    ctx.font = 'bold 74px system-ui, sans-serif';
    ctx.fillText(title, 450, 162);

    // Subtitle
    ctx.fillStyle = '#2B150A';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(subtitle, 450, 275);

    // Draw QR image
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = reject;
      img.src = qrData;
    });

    // Subtle border box around QR
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(175, 320, 550, 550);
    ctx.drawImage(img, 195, 340, 510, 510);

    // Step instructions
    ctx.fillStyle = '#2B150A';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('1. Scan QR Code with your phone camera', 450, 955);
    ctx.fillText('2. Enter your Employee ID (e.g. STF-001)', 450, 1005);
    ctx.fillText(
      kind === 'in' ? '3. Tap CONFIRM CLOCK IN' : '3. Tap CONFIRM CLOCK OUT',
      450,
      1055
    );

    // Footer SAST tag
    ctx.fillStyle = '#78716C';
    ctx.font = '22px monospace';
    ctx.fillText('Official Timezone: South African Standard Time (SAST · UTC+2)', 450, 1150);

    const link = document.createElement('a');
    link.download = `Savoure_${kind === 'in' ? 'CLOCK_IN' : 'CLOCK_OUT'}_QR_Poster.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleCopyLink = async (kind: 'in' | 'out') => {
    const url = kind === 'in' ? clockInUrl : clockOutUrl;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Fallback ignored gracefully
    }
  };

  // Derived Live Register stats
  const sortedRecords = useMemo(() => {
    return [...(attendanceRecords || [])].sort(
      (a, b) => new Date(b.clockInIso).getTime() - new Date(a.clockInIso).getTime()
    );
  }, [attendanceRecords]);

  const activeShifts = useMemo(
    () => sortedRecords.filter((r) => r.status === 'CLOCKED_IN'),
    [sortedRecords]
  );

  const todayRecords = useMemo(
    () => sortedRecords.filter((r) => r.saDate === saNow.saDate),
    [sortedRecords, saNow.saDate]
  );

  const filteredRegisterRecords = useMemo(() => {
    const q = registerSearch.trim().toLowerCase();
    return sortedRecords.filter((rec) => {
      if (registerStatusFilter !== 'ALL' && rec.status !== registerStatusFilter) return false;
      if (!q) return true;
      return (
        rec.staffName.toLowerCase().includes(q) ||
        rec.employeeCode.toLowerCase().includes(q) ||
        rec.department.toLowerCase().includes(q) ||
        rec.saDate.includes(q)
      );
    });
  }, [sortedRecords, registerSearch, registerStatusFilter]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    (staff || []).forEach((s) => s.department && set.add(s.department));
    (attendanceRecords || []).forEach((r) => r.department && set.add(r.department));
    return ['ALL', ...Array.from(set).sort()];
  }, [staff, attendanceRecords]);

  // Monthly Report computation (strictly SAST)
  const monthlyReport = useMemo(() => {
    return buildMonthlyAttendanceReport(
      attendanceRecords || [],
      staff || [],
      selectedMonth,
      departmentFilter
    );
  }, [attendanceRecords, staff, selectedMonth, departmentFilter]);

  const filteredReportWorkers = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    if (!q) return monthlyReport.workers;
    return monthlyReport.workers.filter(
      (w) =>
        w.staffName.toLowerCase().includes(q) ||
        w.employeeCode.toLowerCase().includes(q) ||
        w.department.toLowerCase().includes(q) ||
        w.role.toLowerCase().includes(q)
    );
  }, [monthlyReport.workers, reportSearch]);

  // CSV Export for Owner Monthly Report
  const handleExportMonthlyCsv = () => {
    const lines: string[] = [];
    lines.push(
      `SAVOURE MONTHLY ATTENDANCE REPORT,${csvCell(monthlyReport.monthLabel)},Generated (SAST),${csvCell(monthlyReport.generatedAtSa)}`
    );
    lines.push('');
    lines.push('--- WORKER MONTHLY SUMMARY ---');
    lines.push(
      [
        'Employee ID',
        'Worker Name',
        'Role',
        'Department',
        'Days Worked',
        'Completed Shifts',
        'Open Shifts',
        'Regular Hours',
        'Overtime Hours (SA BCEA >9h)',
        'Total Hours',
        'Avg Clock In (SAST)',
        'Avg Clock Out (SAST)',
        'Hourly Rate (ZAR)',
        'Est. Regular Pay (ZAR)',
        'Est. Overtime Pay (ZAR)',
        'Est. Total Pay (ZAR)',
      ].join(',')
    );

    monthlyReport.workers.forEach((w) => {
      lines.push(
        [
          csvCell(w.employeeCode),
          csvCell(w.staffName),
          csvCell(w.role),
          csvCell(w.department),
          w.daysWorked,
          w.completedShifts,
          w.openShifts,
          formatHoursDecimal(w.regularMinutes),
          formatHoursDecimal(w.overtimeMinutes),
          formatHoursDecimal(w.totalMinutes),
          csvCell(w.avgClockInSaTime),
          csvCell(w.avgClockOutSaTime),
          w.hourlyRate.toFixed(2),
          w.estimatedRegularPay.toFixed(2),
          w.estimatedOvertimePay.toFixed(2),
          w.estimatedTotalPay.toFixed(2),
        ].join(',')
      );
    });

    lines.push('');
    lines.push('--- ITEMIZED SOUTH AFRICAN SHIFT LOG ---');
    lines.push(
      [
        'SA Date',
        'Employee ID',
        'Worker Name',
        'Department',
        'Clock In (SAST)',
        'Clock Out (SAST)',
        'Status',
        'Duration (Hours)',
        'Regular (Hours)',
        'Overtime (Hours)',
        'Method',
        'Note',
      ].join(',')
    );

    monthlyReport.records.forEach((r) => {
      lines.push(
        [
          csvCell(r.saDate),
          csvCell(r.employeeCode),
          csvCell(r.staffName),
          csvCell(r.department),
          csvCell(r.clockInSaTime),
          csvCell(r.clockOutSaTime || 'Active'),
          csvCell(r.status),
          r.durationMinutes ? formatHoursDecimal(r.durationMinutes) : '0.00',
          r.regularMinutes ? formatHoursDecimal(r.regularMinutes) : '0.00',
          r.overtimeMinutes ? formatHoursDecimal(r.overtimeMinutes) : '0.00',
          csvCell(r.source),
          csvCell([r.clockInNote, r.clockOutNote].filter(Boolean).join(' | ')),
        ].join(',')
      );
    });

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Savoure_Monthly_Attendance_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Send Real OS Push Notification with Monthly Report Summary to Owner Devices
  const handleSendMonthlyReportPush = async () => {
    setPushingMonthlyReport(true);
    setReportBanner(null);
    try {
      const res = await fetch('/api/attendance/send-monthly-report-push', {
        method: 'POST',
        headers: withApiAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          month: selectedMonth,
          department: departmentFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to send monthly report notification.');
      }
      const sentCount = Number(data?.push?.sent) || 0;
      setReportBanner({
        type: 'success',
        message:
          sentCount > 0
            ? `Monthly report push sent to ${sentCount} registered Owner device${sentCount === 1 ? '' : 's'} for ${formatSouthAfricaMonthLabel(selectedMonth)}.`
            : `Report compiled for ${formatSouthAfricaMonthLabel(selectedMonth)}, but no Owner push devices are currently enabled. Turn on Push Alerts in the bell menu to receive them on your phone.`,
      });
    } catch (err: any) {
      setReportBanner({
        type: 'error',
        message: err?.message || 'Could not dispatch monthly report push notification.',
      });
    } finally {
      setPushingMonthlyReport(false);
    }
  };

  const handleManualClockOut = async (recordId: string) => {
    setBusyRecordId(recordId);
    try {
      await adminManualClockOut(recordId, 'Manager clock-out');
      setConfirmClockOutId(null);
    } finally {
      setBusyRecordId(null);
    }
  };

  const handleDeleteRecord = async (recordId: string) => {
    setBusyRecordId(recordId);
    try {
      await deleteAttendanceRecord(recordId);
      setConfirmDeleteId(null);
    } finally {
      setBusyRecordId(null);
    }
  };

  const computeElapsedMinutes = (clockInIso: string) => {
    const startMs = new Date(clockInIso).getTime();
    const nowMs = new Date(saNow.iso).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(nowMs)) return 0;
    return Math.max(0, Math.floor((nowMs - startMs) / 60000));
  };

  return (
    <div className="space-y-6">
      {/* Main Interactive Screen (Hidden when printing posters/report) */}
      <div className={printMode !== 'none' ? 'print:hidden space-y-6' : 'space-y-6'}>
        {/* Top Header Bar with Live South African Clock */}
        <div className="rounded-3xl bg-[#2B150A] text-[#FAF7F2] p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-[#E8B49A] font-semibold uppercase tracking-wider">
                <QrCode className="w-4 h-4" />
                <span>South African Time & QR Attendance</span>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white">
                Worker Clock-In & Monthly Reports
              </h1>
              <p className="text-xs sm:text-sm text-stone-300 max-w-2xl">
                Two dedicated QR codes for Clock In and Clock Out with Employee ID verification,
                instant Owner push alerts, and automated SAST monthly attendance reports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-[#E8B49A] font-semibold">
                  South Africa (SAST · UTC+2)
                </p>
                <div className="flex items-baseline gap-2.5 mt-0.5">
                  <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-white">
                    {saNow.saTime}
                  </span>
                  <span className="text-xs text-stone-300">{saNow.saDateDisplay}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </div>
          </div>

          {/* Segmented Module Tabs */}
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              {
                id: 'live-register' as AttendanceTabId,
                label: 'Live Register & Shifts',
                sub: `${activeShifts.length} on shift now`,
                icon: Clock,
              },
              {
                id: 'qr-codes' as AttendanceTabId,
                label: 'QR Codes & Wall Posters',
                sub: 'Clock-In & Clock-Out QRs',
                icon: QrCode,
              },
              {
                id: 'monthly-reports' as AttendanceTabId,
                label: 'Monthly Reports',
                sub: formatSouthAfricaMonthLabel(selectedMonth),
                icon: FileBarChart2,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-left transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-white text-[#2B150A] border-white shadow-sm'
                      : 'bg-white/5 hover:bg-white/10 text-stone-200 border-white/10'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-[#CC8468]/15 text-[#B85D3B]' : 'bg-white/10 text-[#E8B49A]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{tab.label}</p>
                    <p
                      className={`text-[11px] truncate ${
                        isActive ? 'text-stone-500' : 'text-stone-300'
                      }`}
                    >
                      {tab.sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: LIVE REGISTER & SHIFTS                                     */}
        {/* ================================================================= */}
        {activeTab === 'live-register' && (
          <div className="space-y-5">
            {/* 4 KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Clocked In Now</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-emerald-700">
                  {activeShifts.length}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Active workers on floor</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Today&apos;s Punches (SAST)</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2B150A]">
                  {todayRecords.length}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">{saNow.saDateDisplay}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Completed Today</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#B85D3B]">
                  {todayRecords.filter((r) => r.status === 'COMPLETED').length}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Finished shifts logged</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Registered Staff IDs</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2B150A]">
                  {(staff || []).length}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Ready for QR clock-in</p>
              </div>
            </div>

            {/* Quick Launch Worker Stations Bar */}
            {onOpenKiosk && (
              <div className="rounded-2xl border border-stone-200 bg-[#FAF7F2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#2B150A]">Open Worker Clock Station</p>
                  <p className="text-xs text-stone-600">
                    Test or run the public QR station directly on a tablet or phone without leaving the app.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenKiosk('in')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Open Clock-In Station</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenKiosk('out')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#B85D3B] hover:bg-[#9f4d2f] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Open Clock-Out Station</span>
                  </button>
                </div>
              </div>
            )}

            {/* Currently Clocked-In Workers */}
            <div className="rounded-3xl border border-stone-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B150A]">
                    Currently Clocked In ({activeShifts.length})
                  </h2>
                  <p className="text-xs text-stone-500">
                    Live floor roster with South African elapsed time
                  </p>
                </div>
              </div>

              {activeShifts.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-stone-700">
                    No workers are currently clocked in.
                  </p>
                  <p className="text-xs text-stone-500">
                    When a worker scans the Clock-In QR code and enters their Employee ID, they will appear here immediately and notify your phone.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {activeShifts.map((rec) => {
                    const elapsed = computeElapsedMinutes(rec.clockInIso);
                    const isConfirming = confirmClockOutId === rec.id;
                    return (
                      <div
                        key={rec.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center font-mono font-bold text-xs shrink-0">
                            {rec.employeeCode.replace(/^STF-?/i, '') || 'ID'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#2B150A] truncate">
                              {rec.staffName}{' '}
                              <span className="font-mono text-xs font-semibold text-stone-500">
                                ({rec.employeeCode})
                              </span>
                            </p>
                            <p className="text-xs text-stone-600">
                              {rec.role} · {rec.department}
                            </p>
                            <p className="text-xs text-emerald-700 font-mono mt-0.5">
                              In: {rec.clockInSaTime} SAST ({rec.saDate}) · Elapsed:{' '}
                              <strong>{formatDurationHM(elapsed)}</strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={busyRecordId === rec.id}
                                onClick={() => handleManualClockOut(rec.id)}
                                className="min-h-[38px] px-3 rounded-xl bg-[#B85D3B] hover:bg-[#9f4d2f] text-white text-xs font-bold cursor-pointer"
                              >
                                {busyRecordId === rec.id ? 'Saving…' : 'Confirm Out'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmClockOutId(null)}
                                className="min-h-[38px] px-3 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClockOutId(rec.id)}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-[#B85D3B]/40 text-[#B85D3B] hover:bg-[#B85D3B] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>Manager Clock Out</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Complete Attendance Shift Log */}
            <div className="rounded-3xl border border-stone-200 bg-white overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B150A]">
                    Shift Attendance History
                  </h2>
                  <p className="text-xs text-stone-500">
                    All recorded Clock-In & Clock-Out events in South African Standard Time
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={registerSearch}
                      onChange={(e) => setRegisterSearch(e.target.value)}
                      placeholder="Search worker, ID, date..."
                      className="w-full sm:w-56 min-h-[42px] pl-9 pr-3 rounded-xl border border-stone-200 text-base sm:text-sm focus:border-[#CC8468] focus:outline-none"
                    />
                  </div>
                  <select
                    value={registerStatusFilter}
                    onChange={(e) => setRegisterStatusFilter(e.target.value as any)}
                    className="min-h-[42px] px-3 rounded-xl border border-stone-200 bg-white text-base sm:text-sm font-medium text-[#2B150A] focus:border-[#CC8468] focus:outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="CLOCKED_IN">Clocked In</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                </div>
              </div>

              {filteredRegisterRecords.length === 0 ? (
                <div className="p-8 text-center text-sm text-stone-500">
                  No attendance records match your filter.
                </div>
              ) : (
                <>
                  {/* Desktop High-Density Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-stone-50 border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-4 font-semibold">SA Date</th>
                          <th className="py-3 px-4 font-semibold">Worker & ID</th>
                          <th className="py-3 px-4 font-semibold">Department</th>
                          <th className="py-3 px-4 font-semibold">Clock In (SAST)</th>
                          <th className="py-3 px-4 font-semibold">Clock Out (SAST)</th>
                          <th className="py-3 px-4 font-semibold">Duration</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 text-sm">
                        {filteredRegisterRecords.slice(0, 100).map((rec) => (
                          <tr key={rec.id} className="hover:bg-stone-50/60">
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-[#2B150A]">
                              {rec.saDate}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#2B150A]">{rec.staffName}</p>
                              <p className="font-mono text-xs text-stone-500">{rec.employeeCode}</p>
                            </td>
                            <td className="py-3 px-4 text-xs text-stone-600">{rec.department}</td>
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-700">
                              {rec.clockInSaTime}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-[#B85D3B]">
                              {rec.clockOutSaTime || '—'}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-[#2B150A]">
                              {rec.status === 'COMPLETED'
                                ? formatDurationHM(rec.durationMinutes)
                                : `${formatDurationHM(computeElapsedMinutes(rec.clockInIso))} (live)`}
                              {(rec.overtimeMinutes || 0) > 0 && (
                                <span className="block text-[11px] text-[#B85D3B]">
                                  +{formatDurationHM(rec.overtimeMinutes)} OT
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                                  rec.status === 'CLOCKED_IN'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-stone-100 text-stone-700 border border-stone-200'
                                }`}
                              >
                                {rec.status === 'CLOCKED_IN' ? 'On Shift' : 'Completed'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              {confirmDeleteId === rec.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecord(rec.id)}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded-lg border border-stone-200 text-xs text-stone-600 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(rec.id)}
                                  title="Remove attendance entry"
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Compact Cards */}
                  <div className="md:hidden divide-y divide-stone-100">
                    {filteredRegisterRecords.slice(0, 60).map((rec) => (
                      <div key={rec.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#2B150A]">{rec.staffName}</p>
                            <p className="text-xs text-stone-500 font-mono">
                              {rec.employeeCode} · {rec.saDate}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              rec.status === 'CLOCKED_IN'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {rec.status === 'CLOCKED_IN' ? 'On Shift' : 'Completed'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs bg-stone-50 rounded-xl p-2.5 font-mono">
                          <div>
                            <span className="block text-[10px] text-stone-500 font-sans">In (SAST)</span>
                            <span className="font-semibold text-emerald-700">{rec.clockInSaTime}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-stone-500 font-sans">Out (SAST)</span>
                            <span className="font-semibold text-[#B85D3B]">
                              {rec.clockOutSaTime || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-stone-500 font-sans">Duration</span>
                            <span className="font-semibold text-[#2B150A]">
                              {rec.status === 'COMPLETED'
                                ? formatDurationHM(rec.durationMinutes)
                                : formatDurationHM(computeElapsedMinutes(rec.clockInIso))}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: TWO QR CODES (CLOCK IN + CLOCK OUT) & WALL POSTERS         */}
        {/* ================================================================= */}
        {activeTab === 'qr-codes' && (
          <div className="space-y-6">
            {/* Base URL & Print Action Bar */}
            <div className="rounded-3xl border border-stone-200 bg-white p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex-1 space-y-1.5">
                <label
                  htmlFor="qr-base-url"
                  className="block text-xs font-bold uppercase tracking-wider text-stone-500"
                >
                  QR Code App URL (automatically linked to your live web address)
                </label>
                <input
                  id="qr-base-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 focus:border-[#CC8468] focus:outline-none text-base sm:text-sm font-mono text-[#2B150A]"
                />
                <p className="text-xs text-stone-500">
                  Print both posters and stick them at the bakery entrance. Workers scan with their phone camera and enter their Employee ID — no login needed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => triggerPrint('posters')}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-2xl bg-[#2B150A] hover:bg-[#3f2010] text-white text-sm font-bold transition-colors shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Both A4 Wall Posters</span>
              </button>
            </div>

            {/* Two Dedicated QR Cards Side by Side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* QR #1: CLOCK IN */}
              <div className="rounded-3xl border-2 border-emerald-600/30 bg-white overflow-hidden shadow-sm">
                <div className="bg-emerald-700 text-white px-6 py-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                      <LogIn className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
                        QR Code #1 · Arrival
                      </p>
                      <h2 className="font-serif text-xl font-bold">CLOCK IN QR Code</h2>
                    </div>
                  </div>
                </div>

                <div className="p-6 flex flex-col items-center text-center space-y-4">
                  <div className="p-4 rounded-2xl border-2 border-emerald-600/25 bg-white shadow-2xs">
                    {clockInQrDataUrl ? (
                      <img
                        src={clockInQrDataUrl}
                        alt="Worker Clock In QR Code"
                        className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                      />
                    ) : (
                      <div className="w-56 h-56 flex items-center justify-center text-stone-400 text-xs">
                        Generating QR…
                      </div>
                    )}
                  </div>

                  <div className="w-full rounded-xl bg-stone-50 border border-stone-200 px-3 py-2 text-[11px] font-mono text-stone-600 break-all">
                    {clockInUrl}
                  </div>

                  <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadPosterPng('in')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Poster PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyLink('in')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#2B150A] cursor-pointer"
                    >
                      {copiedKey === 'in' ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                    {onOpenKiosk && (
                      <button
                        type="button"
                        onClick={() => onOpenKiosk('in')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Test In</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* QR #2: CLOCK OUT */}
              <div className="rounded-3xl border-2 border-[#B85D3B]/35 bg-white overflow-hidden shadow-sm">
                <div className="bg-[#B85D3B] text-white px-6 py-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                      <LogOut className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-amber-100 font-semibold">
                        QR Code #2 · Departure
                      </p>
                      <h2 className="font-serif text-xl font-bold">CLOCK OUT QR Code</h2>
                    </div>
                  </div>
                </div>

                <div className="p-6 flex flex-col items-center text-center space-y-4">
                  <div className="p-4 rounded-2xl border-2 border-[#B85D3B]/25 bg-white shadow-2xs">
                    {clockOutQrDataUrl ? (
                      <img
                        src={clockOutQrDataUrl}
                        alt="Worker Clock Out QR Code"
                        className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                      />
                    ) : (
                      <div className="w-56 h-56 flex items-center justify-center text-stone-400 text-xs">
                        Generating QR…
                      </div>
                    )}
                  </div>

                  <div className="w-full rounded-xl bg-stone-50 border border-stone-200 px-3 py-2 text-[11px] font-mono text-stone-600 break-all">
                    {clockOutUrl}
                  </div>

                  <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadPosterPng('out')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#B85D3B] hover:bg-[#9f4d2f] text-white text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Poster PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyLink('out')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#2B150A] cursor-pointer"
                    >
                      {copiedKey === 'out' ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                    {onOpenKiosk && (
                      <button
                        type="button"
                        onClick={() => onOpenKiosk('out')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-[#B85D3B]/30 bg-amber-50 hover:bg-amber-100 text-[#9f4d2f] text-xs font-bold cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Test Out</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Staff Employee ID Quick Reference Sheet */}
            <div className="rounded-3xl border border-stone-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#2B150A]">
                    Staff Employee IDs for QR Clock-In ({(staff || []).length})
                  </h3>
                  <p className="text-xs text-stone-500">
                    Share each worker&apos;s Employee ID below so they can clock in and out after scanning.
                  </p>
                </div>
                {onNavigateToStaff && (
                  <button
                    type="button"
                    onClick={onNavigateToStaff}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#2B150A] self-start sm:self-auto cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-[#CC8468]" />
                    <span>Manage Staff Directory</span>
                  </button>
                )}
              </div>

              {(staff || []).length === 0 ? (
                <div className="p-6 text-center text-sm text-stone-500">
                  No staff members added yet. Add workers under <strong>Staff & Monthly Payroll</strong> to assign Employee IDs.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 sm:p-5">
                  {(staff || []).map((member) => (
                    <div
                      key={member.id}
                      className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#2B150A] truncate">{member.name}</p>
                        <p className="text-xs text-stone-500 truncate">
                          {member.role} · {member.department}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold px-2.5 py-1.5 rounded-lg bg-[#2B150A] text-[#FAF7F2] shrink-0">
                        {member.employeeCode}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: OWNER MONTHLY ATTENDANCE REPORTS (SAST)                    */}
        {/* ================================================================= */}
        {activeTab === 'monthly-reports' && (
          <div className="space-y-5">
            {/* Report Controls & Actions */}
            <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                  <div>
                    <label
                      htmlFor="report-month-picker"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1"
                    >
                      South Africa Month
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="report-month-picker"
                        type="month"
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value || getCurrentSouthAfricaMonth())}
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-stone-200 text-base sm:text-sm font-semibold text-[#2B150A] focus:border-[#CC8468] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="report-dept-filter"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1"
                    >
                      Department
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="report-dept-filter"
                        value={departmentFilter}
                        onChange={(e) => setDepartmentFilter(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-stone-200 bg-white text-base sm:text-sm font-semibold text-[#2B150A] focus:border-[#CC8468] focus:outline-none"
                      >
                        {departments.map((d) => (
                          <option key={d} value={d}>
                            {d === 'ALL' ? 'All Departments' : d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="report-worker-search"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1"
                    >
                      Filter Worker
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="report-worker-search"
                        type="text"
                        value={reportSearch}
                        onChange={(e) => setReportSearch(e.target.value)}
                        placeholder="Name or ID..."
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-stone-200 text-base sm:text-sm focus:border-[#CC8468] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Export & Push Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendMonthlyReportPush}
                    disabled={pushingMonthlyReport}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#CC8468] hover:bg-[#b86d50] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {pushingMonthlyReport ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                    <span>Push Report to Owner</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMonthlyCsv}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-bold text-[#2B150A] transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-700" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPrint('monthly-report')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#2B150A] hover:bg-[#3f2010] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print / PDF</span>
                  </button>
                </div>
              </div>

              {reportBanner && (
                <div
                  className={`rounded-2xl p-3.5 flex items-start gap-2.5 text-xs font-medium border ${
                    reportBanner.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {reportBanner.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <span>{reportBanner.message}</span>
                </div>
              )}
            </div>

            {/* 4 Executive Monthly KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Active Workers</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2B150A]">
                  {monthlyReport.totalWorkersActive}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">{monthlyReport.monthLabel}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Shifts Logged</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2B150A]">
                  {monthlyReport.completedShifts}
                  {monthlyReport.openShifts > 0 && (
                    <span className="text-sm font-semibold text-emerald-700 ml-1">
                      (+{monthlyReport.openShifts} live)
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Completed SAST shifts</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Total Hours Worked</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-emerald-700">
                  {formatHoursDecimal(monthlyReport.totalMinutes)}h
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5 font-mono">
                  Reg {formatHoursDecimal(monthlyReport.regularMinutes)}h · OT{' '}
                  {formatHoursDecimal(monthlyReport.overtimeMinutes)}h
                </p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">Est. Hourly Wages</p>
                <p className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#B85D3B]">
                  {formatZar(monthlyReport.totalEstimatedPay)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Based on staff hourly & OT rates</p>
              </div>
            </div>

            {/* Per-Worker Monthly Breakdown Table */}
            <div className="rounded-3xl border border-stone-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B150A]">
                    Monthly Worker Attendance Summary — {monthlyReport.monthLabel}
                  </h2>
                  <p className="text-xs text-stone-500">
                    Click any worker to inspect daily SAST clock-in & clock-out timestamps (SA BCEA 9h/day overtime split)
                  </p>
                </div>
              </div>

              {filteredReportWorkers.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-stone-700">
                    No attendance logged for {monthlyReport.monthLabel}.
                  </p>
                  <p className="text-xs text-stone-500">
                    Worker QR clock-ins and clock-outs for this month will summarize here automatically.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {filteredReportWorkers.map((worker) => {
                    const isExpanded = expandedWorkerId === worker.staffId;
                    return (
                      <div key={worker.staffId} className="bg-white">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedWorkerId(isExpanded ? null : worker.staffId)
                          }
                          className="w-full p-4 sm:px-5 text-left hover:bg-stone-50/80 transition-colors cursor-pointer"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#2B150A] text-[#FAF7F2] flex items-center justify-center font-mono text-xs font-bold shrink-0">
                                {worker.employeeCode.replace(/^STF-?/i, '') || 'ID'}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#2B150A] truncate">
                                  {worker.staffName}{' '}
                                  <span className="font-mono text-xs font-normal text-stone-500">
                                    ({worker.employeeCode})
                                  </span>
                                </p>
                                <p className="text-xs text-stone-500 truncate">
                                  {worker.role} · {worker.department} · Avg In {worker.avgClockInSaTime} / Out{' '}
                                  {worker.avgClockOutSaTime} SAST
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs font-mono">
                              <div>
                                <span className="block text-[10px] text-stone-500 font-sans">Days / Shifts</span>
                                <span className="font-bold text-[#2B150A]">
                                  {worker.daysWorked}d / {worker.completedShifts}s
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-stone-500 font-sans">Regular</span>
                                <span className="font-bold text-stone-800">
                                  {formatHoursDecimal(worker.regularMinutes)}h
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-stone-500 font-sans">Overtime</span>
                                <span
                                  className={`font-bold ${
                                    worker.overtimeMinutes > 0 ? 'text-[#B85D3B]' : 'text-stone-400'
                                  }`}
                                >
                                  {formatHoursDecimal(worker.overtimeMinutes)}h
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-stone-500 font-sans">Total Hrs</span>
                                <span className="font-bold text-emerald-700">
                                  {formatHoursDecimal(worker.totalMinutes)}h
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-stone-500 font-sans">Est. Pay</span>
                                <span className="font-bold text-[#2B150A]">
                                  {formatZar(worker.estimatedTotalPay)}
                                </span>
                              </div>
                              <div className="text-stone-400">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Expanded Daily Shift Breakdown */}
                        {isExpanded && (
                          <div className="px-4 sm:px-6 pb-4 bg-stone-50/80 border-t border-stone-100">
                            <div className="overflow-x-auto pt-3">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className="text-[10px] uppercase tracking-wider text-stone-500 border-b border-stone-200">
                                    <th className="py-2 pr-3">SA Date</th>
                                    <th className="py-2 pr-3">Clock In (SAST)</th>
                                    <th className="py-2 pr-3">Clock Out (SAST)</th>
                                    <th className="py-2 pr-3">Total</th>
                                    <th className="py-2 pr-3">Regular / OT</th>
                                    <th className="py-2">Note</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-stone-200/70 font-mono">
                                  {worker.records.map((r) => (
                                    <tr key={r.id}>
                                      <td className="py-2 pr-3 font-semibold text-[#2B150A]">
                                        {r.saDate}
                                      </td>
                                      <td className="py-2 pr-3 text-emerald-700 font-semibold">
                                        {r.clockInSaTime}
                                      </td>
                                      <td className="py-2 pr-3 text-[#B85D3B] font-semibold">
                                        {r.clockOutSaTime || 'Active'}
                                      </td>
                                      <td className="py-2 pr-3 font-semibold text-[#2B150A]">
                                        {r.status === 'COMPLETED'
                                          ? formatDurationHM(r.durationMinutes)
                                          : 'In Progress'}
                                      </td>
                                      <td className="py-2 pr-3 text-stone-600">
                                        {r.status === 'COMPLETED'
                                          ? `${formatDurationHM(r.regularMinutes)} / ${formatDurationHM(r.overtimeMinutes)}`
                                          : '—'}
                                      </td>
                                      <td className="py-2 font-sans text-stone-500">
                                        {[r.clockInNote, r.clockOutNote].filter(Boolean).join(' · ') || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* DEDICATED PRINT LAYOUT 1: TWO A4 QR WALL POSTERS                    */}
      {/* =================================================================== */}
      {printMode === 'posters' && (
        <div className="hidden print:block bg-white text-[#2B150A]">
          {/* Page 1: CLOCK IN POSTER */}
          <div className="min-h-screen flex flex-col items-center justify-between p-10 border-4 border-emerald-700 rounded-3xl break-after-page">
            <div className="text-center space-y-2">
              <p className="text-sm font-bold uppercase tracking-[0.25em] text-stone-500">
                {company?.tradingName || company?.companyName || 'Savouré Artisanal Bakery'}
              </p>
              <h1 className="text-6xl font-extrabold tracking-tight text-emerald-700">
                CLOCK IN
              </h1>
              <p className="text-xl font-semibold text-[#2B150A]">
                SCAN THIS QR CODE TO START YOUR SHIFT
              </p>
            </div>

            <div className="p-6 border-4 border-emerald-700 rounded-3xl bg-white my-6">
              {clockInQrDataUrl && (
                <img src={clockInQrDataUrl} alt="Clock In QR" className="w-80 h-80 object-contain" />
              )}
            </div>

            <div className="text-center space-y-2 max-w-md">
              <p className="text-lg font-bold">1. Scan with your phone camera</p>
              <p className="text-lg font-bold">2. Enter your Employee ID (e.g. STF-001)</p>
              <p className="text-lg font-bold">3. Tap CONFIRM CLOCK IN</p>
              <p className="pt-4 text-xs font-mono text-stone-500">
                South African Standard Time (SAST · UTC+2) · {clockInUrl}
              </p>
            </div>
          </div>

          {/* Page 2: CLOCK OUT POSTER */}
          <div className="min-h-screen flex flex-col items-center justify-between p-10 border-4 border-[#B85D3B] rounded-3xl">
            <div className="text-center space-y-2">
              <p className="text-sm font-bold uppercase tracking-[0.25em] text-stone-500">
                {company?.tradingName || company?.companyName || 'Savouré Artisanal Bakery'}
              </p>
              <h1 className="text-6xl font-extrabold tracking-tight text-[#B85D3B]">
                CLOCK OUT
              </h1>
              <p className="text-xl font-semibold text-[#2B150A]">
                SCAN THIS QR CODE TO END YOUR SHIFT
              </p>
            </div>

            <div className="p-6 border-4 border-[#B85D3B] rounded-3xl bg-white my-6">
              {clockOutQrDataUrl && (
                <img src={clockOutQrDataUrl} alt="Clock Out QR" className="w-80 h-80 object-contain" />
              )}
            </div>

            <div className="text-center space-y-2 max-w-md">
              <p className="text-lg font-bold">1. Scan with your phone camera</p>
              <p className="text-lg font-bold">2. Enter your Employee ID (e.g. STF-001)</p>
              <p className="text-lg font-bold">3. Tap CONFIRM CLOCK OUT</p>
              <p className="pt-4 text-xs font-mono text-stone-500">
                South African Standard Time (SAST · UTC+2) · {clockOutUrl}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* DEDICATED PRINT LAYOUT 2: OWNER MONTHLY ATTENDANCE REPORT           */}
      {/* =================================================================== */}
      {printMode === 'monthly-report' && (
        <div className="hidden print:block bg-white text-[#2B150A] p-6 space-y-6">
          <div className="border-b-2 border-[#2B150A] pb-4 flex items-end justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-500 font-bold">
                {company?.tradingName || company?.companyName || 'Savouré Artisanal Bakery'}
              </p>
              <h1 className="font-serif text-2xl font-bold">
                Monthly Worker Attendance Report — {monthlyReport.monthLabel}
              </h1>
              <p className="text-xs text-stone-600 mt-1">
                Timezone: Africa/Johannesburg (SAST · UTC+2) · Department: {departmentFilter}
              </p>
            </div>
            <div className="text-right text-xs font-mono text-stone-600">
              <p>Generated: {monthlyReport.generatedAtSa}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 text-center">
            <div className="border border-stone-300 rounded-xl p-3">
              <p className="text-[10px] uppercase text-stone-500">Active Workers</p>
              <p className="text-xl font-bold font-mono">{monthlyReport.totalWorkersActive}</p>
            </div>
            <div className="border border-stone-300 rounded-xl p-3">
              <p className="text-[10px] uppercase text-stone-500">Completed Shifts</p>
              <p className="text-xl font-bold font-mono">{monthlyReport.completedShifts}</p>
            </div>
            <div className="border border-stone-300 rounded-xl p-3">
              <p className="text-[10px] uppercase text-stone-500">Total Hours (Reg / OT)</p>
              <p className="text-xl font-bold font-mono">
                {formatHoursDecimal(monthlyReport.totalMinutes)}h
              </p>
              <p className="text-[10px] font-mono text-stone-500">
                {formatHoursDecimal(monthlyReport.regularMinutes)}h /{' '}
                {formatHoursDecimal(monthlyReport.overtimeMinutes)}h OT
              </p>
            </div>
            <div className="border border-stone-300 rounded-xl p-3">
              <p className="text-[10px] uppercase text-stone-500">Est. Hourly Wages</p>
              <p className="text-xl font-bold font-mono">
                {formatZar(monthlyReport.totalEstimatedPay)}
              </p>
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-stone-300 text-[10px] uppercase">
                <th className="py-2 pr-2">ID</th>
                <th className="py-2 pr-2">Worker</th>
                <th className="py-2 pr-2">Dept</th>
                <th className="py-2 pr-2">Days</th>
                <th className="py-2 pr-2">Shifts</th>
                <th className="py-2 pr-2">Reg Hrs</th>
                <th className="py-2 pr-2">OT Hrs</th>
                <th className="py-2 pr-2">Total Hrs</th>
                <th className="py-2 pr-2">Avg In / Out</th>
                <th className="py-2 text-right">Est. Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 font-mono">
              {monthlyReport.workers.map((w) => (
                <tr key={w.staffId}>
                  <td className="py-2 pr-2 font-bold">{w.employeeCode}</td>
                  <td className="py-2 pr-2 font-sans font-semibold">{w.staffName}</td>
                  <td className="py-2 pr-2 font-sans">{w.department}</td>
                  <td className="py-2 pr-2">{w.daysWorked}</td>
                  <td className="py-2 pr-2">{w.completedShifts}</td>
                  <td className="py-2 pr-2">{formatHoursDecimal(w.regularMinutes)}</td>
                  <td className="py-2 pr-2">{formatHoursDecimal(w.overtimeMinutes)}</td>
                  <td className="py-2 pr-2 font-bold">{formatHoursDecimal(w.totalMinutes)}</td>
                  <td className="py-2 pr-2">
                    {w.avgClockInSaTime} / {w.avgClockOutSaTime}
                  </td>
                  <td className="py-2 text-right font-bold">{formatZar(w.estimatedTotalPay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
