import type { AttendanceRecord, StaffMember } from '../types/erp';

export const SA_TIMEZONE = 'Africa/Johannesburg';
export const SA_STANDARD_DAILY_MINUTES = 9 * 60; // South Africa BCEA standard 9h workday

export interface SouthAfricaTimestamp {
  iso: string;
  saDate: string; // YYYY-MM-DD in Africa/Johannesburg
  saMonth: string; // YYYY-MM in Africa/Johannesburg
  saTime: string; // HH:MM:SS (24h)
  saTimeShort: string; // HH:MM (24h)
  saDateDisplay: string; // e.g. "21 Dec 2026"
  saWeekday: string; // e.g. "Monday"
  saFullDisplay: string; // e.g. "21 Dec 2026 · 07:14:22 SAST"
}

export function getSouthAfricaTimestamp(input?: Date | string | number): SouthAfricaTimestamp {
  const date = input ? new Date(input) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const parts = new Intl.DateTimeFormat('en-ZA', {
    timeZone: SA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(safeDate);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = getPart('hour') === '24' ? '00' : getPart('hour');
  const minute = getPart('minute');
  const second = getPart('second');

  const saDate = `${year}-${month}-${day}`;
  const saMonth = `${year}-${month}`;
  const saTime = `${hour}:${minute}:${second}`;
  const saTimeShort = `${hour}:${minute}`;

  const saDateDisplay = new Intl.DateTimeFormat('en-ZA', {
    timeZone: SA_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(safeDate);

  const saWeekday = new Intl.DateTimeFormat('en-ZA', {
    timeZone: SA_TIMEZONE,
    weekday: 'long',
  }).format(safeDate);

  return {
    iso: safeDate.toISOString(),
    saDate,
    saMonth,
    saTime,
    saTimeShort,
    saDateDisplay,
    saWeekday,
    saFullDisplay: `${saDateDisplay} · ${saTime} SAST`,
  };
}

export function getCurrentSouthAfricaMonth(): string {
  return getSouthAfricaTimestamp().saMonth;
}

export function formatSouthAfricaMonthLabel(monthYm: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthYm)) return monthYm;
  const [y, m] = monthYm.split('-').map(Number);
  const d = new Date(Date.UTC(y, (m || 1) - 1, 15, 10, 0, 0));
  return new Intl.DateTimeFormat('en-ZA', {
    timeZone: SA_TIMEZONE,
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatDurationHM(totalMinutes?: number | null): string {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem}m`;
  return `${hours}h ${String(rem).padStart(2, '0')}m`;
}

export function formatHoursDecimal(totalMinutes?: number | null): string {
  const mins = Math.max(0, Number(totalMinutes) || 0);
  return (mins / 60).toFixed(2);
}

export function splitRegularAndOvertime(
  durationMinutes: number,
  dailyStandardMinutes: number = SA_STANDARD_DAILY_MINUTES
): { regularMinutes: number; overtimeMinutes: number } {
  const safe = Math.max(0, Math.round(durationMinutes));
  const regularMinutes = Math.min(safe, dailyStandardMinutes);
  const overtimeMinutes = Math.max(0, safe - dailyStandardMinutes);
  return { regularMinutes, overtimeMinutes };
}

export function normalizeEmployeeIdentifier(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function findStaffByEmployeeId(
  staffList: StaffMember[],
  rawInput: string
): StaffMember | undefined {
  const clean = normalizeEmployeeIdentifier(rawInput);
  if (!clean) return undefined;

  // 1. Exact employeeCode or South African ID number match
  const exact = staffList.find(
    (s) =>
      normalizeEmployeeIdentifier(s.employeeCode) === clean ||
      (s.idNumber && normalizeEmployeeIdentifier(s.idNumber) === clean) ||
      normalizeEmployeeIdentifier(s.id) === clean
  );
  if (exact) return exact;

  // 2. Allow shorthand numeric entry (e.g. "001" or "1" matches "STF-001")
  if (/^\d{1,5}$/.test(clean)) {
    const padded3 = clean.padStart(3, '0');
    const numericMatch = staffList.find((s) => {
      const code = normalizeEmployeeIdentifier(s.employeeCode);
      const digits = code.replace(/\D/g, '');
      return (
        code === `STF-${padded3}` ||
        code === `STF${padded3}` ||
        code === `EMP-${padded3}` ||
        (digits.length > 0 && (digits === clean || digits === padded3 || Number(digits) === Number(clean)))
      );
    });
    if (numericMatch) return numericMatch;
  }

  return undefined;
}

export interface MonthlyWorkerAttendanceSummary {
  staffId: string;
  employeeCode: string;
  staffName: string;
  role: string;
  department: string;
  employmentType: string;
  hourlyRate: number;
  overtimeHourlyRate: number;
  daysWorked: number;
  completedShifts: number;
  openShifts: number;
  totalMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  avgClockInSaTime: string;
  avgClockOutSaTime: string;
  estimatedRegularPay: number;
  estimatedOvertimePay: number;
  estimatedTotalPay: number;
  records: AttendanceRecord[];
}

export interface MonthlyAttendanceReport {
  month: string;
  monthLabel: string;
  generatedAtSa: string;
  totalWorkersActive: number;
  totalShifts: number;
  completedShifts: number;
  openShifts: number;
  totalMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  totalEstimatedPay: number;
  workers: MonthlyWorkerAttendanceSummary[];
  records: AttendanceRecord[];
}

function averageTimeOfDay(times: string[]): string {
  const validMinutes: number[] = [];
  for (const t of times) {
    const m = /^(\d{2}):(\d{2})/.exec(t || '');
    if (m) {
      validMinutes.push(Number(m[1]) * 60 + Number(m[2]));
    }
  }
  if (validMinutes.length === 0) return '—';
  const avg = Math.round(validMinutes.reduce((a, b) => a + b, 0) / validMinutes.length);
  const hh = String(Math.floor(avg / 60) % 24).padStart(2, '0');
  const mm = String(avg % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function buildMonthlyAttendanceReport(
  allRecords: AttendanceRecord[],
  staffList: StaffMember[],
  monthYm: string,
  departmentFilter = 'ALL'
): MonthlyAttendanceReport {
  const staffMap = new Map<string, StaffMember>();
  staffList.forEach((s) => staffMap.set(s.id, s));

  const monthRecords = (allRecords || [])
    .filter((rec) => {
      const recMonth = rec.saMonth || (rec.saDate ? rec.saDate.slice(0, 7) : '');
      if (recMonth !== monthYm) return false;
      if (departmentFilter !== 'ALL') {
        const dept = rec.department || staffMap.get(rec.staffId)?.department || 'Production';
        if (dept !== departmentFilter) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.clockInIso).getTime() - new Date(a.clockInIso).getTime());

  const byWorker = new Map<string, AttendanceRecord[]>();
  for (const rec of monthRecords) {
    const key = rec.staffId || rec.employeeCode;
    const list = byWorker.get(key) || [];
    list.push(rec);
    byWorker.set(key, list);
  }

  const workers: MonthlyWorkerAttendanceSummary[] = [];

  byWorker.forEach((recs, key) => {
    const sample = recs[0];
    const staffMember = staffMap.get(sample.staffId) || staffList.find((s) => s.employeeCode === sample.employeeCode);
    const uniqueDays = new Set(recs.map((r) => r.saDate));
    const completed = recs.filter((r) => r.status === 'COMPLETED');
    const open = recs.filter((r) => r.status === 'CLOCKED_IN');

    let totalMinutes = 0;
    let regularMinutes = 0;
    let overtimeMinutes = 0;

    for (const r of completed) {
      const mins = Math.max(0, Number(r.durationMinutes) || 0);
      totalMinutes += mins;
      if (typeof r.regularMinutes === 'number' && typeof r.overtimeMinutes === 'number') {
        regularMinutes += r.regularMinutes;
        overtimeMinutes += r.overtimeMinutes;
      } else {
        const split = splitRegularAndOvertime(mins);
        regularMinutes += split.regularMinutes;
        overtimeMinutes += split.overtimeMinutes;
      }
    }

    const hourlyRate = Number(staffMember?.hourlyRate) || 0;
    const overtimeHourlyRate = Number(staffMember?.overtimeHourlyRate) || (hourlyRate > 0 ? Math.round(hourlyRate * 1.5 * 100) / 100 : 0);

    const estimatedRegularPay = Math.round(((regularMinutes / 60) * hourlyRate) * 100) / 100;
    const estimatedOvertimePay = Math.round(((overtimeMinutes / 60) * overtimeHourlyRate) * 100) / 100;
    const estimatedTotalPay = Math.round((estimatedRegularPay + estimatedOvertimePay) * 100) / 100;

    workers.push({
      staffId: staffMember?.id || sample.staffId || key,
      employeeCode: staffMember?.employeeCode || sample.employeeCode,
      staffName: staffMember?.name || sample.staffName,
      role: staffMember?.role || sample.role || 'Staff',
      department: staffMember?.department || sample.department || 'Production',
      employmentType: staffMember?.employmentType || 'Full-time',
      hourlyRate,
      overtimeHourlyRate,
      daysWorked: uniqueDays.size,
      completedShifts: completed.length,
      openShifts: open.length,
      totalMinutes,
      regularMinutes,
      overtimeMinutes,
      avgClockInSaTime: averageTimeOfDay(recs.map((r) => r.clockInSaTime)),
      avgClockOutSaTime: averageTimeOfDay(completed.map((r) => r.clockOutSaTime || '')),
      estimatedRegularPay,
      estimatedOvertimePay,
      estimatedTotalPay,
      records: recs,
    });
  });

  workers.sort((a, b) => b.totalMinutes - a.totalMinutes || a.staffName.localeCompare(b.staffName));

  const totalMinutes = workers.reduce((sum, w) => sum + w.totalMinutes, 0);
  const regularMinutes = workers.reduce((sum, w) => sum + w.regularMinutes, 0);
  const overtimeMinutes = workers.reduce((sum, w) => sum + w.overtimeMinutes, 0);
  const totalEstimatedPay = Math.round(workers.reduce((sum, w) => sum + w.estimatedTotalPay, 0) * 100) / 100;

  return {
    month: monthYm,
    monthLabel: formatSouthAfricaMonthLabel(monthYm),
    generatedAtSa: getSouthAfricaTimestamp().saFullDisplay,
    totalWorkersActive: workers.length,
    totalShifts: monthRecords.length,
    completedShifts: monthRecords.filter((r) => r.status === 'COMPLETED').length,
    openShifts: monthRecords.filter((r) => r.status === 'CLOCKED_IN').length,
    totalMinutes,
    regularMinutes,
    overtimeMinutes,
    totalEstimatedPay,
    workers,
    records: monthRecords,
  };
}
