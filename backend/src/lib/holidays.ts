// Holidays: days the whole business is shut. The rules (paid, never a leave day) live in rules.ts.
import { prisma } from './db.js';

/** The business's holidays from `from` to `to` (both included), as date -> name. */
export async function holidayMap(businessId: string, from: string, to: string): Promise<Map<string, string>> {
  const list = await prisma.holiday.findMany({ where: { businessId, date: { gte: from, lte: to } }, orderBy: { date: 'asc' } });
  return new Map(list.map((h) => [h.date, h.name]));
}

export const holidaySet = async (businessId: string, from: string, to: string) => new Set((await holidayMap(businessId, from, to)).keys());

/** The months (of `months`) in which someone's payslip is already saved. A holiday there would change saved pay. */
export async function savedMonths(businessId: string, months: string[]): Promise<Set<string>> {
  const slips = await prisma.payslip.findMany({ where: { businessId, status: 'Released', month: { in: months } }, select: { month: true }, distinct: ['month'] });
  return new Set(slips.map((s) => s.month));
}

/** The next holidays from `from`, for staff screens. */
export const upcomingHolidays = (businessId: string, from: string, take = 3) =>
  prisma.holiday.findMany({ where: { businessId, date: { gte: from } }, orderBy: { date: 'asc' }, take, select: { date: true, name: true } });
