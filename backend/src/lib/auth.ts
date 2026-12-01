import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { prisma } from './db.js';

const COOKIE = 'rc_session';
const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 24) throw new Error('JWT_SECRET must be set to a long random string');
  return new TextEncoder().encode(s);
};

export interface SessionUser { id: string; businessId: string; role: 'Owner' | 'Staff'; name: string; mustChangePassword: boolean }
declare module 'express-serve-static-core' { interface Request { user?: SessionUser } }

export const hashPassword = (p: string) => bcrypt.hash(p, 11);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);

/** A temporary password the owner reads out once: 8 characters, no look-alikes (0/O, 1/l). */
export function tempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export async function startSession(res: Response, user: { id: string; sessionVersion: number }) {
  const token = await new SignJWT({ v: user.sessionVersion }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.id)
    .setIssuedAt().setExpirationTime('60d').sign(secret());
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 86_400_000, path: '/' });
}

export const endSession = (res: Response) => res.clearCookie(COOKIE, { path: '/' });

export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const { payload } = await jwtVerify(token, secret());
    const user = await prisma.user.findUnique({ where: { id: String(payload.sub) } });
    if (user && user.active && user.sessionVersion === payload.v) {
      req.user = { id: user.id, businessId: user.businessId, role: user.role as SessionUser['role'], name: user.name, mustChangePassword: user.mustChangePassword };
    }
  } catch { /* expired or tampered: treated as signed out */ }
  next();
}

export function need(role?: 'Owner' | 'Staff') {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in again.' });
    if (req.user.mustChangePassword && !req.path.endsWith('/password')) return res.status(403).json({ error: 'Choose your own password first.', mustChangePassword: true });
    if (role && req.user.role !== role) return res.status(403).json({ error: 'Only the owner can do this.' });
    next();
  };
}
