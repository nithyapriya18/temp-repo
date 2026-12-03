// What a staff member does on their own phone: punch, see their day, see their pay.
import { Router } from 'express';
import { z } from 'zod';
import { need } from '../lib/auth.js';
import { advanceView } from '../lib/advances.js';
import { audit, prisma } from '../lib/db.js';
import { checkPlace, isLate, nextMonth, rupees, timeNowIst, todayIst } from '../lib/rules.js';
import { sendPayslip } from '../lib/payslip.js';
import { business, monthDays, payFor } from '../lib/service.js';

export const staff = Router();
staff.use(need('Staff'));

const ORDER = ['In', 'LunchOut', 'LunchIn', 'Out'] as const;

staff.get('/today', async (req, res) => {
  const b = await business(req.user!.businessId);
  const date = todayIst();
  const punches = await prisma.punch.findMany({ where: { userId: req.user!.id, date } });
  const mark = await prisma.dayMark.findUnique({ where: { userId_date: { userId: req.user!.id, date } } });
  const done = Object.fromEntries(punches.map((p) => [p.kind, { time: p.time, distance: p.distanceMeters }]));
  const next = ORDER.find((k) => !done[k]) ?? null;
  res.json({ date, now: timeNowIst(), shiftStart: b.shiftStart, graceMinutes: b.graceMinutes, radiusMeters: b.radiusMeters,
    hasLocation: b.latitude != null, punches: done, next: mark?.status === 'Leave' || mark?.status === 'Off' ? null : next, mark: mark?.status ?? null, businessName: b.name });
});

staff.post('/punch', async (req, res) => {
  const body = z.object({ kind: z.enum(ORDER), latitude: z.number(), longitude: z.number(), accuracy: z.number().nonnegative(), lateReason: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Your phone didn’t share a location. Allow location for this site and try again.' });
  const b = await business(req.user!.businessId);
  if (b.latitude == null || b.longitude == null) return res.status(409).json({ error: 'The owner hasn’t set the shop location yet. Ask them to open Settings and set it.' });
  const date = todayIst();
  const time = timeNowIst();
  const have = await prisma.punch.findMany({ where: { userId: req.user!.id, date } });
  const expected = ORDER.find((k) => !have.some((p) => p.kind === k));
  if (body.data.kind !== expected) return res.status(409).json({ error: 'That step is already done. Pull down to refresh.' });
  const place = checkPlace(body.data, { latitude: b.latitude, longitude: b.longitude }, b.radiusMeters);
  if (place.result === 'too-rough') return res.status(422).json({ error: 'Your phone’s location is too rough right now. Step near a window or outside, wait a few seconds and tap again.', distance: place.distance });
  if (place.result === 'outside') return res.status(422).json({ error: `You’re ${place.distance} m from the shop. You can punch within ${b.radiusMeters} m.`, distance: place.distance });
  const late = body.data.kind === 'In' && isLate(time, b.shiftStart, b.graceMinutes);
  if (late && (body.data.lateReason ?? '').replace(/\W/g, '').length < 3) return res.status(422).json({ error: 'You’re late today. Pick or type a reason so the owner knows.', needReason: true });
  await prisma.punch.create({ data: { businessId: b.id, userId: req.user!.id, date, kind: body.data.kind, time, distanceMeters: place.distance,
    accuracyMeters: Math.round(body.data.accuracy), lateReason: late ? body.data.lateReason : null } });
  res.status(201).json({ ok: true, time, distance: place.distance, late });
});

staff.get('/pay', async (req, res) => {
  const b = await business(req.user!.businessId);
  const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  const month = todayIst().slice(0, 7);
  const days = (await monthDays(b, [me], month)).get(me.id)!;
  const pay = me.monthlySalaryMinor ? await payFor(b, me, month, days) : null;
  const slips = await prisma.payslip.findMany({ where: { userId: me.id, status: 'Released' }, orderBy: { month: 'desc' }, take: 12 });
  res.json({ month, monthlyMinor: me.monthlySalaryMinor, earnedSoFarMinor: pay?.earnedSoFarMinor ?? 0, days,
    counts: { present: days.filter((d) => d.status === 'Present').length, late: days.filter((d) => d.status === 'Late').length, leave: days.filter((d) => d.status === 'Leave').length, absent: days.filter((d) => d.status === 'Absent').length },
    payslips: slips.map((s) => ({ id: s.id, month: s.month, netMinor: s.netMinor, unpaidDays: s.unpaidDays })) });
});

staff.get('/advances', async (req, res) => {
  const list = await prisma.advance.findMany({ where: { userId: req.user!.id }, include: { repayments: true }, orderBy: { createdAt: 'desc' } });
  const views = list.map(advanceView);
  res.json({ month: todayIst().slice(0, 7), advances: views, owedMinor: views.filter((a) => a.status === 'Active').reduce((s, a) => s + a.balanceMinor, 0),
    pending: views.some((a) => a.status === 'Requested') });
});

staff.post('/advances', async (req, res) => {
  const body = z.object({ amountRupees: z.number().int().min(100).max(10_000_000), monthlyRupees: z.number().int().min(100).max(10_000_000), reason: z.string().trim().min(3).max(120) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Enter how much you need (at least ₹100), how much to repay each month, and why.' });
  if (body.data.monthlyRupees > body.data.amountRupees) return res.status(400).json({ error: 'The monthly repayment can’t be more than the advance.' });
  if (await prisma.advance.findFirst({ where: { userId: req.user!.id, status: 'Requested' } })) return res.status(409).json({ error: 'You already have a request waiting. The owner will answer it first.' });
  const a = await prisma.advance.create({ data: { businessId: req.user!.businessId, userId: req.user!.id, amountMinor: body.data.amountRupees * 100, monthlyRepayMinor: body.data.monthlyRupees * 100,
    startMonth: nextMonth(todayIst().slice(0, 7)), reason: body.data.reason, status: 'Requested', requestedBy: 'Staff' } });
  await audit(req.user!.businessId, req.user!.id, 'advance.request', `${rupees(a.amountMinor)}: ${a.reason}`);
  res.status(201).json({ id: a.id });
});

staff.get('/payslips/:id.pdf', async (req, res) => {
  const slip = await prisma.payslip.findFirst({ where: { id: req.params.id, userId: req.user!.id, status: 'Released' }, include: { user: true, business: true } });
  if (!slip) return res.status(404).json({ error: 'Payslip not found.' });
  sendPayslip(res, slip, slip.user, slip.business);
});
