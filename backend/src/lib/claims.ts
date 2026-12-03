// Expense claims: bills staff paid for the business, paid back with salary. The date rules live in rules.ts.
import type { ExpenseClaim } from '@prisma/client';
import type { Response } from 'express';
import { prisma } from './db.js';
import { claimPayMonth, todayIst } from './rules.js';

/** Largest bill photo kept, after the phone has shrunk it. */
export const MAX_PHOTO_BYTES = 1_500_000;

/**
 * A bill photo sent as a data URL. Only JPEG, PNG and WebP are kept, checked by their first bytes rather than
 * the type the phone claims, so nothing else (HTML, SVG, scripts) can be stored and served back.
 */
export function parsePhoto(dataUrl: string): { bytes: Buffer; type: string } | { error: string } {
  const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: 'The bill photo didn’t come through. Take it again.' };
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > MAX_PHOTO_BYTES) return { error: 'The bill photo is too large. Take it again a little further away.' };
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp'
    : null;
  if (!type) return { error: 'Send the bill as a photo (JPEG, PNG or WebP).' };
  return { bytes, type };
}

/** Send a stored bill photo. Only the three image types parsePhoto lets in are ever stored. */
export function sendPhoto(res: Response, photo: Uint8Array, type: string) {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', 'inline; filename="bill"');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(Buffer.from(photo));
}

/** What both sides see about one claim. The photo itself is fetched separately. */
export function claimView(c: Omit<ExpenseClaim, 'photo'> & { photo?: unknown; hasPhoto?: boolean; user?: { name: string } }) {
  return {
    id: c.id, userId: c.userId, name: c.user?.name, spentOn: c.spentOn, category: c.category, amountMinor: c.amountMinor, note: c.note,
    hasPhoto: c.hasPhoto ?? Boolean(c.photoType), status: c.status, payMonth: c.payMonth, paidInCash: c.paidInCash, decisionNote: c.decisionNote, createdAt: c.createdAt,
  };
}

/** Every column except the photo bytes, for lists. */
export const claimListSelect = {
  id: true, businessId: true, userId: true, spentOn: true, category: true, amountMinor: true, note: true, photoType: true, status: true,
  payMonth: true, paidInCash: true, payslipId: true, decidedByUserId: true, decisionNote: true, createdAt: true,
} as const;

/** Approved claims waiting to be paid with a month's salary, per staff member. */
export async function claimsForMonth(businessId: string, month: string) {
  const list = await prisma.expenseClaim.findMany({ where: { businessId, status: 'Approved', payMonth: month }, select: { id: true, userId: true, amountMinor: true }, orderBy: { createdAt: 'asc' } });
  const out = new Map<string, { claimId: string; amountMinor: number }[]>();
  for (const c of list) out.set(c.userId, [...(out.get(c.userId) ?? []), { claimId: c.id, amountMinor: c.amountMinor }]);
  return out;
}

/** The salary month a claim approved now is paid with. */
export async function payMonthFor(userId: string, joiningDate: string | null) {
  const saved = await prisma.payslip.findFirst({ where: { userId, status: 'Released' }, orderBy: { month: 'desc' } });
  return claimPayMonth(todayIst(), joiningDate, saved?.month);
}
