// Leaves: types and allowances, balances, and turning approved leave into day marks. The maths lives in rules.ts.
import type { Business, LeaveRequest, LeaveType, Prisma } from '@prisma/client';
import { prisma } from './db.js';
import { msg } from './messages.js';
import { holidaySet } from './holidays.js';
import { DEFAULT_LEAVE_TYPES, leaveAmount, leaveLeft, leaveWorkingDays, monthsOf, rangesOverlap } from './rules.js';

/** Every business gets Casual (its old yearly paid leave), Sick and Unpaid the first time leave is used. */
export async function ensureLeaveTypes(b: Business): Promise<LeaveType[]> {
  const have = await prisma.leaveType.findMany({ where: { businessId: b.id }, orderBy: { createdAt: 'asc' } });
  if (have.length) return have;
  await prisma.leaveType.createMany({
    data: DEFAULT_LEAVE_TYPES.map((t) => ({ businessId: b.id, name: t.name, paid: t.paid, isDefault: t.isDefault,
      paidDaysPerYear: 'paidDaysPerYear' in t ? t.paidDaysPerYear : b.paidLeavePerYear })),
    skipDuplicates: true,
  });
  return prisma.leaveType.findMany({ where: { businessId: b.id }, orderBy: { createdAt: 'asc' } });
}

export const defaultType = (types: LeaveType[]) => types.find((t) => t.isDefault) ?? types.find((t) => t.paid) ?? types[0];

/** Leave days already marked per type in [from, before). A plain owner Leave mark counts against the default type. */
export async function leaveUsed(userId: string, types: LeaveType[], from: string, before: string) {
  const marks = await prisma.dayMark.groupBy({ by: ['leaveTypeId', 'half'], where: { userId, status: 'Leave', date: { gte: from, lt: before } }, _count: true });
  const def = defaultType(types)?.id;
  const known = new Set(types.map((t) => t.id));
  const used: Record<string, number> = {};
  for (const m of marks) {
    const id = m.leaveTypeId && known.has(m.leaveTypeId) ? m.leaveTypeId : def;
    // A half-day leave mark uses half a day of the allowance.
    if (id) used[id] = (used[id] ?? 0) + m._count * (m.half ? 0.5 : 1);
  }
  return used;
}

/** Per type: the allowance, days taken this year, days waiting for an answer, and paid days left. */
export async function balances(b: Business, userId: string, year: string) {
  const types = await ensureLeaveTypes(b);
  const used = await leaveUsed(userId, types, `${year}-01-01`, `${Number(year) + 1}-01-01`);
  const waiting = await prisma.leaveRequest.findMany({ where: { userId, status: 'Requested', fromDate: { gte: `${year}-01-01`, lte: `${year}-12-31` } }, select: { leaveTypeId: true, days: true, halfDay: true } });
  const pending: Record<string, number> = {};
  for (const w of waiting) pending[w.leaveTypeId] = (pending[w.leaveTypeId] ?? 0) + leaveAmount(w);
  return types.filter((t) => t.active || used[t.id]).map((t) => ({
    id: t.id, name: t.name, paid: t.paid, allowance: t.paid ? t.paidDaysPerYear : 0, used: used[t.id] ?? 0,
    pending: pending[t.id] ?? 0, left: leaveLeft(t, used[t.id] ?? 0),
  }));
}

/** `days` is what the leave uses (0.5 for a half day); `halfDay` says which. */
export function leaveView(r: LeaveRequest & { leaveType: LeaveType; user?: { name: string } }) {
  return { id: r.id, userId: r.userId, name: r.user?.name, type: r.leaveType.name, leaveTypeId: r.leaveTypeId, paid: r.leaveType.paid, fromDate: r.fromDate, toDate: r.toDate,
    days: leaveAmount(r), halfDay: r.halfDay, reason: r.reason, status: r.status, requestedBy: r.requestedBy, decisionNote: r.decisionNote, createdAt: r.createdAt };
}

export class LeaveError extends Error { constructor(public status: number, message: string) { super(message); } }

/**
 * Checks shared by asking and recording: a valid type, no overlap with other live leave, and no month whose
 * payslip is already saved. Returns the working days the leave covers, and `amount`: the leave days it uses
 * (half of one day for half-day leave).
 */
export async function checkLeave(b: Business, user: { id: string; name: string; joiningDate: string | null }, typeId: string, from: string, to: string, ignoreId?: string, halfDay = false, self = false) {
  const type = await prisma.leaveType.findFirst({ where: { id: typeId, businessId: b.id, active: true } });
  if (!type) throw new LeaveError(404, msg('leavePickType'));
  if (halfDay && from !== to) throw new LeaveError(400, msg('leaveHalfOneDay'));
  const dates = leaveWorkingDays(from, to, b.weeklyOff, user.joiningDate, await holidaySet(b.id, from, to));
  const clash = await prisma.leaveRequest.findMany({ where: { userId: user.id, status: { in: ['Requested', 'Approved'] }, id: ignoreId ? { not: ignoreId } : undefined } });
  const hit = clash.find((c) => rangesOverlap(from, to, c.fromDate, c.toDate));
  if (hit) throw new LeaveError(409, msg(hit.status === 'Approved' ? 'leaveApprovedFor' : 'leaveWaitingFor', { dates: hit.fromDate === hit.toDate ? hit.fromDate : `${hit.fromDate} to ${hit.toDate}` }));
  const saved = await prisma.payslip.findFirst({ where: { userId: user.id, status: 'Released', month: { in: monthsOf(from, to) } } });
  if (saved) throw new LeaveError(409, self ? msg('ownLeaveMonthSaved', { month: saved.month }) : msg('leaveMonthSaved', { name: user.name, month: saved.month }));
  return { type, dates, amount: leaveAmount({ days: dates.length, halfDay }) };
}

/** Writes a Leave mark for each working day of an approved request (inside the caller's transaction). */
export async function writeLeaveMarks(tx: Prisma.TransactionClient, r: LeaveRequest, typeName: string, dates: string[], byUserId: string) {
  for (const date of dates) {
    const data = { status: 'Leave', note: `${r.halfDay ? 'Half-day ' : ''}${typeName} leave`, half: r.halfDay, byUserId, leaveTypeId: r.leaveTypeId, leaveRequestId: r.id };
    await tx.dayMark.upsert({ where: { userId_date: { userId: r.userId, date } }, create: { ...data, businessId: r.businessId, userId: r.userId, date }, update: data });
  }
}

/** Cancels waiting or approved leave. Approved leave's marks are removed, unless a payslip for those months is saved. */
export async function cancelLeave(r: LeaveRequest & { user: { name: string } }, byUserId: string) {
  if (r.status !== 'Requested' && r.status !== 'Approved') throw new LeaveError(409, msg('leaveClosed'));
  if (r.status === 'Approved') {
    const saved = await prisma.payslip.findFirst({ where: { userId: r.userId, status: 'Released', month: { in: monthsOf(r.fromDate, r.toDate) } } });
    if (saved) throw new LeaveError(409, byUserId === r.userId ? msg('ownLeaveCancelSaved', { month: saved.month }) : msg('leaveCancelSaved', { name: r.user.name, month: saved.month }));
  }
  await prisma.$transaction(async (tx) => {
    const done = await tx.leaveRequest.updateMany({ where: { id: r.id, status: r.status }, data: { status: 'Cancelled', decidedByUserId: byUserId } });
    if (done.count !== 1) throw new LeaveError(409, msg('leaveChanged'));
    await tx.dayMark.deleteMany({ where: { leaveRequestId: r.id } });
  });
}

/** How many of `days` go past the paid balance (they will be unpaid in salary). */
export async function overBalance(b: Business, userId: string, typeId: string, from: string, days: number) {
  const bal = (await balances(b, userId, from.slice(0, 4))).find((t) => t.id === typeId);
  if (!bal || !bal.paid) return 0;
  return Math.max(0, days - bal.left);
}
