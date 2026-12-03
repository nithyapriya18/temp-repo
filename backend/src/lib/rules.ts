// Pure rules: dates, lateness, day status, pay. No database here, so all of it is unit-tested.
// Pay maths carried over from Montessori Management's payroll (Studio NPV, Nov 2026).
import { msg } from './messages.js';

export type DayStatus = 'Present' | 'Late' | 'HalfDay' | 'Leave' | 'Absent' | 'Off' | 'Holiday' | 'NotYet';
/** What the owner can mark a day as. A half day (came for half the day) is paid half. */
export const MARKS = ['Present', 'Late', 'HalfDay', 'Leave', 'Absent', 'Off'] as const;

const IST = 'Asia/Kolkata';
export const todayIst = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(now);
export const timeNowIst = (now = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);

export const addMinutes = (hhmm: string, minutes: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutes));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * In after the shift start plus the grace minutes. On a night shift (pass its `nightSplit`), an In after midnight
 * counts as the next day, so 00:30 is late for a 22:00 shift.
 */
export const isLate = (timeIn: string, shiftStart: string, graceMinutes: number, split: number | null = null) =>
  shiftClock(timeIn, split) > minutesOf(shiftStart) + graceMinutes;
/** A late reason needs 3 letters or digits in any script (Hindi, Kannada and Tamil letters and vowel signs count; spaces and dots don't). */
export const LATE_REASON_MIN = 3;
export const reasonLetters = (s: string) => s.replace(/[^\p{L}\p{M}\p{N}]/gu, '').length;

// ---- Shifts ----
/** The shift someone works: a named one, or the business's main shift (id null). */
export type ShiftTimes = { id: string | null; name: string; start: string; minutes: number };
export const MAIN_SHIFT_NAME = 'Main shift';

/** The person's shift. An unknown or missing shiftId falls back to the main shift, so nobody is ever without one. */
export function shiftOf(b: { shiftStart: string; shiftMinutes: number }, shiftId: string | null | undefined,
  shifts: { id: string; name: string; start: string; minutes: number }[]): ShiftTimes {
  const s = shiftId ? shifts.find((x) => x.id === shiftId) : undefined;
  return s ? { id: s.id, name: s.name, start: s.start, minutes: s.minutes } : { id: null, name: MAIN_SHIFT_NAME, start: b.shiftStart, minutes: b.shiftMinutes };
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// ---- Night shifts ----
// A shift that runs past midnight (22:00 for 8 hours ends at 06:00). Its punches all belong to the date the shift
// started, and are stored with their clock time. Times after midnight count as the next day when comparing.
export const DAY_MINUTES = 24 * 60;

/** The shift ends after midnight. */
export const isOvernight = (s: { start: string; minutes: number }) => toMinutes(s.start) + s.minutes > DAY_MINUTES;

/** A clock time `minutes` later, going round midnight: clockAfter('22:00', 480) = '06:00'. */
export const clockAfter = (hhmm: string, minutes: number) => {
  const t = (((toMinutes(hhmm) + minutes) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * For a night shift, the clock minute halfway between its end and its next start (14:00 for 22:00 to 06:00).
 * A punch before it belongs to the shift that began the evening before. Null for a shift that ends by midnight.
 */
export function nightSplit(s: { start: string; minutes: number }): number | null {
  if (!isOvernight(s)) return null;
  const end = (toMinutes(s.start) + s.minutes) % DAY_MINUTES;
  return end + Math.floor((DAY_MINUTES - s.minutes) / 2);
}

/** Minutes from the start of the shift's date: on a night shift, a time before the split is the next day (02:00 → 26:00). */
export const shiftClock = (hhmm: string, split: number | null) => {
  const m = toMinutes(hhmm);
  return split != null && m < split ? m + DAY_MINUTES : m;
};

/** The date a punch made now belongs to: on a night shift, the early hours belong to the shift that started yesterday. */
export const workDate = (today: string, now: string, split: number | null) =>
  split != null && toMinutes(now) < split ? addDays(today, -1) : today;

// ---- Staying past midnight on a day shift ----
// A day-shift person who works late (a wedding order, stock-taking) can tap Out after midnight. That Out belongs to
// the day they came in, not to the new date. It is allowed until 05:00 and before their own shift starts.

/** On a day shift, an Out for the day before can be punched until this clock minute (05:00). */
export const LATE_OUT_UNTIL = 5 * 60;

/** A day shift's Out that reads earlier than its In and is before 05:00: the person stayed past midnight. */
export const outPastMidnight = (timeIn?: string | null, timeOut?: string | null) =>
  Boolean(timeIn && timeOut && toMinutes(timeOut) < toMinutes(timeIn) && toMinutes(timeOut) < LATE_OUT_UNTIL);

/** Right now a day-shift person may still punch Out for yesterday: before 05:00 and before their shift starts. */
export const lateOutOpen = (now: string, shift: { start: string; minutes: number }) =>
  !isOvernight(shift) && toMinutes(now) < Math.min(LATE_OUT_UNTIL, toMinutes(shift.start));

/** The day's hours run past midnight: a night shift, or a day shift whose Out came after midnight. */
export const crossesMidnight = (split: number | null, timeIn?: string | null, timeOut?: string | null) =>
  split != null || outPastMidnight(timeIn, timeOut);

/**
 * In the early hours, someone whose day began yesterday and isn't closed yet: yesterday has an In and no Out, and
 * either they are on a night shift (before its split, the punches still go on yesterday) or they are on a day shift,
 * the late-Out window is open and they haven't punched today. The owner's Today board lists them as "still in".
 */
export function stillInFromYesterday(p: { now: string; shift: { start: string; minutes: number }; yesterdayIn?: string | null; yesterdayOut?: string | null; todayIn?: string | null }): boolean {
  if (!p.yesterdayIn || p.yesterdayOut) return false;
  const split = nightSplit(p.shift);
  if (split != null) return toMinutes(p.now) < split;
  return lateOutOpen(p.now, p.shift) && !p.todayIn;
}

/** A night shift's end has passed this morning: it is after the shift's end and before its split. */
export const nightShiftOver = (now: string, shift: { start: string; minutes: number }) => {
  const split = nightSplit(shift);
  if (split == null) return false;
  const end = (toMinutes(shift.start) + shift.minutes) % DAY_MINUTES;
  return toMinutes(now) >= end && toMinutes(now) < split;
};

/**
 * A worked day with an In and no Out that the person can no longer close from the phone, so the owner should add the
 * Out: any day before yesterday, or yesterday once the "still in" window has shut (a night shift's split; for a day
 * shift 05:00 or the shift's start, or as soon as they punch In today, since Punch then stops offering yesterday's Out
 * and the Today board's "still in" card lets them go). Without the Out the day has no hours: no overtime, and nothing
 * for hourly pay.
 */
export function outMissing(p: { date: string; today: string; now: string; shift: { start: string; minutes: number }; status: DayStatus; timeIn?: string | null; timeOut?: string | null; todayIn?: string | null }): boolean {
  if (!p.timeIn || p.timeOut || p.date >= p.today) return false;
  if (p.status !== 'Present' && p.status !== 'Late' && p.status !== 'HalfDay') return false;
  if (p.date === addDays(p.today, -1)) {
    const split = nightSplit(p.shift);
    if (split != null ? toMinutes(p.now) < split : lateOutOpen(p.now, p.shift) && !p.todayIn) return false;
  }
  return true;
}

/** Why a shift can't be saved, or null. Same length rules as the main shift. It may run past midnight (a night shift). */
export function shiftProblem(s: { name: string; start: string; minutes: number }): string | null {
  const name = s.name.trim();
  if (name.length < 2 || name.length > 30) return 'Give the shift a short name, like Morning or Evening.';
  if (name.toLowerCase() === MAIN_SHIFT_NAME.toLowerCase()) return 'That name is taken by your main shift. Pick another, like Morning.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start)) return 'Start time should look like 09:30.';
  if (!Number.isInteger(s.minutes) || s.minutes < 4 * 60) return 'A shift is at least 4 hours.';
  if (s.minutes > 16 * 60) return 'A shift is at most 16 hours.';
  if (s.minutes % 15) return 'Shift length goes in steps of 15 minutes.';
  return null;
}

/** "14:00–22:00", or "22:00–06:00 next day" for a night shift. */
export const shiftHoursText = (s: { start: string; minutes: number }) =>
  `${s.start}–${clockAfter(s.start, s.minutes)}${isOvernight(s) ? ' next day' : ''}`;

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** A YYYY-MM-DD that is a day on the calendar (not 31 Nov or 30 Feb), in years 1900 to 2099. */
export function isRealDate(s: string): boolean {
  const m = /^(19|20)\d\d-(\d\d)-(\d\d)$/.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A YYYY-MM with a month from 01 to 12, in years 1900 to 2099. */
export const isRealMonth = (s: string) => /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(s);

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
  /** The business has a holiday on this date. */
  holiday?: boolean;
  /** The person's shift runs past midnight: its `nightSplit`. */
  nightSplit?: number | null;
}

/** The calendar gives this date off: the weekly off or a business holiday. */
export const isDayOff = (date: string, weeklyOff: number, holiday?: boolean) => Boolean(holiday) || weekday(date) === weeklyOff;

/**
 * The owner's mark wins; otherwise the punch decides; otherwise the calendar does (a business holiday, then the
 * weekly off). Someone who punches in on a holiday or the weekly off shows as Present (never Late: there was no
 * shift to be late for), so the extra work stays visible and counts as overtime.
 */
export function dayStatus(d: DayInput): DayStatus {
  if (d.mark) return d.mark as DayStatus;
  if (d.timeIn) return !isDayOff(d.date, d.weeklyOff, d.holiday) && isLate(d.timeIn, d.shiftStart, d.graceMinutes, d.nightSplit ?? null) ? 'Late' : 'Present';
  if (d.holiday) return 'Holiday';
  if (weekday(d.date) === d.weeklyOff) return 'Off';
  if (d.date < d.today) return 'Absent';
  return 'NotYet';
}

/** Karnataka professional tax: nothing below Rs 25,000 a month, otherwise Rs 200, and Rs 300 in February. */
export function professionalTaxMinor(grossMinor: number, month: string): number {
  if (grossMinor < 2_500_000) return 0;
  return month.endsWith('-02') ? 30_000 : 20_000;
}

// ---- PF and ESI (optional; the owner switches each on in Settings and can leave a person out) -----------------
// PF: the employee pays 12% of the month's earned salary (overtime left out), on at most Rs 15,000 (the EPF wage
// ceiling), rounded to the rupee. The employer pays another 12% on the same wages.
// ESI: only for people whose monthly salary is Rs 21,000 or less. The employee pays 0.75% and the employer 3.25% of
// the month's wages including overtime, each rounded up to the next rupee (ESIC's rule).

export const PF_RATE = 0.12;
export const PF_WAGE_CEILING_MINOR = 1_500_000;
export const ESI_EMPLOYEE_RATE = 0.0075;
export const ESI_EMPLOYER_RATE = 0.0325;
export const ESI_SALARY_LIMIT_MINOR = 2_100_000;

const toRupee = (minor: number) => Math.round(minor / 100) * 100;
// The 1e-6 keeps float noise (e.g. 0.0075 × 2,000,000 = 15000.000000000002) from adding a whole rupee.
const upToRupee = (minor: number) => Math.ceil(minor / 100 - 1e-6) * 100;

/** Employee and employer PF on the month's earned salary (in paise). */
export function pfMinor(earnedMinor: number) {
  const base = Math.min(Math.max(earnedMinor, 0), PF_WAGE_CEILING_MINOR);
  const share = toRupee(base * PF_RATE);
  return { employee: share, employer: share };
}

/** Employee and employer ESI: nothing when the monthly salary is above the ESI limit. */
export function esiMinor(monthlyMinor: number, wagesMinor: number) {
  if (monthlyMinor > ESI_SALARY_LIMIT_MINOR || wagesMinor <= 0) return { employee: 0, employer: 0 };
  return { employee: upToRupee(wagesMinor * ESI_EMPLOYEE_RATE), employer: upToRupee(wagesMinor * ESI_EMPLOYER_RATE) };
}

// ---- Pay types ----------------------------------------------------------------------------------------------
// Monthly: a fixed salary, cut for unpaid days. Daily: a rate for each paid working day (the weekly off and holidays
// aren't paid). Hourly: a rate for each hour between In and Out, less the punched lunch break.
export const PAY_TYPES = ['Monthly', 'Daily', 'Hourly'] as const;
export type PayType = (typeof PAY_TYPES)[number];
export const asPayType = (s: string | null | undefined): PayType => (PAY_TYPES as readonly string[]).includes(s ?? '') ? (s as PayType) : 'Monthly';
/** "₹18,000 a month", "₹700 a day", "₹90 an hour". */
export const payText = (amountMinor: number, payType: PayType) => `${rupees(amountMinor)} ${payType === 'Daily' ? 'a day' : payType === 'Hourly' ? 'an hour' : 'a month'}`;

/** Minutes paid for an hourly day: In to Out, less the lunch break when both lunch punches are there. `night`: the shift runs past midnight. */
export function paidMinutes(p: { timeIn?: string | null; lunchOut?: string | null; lunchIn?: string | null; timeOut?: string | null; night?: boolean }): number {
  const total = shiftWorkedMinutes(p.timeIn, p.timeOut, p.night);
  if (!total) return 0;
  const lunch = p.lunchOut && p.lunchIn ? clockGap(p.lunchOut, p.lunchIn, p.night) : 0;
  return Math.max(0, total - lunch);
}

export interface PayInput {
  /** The pay amount: the monthly salary, or the rate a day or an hour (see payType). */
  monthlyMinor: number;
  /** How monthlyMinor is meant (default Monthly). */
  payType?: PayType;
  /** Take PF / ESI for this person this month (the business has it on and the person isn't left out). */
  pf?: boolean;
  esi?: boolean;
  month: string;
  /**
   * Status of every day of the month, in order. Leave days may say which leave type they count against, and
   * `half` on a Leave day means half-day leave: half the day is leave, the other half was worked.
   */
  days: { date: string; status: DayStatus; leaveTypeId?: string | null; half?: boolean; dayOff?: boolean; overtimeMinutes?: number; workedMinutes?: number;
    /** Before joining or after leaving: shown as Off, but still one of the month's working days unless it is a day off. */
    notEmployed?: boolean }[];
  /** Paid leave days still left in the year before this month, for leave days with no (known) type. */
  paidLeaveLeft: number;
  /** Paid days still left per leave type before this month. An unpaid type has 0, so every day of it is unpaid. */
  leaveLeftByType?: Record<string, number>;
  joiningDate?: string | null;
  /** The day the person was marked as left (their last day on the books): later days aren't counted, like days before joining. */
  leftOn?: string | null;
  /** Overtime pay as a multiple of the normal hourly rate (0 = overtime is recorded but not paid). */
  overtimeRate?: number;
  /** Shift length in minutes (In to Out, lunch included): the hourly rate is a day's pay over this. */
  shiftMinutes?: number;
  /** Fixed monthly allowances (travel, food...), each paid in the same share as the salary: paid days over working days. */
  allowances?: Allowance[];
}

// ---- Allowances ---------------------------------------------------------------------------------------------
// Fixed monthly amounts on top of the salary (travel, food, phone...). Each is paid in proportion to paid days, so
// an unpaid day cuts it the same way it cuts the salary. Allowances count for professional tax and ESI wages, but
// not for PF (Roll Call takes PF on the salary only, the usual practice for travel and food allowances).

// A type (not an interface) so a list of them can be stored straight into a Prisma Json column.
export type Allowance = { name: string; amountMinor: number };
export const MAX_ALLOWANCES = 6;

/** A clean allowance list from whatever is stored (bad entries dropped). */
export function allowanceList(raw: unknown): Allowance[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((a): a is Allowance => Boolean(a) && typeof a.name === 'string' && a.name.trim() !== '' && Number.isInteger(a.amountMinor) && a.amountMinor > 0)
    .map((a) => ({ name: a.name.trim(), amountMinor: a.amountMinor })).slice(0, MAX_ALLOWANCES);
}

/** Each allowance's earned share for the month (paid days over working days), to the paisa. */
export function allowanceShares(list: Allowance[], paidDays: number, workingDays: number): Allowance[] {
  if (!workingDays) return [];
  return list.map((a) => ({ name: a.name, amountMinor: Math.round((a.amountMinor * Math.max(paidDays, 0)) / workingDays) })).filter((a) => a.amountMinor > 0);
}

/**
 * Salary for the month. Working days are every day except the weekly off and business holidays (both are paid
 * days off, so a holiday never lowers pay). Work on a day off is overtime, not an extra working day. A day counts
 * as paid when the person was present, late, on paid leave, or it is still to come (for "earned so far", use upTo).
 * Absent days and leave beyond the yearly allowance are unpaid. Overtime is paid on top at the business's rate.
 */
// A day someone wasn't on the books still counts in the month's working days (unless it was a day off), so joining on
// the 10th pays the share of the month from the 10th, not the whole month.
const workingDaysOf = (input: PayInput) => input.days.filter((d) => (d.notEmployed ? !d.dayOff
  : d.status !== 'Off' && d.status !== 'Holiday' && !(d.dayOff && (d.status === 'Present' || d.status === 'Late'))));
/** On the books that day: on or after joining, and on or before the day they were marked as left. */
const employedOn = (input: PayInput) => (d: { date: string }) => (!input.joiningDate || d.date >= input.joiningDate) && (!input.leftOn || d.date <= input.leftOn);

export function computePay(input: PayInput, upTo?: string) {
  const payType = input.payType ?? 'Monthly';
  if (payType === 'Hourly') return hourlyPay(input);
  // A day rate is the same maths as a monthly salary of rate × working days: paid working days earn the rate each,
  // and overtime's hourly rate comes out as the day rate over the shift length.
  if (payType === 'Daily') return { ...salaryPay({ ...input, monthlyMinor: input.monthlyMinor * workingDaysOf(input).length }, upTo), payType };
  return salaryPay(input, upTo);
}

function salaryPay(input: PayInput, upTo?: string) {
  const working = workingDaysOf(input);
  const counted = working.filter(employedOn(input));
  const pools: Record<string, number> = { ...(input.leaveLeftByType ?? {}) };
  let defaultLeft = input.paidLeaveLeft;
  let unpaid = 0;
  let leaveUsed = 0;
  let paidSoFar = 0;
  for (const d of counted) {
    let paid = 1;
    if (d.status === 'Absent') paid = 0;
    if (d.status === 'HalfDay') paid = 0.5;
    if (d.status === 'Leave') {
      const need = d.half ? 0.5 : 1;
      leaveUsed += need;
      const key = d.leaveTypeId && d.leaveTypeId in pools ? d.leaveTypeId : null;
      const left = key ? pools[key] : defaultLeft;
      // Paid as far as the balance goes: a pool with half a day left pays half of a full leave day.
      const covered = Math.min(Math.max(left, 0), need);
      if (key) pools[key] -= covered; else defaultLeft -= covered;
      paid = covered + (1 - need);
    }
    unpaid += 1 - paid;
    if (upTo && d.date <= upTo && d.status !== 'NotYet') paidSoFar += paid;
  }
  const total = working.length || 1;
  const grossMinor = Math.round((input.monthlyMinor * counted.length) / total);
  const unpaidDeductionMinor = Math.round((input.monthlyMinor * unpaid) / total);
  const overtimeMinutes = input.days
    .filter(employedOn(input))
    .reduce((s, d) => s + (d.overtimeMinutes ?? 0), 0);
  const overtimeMinor = overtimePayMinor(input.monthlyMinor, working.length, input.shiftMinutes ?? DEFAULT_SHIFT_MINUTES, overtimeMinutes, input.overtimeRate ?? 0);
  const allowances = input.allowances ?? [];
  const allowanceLines = allowanceShares(allowances, counted.length - unpaid, total);
  const allowanceMinor = allowanceLines.reduce((s, a) => s + a.amountMinor, 0);
  // Overtime and allowances are wages, so they count towards the professional tax slab.
  const pt = professionalTaxMinor(grossMinor + overtimeMinor + allowanceMinor, input.month);
  const earnedMinor = grossMinor - unpaidDeductionMinor;
  const pf = input.pf ? pfMinor(earnedMinor) : { employee: 0, employer: 0 };
  // ESI's Rs 21,000 limit looks at the full monthly wages: salary plus allowances.
  const monthlyAllowances = allowances.reduce((s, a) => s + a.amountMinor, 0);
  const esi = input.esi ? esiMinor(input.monthlyMinor + monthlyAllowances, earnedMinor + overtimeMinor + allowanceMinor) : { employee: 0, employer: 0 };
  return {
    grossMinor,
    workingDays: counted.length,
    paidDays: counted.length - unpaid,
    unpaidDays: unpaid,
    leaveUsed,
    unpaidDeductionMinor,
    overtimeMinutes,
    overtimeMinor,
    allowanceMinor,
    allowanceLines,
    professionalTaxMinor: pt,
    pfMinor: pf.employee,
    esiMinor: esi.employee,
    /** What the employer pays on top (not taken from the salary; shown so the owner sees the real cost). */
    pfEmployerMinor: pf.employer,
    esiEmployerMinor: esi.employer,
    netMinor: Math.max(grossMinor + overtimeMinor + allowanceMinor - unpaidDeductionMinor - pt - pf.employee - esi.employee, 0),
    earnedSoFarMinor: Math.round(((input.monthlyMinor + monthlyAllowances) * paidSoFar) / total) + overtimeMinor,
    payType: 'Monthly' as PayType,
    /** Hours paid, in minutes (hourly pay only). */
    workedMinutes: 0,
  };
}

/**
 * Hourly pay: the rate for each minute between In and Out less the punched lunch (from punches only; fix a missing
 * Out with a punch correction). Minutes past the shift are overtime, paid at the overtime rate but never below the
 * normal rate (time worked is time paid). Leave and the owner's marks don't add hours, so leave is unpaid. There
 * are no unpaid days to take off: what isn't worked isn't paid in the first place.
 */
function hourlyPay(input: PayInput) {
  const rate = input.monthlyMinor;
  const joined = employedOn(input);
  const days = input.days.filter(joined);
  let regular = 0, overtime = 0;
  for (const d of days) {
    const worked = d.workedMinutes ?? 0;
    const ot = Math.min(d.overtimeMinutes ?? 0, worked);
    regular += worked - ot;
    overtime += ot;
  }
  const counted = workingDaysOf(input).filter(joined);
  const daysWorked = counted.filter((d) => (d.workedMinutes ?? 0) > 0).length;
  const total = workingDaysOf(input).length || 1;
  const grossMinor = Math.round((rate * regular) / 60);
  const overtimeMinor = overtime ? Math.round((rate * overtime * Math.max(input.overtimeRate ?? 0, 1)) / 60) : 0;
  const allowances = input.allowances ?? [];
  // Allowances follow the days that had hours, over the month's working days.
  const allowanceLines = allowanceShares(allowances, daysWorked, total);
  const allowanceMinor = allowanceLines.reduce((s, a) => s + a.amountMinor, 0);
  const pt = professionalTaxMinor(grossMinor + overtimeMinor + allowanceMinor, input.month);
  const pf = input.pf ? pfMinor(grossMinor) : { employee: 0, employer: 0 };
  // No fixed salary, so the ESI limit looks at what the month actually paid.
  const monthlyAllowances = allowances.reduce((s, a) => s + a.amountMinor, 0);
  const esi = input.esi ? esiMinor(grossMinor + overtimeMinor + monthlyAllowances, grossMinor + overtimeMinor + allowanceMinor) : { employee: 0, employer: 0 };
  return {
    grossMinor,
    workingDays: counted.length,
    paidDays: daysWorked,
    unpaidDays: 0,
    leaveUsed: days.filter((d) => d.status === 'Leave').reduce((s, d) => s + (d.half ? 0.5 : 1), 0),
    unpaidDeductionMinor: 0,
    overtimeMinutes: overtime,
    overtimeMinor,
    allowanceMinor,
    allowanceLines,
    professionalTaxMinor: pt,
    pfMinor: pf.employee,
    esiMinor: esi.employee,
    pfEmployerMinor: pf.employer,
    esiEmployerMinor: esi.employer,
    netMinor: Math.max(grossMinor + overtimeMinor + allowanceMinor - pt - pf.employee - esi.employee, 0),
    // Punches only exist up to now, so everything counted so far is earned so far.
    earnedSoFarMinor: grossMinor + overtimeMinor + allowanceMinor,
    payType: 'Hourly' as PayType,
    workedMinutes: regular + overtime,
  };
}

// ---- Overtime -----------------------------------------------------------------------------------------------
// Time past the shift length on a working day, and all time worked on the weekly off or a holiday. The shift
// length runs from In to Out with lunch included, so people who never punch lunch don't get phantom overtime.

export const DEFAULT_SHIFT_MINUTES = 9 * 60;
/** What the owner can pick: record only, normal rate, time and a half, double. */
export const OVERTIME_RATES = [0, 1, 1.5, 2] as const;
/** Less than this over the shift isn't overtime (packing up, a chat at the door). */
export const OVERTIME_MIN_MINUTES = 30;
/** Overtime counts in whole steps of this many minutes. */
export const OVERTIME_STEP_MINUTES = 15;

export const minutesOf = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/**
 * Minutes from one clock time to a later one. On a night shift, a later time that reads earlier went past midnight
 * (22:00 to 06:00 is 8 hours). On a day shift it is a mistake and counts as nothing.
 */
const clockGap = (from: string, to: string, night = false) => {
  const d = minutesOf(to) - minutesOf(from);
  return d >= 0 ? d : night ? d + DAY_MINUTES : 0;
};

/** Minutes from In to Out (lunch included), across midnight on a night shift; 0 without both punches or if Out isn't after In. */
export function shiftWorkedMinutes(timeIn?: string | null, timeOut?: string | null, night = false): number {
  if (!timeIn || !timeOut) return 0;
  return clockGap(timeIn, timeOut, night);
}

/**
 * One day's overtime. On a working day: the time past the shift length. On the weekly off or a holiday (or a day
 * the owner marked Off): all of it. Counted in whole 15 minutes, and only from 30 minutes. A day marked Half day,
 * Leave or Absent has none (the shift wasn't worked in full).
 */
export function dayOvertimeMinutes(d: { timeIn?: string | null; timeOut?: string | null; shiftMinutes: number; dayOff: boolean; mark?: string | null; night?: boolean }): number {
  if (d.mark === 'HalfDay' || d.mark === 'Leave' || d.mark === 'Absent') return 0;
  const worked = shiftWorkedMinutes(d.timeIn, d.timeOut, d.night);
  const extra = d.dayOff || d.mark === 'Off' ? worked : worked - d.shiftMinutes;
  if (extra < OVERTIME_MIN_MINUTES) return 0;
  return Math.floor(extra / OVERTIME_STEP_MINUTES) * OVERTIME_STEP_MINUTES;
}

/** Overtime pay: the hourly rate (a month's pay over its working days and the shift length) × hours × rate. */
export function overtimePayMinor(monthlyMinor: number, workingDays: number, shiftMinutes: number, minutes: number, rate: number): number {
  if (!minutes || !rate || !workingDays || !shiftMinutes) return 0;
  return Math.round((monthlyMinor * minutes * rate) / (workingDays * shiftMinutes));
}

/** 195 -> "3h 15m", 60 -> "1h", 45 -> "45m". */
export function hoursText(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0h';
}

// ---- Punch corrections ----------------------------------------------------------------------------------------
// The owner can fix a day's punch times (forgot to punch Out, phone was dead, tapped In twice late). The whole day
// is sent at once, so the order can be checked as a set.

export const PUNCH_KINDS = ['In', 'LunchOut', 'LunchIn', 'Out'] as const;
export type PunchKind = (typeof PUNCH_KINDS)[number];
export type PunchTimes = Partial<Record<PunchKind, string | null>>;
export const isClockTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const PUNCH_WORDS: Record<PunchKind, string> = { In: 'In', LunchOut: 'Lunch out', LunchIn: 'Back from lunch', Out: 'Out' };

/**
 * Why a corrected day can't be saved, or null. Times must run In → Lunch out → Back from lunch → Out, and can't be in
 * the future. On a night shift (pass its `nightSplit`), times after midnight are the next morning: In 22:00, Out 06:00.
 * On a day shift, an Out before 05:00 that reads earlier than In is the next morning too: In 09:00, Out 01:30.
 */
export function punchTimesProblem(times: PunchTimes, ctx: { date: string; today: string; now: string; joiningDate?: string | null; nightSplit?: number | null }): string | null {
  if (ctx.date > ctx.today) return 'Punch times can only be fixed for today or earlier.';
  if (ctx.joiningDate && ctx.date < ctx.joiningDate) return 'That day is before this person joined.';
  const set = PUNCH_KINDS.filter((k) => times[k]);
  for (const k of set) if (!isClockTime(times[k]!)) return `${PUNCH_WORDS[k]} time should look like 09:30.`;
  if (set.length && !times.In) return 'Add the In time first. Lunch and Out come after it.';
  if (times.LunchIn && !times.LunchOut) return 'Add the Lunch out time too, or clear Back from lunch.';
  const split = ctx.nightSplit ?? null;
  // A day shift's Out before 05:00 and earlier than In is the next morning (stayed past midnight).
  const lateOut = split == null && outPastMidnight(times.In, times.Out);
  const at = (k: PunchKind) => (k === 'Out' && lateOut ? minutesOf(times.Out!) + DAY_MINUTES : shiftClock(times[k]!, split));
  const nextDay = (k: PunchKind) => (at(k) >= DAY_MINUTES ? ' next morning' : '');
  for (let i = 1; i < set.length; i++) {
    if (at(set[i]) <= at(set[i - 1])) return `${PUNCH_WORDS[set[i]]} (${times[set[i]]}${nextDay(set[i])}) has to be after ${PUNCH_WORDS[set[i - 1]]} (${times[set[i - 1]]}${nextDay(set[i - 1])}).`;
  }
  // Now, in minutes from the start of the day being fixed (yesterday's night shift is still going at 02:00 today).
  const daysBack = Math.round((Date.parse(`${ctx.today}T00:00:00Z`) - Date.parse(`${ctx.date}T00:00:00Z`)) / 86_400_000);
  const nowAt = daysBack * DAY_MINUTES + minutesOf(ctx.now);
  const later = set.find((k) => at(k) > nowAt);
  if (later) return `${PUNCH_WORDS[later]} (${times[later]}${nextDay(later)}) is later than now.`;
  return null;
}

/** What changed between the old and new times of a day, for the audit log: "Out added 18:30; In 09:40 → 09:10". */
export function punchChanges(before: PunchTimes, after: PunchTimes): { kind: PunchKind; from: string | null; to: string | null }[] {
  return PUNCH_KINDS.map((kind) => ({ kind, from: before[kind] ?? null, to: after[kind] ?? null })).filter((c) => c.from !== c.to);
}
export const punchChangeText = (c: { kind: PunchKind; from: string | null; to: string | null }) =>
  c.from == null ? `${PUNCH_WORDS[c.kind]} added ${c.to}` : c.to == null ? `${PUNCH_WORDS[c.kind]} ${c.from} removed` : `${PUNCH_WORDS[c.kind]} ${c.from} → ${c.to}`;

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

// ---- Leaves -------------------------------------------------------------------------------------------------
// Each business has leave types with a yearly allowance (calendar year). Approved leave becomes a Leave mark on
// each working day; paid days beyond the type's allowance, and every day of an unpaid type, are unpaid in salary.

export const DEFAULT_LEAVE_TYPES = [
  { name: 'Casual', paid: true, isDefault: true },
  { name: 'Sick', paid: true, isDefault: false, paidDaysPerYear: 6 },
  { name: 'Unpaid', paid: false, isDefault: false, paidDaysPerYear: 0 },
] as const;

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));
/** "2026-11-04" → "4 Nov 2026". */
export const dayWords = (date: string) => `${Number(date.slice(8, 10))} ${SHORT_MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/**
 * The earliest day someone can be marked as having left: not before they joined, and not inside a month whose
 * payslip is already saved (that payslip paid the whole month, so the earliest is its last day).
 */
export function earliestLeftOn(joiningDate: string | null | undefined, lastSavedMonth: string | null | undefined): string | null {
  const afterSaved = lastSavedMonth ? addDays(`${nextMonth(lastSavedMonth)}-01`, -1) : null;
  if (!afterSaved) return joiningDate ?? null;
  if (!joiningDate) return afterSaved;
  return joiningDate > afterSaved ? joiningDate : afterSaved;
}

/** Why this "last day at work" can't be used, or null. */
export function leftOnProblem(leftOn: string, ctx: { today: string; joiningDate?: string | null; lastSavedMonth?: string | null; firstName: string }): string | null {
  if (!isRealDate(leftOn)) return 'Pick the last day they worked.';
  if (leftOn > ctx.today) return 'The last day can’t be after today.';
  if (ctx.joiningDate && leftOn < ctx.joiningDate) return `${ctx.firstName} joined on ${dayWords(ctx.joiningDate)}. Pick that day or later.`;
  const earliest = earliestLeftOn(null, ctx.lastSavedMonth);
  if (earliest && leftOn < earliest) return `${ctx.firstName}’s payslip for ${MONTH_NAMES[Number(earliest.slice(5, 7)) - 1]} ${earliest.slice(0, 4)} is already saved and pays the whole month. Pick ${dayWords(earliest)} or later.`;
  return null;
}

/** The working days from `from` to `to` (both included), skipping the weekly off, business holidays and days before joining. */
export function leaveWorkingDays(from: string, to: string, weeklyOff: number, joiningDate?: string | null, holidays?: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) {
    if (weekday(d) === weeklyOff || holidays?.has(d)) continue;
    if (joiningDate && d < joiningDate) continue;
    out.push(d);
  }
  return out;
}

/** Why a leave range can't be asked for, or null when it can. */
export function leaveRangeProblem(from: string, to: string, workingDays: number, halfDay = false): string | null {
  if (to < from) return msg('leaveBackwards');
  if (halfDay && from !== to) return msg('leaveHalfOneDay');
  if (from.slice(0, 4) !== to.slice(0, 4)) return msg('leaveCrossYear');
  if (addDays(from, 60) < to) return msg('leaveTooLong');
  if (workingDays === 0) return msg('leaveAllOff');
  return null;
}

/** How many leave days a request uses: a half-day request is one working day at 0.5. */
export const leaveAmount = (r: { days: number; halfDay?: boolean | null }) => (r.halfDay ? Math.min(r.days, 1) * 0.5 : r.days);

/** Paid days left in a type this year. Unpaid types have none. */
export const leaveLeft = (t: { paid: boolean; paidDaysPerYear: number }, usedThisYear: number) => (t.paid ? Math.max(0, t.paidDaysPerYear - usedThisYear) : 0);

export const rangesOverlap = (aFrom: string, aTo: string, bFrom: string, bTo: string) => aFrom <= bTo && bFrom <= aTo;

/** The months (YYYY-MM) a date range touches. */
export function monthsOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = nextMonth(m)) out.push(m);
  return out;
}

// ---- Holidays -----------------------------------------------------------------------------------------------
// Days the whole business is shut (festivals, national days). Paid, like the weekly off, and never a leave day.

/** National holidays on the same date every year. Festivals move with the lunar calendar, so the owner adds those. */
export const NATIONAL_HOLIDAYS = [
  { monthDay: '01-26', name: 'Republic Day' },
  { monthDay: '08-15', name: 'Independence Day' },
  { monthDay: '10-02', name: 'Gandhi Jayanti' },
] as const;

export const nationalHolidays = (year: string) => NATIONAL_HOLIDAYS.map((h) => ({ date: `${year}-${h.monthDay}`, name: h.name }));

// ---- Expense claims -----------------------------------------------------------------------------------------
// A bill staff paid for the business. Approved claims are added to the next salary still open.

export const CLAIM_CATEGORIES = ['Travel', 'Fuel', 'Food', 'Supplies', 'Phone', 'Other'] as const;
/** How far back a bill can be claimed. */
export const CLAIM_MAX_AGE_DAYS = 90;
export const CLAIM_MAX_RUPEES = 100_000;

/** Why a claim can't be sent, or null when it can. */
export function claimProblem(c: { spentOn: string; amountRupees: number }, today: string): string | null {
  if (!Number.isFinite(c.amountRupees) || c.amountRupees < 1) return msg('claimAmount');
  if (c.amountRupees > CLAIM_MAX_RUPEES) return msg('claimTooBig', { amount: rupees(CLAIM_MAX_RUPEES * 100) });
  if (c.spentOn > today) return msg('claimFuture');
  if (c.spentOn < addDays(today, -CLAIM_MAX_AGE_DAYS)) return msg('claimTooOld', { days: CLAIM_MAX_AGE_DAYS });
  return null;
}

/**
 * The salary month an approved claim is paid with: the earliest month not yet saved, starting from last month
 * (its salary is usually paid in the first days of this month), never before the person joined.
 */
export function claimPayMonth(today: string, joiningDate: string | null | undefined, latestSavedMonth: string | null | undefined): string {
  let m = nextMonth(today.slice(0, 7), -1);
  if (joiningDate && joiningDate.slice(0, 7) > m) m = joiningDate.slice(0, 7);
  if (latestSavedMonth && latestSavedMonth >= m) m = nextMonth(latestSavedMonth);
  return m;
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
