import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { checkPassword, endSession, hashPassword, need, startSession } from '../lib/auth.js';
import { prisma } from '../lib/db.js';
import { msg, withMessageCodes } from '../lib/messages.js';
import { normaliseMobile } from '../lib/rules.js';

export const auth = Router();
// Staff sign in here too: error answers carry a code, so the sign-in and password screens show them in the phone's language.
auth.use(withMessageCodes);
const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: msg('tooManyTries') } });

const password = z.string().min(8, msg('passwordShort')).max(100);

auth.post('/signup', limiter, async (req, res) => {
  const body = z.object({ businessName: z.string().trim().min(2).max(80), name: z.string().trim().min(2).max(60), mobile: z.string(), password }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const mobile = normaliseMobile(body.data.mobile);
  if (!mobile) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number.' });
  if (await prisma.user.findUnique({ where: { mobile } })) return res.status(409).json({ error: 'This mobile number already has an account. Sign in instead.' });
  const b = await prisma.business.create({ data: { name: body.data.businessName } });
  const user = await prisma.user.create({ data: { businessId: b.id, role: 'Owner', name: body.data.name, mobile, passwordHash: await hashPassword(body.data.password) } });
  await startSession(res, user);
  res.status(201).json({ ok: true });
});

auth.post('/login', limiter, async (req, res) => {
  const mobile = normaliseMobile(String(req.body?.mobile ?? ''));
  const user = mobile ? await prisma.user.findUnique({ where: { mobile } }) : null;
  if (!user || !user.active || !(await checkPassword(String(req.body?.password ?? ''), user.passwordHash))) {
    return res.status(401).json({ error: msg('badLogin') });
  }
  await startSession(res, user);
  res.json({ ok: true, mustChangePassword: user.mustChangePassword });
});

auth.post('/logout', (_req, res) => { endSession(res); res.json({ ok: true }); });

auth.post('/password', need(), async (req, res) => {
  const body = z.object({ password }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { passwordHash: await hashPassword(body.data.password), mustChangePassword: false, sessionVersion: { increment: 1 } } });
  await startSession(res, user);
  res.json({ ok: true });
});

auth.get('/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const b = await prisma.business.findUniqueOrThrow({ where: { id: req.user.businessId } });
  res.json({ user: req.user, business: { name: b.name, hasLocation: b.latitude != null, shiftStart: b.shiftStart, graceMinutes: b.graceMinutes, weeklyOff: b.weeklyOff, radiusMeters: b.radiusMeters, paidLeavePerYear: b.paidLeavePerYear, shiftMinutes: b.shiftMinutes, overtimeRate: b.overtimeRate, pfEnabled: b.pfEnabled, esiEnabled: b.esiEnabled } });
});
