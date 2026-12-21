import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Clock,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Camera,
  X,
  UserCheck,
  Bell,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { useERP } from '../context/ERPContext';
import type { AttendanceRecord } from '../types/erp';
import {
  getSouthAfricaTimestamp,
  findStaffByEmployeeId,
  formatDurationHM,
} from '../utils/southAfricaTime';

interface WorkerClockStationViewProps {
  initialAction: 'in' | 'out';
  onBackToWebsite?: () => void;
  onOpenAdmin?: () => void;
}

interface LookupResult {
  found: boolean;
  staff?: {
    id: string;
    name: string;
    employeeCode: string;
    role: string;
    department: string;
  };
  activeShift?: {
    id: string;
    saDate: string;
    clockInSaTime: string;
    clockInIso: string;
  } | null;
}

export const WorkerClockStationView: React.FC<WorkerClockStationViewProps> = ({
  initialAction,
  onBackToWebsite,
  onOpenAdmin,
}) => {
  const { staff, attendanceRecords, company, recordWorkerClockAction } = useERP();

  const [action, setAction] = useState<'in' | 'out'>(initialAction);
  const [saNow, setSaNow] = useState(() => getSouthAfricaTimestamp());
  const [employeeId, setEmployeeId] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    action: 'in' | 'out';
    record: AttendanceRecord;
    pushNotifiedDevices: number;
  } | null>(null);

  // Server-verified lookup state (works even before client Firestore syncs on a brand new phone)
  const [serverLookup, setServerLookup] = useState<LookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  // Built-in QR Scanner modal state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Sync if URL initialAction changes
  useEffect(() => {
    setAction(initialAction);
  }, [initialAction]);

  // Live South African clock (updates every 1 second)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSaNow(getSouthAfricaTimestamp());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Local immediate staff match from ERPContext
  const localMatchedStaff = useMemo(() => {
    if (!employeeId.trim()) return undefined;
    return findStaffByEmployeeId(staff || [], employeeId);
  }, [staff, employeeId]);

  const localActiveShift = useMemo(() => {
    if (!localMatchedStaff) return null;
    return (
      (attendanceRecords || []).find(
        (r) =>
          (r.staffId === localMatchedStaff.id || r.employeeCode === localMatchedStaff.employeeCode) &&
          r.status === 'CLOCKED_IN'
      ) || null
    );
  }, [attendanceRecords, localMatchedStaff]);

  // Debounced server lookup for authoritative active-shift status
  useEffect(() => {
    const trimmed = employeeId.trim();
    if (trimmed.length < 1) {
      setServerLookup(null);
      setLookingUp(false);
      return;
    }

    let cancelled = false;
    setLookingUp(true);
    const timeout = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/attendance/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ employeeId: trimmed }),
        });
        if (!res.ok) throw new Error('Lookup failed');
        const data = (await res.json()) as LookupResult;
        if (!cancelled) {
          setServerLookup(data);
        }
      } catch {
        if (!cancelled) {
          setServerLookup(null);
        }
      } finally {
        if (!cancelled) {
          setLookingUp(false);
        }
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [employeeId]);

  const resolvedStaff = serverLookup?.found && serverLookup.staff
    ? serverLookup.staff
    : localMatchedStaff
      ? {
          id: localMatchedStaff.id,
          name: localMatchedStaff.name,
          employeeCode: localMatchedStaff.employeeCode,
          role: localMatchedStaff.role,
          department: localMatchedStaff.department,
        }
      : null;

  const resolvedActiveShift =
    serverLookup?.found
      ? serverLookup.activeShift || null
      : localActiveShift
        ? {
            id: localActiveShift.id,
            saDate: localActiveShift.saDate,
            clockInSaTime: localActiveShift.clockInSaTime,
            clockInIso: localActiveShift.clockInIso,
          }
        : null;

  // Manage camera QR scanner lifecycle
  useEffect(() => {
    if (!scannerOpen) return;

    let stopped = false;
    setScannerError(null);

    const startScanner = async () => {
      try {
        const qr = new Html5Qrcode('worker-qr-reader');
        scannerRef.current = qr;
        await qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (stopped) return;
            const upper = decodedText.toUpperCase();
            let detectedAction: 'in' | 'out' | null = null;
            try {
              const u = new URL(decodedText, window.location.origin);
              const act = u.searchParams.get('action');
              if (act === 'in' || act === 'out') detectedAction = act;
            } catch {
              // Not a URL; check plain token format
            }
            if (!detectedAction) {
              if (upper.includes('ACTION=OUT') || upper.includes('CLOCK_OUT') || upper.includes('CLOCK-OUT')) {
                detectedAction = 'out';
              } else if (upper.includes('ACTION=IN') || upper.includes('CLOCK_IN') || upper.includes('CLOCK-IN')) {
                detectedAction = 'in';
              }
            }

            if (detectedAction) {
              setAction(detectedAction);
              setErrorMsg(null);
              setReceipt(null);
              try {
                const url = new URL(window.location.href);
                url.searchParams.set('view', 'clock');
                url.searchParams.set('action', detectedAction);
                window.history.replaceState({}, '', url.toString());
              } catch {}
              setScannerOpen(false);
              window.setTimeout(() => inputRef.current?.focus(), 180);
            } else {
              setScannerError('This QR code is not a Savouré Clock-In or Clock-Out code.');
            }
          },
          () => {
            // Ignore per-frame scan misses
          }
        );
      } catch (err: any) {
        if (!stopped) {
          setScannerError(
            err?.message || 'Camera access was blocked. Allow camera permissions or scan with your phone camera app.'
          );
        }
      }
    };

    const initTimer = window.setTimeout(startScanner, 120);

    return () => {
      stopped = true;
      window.clearTimeout(initTimer);
      if (scannerRef.current) {
        const activeScanner = scannerRef.current;
        scannerRef.current = null;
        activeScanner
          .stop()
          .then(() => activeScanner.clear())
          .catch(() => {});
      }
    };
  }, [scannerOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmed = employeeId.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your Employee ID (for example: STF-001 or 001).');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const result = await recordWorkerClockAction({
        employeeId: trimmed,
        action,
        note: note.trim() || undefined,
      });

      if (!result.ok || !result.record) {
        setErrorMsg(result.error || 'Could not record attendance. Please verify your Employee ID.');
        return;
      }

      setReceipt({
        action,
        record: result.record,
        pushNotifiedDevices: result.pushNotifiedDevices || 0,
      });
      setEmployeeId('');
      setNote('');
      setServerLookup(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Connection error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setReceipt(null);
    setErrorMsg(null);
    setEmployeeId('');
    setNote('');
    setServerLookup(null);
    window.setTimeout(() => inputRef.current?.focus(), 100);
  };

  const isClockIn = action === 'in';

  return (
    <div className="min-h-[100dvh] w-full bg-[#FAF7F2] text-[#2B150A] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Compact Top Bar */}
      <header className="w-full bg-white border-b border-stone-200 px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2B150A] text-[#FAF7F2] flex items-center justify-center shrink-0 shadow-xs">
              <QrCode className="w-5 h-5 text-[#E8B49A]" />
            </div>
            <div className="min-w-0">
              <p className="font-serif text-sm font-bold text-[#2B150A] truncate">
                {company?.tradingName || company?.companyName || 'Savouré Bakery'}
              </p>
              <p className="text-[11px] text-stone-500 truncate">Staff QR Time & Attendance</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-semibold text-[#2B150A] transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#CC8468]" />
              <span>Scan QR</span>
            </button>
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                title="Owner ERP Login"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 hover:text-[#2B150A] transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Mobile-First Content */}
      <main className="flex-1 px-4 py-5 sm:py-8">
        <div className="max-w-lg mx-auto space-y-5">
          {/* Live South African Time & Date Card */}
          <section className="rounded-3xl bg-[#2B150A] text-[#FAF7F2] p-5 sm:p-6 shadow-md">
            <div className="flex items-center justify-between gap-2 text-xs text-[#E8B49A] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                South African Standard Time
              </span>
              <span className="font-mono text-[11px] text-stone-300">SAST · UTC+2</span>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-3 flex-wrap">
              <div className="font-mono tabular-nums text-4xl sm:text-5xl font-bold tracking-tight text-white">
                {saNow.saTime}
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-[#F6E4D8]">{saNow.saWeekday}</p>
                <p className="text-xs text-stone-300">{saNow.saDateDisplay}</p>
              </div>
            </div>
          </section>

          {/* Active QR Station Banner (Clock In vs Clock Out) */}
          <section
            className={`rounded-3xl border-2 p-5 sm:p-6 bg-white shadow-sm ${
              isClockIn ? 'border-emerald-600/30' : 'border-[#B85D3B]/35'
            }`}
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    isClockIn
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#B85D3B] text-white'
                  }`}
                >
                  {isClockIn ? <LogIn className="w-6 h-6" /> : <LogOut className="w-6 h-6" />}
                </div>
                <div>
                  <p
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      isClockIn ? 'text-emerald-700' : 'text-[#B85D3B]'
                    }`}
                  >
                    {isClockIn ? 'QR Code #1 · Arrival Station' : 'QR Code #2 · Departure Station'}
                  </p>
                  <h1 className="font-serif text-2xl font-bold text-[#2B150A] leading-tight">
                    {isClockIn ? 'Worker Clock In' : 'Worker Clock Out'}
                  </h1>
                </div>
              </div>
            </div>

            {receipt ? (
              /* Confirmation Receipt */
              <div className="space-y-4">
                <div
                  className={`rounded-2xl p-4 border ${
                    receipt.action === 'in'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-[#2B150A]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className={`w-6 h-6 shrink-0 mt-0.5 ${
                        receipt.action === 'in' ? 'text-emerald-600' : 'text-[#B85D3B]'
                      }`}
                    />
                    <div className="space-y-1 min-w-0">
                      <p className="font-bold text-base">
                        {receipt.action === 'in'
                          ? 'Clock-In Recorded Successfully'
                          : 'Clock-Out Recorded Successfully'}
                      </p>
                      <p className="text-sm opacity-90">
                        <strong>{receipt.record.staffName}</strong> ({receipt.record.employeeCode})
                      </p>
                      <p className="text-xs opacity-75">
                        {receipt.record.role} · {receipt.record.department}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-500">South Africa Date</span>
                    <span className="font-mono font-semibold text-[#2B150A]">
                      {receipt.record.saDate}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-500">Clock In (SAST)</span>
                    <span className="font-mono font-semibold text-emerald-700">
                      {receipt.record.clockInSaTime}
                    </span>
                  </div>
                  {receipt.record.clockOutSaTime && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-500">Clock Out (SAST)</span>
                      <span className="font-mono font-semibold text-[#B85D3B]">
                        {receipt.record.clockOutSaTime}
                      </span>
                    </div>
                  )}
                  {typeof receipt.record.durationMinutes === 'number' && receipt.action === 'out' && (
                    <>
                      <div className="h-px bg-stone-200 my-1" />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-stone-600 font-medium">Total Shift Duration</span>
                        <span className="font-mono font-bold text-[#2B150A]">
                          {formatDurationHM(receipt.record.durationMinutes)}
                        </span>
                      </div>
                      {(receipt.record.overtimeMinutes || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-stone-500">Regular / Overtime</span>
                          <span className="font-mono text-stone-700">
                            {formatDurationHM(receipt.record.regularMinutes)} reg ·{' '}
                            {formatDurationHM(receipt.record.overtimeMinutes)} OT
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-stone-600 bg-stone-50 rounded-xl px-3.5 py-2.5 border border-stone-200">
                  <Bell className="w-4 h-4 text-[#CC8468] shrink-0" />
                  <span>
                    {receipt.pushNotifiedDevices > 0
                      ? `Owner notified instantly on ${receipt.pushNotifiedDevices} registered device${receipt.pushNotifiedDevices === 1 ? '' : 's'}.`
                      : 'Attendance logged to the Owner register & monthly report.'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="w-full min-h-[52px] rounded-2xl bg-[#2B150A] hover:bg-[#3e2011] text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Done / Next Worker</span>
                </button>
              </div>
            ) : (
              /* Clock-In / Clock-Out Entry Form */
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="worker-employee-id"
                    className="block text-sm font-semibold text-[#2B150A] mb-1.5"
                  >
                    Enter Your Employee ID
                  </label>
                  <div className="relative">
                    <input
                      ref={inputRef}
                      id="worker-employee-id"
                      type="text"
                      value={employeeId}
                      onChange={(e) => {
                        setEmployeeId(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="e.g. STF-001 or 001"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      className="w-full min-h-[54px] px-4 pr-11 rounded-2xl border-2 border-stone-300 focus:border-[#2B150A] focus:outline-none bg-white text-lg font-mono font-bold uppercase tracking-wider text-[#2B150A] placeholder:text-stone-400 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal"
                    />
                    {employeeId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmployeeId('');
                          setServerLookup(null);
                          setErrorMsg(null);
                          inputRef.current?.focus();
                        }}
                        aria-label="Clear Employee ID"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-stone-500">
                    Type your assigned Staff Code (e.g. <span className="font-mono font-semibold">STF-001</span>), short number (<span className="font-mono font-semibold">001</span>), or SA ID number.
                  </p>
                </div>

                {/* Live Worker Verification Card */}
                {employeeId.trim().length > 0 && (
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                    {lookingUp && !resolvedStaff ? (
                      <div className="flex items-center gap-2 text-xs text-stone-600">
                        <Loader2 className="w-4 h-4 animate-spin text-[#CC8468]" />
                        <span>Checking Employee ID…</span>
                      </div>
                    ) : resolvedStaff ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                              <UserCheck className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#2B150A] truncate">
                                {resolvedStaff.name}
                              </p>
                              <p className="text-xs text-stone-600 truncate">
                                {resolvedStaff.employeeCode} · {resolvedStaff.role} ({resolvedStaff.department})
                              </p>
                            </div>
                          </div>
                        </div>

                        {resolvedActiveShift ? (
                          <div
                            className={`text-xs rounded-xl px-3 py-2 font-medium ${
                              isClockIn
                                ? 'bg-amber-100/80 text-amber-950 border border-amber-200'
                                : 'bg-emerald-100/70 text-emerald-900 border border-emerald-200'
                            }`}
                          >
                            {isClockIn
                              ? `Already clocked in since ${resolvedActiveShift.clockInSaTime} SAST (${resolvedActiveShift.saDate}). Scan the Clock-Out QR code to end your shift.`
                              : `Active shift started at ${resolvedActiveShift.clockInSaTime} SAST (${resolvedActiveShift.saDate}). Ready to clock out.`}
                          </div>
                        ) : (
                          <div
                            className={`text-xs rounded-xl px-3 py-2 font-medium ${
                              isClockIn
                                ? 'bg-emerald-100/70 text-emerald-900 border border-emerald-200'
                                : 'bg-amber-100/80 text-amber-950 border border-amber-200'
                            }`}
                          >
                            {isClockIn
                              ? 'Verified and ready to start your shift.'
                              : 'No active clock-in found for this Employee ID. Please scan the Clock-In QR code first.'}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-amber-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                        <span>No staff member matched "{employeeId.trim()}". Double-check your Employee ID.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Optional Short Shift Note */}
                <div>
                  <label
                    htmlFor="worker-shift-note"
                    className="block text-xs font-semibold text-stone-600 mb-1"
                  >
                    Optional Note (e.g. Early bake / Delivery shift)
                  </label>
                  <input
                    id="worker-shift-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional shift note..."
                    maxLength={120}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 focus:border-[#CC8468] focus:outline-none bg-white text-base text-[#2B150A] placeholder:text-stone-400"
                  />
                </div>

                {errorMsg && (
                  <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5 text-sm text-red-800">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !employeeId.trim()}
                  className={`w-full min-h-[56px] rounded-2xl font-bold text-base text-white flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isClockIn
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-[#B85D3B] hover:bg-[#9f4d2f]'
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Recording SAST Timestamp…</span>
                    </>
                  ) : isClockIn ? (
                    <>
                      <LogIn className="w-5 h-5" />
                      <span>Confirm Clock In</span>
                    </>
                  ) : (
                    <>
                      <LogOut className="w-5 h-5" />
                      <span>Confirm Clock Out</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </section>

          {/* Subtle Footer Guidance */}
          <div className="flex items-center justify-between gap-2 px-1 text-xs text-stone-500">
            <span>
              Wrong station? Scan the{' '}
              <strong className="text-[#2B150A]">{isClockIn ? 'Clock Out' : 'Clock In'}</strong> wall QR code.
            </span>
            {onBackToWebsite && (
              <button
                type="button"
                onClick={onBackToWebsite}
                className="inline-flex items-center gap-1 text-stone-600 hover:text-[#2B150A] font-medium shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Built-In Camera QR Scanner Modal (for Kiosk / Tablet / Re-scan) */}
      {scannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl overflow-hidden shadow-2xl border border-stone-200">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#2B150A]">
                  Scan Clock-In / Clock-Out QR
                </h2>
                <p className="text-xs text-stone-500">
                  Point the camera at either the Clock-In or Clock-Out poster
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div
                id="worker-qr-reader"
                className="w-full min-h-[260px] rounded-2xl overflow-hidden bg-stone-900"
              />
              {scannerError && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  {scannerError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
