// Database-backed views: the day board, a month grid, salaries. All rules live in rules.ts.
import type { Business, Payslip, User } from '@prisma/client';
import { audit, prisma } from './db.js';
import { activeAdvancesByUser } from './advances.js';
import { claimsForMonth } from './claims.js';
import { holidayMap } from './holidays.js';
import { defaultType, ensureLeaveTypes, leaveUsed } from './leaves.js';
import { addDays, clockAfter, crossesMidnight, isOvernight, nightShiftOver, outMissing, timeNowIst, nightSplit, stillInFromYesterday, advanceDeductions, allowanceList, asPayType, computePay, datesOfMonth, dayOvertimeMinutes, dayStatus, hoursText, isDayOff, leaveLeft, paidMinutes, payText, rupees, shiftOf, todayIst, type DayStatus, type ShiftTimes } from './rules.js';

export async function business(id: string) {
  return prisma.business.findUniqueOrThrow({ where: { id } });
}

/** The business's named shifts, earliest start first. */
export const listShifts = (businessId: string) => prisma.shift.findMany({ where: { businessId }, orderBy: [{ start: 'asc' }, { name: 'asc' }] });

/** One person's shift (their named shift, or the main shift). */
export async function shiftFor(b: Business, u: Pick<User, 'shiftId'>): Promise<ShiftTimes> {
  if (!u.shiftId) return shiftOf(b, null, []);
  return shiftOf(b, u.shiftId, await prisma.shift.findMany({ where: { id: u.shiftId, businessId: b.id } }));
}

/**
 * Every staff member's status for one date, with their punches: everyone here, and for a past date also anyone who
 * has left since (that day was on or before their last day), so their last days can still be fixed.
 */
export async function dayBoard(b: Business, date: string) {
  const today = todayIst();
  const [staff, punches, marks, holidays, shifts] = await Promise.all([
    prisma.user.findMany({ where: { businessId: b.id, role: 'Staff', OR: [{ active: true }, ...(date < today ? [{ leftOn: { gte: date } }] : [])] }, orderBy: { name: 'asc' } }),
    prisma.punch.findMany({ where: { businessId: b.id, date } }),
    prisma.dayMark.findMany({ where: { businessId: b.id, date } }),
    holidayMap(b.id, date, date),
    listShifts(b.id),
  ]);
  const holiday = holidays.has(date);
  return staff.map((u) => {
    const mine = punches.filter((p) => p.userId === u.id);
    const timeIn = mine.find((p) => p.kind === 'In')?.time ?? null;
    const mark = marks.find((m) => m.userId === u.id);
    const shift = shiftOf(b, u.shiftId, shifts);
    return {
      id: u.id, name: u.name, designation: u.designation, mobile: u.mobile,
      // Each person is late against their own shift's start.
      shift: { id: shift.id, name: shift.name, start: shift.start, end: clockAfter(shift.start, shift.minutes), night: isOvernight(shift) }, lateAfter: clockAfter(shift.start, b.graceMinutes),
      timeIn, lateReason: mine.find((p) => p.kind === 'In')?.lateReason ?? null,
      punches: Object.fromEntries(mine.map((p) => [p.kind, p.time])),
      // Punches the owner fixed or added by hand (shown as "fixed" so nobody mistakes them for a phone punch).
      fixed: mine.filter((p) => p.editedByUserId).map((p) => p.kind),
      status: dayStatus({ date, today, weeklyOff: b.weeklyOff, shiftStart: shift.start, graceMinutes: b.graceMinutes, timeIn, mark: mark?.status, holiday, nightSplit: nightSplit(shift) }),
      markedByOwner: Boolean(mark), note: mark?.note ?? null,
    };
  });
}

/**
 * In the early hours: yesterday's board rows for the people still at work from yesterday (a night shift running, or a
 * day-shift person who stayed past midnight and hasn't punched out). `shiftOver` marks a night shift whose end has
 * passed with no Out. Empty outside those hours.
 */
export async function stillInBoard(b: Business, today: string, now: string) {
  const yesterday = addDays(today, -1);
  const [board, shifts, todayIns] = await Promise.all([
    dayBoard(b, yesterday),
    listShifts(b.id),
    prisma.punch.findMany({ where: { businessId: b.id, date: today, kind: 'In' }, select: { userId: true, time: true } }),
  ]);
  const staff = await prisma.user.findMany({ where: { id: { in: board.map((p) => p.id) } }, select: { id: true, shiftId: true } });
  return board.flatMap((p) => {
    const shift = shiftOf(b, staff.find((s) => s.id === p.id)?.shiftId ?? null, shifts);
    const still = stillInFromYesterday({ now, shift, yesterdayIn: p.punches.In, yesterdayOut: p.punches.Out, todayIn: todayIns.find((t) => t.userId === p.id)?.time });
    return still ? [{ ...p, date: yesterday, onLunch: Boolean(p.punches.LunchOut && !p.punches.LunchIn), shiftOver: nightShiftOver(now, shift) }] : [];
  });
}

/**
 * The days in a month grid with an In and no Out, as that date's board rows (so the owner's mark/fix sheet opens on
 * them), oldest first, each with its `date`. People whose payslip for the month is saved are left out: those days
 * can't change any more.
 */
export async function noOutRows(b: Business, days: Map<string, MonthDay[]>) {
  const flagged = [...days].flatMap(([userId, list]) => list.filter((d) => d.noOut).map((d) => ({ userId, date: d.date })));
  const saved = flagged.length ? new Set((await prisma.payslip.findMany({ where: { businessId: b.id, status: 'Released', userId: { in: flagged.map((o) => o.userId) }, month: flagged[0].date.slice(0, 7) }, select: { userId: true } })).map((s) => s.userId)) : new Set<string>();
  const open = flagged.filter((o) => !saved.has(o.userId));
  const dates = [...new Set(open.map((o) => o.date))].sort();
  const boards = new Map(await Promise.all(dates.map(async (d) => [d, await dayBoard(b, d)] as const)));
  return dates.flatMap((date) => boards.get(date)!.filter((p) => open.some((o) => o.date === date && o.userId === p.id)).map((p) => ({ ...p, date })));
}

/** Status of each day of a month for some users. */
export async function monthDays(b: Business, users: User[], month: string) {
  const dates = datesOfMonth(month);
  const ids = users.map((u) => u.id);
  const [punches, marks, holidays, shifts] = await Promise.all([
    prisma.punch.findMany({ where: { userId: { in: ids }, date: { gte: dates[0], lte: dates.at(-1)! } } }),
    prisma.dayMark.findMany({ where: { userId: { in: ids }, date: { gte: dates[0], lte: dates.at(-1)! } } }),
    holidayMap(b.id, dates[0], dates.at(-1)!),
    listShifts(b.id),
  ]);
  const today = todayIst();
  const now = timeNowIst();
  // Today's In closes yesterday on the phone (see outMissing). On the 1st, yesterday is in this month and today isn't.
  const todayIns = dates.includes(addDays(today, -1)) && !dates.includes(today)
    ? await prisma.punch.findMany({ where: { userId: { in: ids }, date: today, kind: 'In' }, select: { userId: true, time: true } }) : [];
  const out = new Map<string, MonthDay[]>();
  for (const u of users) {
    // Late and overtime follow the person's current shift (saved payslips keep what they were).
    const shift = shiftOf(b, u.shiftId, shifts);
    const split = nightSplit(shift);
    const todayIn = punches.find((p) => p.userId === u.id && p.date === today && p.kind === 'In')?.time ?? todayIns.find((p) => p.userId === u.id)?.time;
    out.set(u.id, dates.map((date) => {
      const mark = marks.find((m) => m.userId === u.id && m.date === date);
      const at = (kind: string) => punches.find((p) => p.userId === u.id && p.date === date && p.kind === kind)?.time;
      const timeIn = at('In');
      const timeOut = at('Out');
      const holiday = holidays.has(date);
      const dayOff = isDayOff(date, b.weeklyOff, holiday);
      // Not on the books that day: before joining, or after the last day of someone who has left. Shown as Off (not
      // absent), and flagged so pay still divides by the whole month's working days (see workingDaysOf).
      const beforeJoining = Boolean(u.joiningDate && date < u.joiningDate) || Boolean(!u.active && u.leftOn && date > u.leftOn);
      const status: DayStatus = beforeJoining ? 'Off'
        : dayStatus({ date, today, weeklyOff: b.weeklyOff, shiftStart: shift.start, graceMinutes: b.graceMinutes, timeIn, mark: mark?.status, holiday, nightSplit: split });
      const day: MonthDay = { date, status };
      if (beforeJoining) day.notEmployed = true;
      if (status === 'Leave' && mark?.leaveTypeId) day.leaveTypeId = mark.leaveTypeId;
      if (status === 'Leave' && mark?.half) day.half = true;
      if (holiday) day.holiday = holidays.get(date);
      if (dayOff) day.dayOff = true;
      // Came in and never punched out: the owner should add the Out (see outMissing).
      if (!beforeJoining && outMissing({ date, today, now, shift, status, timeIn, timeOut, todayIn })) { day.noOut = true; day.timeIn = timeIn; }
      // A night shift, or a day-shift Out tapped after midnight: the hours go round midnight.
      const night = crossesMidnight(split, timeIn, timeOut);
      const ot = beforeJoining ? 0 : dayOvertimeMinutes({ timeIn, timeOut, shiftMinutes: shift.minutes, dayOff, mark: mark?.status, night });
      if (ot) day.overtimeMinutes = ot;
      // Hourly pay comes from the punches: In to Out, less lunch.
      if (asPayType(u.payType) === 'Hourly' && !beforeJoining) {
        const worked = paidMinutes({ timeIn, lunchOut: at('LunchOut'), lunchIn: at('LunchIn'), timeOut, night });
        if (worked) day.workedMinutes = worked;
      }
      return day;
    }));
  }
  return out;
}

/**
 * One day of a person's month. `holiday` is the holiday's name, when the business had one that day; `half` marks
 * half-day leave; `dayOff` is the weekly off or a holiday; `overtimeMinutes` is that day's overtime, if any; `noOut`
 * marks a day with an In (`timeIn`) and no Out that the owner should fix.
 */
export type MonthDay = { date: string; status: DayStatus; notEmployed?: boolean; leaveTypeId?: string; half?: boolean; holiday?: string; dayOff?: boolean; overtimeMinutes?: number; workedMinutes?: number; noOut?: boolean; timeIn?: string };

/** Paid leave left per type at the start of a month: each type's yearly allowance minus leave marked earlier that year. */
async function leaveLeftAt(b: Business, userId: string, month: string) {
  const types = await ensureLeaveTypes(b);
  const used = await leaveUsed(userId, types, `${month.slice(0, 4)}-01-01`, `${month}-01`);
  const byType = Object.fromEntries(types.map((t) => [t.id, leaveLeft(t, used[t.id] ?? 0)]));
  const def = defaultType(types);
  return { byType, defaultId: def?.id, defaultLeft: def ? byType[def.id] : 0 };
}

export async function payFor(b: Business, u: User, month: string, days: MonthDay[], shift?: ShiftTimes) {
  const left = await leaveLeftAt(b, u.id, month);
  // The hourly rate (for overtime) is a day's pay over the person's own shift length.
  const shiftMinutes = (shift ?? await shiftFor(b, u)).minutes;
  // A plain owner Leave mark counts against the default type, sharing its pool.
  const typed = days.map((d) => (d.status === 'Leave' && !d.leaveTypeId && left.defaultId ? { ...d, leaveTypeId: left.defaultId } : d));
  return computePay({ monthlyMinor: u.monthlySalaryMinor ?? 0, payType: asPayType(u.payType), month, days: typed, paidLeaveLeft: left.defaultLeft, leaveLeftByType: left.byType, joiningDate: u.joiningDate, leftOn: u.active ? null : u.leftOn,
    overtimeRate: b.overtimeRate, shiftMinutes, pf: b.pfEnabled && !u.noPf, esi: b.esiEnabled && !u.noEsi, allowances: allowanceList(u.allowances) }, todayIst());
}

/** Salaries for a month: released payslips stay as they were; everyone else is worked out from attendance now. */
export async function salaries(b: Business, month: string) {
  const last = datesOfMonth(month).at(-1)!;
  // Only people employed in that month: joined on or before its last day, and still here or marked as left on or
  // after its first day (so the month someone leaves in, and any month before it still unsaved, can be paid and saved;
  // pay stops at the day they left). Someone switched off before leaving dates were kept has no leftOn and stays off.
  const users = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff', monthlySalaryMinor: { not: null },
    AND: [{ OR: [{ joiningDate: null }, { joiningDate: { lte: last } }] }, { OR: [{ active: true }, { leftOn: { gte: `${month}-01` } }] }] }, orderBy: { name: 'asc' } });
  const [days, slips, advances, claims, shifts] = await Promise.all([monthDays(b, users, month), prisma.payslip.findMany({ where: { businessId: b.id, month } }),
    activeAdvancesByUser(b.id), claimsForMonth(b.id, month), listShifts(b.id)]);
  const rows: SalaryRow[] = [];
  for (const u of users) {
    const slip = slips.find((s) => s.userId === u.id && s.status === 'Released');
    // A leaver's saved payslip reads as saved and switched off, like the register's rows for people no longer here.
    if (slip) { rows.push({ ...slipRow(u, slip), leftNote: u.active ? null : leftNoteFor(u) }); continue; }
    const common = { userId: u.id, name: u.name, mobile: u.mobile, designation: u.designation, monthlyMinor: u.monthlySalaryMinor!, released: false, payslipId: null as string | null, leftOn: u.active ? null : u.leftOn };
    const pay = await payFor(b, u, month, days.get(u.id)!, shiftOf(b, u.shiftId, shifts));
    // Advance repayments come only out of earned pay; claims are the person's own money and are always paid in full.
    const adv = advanceDeductions(advances.get(u.id) ?? [], month, pay.netMinor);
    const claimLines = claims.get(u.id) ?? [];
    const reimbursementMinor = claimLines.reduce((s, c) => s + c.amountMinor, 0);
    rows.push({ ...common, leftNote: null, payType: pay.payType, payRateMinor: u.monthlySalaryMinor!, workedMinutes: pay.workedMinutes, grossMinor: pay.grossMinor, workingDays: pay.workingDays, paidDays: pay.paidDays, unpaidDays: pay.unpaidDays,
      unpaidDeductionMinor: pay.unpaidDeductionMinor, overtimeMinutes: pay.overtimeMinutes, overtimeMinor: pay.overtimeMinor,
      allowanceMinor: pay.allowanceMinor, allowanceLines: pay.allowanceLines, professionalTaxMinor: pay.professionalTaxMinor,
      pfMinor: pay.pfMinor, esiMinor: pay.esiMinor, pfEmployerMinor: pay.pfEmployerMinor, esiEmployerMinor: pay.esiEmployerMinor, advanceDeductionMinor: adv.totalMinor,
      advanceLines: adv.lines, reimbursementMinor, claimLines, netMinor: pay.netMinor - adv.totalMinor + reimbursementMinor,
      noOutDays: days.get(u.id)!.filter((d) => d.noOut).length });
  }
  return rows;
}

/** A saved payslip as a salary row: it keeps the pay type, rate and every amount it was worked out with. */
function slipRow(u: User, slip: Payslip) {
  return { userId: u.id, name: u.name, mobile: u.mobile, designation: u.designation, monthlyMinor: u.monthlySalaryMinor ?? slip.payRateMinor ?? 0, released: true, payslipId: slip.id as string | null,
    /** The day they were marked as left, for someone who has left (null while they work here). */
    leftOn: (u.active ? null : u.leftOn) as string | null,
    payType: asPayType(slip.payType), payRateMinor: slip.payRateMinor ?? u.monthlySalaryMinor ?? 0, workedMinutes: slip.workedMinutes, grossMinor: slip.grossMinor, workingDays: slip.workingDays, paidDays: slip.paidDays, unpaidDays: slip.unpaidDays,
    unpaidDeductionMinor: slip.unpaidDeductionMinor, overtimeMinutes: slip.overtimeMinutes, overtimeMinor: slip.overtimeMinor,
    allowanceMinor: slip.allowanceMinor, allowanceLines: allowanceList(slip.allowanceLines), professionalTaxMinor: slip.professionalTaxMinor,
    pfMinor: slip.pfMinor, esiMinor: slip.esiMinor, pfEmployerMinor: slip.pfEmployerMinor, esiEmployerMinor: slip.esiEmployerMinor, advanceDeductionMinor: slip.advanceDeductionMinor,
    advanceLines: [] as { advanceId: string; amountMinor: number }[], reimbursementMinor: slip.reimbursementMinor,
    claimLines: [] as { claimId: string; amountMinor: number }[], netMinor: slip.netMinor,
    /** Set only on a saved payslip of someone no longer on Salaries: why they are shown read-only. */
    leftNote: null as string | null,
    /** Days this month with an In and no Out, still to fix (0 once the payslip is saved). */
    noOutDays: 0 };
}

/** One person's line on Salaries (and the salary register). */
export type SalaryRow = ReturnType<typeof slipRow>;

/**
 * The salary register for a month: everyone on Salaries, plus anyone paid that month (a saved payslip) who has
 * since been switched off or had their pay taken away, so the register always adds up to what was really paid.
 */
export async function registerRows(b: Business, month: string): Promise<SalaryRow[]> {
  const rows = await salaries(b, month);
  const others = await prisma.payslip.findMany({ where: { businessId: b.id, month, status: 'Released', userId: { notIn: rows.map((r) => r.userId) } }, include: { user: true } });
  return [...rows, ...others.map((s) => ({ ...slipRow(s.user, s), leftNote: leftNoteFor(s.user) }))].sort((a, z) => a.name.localeCompare(z.name));
}

/** Why someone paid in a month is no longer on Salaries. */
function leftNoteFor(u: User): string {
  if (!u.active) return 'Switched off since';
  if (u.role !== 'Staff') return 'No longer staff';
  return 'No pay set now';
}

/** A claim changed while the salary was being worked out; the payslip for `name` was not saved. */
export class ClaimsChanged extends Error {
  constructor(readonly name: string, readonly released: number) { super(`${name}’s expense claims changed just now. Check the figures and save again.`); }
}

/**
 * Saves (releases) the payslips of `userIds` for a finished month, exactly as the Salaries screen shows them.
 * Each payslip, the advance repayments it takes and the claims it pays back are saved together, or not at all;
 * an advance fully paid back closes itself. Already-saved people are skipped. Used by the owner's "Save payslips"
 * and by the demo shop, so the demo's saved months are made the same way a real owner makes them.
 */
export async function releasePayslips(b: Business, month: string, userIds: string[], byUserId: string): Promise<number> {
  const rows = (await salaries(b, month)).filter((r) => userIds.includes(r.userId) && !r.released);
  let done = 0;
  for (const r of rows) {
    const data = { grossMinor: r.grossMinor, workingDays: r.workingDays, paidDays: r.paidDays, unpaidDays: r.unpaidDays, unpaidDeductionMinor: r.unpaidDeductionMinor,
      overtimeMinutes: r.overtimeMinutes, overtimeMinor: r.overtimeMinor, allowanceMinor: r.allowanceMinor, allowanceLines: r.allowanceLines, professionalTaxMinor: r.professionalTaxMinor,
      payType: r.payType, payRateMinor: r.payRateMinor, workedMinutes: r.workedMinutes,
      pfMinor: r.pfMinor, esiMinor: r.esiMinor, pfEmployerMinor: r.pfEmployerMinor, esiEmployerMinor: r.esiEmployerMinor,
      advanceDeductionMinor: r.advanceDeductionMinor, reimbursementMinor: r.reimbursementMinor, netMinor: r.netMinor, status: 'Released', releasedAt: new Date() };
    await prisma.$transaction(async (tx) => {
      const slip = await tx.payslip.upsert({ where: { userId_month: { userId: r.userId, month } }, create: { ...data, businessId: b.id, userId: r.userId, month }, update: data });
      for (const line of r.advanceLines) {
        await tx.advanceRepayment.create({ data: { advanceId: line.advanceId, payslipId: slip.id, month, amountMinor: line.amountMinor } });
        const a = await tx.advance.findUniqueOrThrow({ where: { id: line.advanceId }, include: { repayments: true } });
        if (a.repayments.reduce((s, x) => s + x.amountMinor, 0) >= a.amountMinor) await tx.advance.update({ where: { id: a.id }, data: { status: 'Repaid' } });
      }
      if (r.claimLines.length) {
        const paid = await tx.expenseClaim.updateMany({ where: { id: { in: r.claimLines.map((c) => c.claimId) }, status: 'Approved', payMonth: month }, data: { status: 'Paid', payslipId: slip.id } });
        // A claim changed while the salary was being worked out: stop rather than save a payslip with the wrong total.
        if (paid.count !== r.claimLines.length) throw new ClaimsChanged(r.name, done);
      }
    });
    done++;
    await audit(b.id, byUserId, 'payslip.release', `${r.name} ${month} ${rupees(r.netMinor)}${r.payType === 'Hourly' ? ` (${hoursText(r.workedMinutes)} at ${payText(r.payRateMinor, r.payType)})` : r.payType === 'Daily' ? ` (${r.paidDays} days at ${payText(r.payRateMinor, r.payType)})` : ''}${r.advanceDeductionMinor ? ` (advance ${rupees(r.advanceDeductionMinor)})` : ''}${r.reimbursementMinor ? ` (claims ${rupees(r.reimbursementMinor)})` : ''}${r.allowanceMinor ? ` (allowances ${rupees(r.allowanceMinor)})` : ''}${r.pfMinor ? ` (PF ${rupees(r.pfMinor)})` : ''}${r.esiMinor ? ` (ESI ${rupees(r.esiMinor)})` : ''}${r.overtimeMinutes ? ` (overtime ${hoursText(r.overtimeMinutes)}${r.overtimeMinor ? ` ${rupees(r.overtimeMinor)}` : ''})` : ''}`);
  }
  return done;
}
