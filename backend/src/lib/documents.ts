// Staff profiles and documents: the papers an owner keeps for each person (ID proof, PAN, bank passbook, offer
// letter) and the details payroll needs (bank account, IFSC, emergency contact, address).
import type { Response } from 'express';
import { z } from 'zod';
import { audit, prisma } from './db.js';
import { msg } from './messages.js';
import { normaliseMobile } from './rules.js';

export const DOC_KINDS = ['Aadhaar', 'PAN', 'Bank', 'Photo', 'Letter', 'Other'] as const;
export type DocKind = (typeof DOC_KINDS)[number];
/** What each kind is called on the owner's screens and in the audit log. */
export const DOC_KIND_TEXT: Record<DocKind, string> = {
  Aadhaar: 'Aadhaar or ID proof', PAN: 'PAN card', Bank: 'Bank passbook or cheque', Photo: 'Photo', Letter: 'Offer or joining letter', Other: 'Other',
};

/** Largest file kept: a phone photo shrunk on the phone, or a scanned PDF. */
export const MAX_DOC_BYTES = 1_500_000;
/** Most papers one person can have, so a slip of the finger can't fill the database. */
export const MAX_DOCS_PER_PERSON = 12;

/**
 * A document sent as a data URL. Only JPEG, PNG, WebP and PDF are kept, checked by their first bytes rather than the
 * type the phone claims, so nothing else (HTML, SVG, scripts) can be stored and served back.
 */
export function parseDocument(dataUrl: string): { bytes: Buffer; type: string } | { error: string } {
  const m = /^data:(?:image\/[a-z+]+|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: msg('docBroken') };
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length === 0) return { error: msg('docBroken') };
  if (bytes.length > MAX_DOC_BYTES) return { error: msg('docTooLarge') };
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp'
    : bytes.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf'
    : null;
  if (!type) return { error: msg('docType') };
  return { bytes, type };
}

/**
 * Send a stored document. Photos open in the browser; a PDF downloads rather than opening on our own site, and the
 * sandbox policy stops anything inside the file from running as the page.
 */
export function sendDocument(res: Response, d: { file: Uint8Array; fileType: string; kind: string }) {
  const ext = d.fileType === 'application/pdf' ? 'pdf' : d.fileType.split('/')[1];
  res.setHeader('Content-Type', d.fileType);
  res.setHeader('Content-Disposition', `${d.fileType === 'application/pdf' ? 'attachment' : 'inline'}; filename="${d.kind.toLowerCase()}.${ext}"`);
  res.setHeader('Content-Security-Policy', 'sandbox; default-src \'none\'; img-src \'self\'');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(Buffer.from(d.file));
}

/** Every column except the file bytes, for lists. */
export const docListSelect = { id: true, userId: true, kind: true, label: true, fileType: true, sizeBytes: true, uploadedByUserId: true, createdAt: true } as const;

/** What both sides see about one document. `mine`: the viewer added it (staff may remove only these). */
export function docView(d: { id: string; kind: string; label: string | null; fileType: string; sizeBytes: number; uploadedByUserId: string; createdAt: Date }, viewerId: string, ownerIds: Set<string>) {
  return { id: d.id, kind: d.kind, label: d.label, pdf: d.fileType === 'application/pdf', sizeKb: Math.max(1, Math.round(d.sizeBytes / 1024)),
    addedBy: ownerIds.has(d.uploadedByUserId) ? 'Owner' as const : 'Staff' as const, mine: d.uploadedByUserId === viewerId, createdAt: d.createdAt.toISOString().slice(0, 10) };
}

/** One person's papers, newest first, as `viewerId` sees them. */
export async function listDocuments(businessId: string, userId: string, viewerId: string) {
  const [docs, owners] = await Promise.all([
    prisma.staffDocument.findMany({ where: { businessId, userId }, select: docListSelect, orderBy: { createdAt: 'desc' } }),
    prisma.user.findMany({ where: { businessId, role: 'Owner' }, select: { id: true } }),
  ]);
  const ownerIds = new Set(owners.map((o) => o.id));
  return docs.map((d) => docView(d, viewerId, ownerIds));
}

const docBody = z.object({ kind: z.enum(DOC_KINDS), label: z.string().trim().max(60).optional(), file: z.string().max(2_100_000) });

/** Add a paper for `person`, sent by `byId`. Returns the HTTP status and answer; errors use the coded messages. */
export async function addDocument(person: { id: string; businessId: string; name: string }, byId: string, raw: unknown): Promise<{ status: number; body: object }> {
  const body = docBody.safeParse(raw);
  if (!body.success) return { status: 400, body: { error: msg('docForm') } };
  const file = parseDocument(body.data.file);
  if ('error' in file) return { status: 400, body: { error: file.error } };
  if ((await prisma.staffDocument.count({ where: { userId: person.id } })) >= MAX_DOCS_PER_PERSON) return { status: 409, body: { error: msg('docTooMany', { n: MAX_DOCS_PER_PERSON }) } };
  const d = await prisma.staffDocument.create({ data: { businessId: person.businessId, userId: person.id, kind: body.data.kind, label: body.data.label || null,
    file: new Uint8Array(file.bytes), fileType: file.type, sizeBytes: file.bytes.length, uploadedByUserId: byId }, select: { id: true } });
  await audit(person.businessId, byId, 'document.add', `${person.name}: ${DOC_KIND_TEXT[body.data.kind]}${body.data.label ? ` (${body.data.label})` : ''}, ${file.type === 'application/pdf' ? 'PDF' : 'photo'}`);
  return { status: 201, body: { id: d.id } };
}

/** Remove a paper (the caller has already checked who may). */
export async function removeDocument(d: { id: string; businessId: string; kind: string; label: string | null }, personName: string, byId: string) {
  await prisma.staffDocument.delete({ where: { id: d.id } });
  await audit(d.businessId, byId, 'document.remove', `${personName}: ${DOC_KIND_TEXT[d.kind as DocKind] ?? d.kind}${d.label ? ` (${d.label})` : ''}`);
}

// ---- Profile details ----

/** An Indian bank IFSC: 4 letters (the bank), a 0, then 6 letters or digits (the branch). */
export const isIfsc = (s: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s);
/** A bank account number: 9 to 18 digits. */
export const isBankAccount = (s: string) => /^\d{9,18}$/.test(s);

export interface ProfileInput { emergencyName?: string | null; emergencyMobile?: string | null; address?: string | null; bankAccount?: string | null; bankIfsc?: string | null }

/**
 * Tidy the profile fields as typed (spaces out of account numbers, IFSC in capitals, mobile to 10 digits); an empty
 * box clears the field. Returns the values to save (undefined = leave as is), or the first problem in plain words.
 */
export function cleanProfile(p: ProfileInput): { data: Record<keyof ProfileInput, string | null | undefined> } | { error: string } {
  const blank = (v: string | null | undefined) => (v === undefined ? undefined : v === null || v.trim() === '' ? null : v.trim());
  const emergencyName = blank(p.emergencyName);
  const address = blank(p.address);
  let emergencyMobile = blank(p.emergencyMobile);
  if (emergencyMobile) {
    const m = normaliseMobile(emergencyMobile);
    if (!m) return { error: 'Enter the emergency contact’s 10-digit mobile number.' };
    emergencyMobile = m;
  }
  let bankAccount = blank(p.bankAccount);
  if (bankAccount) {
    bankAccount = bankAccount.replace(/[\s-]/g, '');
    if (!isBankAccount(bankAccount)) return { error: 'A bank account number is 9 to 18 digits.' };
  }
  let bankIfsc = blank(p.bankIfsc);
  if (bankIfsc) {
    bankIfsc = bankIfsc.replace(/\s/g, '').toUpperCase();
    if (!isIfsc(bankIfsc)) return { error: 'An IFSC is 11 letters and digits, like SBIN0001234 (the fifth is a zero).' };
  }
  return { data: { emergencyName, emergencyMobile, address, bankAccount, bankIfsc } };
}

/** The account number with all but the last 4 digits hidden, for the audit log and anywhere it is shown in passing. */
export const maskAccount = (a: string) => (a.length <= 4 ? a : `${'•'.repeat(Math.min(4, a.length - 4))}${a.slice(-4)}`);

/** The profile as both sides read it. */
export const profileView = (u: { emergencyName: string | null; emergencyMobile: string | null; address: string | null; bankAccount: string | null; bankIfsc: string | null }) =>
  ({ emergencyName: u.emergencyName, emergencyMobile: u.emergencyMobile, address: u.address, bankAccount: u.bankAccount, bankIfsc: u.bankIfsc });
