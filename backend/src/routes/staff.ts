// What a staff member does on their own phone: punch, see their day, see their pay.
import { Router } from 'express';
import { z } from 'zod';
import { need } from '../lib/auth.js';
import { advanceView } from '../lib/advances.js';
import { slipBreakdown } from '../lib/breakdown.js';
import { audit, prisma } from '../lib/db.js';
import { holidayMap, upcomingHolidays } from '../lib/holidays.js';
import { balances, cancelLeave, checkLeave, LeaveError, leaveView } from '../lib/leaves.js';
import { claimListSelect, claimView, parsePhoto, sendPhoto } from '../lib/claims.js';
import { addDocument, DOC_KINDS, listDocuments, MAX_DOCS_PER_PERSON, profileView, removeDocument, sendDocument } from '../lib/documents.js';
import { addDays, clockAfter, isOvernight, nightSplit, workDate, allowanceList, asPayType, checkPlace, CLAIM_CATEGORIES, CLAIM_MAX_AGE_DAYS, claimProblem, isDayOff, isLate, LATE_REASON_MIN, lateOutOpen, leaveRangeProblem, outPastMidnight, nextMonth, reasonLetters, rupees, timeNowIst, todayIst } from '../lib/rules.js';
import { sendPayslip } from '../lib/payslip.js';
import { business, monthDays, payFor, shiftFor } from '../lib/service.js';
import { isoDate } from '../lib/validate.js';
import { msg, withMessageCodes } from '../lib/messages.js';

export const staff = Router();
// Error answers carry a code, so the staff app can show them in the person's language
// (first, so "Please sign in again." from need() carries one too).
staff.use(withMessageCodes);
staff.use(need('Staff'));

const ORDER = ['In', 'LunchOut', 'LunchIn', 'Out'] as const;

/** The person's shift, and the date a punch made now belongs to (a night shift's early hours belong to yesterday). */
async function shiftDay(b: Awaited<ReturnType<typeof business>>, userId: string) {
  const shift = await shiftFor(b, await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { shiftId: true } }));
  const split = nightSplit(shift);
  const now = timeNowIst();
  return { shift, split, now, date: workDate(todayIst(), now, split) };
}

/**
 * A day-shift person still at work after midnight: yesterday has an In and no Out, nothing is punched today yet, and
 * it is before 05:00 and before their shift. Then the phone offers "Punch out for yesterday". Null otherwise.
 */
async function openYesterday(userId: string, shift: { start: string; minutes: number }, now: string, date: string) {
  if (!lateOutOpen(now, shift)) return null;
  const yesterday = addDays(date, -1);
  const punches = await prisma.punch.findMany({ where: { userId, date: { in: [yesterday, date] } } });
  if (punches.some((p) => p.date === date)) return null;
  const timeIn = punches.find((p) => p.kind === 'In')?.time;
  if (!timeIn || punches.some((p) => p.kind === 'Out')) return null;
  // On the 1st, yesterday's month may already be paid: a saved payslip's days don't change.
  if (await prisma.payslip.findFirst({ where: { userId, month: yesterday.slice(0, 7), status: 'Released' } })) return null;
  return { date: yesterday, timeIn };
}

/**
 * The other half of `openYesterday`: in the same early-hours window, yesterday was closed after midnight (an In, and an
 * Out that came past midnight) and today has nothing yet. The phone then says "Out at 01:30 saved for Tuesday", because
 * today's timeline is empty and the Out just tapped would otherwise seem to vanish. Null otherwise.
 */
async function closedYesterday(userId: string, shift: { start: string; minutes: number }, now: string, date: string) {
  if (!lateOutOpen(now, shift)) return null;
  const yesterday = addDays(date, -1);
  const punches = await prisma.punch.findMany({ where: { userId, date: { in: [yesterday, date] } } });
  if (punches.some((p) => p.date === date)) return null;
  const timeIn = punches.find((p) => p.kind === 'In')?.time;
  const out = punches.find((p) => p.kind === 'Out');
  if (!timeIn || !out || !outPastMidnight(timeIn, out.time)) return null;
  return { date: yesterday, timeIn, timeOut: out.time, fixedByOwner: Boolean(out.editedByUserId) };
}

staff.get('/today', async (req, res) => {
  const b = await business(req.user!.businessId);
  const { shift, date, now } = await shiftDay(b, req.user!.id);
  const punches = await prisma.punch.findMany({ where: { userId: req.user!.id, date } });
  const lateOut = await openYesterday(req.user!.id, shift, now, date);
  const yesterdayOut = lateOut ? null : await closedYesterday(req.user!.id, shift, now, date);
  const mark = await prisma.dayMark.findUnique({ where: { userId_date: { userId: req.user!.id, date } } });
  const done = Object.fromEntries(punches.map((p) => [p.kind, { time: p.time, distance: p.distanceMeters, fixedByOwner: Boolean(p.editedByUserId) }]));
  const next = ORDER.find((k) => !done[k]) ?? null;
  // The next holidays, today's first if there is one. Punching on a holiday still works (holiday work is recorded).
  const coming = await upcomingHolidays(b.id, date, 2);
  const holiday = coming[0]?.date === date ? coming[0].name : null;
  // `date` is the shift's date: on a night shift at 02:00 it is still yesterday's. `night` says the shift ends next day.
  res.json({ date, today: todayIst(), now, shiftStart: shift.start, shiftName: shift.id ? shift.name : null, shiftEnd: clockAfter(shift.start, shift.minutes), night: isOvernight(shift), graceMinutes: b.graceMinutes, radiusMeters: b.radiusMeters,
    // Half-day leave still leaves half a day to work, so punching stays open.
    hasLocation: b.latitude != null, punches: done, next: (mark?.status === 'Leave' && !mark.half) || mark?.status === 'Off' ? null : next, mark: mark?.status ?? null, markHalf: Boolean(mark?.half), businessName: b.name,
    holiday, nextHoliday: coming.find((h) => h.date > date) ?? null,
    // Yesterday's day still open (day shift, after midnight): { date, timeIn }, or null.
    lateOut,
    // Yesterday already closed after midnight, today not started: { date, timeIn, timeOut, fixedByOwner }, or null.
    yesterdayOut });
});

staff.post('/punch', async (req, res) => {
  const body = z.object({ kind: z.enum(ORDER), latitude: z.number(), longitude: z.number(), accuracy: z.number().nonnegative(), lateReason: z.string().trim().max(120).optional(),
    forYesterday: z.boolean().optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: msg('noLocation') });
  const b = await business(req.user!.businessId);
  if (b.latitude == null || b.longitude == null) return res.status(409).json({ error: msg('noShopLocation') });
  const { shift, split, date, now: time } = await shiftDay(b, req.user!.id);
  // Stayed past midnight on a day shift: this Out closes yesterday (only Out, only while yesterday is still open).
  if (body.data.forYesterday) {
    const open = body.data.kind === 'Out' ? await openYesterday(req.user!.id, shift, time, date) : null;
    if (!open) return res.status(409).json({ error: msg('lateOutClosed') });
    const place = checkPlace(body.data, { latitude: b.latitude, longitude: b.longitude }, b.radiusMeters);
    if (place.result === 'too-rough') return res.status(422).json({ error: msg('tooRough'), distance: place.distance });
    if (place.result === 'outside') return res.status(422).json({ error: msg('outside', { distance: place.distance, radius: b.radiusMeters }), distance: place.distance });
    await prisma.punch.create({ data: { businessId: b.id, userId: req.user!.id, date: open.date, kind: 'Out', time, distanceMeters: place.distance, accuracyMeters: Math.round(body.data.accuracy) } });
    return res.status(201).json({ ok: true, time, distance: place.distance, late: false, date: open.date });
  }
  const have = await prisma.punch.findMany({ where: { userId: req.user!.id, date } });
  const expected = ORDER.find((k) => !have.some((p) => p.kind === k));
  if (body.data.kind !== expected) return res.status(409).json({ error: msg('stepDone') });
  const place = checkPlace(body.data, { latitude: b.latitude, longitude: b.longitude }, b.radiusMeters);
  if (place.result === 'too-rough') return res.status(422).json({ error: msg('tooRough'), distance: place.distance });
  if (place.result === 'outside') return res.status(422).json({ error: msg('outside', { distance: place.distance, radius: b.radiusMeters }), distance: place.distance });
  // On a half-day leave day, coming in after the shift start is the plan, not lateness.
  const halfLeave = body.data.kind === 'In' && Boolean((await prisma.dayMark.findUnique({ where: { userId_date: { userId: req.user!.id, date } } }))?.half);
  // On the weekly off or a holiday there's no shift to be late for: the work is overtime.
  const dayOff = body.data.kind === 'In' && isDayOff(date, b.weeklyOff, (await holidayMap(b.id, date, date)).has(date));
  // Late is against the person's own shift (an Evening shift starting 14:00 isn't late at 13:55; a 22:00 night shift is at 00:30).
  const late = body.data.kind === 'In' && !halfLeave && !dayOff && isLate(time, shift.start, b.graceMinutes, split);
  if (late && reasonLetters(body.data.lateReason ?? '') < LATE_REASON_MIN) return res.status(422).json({ error: msg('lateNeedReason'), needReason: true });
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
  res.json({ month, monthlyMinor: me.monthlySalaryMinor, payType: asPayType(me.payType), workedMinutes: pay?.workedMinutes ?? 0, earnedSoFarMinor: pay?.earnedSoFarMinor ?? 0, days,
    // Fixed monthly allowances on top of the salary (each paid in the same share as the salary).
    allowances: allowanceList(me.allowances),
    overtime: { minutes: days.reduce((s, d) => s + (d.overtimeMinutes ?? 0), 0), payMinor: pay?.overtimeMinor ?? 0, rate: b.overtimeRate },
    counts: { present: days.filter((d) => d.status === 'Present').length, late: days.filter((d) => d.status === 'Late').length, halfDay: days.filter((d) => d.status === 'HalfDay').length,
      leave: days.filter((d) => d.status === 'Leave').reduce((s, d) => s + (d.half ? 0.5 : 1), 0), absent: days.filter((d) => d.status === 'Absent').length },
    // Each saved payslip with its lines, exactly as the PDF prints them.
    payslips: slips.map((s) => ({ id: s.id, month: s.month, netMinor: s.netMinor, unpaidDays: s.unpaidDays, allowanceMinor: s.allowanceMinor, breakdown: slipBreakdown(s) })) });
});

staff.get('/advances', async (req, res) => {
  const list = await prisma.advance.findMany({ where: { userId: req.user!.id }, include: { repayments: true }, orderBy: { createdAt: 'desc' } });
  const views = list.map(advanceView);
  res.json({ month: todayIst().slice(0, 7), advances: views, owedMinor: views.filter((a) => a.status === 'Active').reduce((s, a) => s + a.balanceMinor, 0),
    pending: views.some((a) => a.status === 'Requested') });
});

staff.post('/advances', async (req, res) => {
  const body = z.object({ amountRupees: z.number().int().min(100).max(10_000_000), monthlyRupees: z.number().int().min(100).max(10_000_000), reason: z.string().trim().min(3).max(120) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: msg('advanceForm') });
  if (body.data.monthlyRupees > body.data.amountRupees) return res.status(400).json({ error: msg('advanceMonthlyTooBig') });
  if (await prisma.advance.findFirst({ where: { userId: req.user!.id, status: 'Requested' } })) return res.status(409).json({ error: msg('advanceWaiting') });
  const a = await prisma.advance.create({ data: { businessId: req.user!.businessId, userId: req.user!.id, amountMinor: body.data.amountRupees * 100, monthlyRepayMinor: body.data.monthlyRupees * 100,
    startMonth: nextMonth(todayIst().slice(0, 7)), reason: body.data.reason, status: 'Requested', requestedBy: 'Staff' } });
  await audit(req.user!.businessId, req.user!.id, 'advance.request', `${rupees(a.amountMinor)}: ${a.reason}`);
  res.status(201).json({ id: a.id });
});

// ---- Leaves ----
staff.get('/leaves', async (req, res) => {
  const b = await business(req.user!.businessId);
  const year = todayIst().slice(0, 4);
  const [bal, list] = await Promise.all([
    balances(b, req.user!.id, year),
    prisma.leaveRequest.findMany({ where: { userId: req.user!.id }, include: { leaveType: true }, orderBy: [{ fromDate: 'desc' }, { createdAt: 'desc' }], take: 50 }),
  ]);
  const types = await prisma.leaveType.findMany({ where: { businessId: b.id, active: true }, orderBy: { createdAt: 'asc' } });
  const holidays = [...(await holidayMap(b.id, `${year}-01-01`, `${Number(year) + 1}-12-31`)).keys()];
  res.json({ today: todayIst(), year, weeklyOff: b.weeklyOff, holidays, balances: bal, types: types.map((t) => ({ id: t.id, name: t.name, paid: t.paid })), leaves: list.map(leaveView) });
});

staff.post('/leaves', async (req, res) => {
  const body = z.object({ leaveTypeId: z.string(), fromDate: isoDate, toDate: isoDate, halfDay: z.boolean().optional(), reason: z.string().trim().min(3).max(120) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: msg('leaveForm') });
  const { fromDate, toDate } = body.data;
  const halfDay = body.data.halfDay ?? false;
  // Leave can be asked for up to 7 days back (a sick day you couldn't ask for in time), not earlier.
  if (fromDate < addDays(todayIst(), -7)) return res.status(400).json({ error: msg('leaveTooFarBack') });
  const b = await business(req.user!.businessId);
  const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  try {
    const { type, dates, amount } = await checkLeave(b, me, body.data.leaveTypeId, fromDate, toDate, undefined, halfDay, true);
    const problem = leaveRangeProblem(fromDate, toDate, dates.length, halfDay);
    if (problem) return res.status(400).json({ error: problem });
    const bal = (await balances(b, me.id, fromDate.slice(0, 4))).find((t) => t.id === type.id);
    const unpaidDays = !type.paid ? amount : Math.max(0, amount - Math.max(0, (bal?.left ?? 0) - (bal?.pending ?? 0)));
    const r = await prisma.leaveRequest.create({ data: { businessId: b.id, userId: me.id, leaveTypeId: type.id, fromDate, toDate, days: dates.length, halfDay, reason: body.data.reason, status: 'Requested', requestedBy: 'Staff' } });
    await audit(b.id, me.id, 'leave.request', `${type.name} ${fromDate}${toDate !== fromDate ? ` to ${toDate}` : ''} (${halfDay ? 'half day' : `${dates.length} days`}): ${body.data.reason}`);
    res.status(201).json({ id: r.id, days: amount, unpaidDays });
  } catch (e) {
    if (e instanceof LeaveError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

/** Staff can take back a request still waiting, or approved leave that hasn't started yet. */
staff.post('/leaves/:id/cancel', async (req, res) => {
  const r = await prisma.leaveRequest.findFirst({ where: { id: req.params.id, userId: req.user!.id }, include: { user: true, leaveType: true } });
  if (!r) return res.status(404).json({ error: msg('leaveGone') });
  if (r.status === 'Approved' && r.fromDate <= todayIst()) return res.status(409).json({ error: msg('leaveStarted') });
  try { await cancelLeave(r, req.user!.id); } catch (e) {
    if (e instanceof LeaveError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
  await audit(r.businessId, req.user!.id, 'leave.cancel', `${r.leaveType.name} ${r.fromDate} to ${r.toDate}`);
  res.json({ ok: true });
});

// ---- Expense claims ----
staff.get('/claims', async (req, res) => {
  const list = await prisma.expenseClaim.findMany({ where: { userId: req.user!.id, status: { not: 'Withdrawn' } }, select: claimListSelect, orderBy: { createdAt: 'desc' }, take: 50 });
  const views = list.map(claimView);
  res.json({ today: todayIst(), categories: CLAIM_CATEGORIES, maxAgeDays: CLAIM_MAX_AGE_DAYS, claims: views,
    waitingMinor: views.filter((c) => c.status === 'Requested').reduce((s, c) => s + c.amountMinor, 0),
    comingMinor: views.filter((c) => c.status === 'Approved').reduce((s, c) => s + c.amountMinor, 0) });
});

staff.post('/claims', async (req, res) => {
  const body = z.object({ spentOn: isoDate, category: z.enum(CLAIM_CATEGORIES), amountRupees: z.number().int(),
    note: z.string().trim().min(3).max(120), photo: z.string().max(2_100_000).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: msg('claimForm') });
  const problem = claimProblem(body.data, todayIst());
  if (problem) return res.status(400).json({ error: problem });
  const photo = body.data.photo ? parsePhoto(body.data.photo) : null;
  if (photo && 'error' in photo) return res.status(400).json({ error: photo.error });
  const c = await prisma.expenseClaim.create({ data: { businessId: req.user!.businessId, userId: req.user!.id, spentOn: body.data.spentOn, category: body.data.category,
    amountMinor: body.data.amountRupees * 100, note: body.data.note, photo: photo ? new Uint8Array(photo.bytes) : null, photoType: photo?.type ?? null, status: 'Requested' }, select: { id: true } });
  await audit(req.user!.businessId, req.user!.id, 'claim.request', `${body.data.category} ${rupees(body.data.amountRupees * 100)} (${body.data.spentOn})${photo ? ' with bill photo' : ''}: ${body.data.note}`);
  res.status(201).json({ id: c.id });
});

/** Staff can take back a claim the owner hasn't answered yet. */
staff.post('/claims/:id/withdraw', async (req, res) => {
  const n = await prisma.expenseClaim.updateMany({ where: { id: req.params.id, userId: req.user!.id, status: 'Requested' }, data: { status: 'Withdrawn' } });
  if (!n.count) return res.status(409).json({ error: msg('claimAnswered') });
  await audit(req.user!.businessId, req.user!.id, 'claim.withdraw', req.params.id);
  res.json({ ok: true });
});

staff.get('/claims/:id/photo', async (req, res) => {
  const c = await prisma.expenseClaim.findFirst({ where: { id: req.params.id, userId: req.user!.id }, select: { photo: true, photoType: true } });
  if (!c?.photo || !c.photoType) return res.status(404).json({ error: msg('noBillPhoto') });
  sendPhoto(res, c.photo, c.photoType);
});

// ---- My documents and details: what the owner keeps on file, so the person can check it and add a missing paper ----
staff.get('/documents', async (req, res) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  res.json({ kinds: DOC_KINDS, max: MAX_DOCS_PER_PERSON, details: profileView(u), documents: await listDocuments(u.businessId, u.id, u.id) });
});

staff.post('/documents', async (req, res) => {
  const r = await addDocument({ id: req.user!.id, businessId: req.user!.businessId, name: req.user!.name }, req.user!.id, req.body);
  res.status(r.status).json(r.body);
});

staff.get('/documents/:id/file', async (req, res) => {
  const d = await prisma.staffDocument.findFirst({ where: { id: req.params.id, userId: req.user!.id }, select: { file: true, fileType: true, kind: true } });
  if (!d) return res.status(404).json({ error: msg('docGone') });
  sendDocument(res, d);
});

staff.delete('/documents/:id', async (req, res) => {
  const d = await prisma.staffDocument.findFirst({ where: { id: req.params.id, userId: req.user!.id }, select: { id: true, businessId: true, kind: true, label: true, uploadedByUserId: true } });
  if (!d) return res.status(404).json({ error: msg('docGone') });
  if (d.uploadedByUserId !== req.user!.id) return res.status(403).json({ error: msg('docNotYours') });
  await removeDocument(d, req.user!.name, req.user!.id);
  res.json({ ok: true });
});

staff.get('/payslips/:id.pdf', async (req, res) => {
  const slip = await prisma.payslip.findFirst({ where: { id: req.params.id, userId: req.user!.id, status: 'Released' }, include: { user: true, business: true } });
  if (!slip) return res.status(404).json({ error: msg('payslipNotFound') });
  sendPayslip(res, slip, slip.user, slip.business);
});
