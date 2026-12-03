// Pure rules: dates, lateness, day status, pay. No database here, so all of it is unit-tested.
// Pay maths carried over from Montessori Management's payroll (Studio NPV, Nov 2026).

export type DayStatus = 'Present' | 'Late' | 'Leave' | 'Absent' | 'Off' | 'NotYet';
export const MARKS = ['Present', 'Late', 'Leave', 'Absent', 'Off'] as const;

const IST = 'Asia/Kolkata';
export const todayIst = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(now);
export const timeNowIst = (now = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);

export const addMinutes = (hhmm: string, minutes: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutes));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export const isLate = (timeIn: string, shiftStart: string, graceMinutes: number) => timeIn > addMinutes(shiftStart, graceMinutes);

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function datesOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export interface DayInput {
  date: string;
  today: string;
  weeklyOff: number;
  shiftStart: string;
  graceMinutes: number;
  timeIn?: string | null;
  mark?: string | null;
}

/** The owner's mark wins; otherwise the punch decides; otherwise the calendar does. */
export function dayStatus(d: DayInput): DayStatus {
  if (d.mark) return d.mark as DayStatus;
  if (d.timeIn) return isLate(d.timeIn, d.shiftStart, d.graceMinutes) ? 'Late' : 'Present';
  if (weekday(d.date) === d.weeklyOff) return 'Off';
  if (d.date < d.today) return 'Absent';
  return 'NotYet';
}

/** Karnataka professional tax: nothing below Rs 25,000 a month, otherwise Rs 200, and Rs 300 in February. */
export function professionalTaxMinor(grossMinor: number, month: string): number {
  if (grossMinor < 2_500_000) return 0;
  return month.endsWith('-02') ? 30_000 : 20_000;
}

export interface PayInput {
  monthlyMinor: number;
  month: string;
  /** Status of every day of the month, in order. */
  days: { date: string; status: DayStatus }[];
  /** Paid leave days still left in the year before this month. */
  paidLeaveLeft: number;
  joiningDate?: string | null;
}

/**
 * Salary for the month. Working days are every day except the weekly off. A day counts as paid when the person
 * was present, late, on paid leave, or it is still to come (for "earned so far", use upTo). Absent days and leave
 * beyond the yearly allowance are unpaid.
 */
export function computePay(input: PayInput, upTo?: string) {
  const working = input.days.filter((d) => d.status !== 'Off');
  const counted = working.filter((d) => !input.joiningDate || d.date >= input.joiningDate);
  let leaveLeft = input.paidLeaveLeft;
  let unpaid = 0;
  let leaveUsed = 0;
  let paidSoFar = 0;
  for (const d of counted) {
    let paid = 1;
    if (d.status === 'Absent') paid = 0;
    if (d.status === 'Leave') {
      leaveUsed += 1;
      if (leaveLeft >= 1) leaveLeft -= 1;
      else paid = 0;
    }
    if (paid === 0) unpaid += 1;
    if (upTo && d.date <= upTo && d.status !== 'NotYet') paidSoFar += paid;
  }
  const total = working.length || 1;
  const grossMinor = Math.round((input.monthlyMinor * counted.length) / total);
  const unpaidDeductionMinor = Math.round((input.monthlyMinor * unpaid) / total);
  const pt = professionalTaxMinor(grossMinor, input.month);
  return {
    grossMinor,
    workingDays: counted.length,
    paidDays: counted.length - unpaid,
    unpaidDays: unpaid,
    leaveUsed,
    unpaidDeductionMinor,
    professionalTaxMinor: pt,
    netMinor: Math.max(grossMinor - unpaidDeductionMinor - pt, 0),
    earnedSoFarMinor: Math.round((input.monthlyMinor * paidSoFar) / total),
  };
}

// ---- Advances and loans -------------------------------------------------------------------------------------
// An advance is money the business gives a staff member before payday. It is paid back by a fixed amount taken
// from each month's salary, starting in a chosen month, until nothing is left.

export const nextMonth = (month: string, n = 1) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export interface AdvanceInput {
  id: string;
  amountMinor: number;
  monthlyRepayMinor: number;
  /** First month a repayment is taken from salary (YYYY-MM). */
  startMonth: string;
  /** Already taken back on saved payslips of earlier months. */
  repaidMinor: number;
}

export const advanceBalance = (a: Pick<AdvanceInput, 'amountMinor' | 'repaidMinor'>) => Math.max(0, a.amountMinor - a.repaidMinor);

/** The months and amounts still to be taken back, from `fromMonth` (or the start month, if later). */
export function repaymentSchedule(a: AdvanceInput, fromMonth: string) {
  const out: { month: string; amountMinor: number }[] = [];
  let left = advanceBalance(a);
  if (a.monthlyRepayMinor <= 0) return out;
  let month = a.startMonth > fromMonth ? a.startMonth : fromMonth;
  while (left > 0 && out.length < 120) {
    const amt = Math.min(a.monthlyRepayMinor, left);
    out.push({ month, amountMinor: amt });
    left -= amt;
    month = nextMonth(month);
  }
  return out;
}

/**
 * What to take back from one month's salary. Oldest advance first; each gives at most its monthly amount and
 * never more than its balance; the total never goes past the pay available, so take-home pay is never negative.
 */
export function advanceDeductions(advances: AdvanceInput[], month: string, availableMinor: number) {
  let room = Math.max(0, availableMinor);
  const lines: { advanceId: string; amountMinor: number }[] = [];
  for (const a of advances) {
    if (a.startMonth > month || room <= 0) continue;
    const amt = Math.min(a.monthlyRepayMinor, advanceBalance(a), room);
    if (amt <= 0) continue;
    lines.push({ advanceId: a.id, amountMinor: amt });
    room -= amt;
  }
  return { lines, totalMinor: lines.reduce((s, l) => s + l.amountMinor, 0) };
}

const EARTH_RADIUS_METERS = 6_371_000;
const radians = (deg: number) => (deg * Math.PI) / 180;
export interface Point { latitude: number; longitude: number }
export function distanceMeters(a: Point, b: Point): number {
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** A phone reading vaguer than this cannot say whether someone is at the shop. */
export const MAX_ACCURACY_METERS = 200;
export function checkPlace(pos: Point & { accuracy: number }, shop: Point, radius: number) {
  const distance = Math.round(distanceMeters(pos, shop));
  if (pos.accuracy > MAX_ACCURACY_METERS) return { result: 'too-rough' as const, distance };
  return { result: distance <= radius ? ('inside' as const) : ('outside' as const), distance };
}

/** Indian mobile: 10 digits starting 6-9, any +91/0 prefix and spaces removed. */
export function normaliseMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "143000" paise -> "₹1,430". */
export const rupees = (minor: number) => `₹${Math.round(minor / 100).toLocaleString('en-IN')}`;
