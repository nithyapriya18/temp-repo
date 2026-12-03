// Roll Call's own billing to the business owner: the plan, one invoice per finished month, and "mark as paid".
// No money is collected here. The price is a PLACEHOLDER until Studio NPV sets it (change PLAN only).
import type { Business, Invoice, Prisma } from '@prisma/client';
import { prisma } from './db.js';
import { addDays, nextMonth, todayIst } from './rules.js';

export const PLAN = {
  name: 'Roll Call Standard',
  /** True until Studio NPV sets the real price. Every screen and PDF says so while it is true. */
  placeholderPrice: true,
  perStaffMinor: 4_900, // ₹49 per staff member tracked in the month
  minimumMinor: 29_900, // ₹299 a month at least
  /** The month the business signs up in is free. */
  freeMonths: 1,
  dueDays: 15,
} as const;

/** Studio NPV as the seller. GST is charged only once its GSTIN is filled in here. */
export const SELLER = { name: 'Studio NPV', address: null as string | null, gstin: null as string | null };
export const GST_RATE_BP = 1800; // 18%, in basis points

export const PAY_METHODS = ['UPI', 'Bank transfer', 'Cash', 'Cheque'] as const;

// ---- Pure rules (unit tested) ----

export function invoiceAmounts(staffCount: number, plan: { perStaffMinor: number; minimumMinor: number } = PLAN, sellerGstin: string | null = SELLER.gstin) {
  const usage = staffCount * plan.perStaffMinor;
  const subtotalMinor = Math.max(usage, plan.minimumMinor);
  const gstRateBp = sellerGstin ? GST_RATE_BP : 0;
  const gstMinor = Math.round((subtotalMinor * gstRateBp) / 10_000);
  return { usageMinor: usage, minimumApplied: usage < plan.minimumMinor, subtotalMinor, gstRateBp, gstMinor, totalMinor: subtotalMinor + gstMinor };
}

/** Finished months that get an invoice: from the first month after the free ones, up to last month. */
export function billableMonths(signupMonth: string, thisMonth: string, freeMonths: number = PLAN.freeMonths): string[] {
  const out: string[] = [];
  for (let m = nextMonth(signupMonth, freeMonths); m < thisMonth; m = nextMonth(m)) out.push(m);
  return out;
}

/** An invoice for a month is dated the 1st of the month after, and due some days later. */
export function invoiceDates(month: string, dueDays: number = PLAN.dueDays) {
  const issuedOn = `${nextMonth(month)}-01`;
  return { issuedOn, dueOn: addDays(issuedOn, dueDays) };
}

/** Indian financial year (April to March) of a date, as "2627" for 2026-27. */
export function financialYear(date: string) {
  const y = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 4 ? y : y - 1;
  return `${String(start).slice(2)}${String(start + 1).slice(2)}`;
}

/** Invoice numbers run in order within a financial year: RC-2627-00001 (13 characters, under GST's 16). */
export const invoiceNumber = (fy: string, n: number) => `RC-${fy}-${String(n).padStart(5, '0')}`;

export function invoiceStatus(inv: Pick<Invoice, 'status' | 'dueOn'>, today: string): 'Paid' | 'Overdue' | 'Due' {
  if (inv.status === 'Paid') return 'Paid';
  return today > inv.dueOn ? 'Overdue' : 'Due';
}

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** A GSTIN: 15 characters in the official pattern, with the right check character at the end. */
export function isValidGstin(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (!/^[0-3]\d[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = GSTIN_CHARS.indexOf(s[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] === s[14];
}

// ---- Database ----

/** Staff with any punch or owner mark in the month: the people Roll Call tracked, so the people billed. */
export async function staffTracked(businessId: string, month: string) {
  const where = { businessId, date: { startsWith: `${month}-` }, user: { role: 'Staff' } };
  const [punches, marks] = await Promise.all([
    prisma.punch.findMany({ where, select: { userId: true }, distinct: ['userId'] }),
    prisma.dayMark.findMany({ where, select: { userId: true }, distinct: ['userId'] }),
  ]);
  return new Set([...punches, ...marks].map((r) => r.userId)).size;
}

const buyerOf = (b: Business) => ({ buyerName: b.billingName || b.name, buyerGstin: b.billingGstin || null, buyerAddress: b.billingAddress || null });

const isUniqueClash = (e: unknown) => (e as { code?: string })?.code === 'P2002';

/**
 * Make the invoice for every finished, billable month that doesn't have one yet. Safe to call on every visit:
 * a month is invoiced once (unique per business and month) and numbers never repeat (unique, retried on a clash).
 */
export async function syncInvoices(b: Business, today = todayIst()) {
  const months = billableMonths(todayIst(b.createdAt).slice(0, 7), today.slice(0, 7));
  if (!months.length) return;
  const have = new Set((await prisma.invoice.findMany({ where: { businessId: b.id, month: { in: months } }, select: { month: true } })).map((i) => i.month));
  for (const month of months.filter((m) => !have.has(m))) {
    const staffCount = await staffTracked(b.id, month);
    if (staffCount === 0) continue; // nobody tracked, nothing to bill
    const a = invoiceAmounts(staffCount);
    const { issuedOn, dueOn } = invoiceDates(month);
    const fy = financialYear(issuedOn);
    for (let attempt = 0; attempt < 5; attempt++) {
      const last = await prisma.invoice.findFirst({ where: { number: { startsWith: `RC-${fy}-` } }, orderBy: { number: 'desc' }, select: { number: true } });
      const number = invoiceNumber(fy, last ? Number(last.number.slice(-5)) + 1 : 1);
      try {
        await prisma.invoice.create({ data: { businessId: b.id, month, number, staffCount, planName: PLAN.name, placeholderPrice: PLAN.placeholderPrice,
          ratePerStaffMinor: PLAN.perStaffMinor, minimumMinor: PLAN.minimumMinor, subtotalMinor: a.subtotalMinor, gstRateBp: a.gstRateBp, gstMinor: a.gstMinor, totalMinor: a.totalMinor,
          sellerGstin: SELLER.gstin, issuedOn, dueOn, ...buyerOf(b) } });
        break;
      } catch (e) {
        if (!isUniqueClash(e)) throw e;
        // Someone else made this month's invoice at the same moment: done. Otherwise the number was taken: try the next one.
        if (await prisma.invoice.findUnique({ where: { businessId_month: { businessId: b.id, month } } })) break;
        if (attempt === 4) throw e;
      }
    }
  }
}

/** New billing details go on invoices not yet paid; paid ones stay as they were issued. */
export async function refreshUnpaidBuyer(tx: Prisma.TransactionClient, b: Business) {
  await tx.invoice.updateMany({ where: { businessId: b.id, status: 'Due' }, data: buyerOf(b) });
}

export function invoiceView(i: Invoice, today: string) {
  return { id: i.id, number: i.number, month: i.month, staffCount: i.staffCount, ratePerStaffMinor: i.ratePerStaffMinor, minimumMinor: i.minimumMinor,
    minimumApplied: i.staffCount * i.ratePerStaffMinor < i.minimumMinor, subtotalMinor: i.subtotalMinor, gstMinor: i.gstMinor, totalMinor: i.totalMinor,
    issuedOn: i.issuedOn, dueOn: i.dueOn, status: invoiceStatus(i, today), paidOn: i.paidOn, paidMethod: i.paidMethod, paidReference: i.paidReference, placeholderPrice: i.placeholderPrice };
}
