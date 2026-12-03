// Advances and loans: what is owed, what comes off the next salary. The maths lives in rules.ts.
import type { Advance, AdvanceRepayment } from '@prisma/client';
import { prisma } from './db.js';
import { advanceBalance, repaymentSchedule, todayIst, type AdvanceInput } from './rules.js';

type WithRepayments = Advance & { repayments: AdvanceRepayment[] };

export const repaidOf = (a: WithRepayments) => a.repayments.reduce((s, r) => s + r.amountMinor, 0);

export const toInput = (a: WithRepayments): AdvanceInput => ({ id: a.id, amountMinor: a.amountMinor, monthlyRepayMinor: a.monthlyRepayMinor, startMonth: a.startMonth, repaidMinor: repaidOf(a) });

/** What both the owner and the staff member see about one advance. */
export function advanceView(a: WithRepayments & { user?: { name: string } }) {
  const repaidMinor = repaidOf(a);
  return {
    id: a.id, userId: a.userId, name: a.user?.name, amountMinor: a.amountMinor, monthlyRepayMinor: a.monthlyRepayMinor, startMonth: a.startMonth,
    reason: a.reason, status: a.status, requestedBy: a.requestedBy, givenOn: a.givenOn, decisionNote: a.decisionNote, createdAt: a.createdAt,
    repaidMinor, balanceMinor: a.status === 'Active' || a.status === 'Repaid' ? advanceBalance({ amountMinor: a.amountMinor, repaidMinor }) : 0,
    schedule: a.status === 'Active' ? repaymentSchedule(toInput(a), todayIst().slice(0, 7)) : [],
    repayments: a.repayments.map((r) => ({ month: r.month, amountMinor: r.amountMinor })).sort((x, y) => x.month.localeCompare(y.month)),
  };
}

/** Active advances per staff member, oldest first, ready for the salary maths. */
export async function activeAdvancesByUser(businessId: string) {
  const list = await prisma.advance.findMany({ where: { businessId, status: 'Active' }, include: { repayments: true }, orderBy: { createdAt: 'asc' } });
  const out = new Map<string, AdvanceInput[]>();
  for (const a of list) out.set(a.userId, [...(out.get(a.userId) ?? []), toInput(a)]);
  return out;
}
