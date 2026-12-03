// What the owner does: today's board, marks, staff, month grid, salaries, settings, export.
import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, need, needOwnerOrManager, selfProblem, tempPassword } from '../lib/auth.js';
import { audit, prisma } from '../lib/db.js';
import { exportWorkbook } from '../lib/export.js';
import { sendPayslip } from '../lib/payslip.js';
import type { Prisma } from '@prisma/client';
import { advanceView } from '../lib/advances.js';
import { invoiceAmounts, invoiceDates, invoiceView, isValidGstin, PAY_METHODS, PLAN, refreshUnpaidBuyer, SELLER, staffTracked, syncInvoices } from '../lib/billing.js';
import { sendInvoice } from '../lib/invoice.js';
import { claimListSelect, claimView, payMonthFor, sendPhoto } from '../lib/claims.js';
import { addDocument, cleanProfile, DOC_KIND_TEXT, DOC_KINDS, listDocuments, maskAccount, MAX_DOCS_PER_PERSON, profileView, removeDocument, sendDocument } from '../lib/documents.js';
import { holidayMap, savedMonths } from '../lib/holidays.js';
import { balances, cancelLeave, checkLeave, ensureLeaveTypes, LeaveError, leaveView, overBalance, writeLeaveMarks } from '../lib/leaves.js';
import { dayWords, leftOnProblem, clockAfter, nightSplit, allowanceList, asPayType, PAY_TYPES, payText, type PayType, hoursText, MAX_ALLOWANCES, type Allowance, leaveRangeProblem, MAIN_SHIFT_NAME, MARKS, nationalHolidays, nextMonth, normaliseMobile, OVERTIME_RATES, PUNCH_KINDS, punchChanges, punchChangeText, punchTimesProblem, rupees, shiftHoursText, shiftProblem, timeNowIst, todayIst } from '../lib/rules.js';
import { sendRegister } from '../lib/register.js';
import { reportMonths, sendReport } from '../lib/reports.js';
import { business, ClaimsChanged, dayBoard, listShifts, shiftFor, monthDays, noOutRows, registerRows, releasePayslips, stillInBoard } from '../lib/service.js';
import { isoDate, isoMonth } from '../lib/validate.js';

export const owner = Router();
// Signed in, then: the owner may do everything here, a manager only the team part (MANAGER_ROUTES in lib/auth.ts).
owner.use(need(), needOwnerOrManager);

owner.get('/today', async (req, res) => {
  const date = isoDate.safeParse(req.query.date).data ?? todayIst();
  const b = await business(req.user!.businessId);
  const holiday = (await holidayMap(b.id, date, date)).get(date) ?? null;
  const today = todayIst();
  const now = timeNowIst();
  // On today's board, the people still at work from yesterday (a night shift, or a day shift that ran past midnight).
  const stillIn = date === today ? await stillInBoard(b, today, now) : [];
  res.json({ date, today, now, shiftStart: b.shiftStart, lateAfter: clockAfter(b.shiftStart, b.graceMinutes), holiday, people: await dayBoard(b, date), stillIn });
});

// ---- Holidays (the whole shop is shut: paid like the weekly off, never a leave day) ----
const holidayYear = (q: unknown) => (typeof q === 'string' && /^(19|20)\d\d$/.test(q) ? q : todayIst().slice(0, 4));

owner.get('/holidays', async (req, res) => {
  const year = holidayYear(req.query.year);
  const list = await prisma.holiday.findMany({ where: { businessId: req.user!.businessId, date: { gte: `${year}-01-01`, lte: `${year}-12-31` } }, orderBy: { date: 'asc' } });
  const locked = await savedMonths(req.user!.businessId, [...new Set(list.map((h) => h.date.slice(0, 7)))]);
  const have = new Set(list.map((h) => h.date));
  res.json({ year, today: todayIst(), holidays: list.map((h) => ({ id: h.id, date: h.date, name: h.name, locked: locked.has(h.date.slice(0, 7)) })),
    nationalMissing: nationalHolidays(year).filter((h) => !have.has(h.date)) });
});

/** Adds holidays the shop doesn't have yet. Months with a saved payslip are refused, so saved pay never changes. */
async function addHolidays(businessId: string, byUserId: string, list: { date: string; name: string }[]) {
  const locked = await savedMonths(businessId, [...new Set(list.map((h) => h.date.slice(0, 7)))]);
  const open = list.filter((h) => !locked.has(h.date.slice(0, 7)));
  const made = await prisma.holiday.createMany({ data: open.map((h) => ({ businessId, date: h.date, name: h.name })), skipDuplicates: true });
  if (made.count) await audit(businessId, byUserId, 'holiday.add', open.map((h) => `${h.date} ${h.name}`).join('; '));
  // Leave already approved on those days stays as leave (the mark wins), so the owner is told who it is.
  const onLeave = open.length ? await prisma.dayMark.count({ where: { businessId, status: 'Leave', date: { in: open.map((h) => h.date) } } }) : 0;
  return { added: made.count, lockedMonths: [...locked], onLeave };
}

owner.post('/holidays', async (req, res) => {
  const body = z.object({ date: isoDate, name: z.string().trim().min(2).max(40) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick the date and give the holiday a name, like Diwali.' });
  const { businessId } = req.user!;
  if (await prisma.holiday.findUnique({ where: { businessId_date: { businessId, date: body.data.date } } })) return res.status(409).json({ error: 'There is already a holiday on that day.' });
  const r = await addHolidays(businessId, req.user!.id, [body.data]);
  if (r.lockedMonths.length) return res.status(409).json({ error: `Payslips for ${r.lockedMonths[0]} are already saved, so holidays in that month can’t change.` });
  if (!r.added) return res.status(409).json({ error: 'There is already a holiday on that day.' });
  res.status(201).json(r);
});

owner.post('/holidays/national', async (req, res) => {
  const year = holidayYear(req.body?.year);
  const r = await addHolidays(req.user!.businessId, req.user!.id, nationalHolidays(year));
  res.json(r);
});

owner.delete('/holidays/:id', async (req, res) => {
  const h = await prisma.holiday.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!h) return res.status(404).json({ error: 'That holiday isn’t there any more.' });
  if ((await savedMonths(h.businessId, [h.date.slice(0, 7)])).size) return res.status(409).json({ error: `Payslips for ${h.date.slice(0, 7)} are already saved, so holidays in that month can’t change.` });
  await prisma.holiday.delete({ where: { id: h.id } });
  await audit(h.businessId, req.user!.id, 'holiday.remove', `${h.date} ${h.name}`);
  res.json({ ok: true });
});

owner.post('/marks', async (req, res) => {
  const body = z.object({ userId: z.string(), date: isoDate, status: z.enum([...MARKS, 'Clear']), note: z.string().trim().max(200).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick a mark.' });
  const u = await prisma.user.findFirst({ where: { id: body.data.userId, businessId: req.user!.businessId } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const self = selfProblem(req, u.id);
  if (self) return res.status(403).json({ error: self });
  const month = body.data.date.slice(0, 7);
  if (await prisma.payslip.findFirst({ where: { userId: u.id, month, status: 'Released' } })) return res.status(409).json({ error: `${u.name}’s payslip for this month is already saved, so this day can’t change.` });
  if (body.data.status === 'Clear') await prisma.dayMark.deleteMany({ where: { userId: u.id, date: body.data.date } });
  else await prisma.dayMark.upsert({ where: { userId_date: { userId: u.id, date: body.data.date } },
    create: { businessId: u.businessId, userId: u.id, date: body.data.date, status: body.data.status, note: body.data.note, byUserId: req.user!.id },
    // A hand mark replaces whatever an approved leave wrote on that day.
    update: { status: body.data.status, note: body.data.note, byUserId: req.user!.id, leaveTypeId: null, leaveRequestId: null, half: false } });
  await audit(u.businessId, req.user!.id, 'mark', `${u.name} ${body.data.date}: ${body.data.status}`);
  res.json({ ok: true });
});

// ---- Punch corrections: the owner fixes or adds a day's punch times, with a reason, before that payslip is saved ----
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional();
owner.get('/punches', async (req, res) => {
  const date = isoDate.safeParse(req.query.date).data;
  const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
  if (!date) return res.status(400).json({ error: 'Pick a day.' });
  const u = await prisma.user.findFirst({ where: { id: userId, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const list = await prisma.punch.findMany({ where: { userId: u.id, date } });
  const locked = Boolean(await prisma.payslip.findFirst({ where: { userId: u.id, month: date.slice(0, 7), status: 'Released' } }));
  res.json({ date, locked, punches: PUNCH_KINDS.map((kind) => { const p = list.find((x) => x.kind === kind);
    return { kind, time: p?.time ?? null, distanceMeters: p?.distanceMeters ?? null, fixed: Boolean(p?.editedByUserId), originalTime: p?.originalTime ?? null, reason: p?.editReason ?? null }; }) });
});

owner.put('/punches', async (req, res) => {
  const body = z.object({ userId: z.string(), date: isoDate, times: z.object({ In: clock, LunchOut: clock, LunchIn: clock, Out: clock }), reason: z.string().trim().max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Times should look like 09:30.' });
  const { userId, date, times, reason } = body.data;
  if (reason.replace(/\W/g, '').length < 3) return res.status(400).json({ error: 'Say why you’re changing the times, like “forgot to punch out”.' });
  const u = await prisma.user.findFirst({ where: { id: userId, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const self = selfProblem(req, u.id);
  if (self) return res.status(403).json({ error: self });
  // A night shift's Out after midnight is the next morning, so 22:00 → 06:00 is in order.
  const problem = punchTimesProblem(times, { date, today: todayIst(), now: timeNowIst(), joiningDate: u.joiningDate, nightSplit: nightSplit(await shiftFor(await business(u.businessId), u)) });
  if (problem) return res.status(400).json({ error: problem });
  if (await prisma.payslip.findFirst({ where: { userId: u.id, month: date.slice(0, 7), status: 'Released' } })) return res.status(409).json({ error: `${u.name}’s payslip for this month is already saved, so this day can’t change.` });
  const have = await prisma.punch.findMany({ where: { userId: u.id, date } });
  const changes = punchChanges(Object.fromEntries(have.map((p) => [p.kind, p.time])), times);
  if (!changes.length) return res.status(400).json({ error: 'Nothing changed.' });
  const by = { editedByUserId: req.user!.id, editReason: reason, editedAt: new Date() };
  try { await prisma.$transaction(async (tx) => {
    for (const c of changes) {
      const p = have.find((x) => x.kind === c.kind);
      if (!c.to) await tx.punch.delete({ where: { id: p!.id } });
      // The staff member's own time is kept the first time the owner changes it (null if the owner added the punch).
      else if (p) await tx.punch.update({ where: { id: p.id }, data: { time: c.to, ...by, originalTime: p.originalTime ?? (p.editedByUserId ? null : p.time) } });
      else await tx.punch.create({ data: { businessId: u.businessId, userId: u.id, date, kind: c.kind, time: c.to, ...by } });
    }
  }); } catch (e) {
    // The staff member punched (or another fix landed) between reading and saving: nothing was written.
    if ((e as { code?: string }).code === 'P2002' || (e as { code?: string }).code === 'P2025') return res.status(409).json({ error: `${u.name}’s punches changed just now. Open the day again and redo the fix.` });
    throw e;
  }
  await audit(u.businessId, req.user!.id, 'punch.fix', `${u.name} ${date}: ${changes.map(punchChangeText).join('; ')} (${reason})`);
  res.json({ ok: true, changes });
});

// ---- Shifts: named shifts besides the main one (Settings → Your shop). Late and overtime follow each person's shift ----
const shiftBody = z.object({ name: z.string().trim(), start: z.string(), minutes: z.number().int() });

owner.get('/shifts', async (req, res) => {
  const b = await business(req.user!.businessId);
  const [list, counts] = await Promise.all([listShifts(b.id),
    prisma.user.groupBy({ by: ['shiftId'], where: { businessId: b.id, role: 'Staff', active: true }, _count: true })]);
  const people = (id: string | null) => counts.find((c) => c.shiftId === id)?._count ?? 0;
  res.json({ main: { id: null, name: MAIN_SHIFT_NAME, start: b.shiftStart, minutes: b.shiftMinutes, hours: shiftHoursText({ start: b.shiftStart, minutes: b.shiftMinutes }), people: people(null) },
    shifts: list.map((s) => ({ id: s.id, name: s.name, start: s.start, minutes: s.minutes, hours: shiftHoursText(s), people: people(s.id) })) });
});

owner.post('/shifts', async (req, res) => {
  const body = shiftBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Give the shift a name, a start time and its length.' });
  const problem = shiftProblem(body.data);
  if (problem) return res.status(400).json({ error: problem });
  const { businessId } = req.user!;
  if ((await prisma.shift.count({ where: { businessId } })) >= 10) return res.status(409).json({ error: 'You can have up to 10 shifts.' });
  try {
    const s = await prisma.shift.create({ data: { businessId, name: body.data.name, start: body.data.start, minutes: body.data.minutes } });
    await audit(businessId, req.user!.id, 'shift.add', `${s.name} ${shiftHoursText(s)}`);
    res.status(201).json({ id: s.id });
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return res.status(409).json({ error: 'You already have a shift with that name.' });
    throw e;
  }
});

owner.patch('/shifts/:id', async (req, res) => {
  const s = await prisma.shift.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!s) return res.status(404).json({ error: 'That shift isn’t there any more.' });
  const body = shiftBody.partial().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Give the shift a name, a start time and its length.' });
  const next = { name: body.data.name ?? s.name, start: body.data.start ?? s.start, minutes: body.data.minutes ?? s.minutes };
  const problem = shiftProblem(next);
  if (problem) return res.status(400).json({ error: problem });
  try { await prisma.shift.update({ where: { id: s.id }, data: next }); } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return res.status(409).json({ error: 'You already have a shift with that name.' });
    throw e;
  }
  await audit(s.businessId, req.user!.id, 'shift.edit', `${s.name} ${shiftHoursText(s)} → ${next.name} ${shiftHoursText(next)}`);
  res.json({ ok: true });
});

/** Removing a shift moves its people back to the main shift (saved payslips keep what they were). */
owner.delete('/shifts/:id', async (req, res) => {
  const s = await prisma.shift.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!s) return res.status(404).json({ error: 'That shift isn’t there any more.' });
  const [moved] = await prisma.$transaction([prisma.user.updateMany({ where: { shiftId: s.id }, data: { shiftId: null } }), prisma.shift.delete({ where: { id: s.id } })]);
  await audit(s.businessId, req.user!.id, 'shift.remove', `${s.name} ${shiftHoursText(s)}${moved.count ? ` (${moved.count} moved to ${MAIN_SHIFT_NAME})` : ''}`);
  res.json({ ok: true, moved: moved.count });
});

const staffBody = z.object({ name: z.string().trim().min(2).max(60), mobile: z.string(), designation: z.string().trim().max(40).optional(),
  /** The pay amount in whole rupees: a month's salary, or the rate a day or an hour (see payType). */
  monthlySalaryRupees: z.number().int().min(0).max(10_000_000).optional(), joiningDate: isoDate.optional(),
  payType: z.enum(PAY_TYPES, { message: 'Pick how this person is paid: by the month, the day or the hour.' }).optional(),
  /** null = the main shift. */
  shiftId: z.string().nullable().optional(),
  /** Left out of PF / ESI (only matters when the business has it on). */
  noPf: z.boolean().optional(), noEsi: z.boolean().optional(),
  /** Fixed monthly allowances on top of the salary; the whole list is replaced when given. */
  allowances: z.array(z.object({ name: z.string().trim().min(1, 'Give each allowance a name.').max(30, 'Keep allowance names under 30 letters.'),
    rupees: z.number({ message: 'Enter each allowance in whole rupees.' }).int('Enter each allowance in whole rupees.').min(1, 'An allowance must be at least ₹1.').max(1_000_000, 'An allowance can be at most ₹10,00,000.') }))
    .max(MAX_ALLOWANCES, `At most ${MAX_ALLOWANCES} allowances per person.`)
    .refine((list) => new Set(list.map((a) => a.name.toLowerCase())).size === list.length, 'Two allowances have the same name.').optional(),
  /** Profile details; an empty string or null clears one (checked and tidied by cleanProfile). */
  emergencyName: z.string().max(60, 'Keep the emergency contact’s name under 60 letters.').nullable().optional(),
  emergencyMobile: z.string().max(20).nullable().optional(),
  address: z.string().max(200, 'Keep the address under 200 letters.').nullable().optional(),
  bankAccount: z.string().max(30).nullable().optional(),
  bankIfsc: z.string().max(20).nullable().optional() });

/** A day or hour rate this big is almost surely a monthly salary typed into the wrong box. */
const RATE_LIMIT_RUPEES: Record<PayType, number> = { Monthly: 10_000_000, Daily: 10_000, Hourly: 2_000 };
function payProblem(payType: PayType, amountRupees: number | null | undefined): string | null {
  if (amountRupees == null) return null;
  if (amountRupees > RATE_LIMIT_RUPEES[payType]) return `${rupees(amountRupees * 100)} ${payType === 'Daily' ? 'a day' : 'an hour'} looks like a monthly salary. Pick “By the month”, or enter the rate for one ${payType === 'Daily' ? 'day' : 'hour'}.`;
  if (payType !== 'Monthly' && amountRupees < 1) return `Enter the rate for one ${payType === 'Daily' ? 'day' : 'hour'}.`;
  return null;
}

const toAllowances = (list: { name: string; rupees: number }[] | undefined) => list?.map((a) => ({ name: a.name, amountMinor: a.rupees * 100 }));
const allowancesText = (list: Allowance[]) => (list.length ? list.map((a) => `${a.name} ${rupees(a.amountMinor)}`).join(', ') : 'none');

/** The shift id is one of this business's shifts (or null for the main shift); undefined = not given. */
async function checkShiftId(businessId: string, shiftId: string | null | undefined) {
  if (!shiftId) return true;
  return Boolean(await prisma.shift.findFirst({ where: { id: shiftId, businessId } }));
}

owner.get('/staff', async (req, res) => {
  const [people, shifts, b, docCounts] = await Promise.all([prisma.user.findMany({ where: { businessId: req.user!.businessId, role: 'Staff' }, orderBy: [{ active: 'desc' }, { name: 'asc' }] }),
    listShifts(req.user!.businessId), business(req.user!.businessId),
    prisma.staffDocument.groupBy({ by: ['userId'], where: { businessId: req.user!.businessId }, _count: { _all: true } })]);
  const docsOf = new Map(docCounts.map((c) => [c.userId, c._count._all]));
  const team = people.map((p) => ({ id: p.id, name: p.name, mobile: p.mobile, designation: p.designation, joiningDate: p.joiningDate, active: p.active, leftOn: p.leftOn, manager: p.isManager,
    shiftId: p.shiftId, shiftName: shifts.find((s) => s.id === p.shiftId)?.name ?? null }));
  // A manager sees who is on the team (to record leave), never anyone's pay.
  if (req.user!.role !== 'Owner') return res.json({ shifts: shifts.map((s) => ({ id: s.id, name: s.name, hours: shiftHoursText(s) })), people: team });
  // For people who left: the latest month whose payslip is saved, so the leaving card can say whether the last salary is done.
  const leftIds = people.filter((p) => !p.active).map((p) => p.id);
  const lastSlips = leftIds.length ? await prisma.payslip.groupBy({ by: ['userId'], where: { userId: { in: leftIds }, status: 'Released' }, _max: { month: true } }) : [];
  const lastSavedOf = new Map(lastSlips.map((s) => [s.userId, s._max.month]));
  res.json({ pfEnabled: b.pfEnabled, esiEnabled: b.esiEnabled, shifts: shifts.map((s) => ({ id: s.id, name: s.name, hours: shiftHoursText(s) })),
    people: people.map((p, i) => ({ ...team[i], monthlySalaryMinor: p.monthlySalaryMinor, payType: asPayType(p.payType), mustChangePassword: p.mustChangePassword,
      noPf: p.noPf, noEsi: p.noEsi, allowances: allowanceList(p.allowances), ...profileView(p), documents: docsOf.get(p.id) ?? 0,
      ...(p.active ? {} : { lastSavedMonth: lastSavedOf.get(p.id) ?? null }) })) });
});

owner.post('/staff', async (req, res) => {
  const body = staffBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const mobile = normaliseMobile(body.data.mobile);
  if (!mobile) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number.' });
  if (!(await checkShiftId(req.user!.businessId, body.data.shiftId))) return res.status(400).json({ error: 'Pick one of your shifts.' });
  const payType = body.data.payType ?? 'Monthly';
  const bad = payProblem(payType, body.data.monthlySalaryRupees);
  if (bad) return res.status(400).json({ error: bad });
  const profile = cleanProfile(body.data);
  if ('error' in profile) return res.status(400).json({ error: profile.error });
  if (await prisma.user.findUnique({ where: { mobile } })) return res.status(409).json({ error: 'Someone already signs in with this mobile number.' });
  const password = tempPassword();
  const u = await prisma.user.create({ data: { businessId: req.user!.businessId, name: body.data.name, mobile, designation: body.data.designation, ...profile.data,
    monthlySalaryMinor: body.data.monthlySalaryRupees != null ? body.data.monthlySalaryRupees * 100 : null, payType, joiningDate: body.data.joiningDate ?? todayIst(),
    shiftId: body.data.shiftId ?? null, noPf: body.data.noPf ?? false, noEsi: body.data.noEsi ?? false, allowances: toAllowances(body.data.allowances) ?? [],
    passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(u.businessId, req.user!.id, 'staff.add', `${u.name}${payType !== 'Monthly' && u.monthlySalaryMinor != null ? ` (paid ${payText(u.monthlySalaryMinor, payType)})` : ''}${body.data.allowances?.length ? ` (allowances: ${allowancesText(toAllowances(body.data.allowances)!)})` : ''}`);
  res.status(201).json({ id: u.id, mobile, tempPassword: password });
});

owner.patch('/staff/:id', async (req, res) => {
  const body = staffBody.partial().extend({ active: z.boolean().optional(), manager: z.boolean().optional(), leftOn: isoDate.optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const u = await prisma.user.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const mobile = body.data.mobile ? normaliseMobile(body.data.mobile) : undefined;
  if (body.data.mobile && !mobile) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number.' });
  if (!(await checkShiftId(u.businessId, body.data.shiftId))) return res.status(400).json({ error: 'Pick one of your shifts.' });
  const oldPayType = asPayType(u.payType);
  const payType = body.data.payType ?? oldPayType;
  const amountMinor = body.data.monthlySalaryRupees != null ? body.data.monthlySalaryRupees * 100 : u.monthlySalaryMinor;
  const bad = payProblem(payType, amountMinor == null ? null : amountMinor / 100);
  if (bad) return res.status(400).json({ error: bad });
  const profile = cleanProfile(body.data);
  if ('error' in profile) return res.status(400).json({ error: profile.error });
  const leaving = body.data.active === false && u.active;
  const back = body.data.active === true && !u.active;
  // The last day at work: given when marking as left (defaults to today), or to correct it for someone already gone.
  // It can't be after today, before they joined, or inside a month whose payslip already paid them in full.
  const lastDayGiven = body.data.leftOn !== undefined && !back;
  if (lastDayGiven && u.active && !leaving) return res.status(400).json({ error: `Mark ${u.name.split(' ')[0]} as left to set their last day.` });
  if (lastDayGiven) {
    const saved = await prisma.payslip.aggregate({ where: { userId: u.id, status: 'Released' }, _max: { month: true } });
    const problem = leftOnProblem(body.data.leftOn!, { today: todayIst(), joiningDate: body.data.joiningDate ?? u.joiningDate, lastSavedMonth: saved._max.month, firstName: u.name.split(' ')[0] });
    if (problem) return res.status(400).json({ error: problem });
  }
  const newLeftOn = leaving ? body.data.leftOn ?? todayIst() : back ? null : lastDayGiven ? body.data.leftOn : undefined;
  await prisma.user.update({ where: { id: u.id }, data: { ...profile.data, name: body.data.name, mobile: mobile ?? undefined, designation: body.data.designation, joiningDate: body.data.joiningDate, active: body.data.active,
    monthlySalaryMinor: body.data.monthlySalaryRupees != null ? body.data.monthlySalaryRupees * 100 : undefined, payType: body.data.payType, shiftId: body.data.shiftId,
    noPf: body.data.noPf, noEsi: body.data.noEsi, allowances: toAllowances(body.data.allowances), isManager: body.data.manager,
    // The day they left is kept (for the "still kept" reminder); bringing them back clears it.
    leftOn: newLeftOn,
    sessionVersion: body.data.active === false ? { increment: 1 } : undefined } });
  // A shift change is called out: it moves late and overtime for every day not yet on a saved payslip.
  const shiftChange = body.data.shiftId !== undefined && body.data.shiftId !== u.shiftId
    ? ` (shift → ${body.data.shiftId ? (await prisma.shift.findUnique({ where: { id: body.data.shiftId } }))?.name : MAIN_SHIFT_NAME})` : '';
  // So is being put in or left out of PF / ESI: it changes take-home pay.
  const statutory = [body.data.noPf !== undefined && body.data.noPf !== u.noPf ? ` (PF ${body.data.noPf ? 'off' : 'on'})` : '',
    body.data.noEsi !== undefined && body.data.noEsi !== u.noEsi ? ` (ESI ${body.data.noEsi ? 'off' : 'on'})` : ''].join('');
  // And a change to allowances, with the new list (saved payslips keep what they paid).
  const newAllowances = toAllowances(body.data.allowances);
  const allowanceChange = newAllowances && allowancesText(newAllowances) !== allowancesText(allowanceList(u.allowances)) ? ` (allowances: ${allowancesText(newAllowances)})` : '';
  // A change of pay type or amount, in words ("pay ₹18,000 a month → ₹700 a day"); unsaved months follow it.
  const payChange = (payType !== oldPayType || amountMinor !== u.monthlySalaryMinor) && amountMinor != null
    ? ` (pay ${u.monthlySalaryMinor != null ? `${payText(u.monthlySalaryMinor, oldPayType)} → ` : ''}${payText(amountMinor, payType)})` : '';
  // Making someone a manager (or taking it back) changes what they can do, so it is called out too.
  const managerChange = body.data.manager !== undefined && body.data.manager !== u.isManager ? ` (${body.data.manager ? 'made manager' : 'no longer manager'})` : '';
  // A new bank account is where salary goes, so it is called out (last 4 digits only); other details just as "details".
  const p = profile.data;
  const newAccount = p.bankAccount !== undefined ? p.bankAccount : u.bankAccount;
  const newIfsc = p.bankIfsc !== undefined ? p.bankIfsc : u.bankIfsc;
  const bankChange = newAccount !== u.bankAccount || newIfsc !== u.bankIfsc ? ` (bank → ${newAccount ? maskAccount(newAccount) : 'none'}${newIfsc ? ` ${newIfsc}` : ''})` : '';
  const detailsChange = (['emergencyName', 'emergencyMobile', 'address'] as const).some((k) => p[k] !== undefined && p[k] !== u[k]) ? ' (details)' : '';
  const lastDayText = newLeftOn && newLeftOn !== todayIst() ? `, last day ${dayWords(newLeftOn)}` : '';
  const leftChange = leaving ? ` (marked as left${lastDayText})`
    : back ? ' (brought back)'
    : newLeftOn && newLeftOn !== u.leftOn ? ` (last day ${u.leftOn ? `${dayWords(u.leftOn)} → ` : ''}${dayWords(newLeftOn)})` : '';
  await audit(u.businessId, req.user!.id, 'staff.edit', `${u.name}${leftChange}${payChange}${shiftChange}${statutory}${allowanceChange}${managerChange}${bankChange}${detailsChange}`);
  res.json({ ok: true });
});

// Once someone has left, the owner removes what Roll Call keeps about them that isn't needed any more:
// copies of their papers, the bank account, emergency contact and address. Attendance and payslips stay (they are records).
// Only for people marked as left, so a slip on the wrong person's sheet can't wipe someone still working.
owner.post('/staff/:id/clear-personal', async (req, res) => {
  const u = await prisma.user.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  if (u.active) return res.status(409).json({ error: `${u.name} still works here. Mark them as left first.` });
  const hadBank = Boolean(u.bankAccount || u.bankIfsc);
  const hadDetails = Boolean(u.emergencyName || u.emergencyMobile || u.address);
  const [removed] = await prisma.$transaction([
    prisma.staffDocument.deleteMany({ where: { userId: u.id, businessId: u.businessId } }),
    prisma.user.update({ where: { id: u.id }, data: { bankAccount: null, bankIfsc: null, emergencyName: null, emergencyMobile: null, address: null } }),
  ]);
  const what = [removed.count ? `${removed.count} paper${removed.count === 1 ? '' : 's'} removed` : '', hadBank ? 'bank details cleared' : '', hadDetails ? 'contact and address cleared' : ''].filter(Boolean);
  await audit(u.businessId, req.user!.id, 'staff.clear', `${u.name} (${what.length ? what.join(', ') : 'nothing was kept'})`);
  res.json({ removedPapers: removed.count, clearedBank: hadBank, clearedDetails: hadDetails });
});

// ---- Staff documents (owner only: a manager never sees anyone's ID or bank papers) ----
async function staffMember(req: { user?: { businessId: string } }, id: string) {
  return prisma.user.findFirst({ where: { id, businessId: req.user!.businessId, role: 'Staff' }, select: { id: true, businessId: true, name: true } });
}

owner.get('/staff/:id/documents', async (req, res) => {
  const u = await staffMember(req, req.params.id);
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  res.json({ kinds: DOC_KINDS.map((k) => ({ id: k, name: DOC_KIND_TEXT[k] })), max: MAX_DOCS_PER_PERSON, documents: await listDocuments(u.businessId, u.id, req.user!.id) });
});

owner.post('/staff/:id/documents', async (req, res) => {
  const u = await staffMember(req, req.params.id);
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const r = await addDocument(u, req.user!.id, req.body);
  res.status(r.status).json(r.body);
});

owner.get('/documents/:id/file', async (req, res) => {
  const d = await prisma.staffDocument.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, select: { file: true, fileType: true, kind: true } });
  if (!d) return res.status(404).json({ error: 'That paper isn’t there any more.' });
  sendDocument(res, d);
});

owner.delete('/documents/:id', async (req, res) => {
  const d = await prisma.staffDocument.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, select: { id: true, businessId: true, kind: true, label: true, user: { select: { name: true } } } });
  if (!d) return res.status(404).json({ error: 'That paper isn’t there any more.' });
  await removeDocument(d, d.user.name, req.user!.id);
  res.json({ ok: true });
});

owner.post('/staff/:id/reset-password', async (req, res) => {
  const u = await prisma.user.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const password = tempPassword();
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, sessionVersion: { increment: 1 } } });
  await audit(u.businessId, req.user!.id, 'staff.reset-password', u.name);
  res.json({ tempPassword: password });
});

owner.get('/month', async (req, res) => {
  const month = isoMonth.safeParse(req.query.month).data ?? todayIst().slice(0, 7);
  const b = await business(req.user!.businessId);
  // Everyone here, plus anyone who left during or after this month: their days up to the last one can still be seen
  // and fixed before their last payslip is saved (the days after it read as Off).
  const users = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff', OR: [{ active: true }, { leftOn: { gte: `${month}-01` } }] }, orderBy: { name: 'asc' } });
  const days = await monthDays(b, users, month);
  res.json({ month, people: users.map((u) => ({ id: u.id, name: u.name, leftOn: u.active ? null : u.leftOn, days: days.get(u.id) })), noOut: await noOutRows(b, days) });
});

owner.get('/salaries', async (req, res) => {
  const month = isoMonth.safeParse(req.query.month).data ?? todayIst().slice(0, 7);
  const b = await business(req.user!.businessId);
  // Everyone paid that month, including saved payslips of people switched off since (shown read-only),
  // so this total always equals the salary register and Reports.
  const rows = await registerRows(b, month);
  res.json({ month, finished: month < todayIst().slice(0, 7), businessName: b.name, rows, totalMinor: rows.reduce((s, r) => s + r.netMinor, 0) });
});

// The salary register for one month as Excel: every earning and deduction per person, totals, employer cost.
owner.get('/salary-register.xlsx', async (req, res) => {
  const month = isoMonth.safeParse(req.query.month);
  if (!month.success) return res.status(400).json({ error: 'Pick the month for the salary register.' });
  const b = await business(req.user!.businessId);
  await sendRegister(res, b, month.data, await registerRows(b, month.data), month.data < todayIst().slice(0, 7));
});

// Reports: attendance, late, overtime and salary cost for the last few months (6 unless ?months= says 1 to 12).
const reportCount = (q: unknown) => z.coerce.number().int().min(1).max(12).safeParse(q ?? 6);
owner.get('/reports', async (req, res) => {
  const count = reportCount(req.query.months);
  if (!count.success) return res.status(400).json({ error: 'Reports cover 1 to 12 months.' });
  const b = await business(req.user!.businessId);
  res.json({ today: todayIst(), months: await reportMonths(b, count.data) });
});
owner.get('/reports.xlsx', async (req, res) => {
  const count = reportCount(req.query.months);
  if (!count.success) return res.status(400).json({ error: 'Reports cover 1 to 12 months.' });
  const b = await business(req.user!.businessId);
  await sendReport(res, b, await reportMonths(b, count.data));
});

owner.post('/salaries/release', async (req, res) => {
  const body = z.object({ month: isoMonth, userIds: z.array(z.string()).min(1) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick whose payslips to save.' });
  const thisMonth = todayIst().slice(0, 7);
  if (body.data.month > thisMonth) return res.status(409).json({ error: 'Payslips can be saved once the month is over.' });
  let userIds = body.data.userIds;
  // This month: only someone already marked as left can be paid off now (their last salary, up to the day they left).
  if (body.data.month === thisMonth) {
    const left = await prisma.user.findMany({ where: { id: { in: userIds }, businessId: req.user!.businessId, active: false, leftOn: { gte: `${thisMonth}-01`, lte: todayIst() } }, select: { id: true } });
    if (!left.length) return res.status(409).json({ error: 'Payslips can be saved once the month is over. Someone who has left can be paid off now.' });
    userIds = left.map((u) => u.id);
  }
  const b = await business(req.user!.businessId);
  try {
    res.json({ ok: true, released: await releasePayslips(b, body.data.month, userIds, req.user!.id) });
  } catch (e) {
    if (e instanceof ClaimsChanged) return res.status(409).json({ error: e.message, released: e.released });
    throw e;
  }
});

// ---- Expense claims ----
owner.get('/claims', async (req, res) => {
  const list = await prisma.expenseClaim.findMany({ where: { businessId: req.user!.businessId }, select: { ...claimListSelect, user: { select: { name: true } } },
    orderBy: [{ createdAt: 'desc' }], take: 300 });
  const views = list.map(claimView);
  const approved = views.filter((c) => c.status === 'Approved');
  res.json({
    requests: views.filter((c) => c.status === 'Requested').reverse(),
    approved,
    done: views.filter((c) => c.status === 'Paid' || c.status === 'Rejected'),
    toPayMinor: approved.reduce((s, c) => s + c.amountMinor, 0),
    waitingMinor: views.filter((c) => c.status === 'Requested').reduce((s, c) => s + c.amountMinor, 0),
  });
});

owner.get('/claims/:id/photo', async (req, res) => {
  const c = await prisma.expenseClaim.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, select: { photo: true, photoType: true } });
  if (!c?.photo || !c.photoType) return res.status(404).json({ error: 'No bill photo for this claim.' });
  sendPhoto(res, c.photo, c.photoType);
});

/**
 * Approve (paid back with the next open salary, or marked as already paid in cash) or turn down a claim.
 * Approving a claim already approved is allowed only to switch it to "paid in cash".
 */
owner.post('/claims/:id/decide', async (req, res) => {
  const body = z.object({ approve: z.boolean(), paidInCash: z.boolean().optional(), note: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Choose to approve or turn down the claim.' });
  const c = await prisma.expenseClaim.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, select: { ...claimListSelect, user: true } });
  if (!c) return res.status(404).json({ error: 'That claim isn’t there any more.' });
  const self = selfProblem(req, c.userId);
  if (self) return res.status(403).json({ error: self });
  const cashNow = body.data.approve && body.data.paidInCash === true;
  if (!(c.status === 'Requested' || (c.status === 'Approved' && cashNow))) return res.status(409).json({ error: 'This claim has already been answered.' });
  const who = c.user.name;
  const what = `${who} ${c.category} ${rupees(c.amountMinor)} (${c.spentOn})`;
  const answer = (data: Prisma.ExpenseClaimUpdateManyMutationInput) =>
    prisma.expenseClaim.updateMany({ where: { id: c.id, status: c.status }, data: { ...data, decidedByUserId: req.user!.id, ...(body.data.note ? { decisionNote: body.data.note } : {}) } });
  let n: { count: number };
  if (!body.data.approve) {
    n = await answer({ status: 'Rejected' });
    if (n.count) await audit(c.businessId, req.user!.id, 'claim.reject', what);
  } else if (cashNow) {
    n = await answer({ status: 'Paid', paidInCash: true, payMonth: null });
    if (n.count) await audit(c.businessId, req.user!.id, 'claim.paid-cash', what);
  } else {
    if (c.user.monthlySalaryMinor == null || !c.user.active) return res.status(409).json({ error: `${who} has no monthly salary in Roll Call to add this to. Pay it in cash and mark it so.` });
    const payMonth = await payMonthFor(c.userId, c.user.joiningDate);
    n = await answer({ status: 'Approved', payMonth });
    if (n.count) await audit(c.businessId, req.user!.id, 'claim.approve', `${what}, with ${payMonth} salary`);
  }
  if (!n.count) return res.status(409).json({ error: 'This claim has already been answered.' });
  res.json({ ok: true });
});

// ---- Advances and loans ----
const rupeesAmount = z.number().int().min(1).max(10_000_000);

owner.get('/advances', async (req, res) => {
  const list = await prisma.advance.findMany({ where: { businessId: req.user!.businessId }, include: { repayments: true, user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  const views = list.map(advanceView);
  res.json({
    month: todayIst().slice(0, 7),
    requests: views.filter((a) => a.status === 'Requested'),
    active: views.filter((a) => a.status === 'Active'),
    closed: views.filter((a) => a.status === 'Repaid' || a.status === 'Rejected'),
    outstandingMinor: views.filter((a) => a.status === 'Active').reduce((s, a) => s + a.balanceMinor, 0),
  });
});

/** Repayment can't start in a month whose payslip is already saved, or the money would never come back. */
async function firstOpenMonth(userId: string, startMonth: string) {
  const saved = await prisma.payslip.findFirst({ where: { userId, status: 'Released', month: { gte: startMonth } }, orderBy: { month: 'desc' } });
  return saved ? nextMonth(saved.month) : startMonth;
}

owner.post('/advances', async (req, res) => {
  const body = z.object({ userId: z.string(), amountRupees: rupeesAmount, monthlyRupees: rupeesAmount, startMonth: isoMonth, reason: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Enter the amount, how much to take back each month, and the month to start.' });
  if (body.data.monthlyRupees > body.data.amountRupees) return res.status(400).json({ error: 'The monthly repayment can’t be more than the advance.' });
  const u = await prisma.user.findFirst({ where: { id: body.data.userId, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const open = await firstOpenMonth(u.id, body.data.startMonth);
  if (open !== body.data.startMonth) return res.status(409).json({ error: `${u.name}’s payslip for ${body.data.startMonth} is already saved. Start repayment in ${open} or later.` });
  const a = await prisma.advance.create({ data: { businessId: u.businessId, userId: u.id, amountMinor: body.data.amountRupees * 100, monthlyRepayMinor: body.data.monthlyRupees * 100,
    startMonth: body.data.startMonth, reason: body.data.reason || null, status: 'Active', requestedBy: 'Owner', givenOn: todayIst(), decidedByUserId: req.user!.id } });
  await audit(u.businessId, req.user!.id, 'advance.give', `${u.name} ${rupees(a.amountMinor)}, ${rupees(a.monthlyRepayMinor)} a month from ${a.startMonth}`);
  res.status(201).json({ id: a.id });
});

owner.post('/advances/:id/decide', async (req, res) => {
  const body = z.object({ approve: z.boolean(), monthlyRupees: rupeesAmount.optional(), startMonth: isoMonth.optional(), note: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Choose to give or turn down the advance.' });
  const a = await prisma.advance.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, include: { user: true } });
  if (!a) return res.status(404).json({ error: 'That request isn’t there any more.' });
  if (a.status !== 'Requested') return res.status(409).json({ error: 'This request has already been answered.' });
  if (!body.data.approve) {
    await prisma.advance.update({ where: { id: a.id }, data: { status: 'Rejected', decidedByUserId: req.user!.id, decisionNote: body.data.note || null } });
    await audit(a.businessId, req.user!.id, 'advance.reject', `${a.user.name} ${rupees(a.amountMinor)}`);
    return res.json({ ok: true });
  }
  const monthlyMinor = body.data.monthlyRupees != null ? body.data.monthlyRupees * 100 : a.monthlyRepayMinor;
  if (monthlyMinor > a.amountMinor) return res.status(400).json({ error: 'The monthly repayment can’t be more than the advance.' });
  const startMonth = await firstOpenMonth(a.userId, body.data.startMonth ?? a.startMonth);
  await prisma.advance.update({ where: { id: a.id }, data: { status: 'Active', monthlyRepayMinor: monthlyMinor, startMonth, givenOn: todayIst(), decidedByUserId: req.user!.id, decisionNote: body.data.note || null } });
  await audit(a.businessId, req.user!.id, 'advance.approve', `${a.user.name} ${rupees(a.amountMinor)}, ${rupees(monthlyMinor)} a month from ${startMonth}`);
  res.json({ ok: true });
});

// ---- Leaves ----
owner.get('/leave-types', async (req, res) => {
  const types = await ensureLeaveTypes(await business(req.user!.businessId));
  res.json({ types: types.map((t) => ({ id: t.id, name: t.name, paid: t.paid, paidDaysPerYear: t.paidDaysPerYear, isDefault: t.isDefault, active: t.active })) });
});

const typeBody = z.object({ name: z.string().trim().min(2).max(30), paid: z.boolean(), paidDaysPerYear: z.number().int().min(0).max(365), active: z.boolean() });

owner.post('/leave-types', async (req, res) => {
  const body = typeBody.omit({ active: true }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Give the leave type a name and how many paid days a year.' });
  const b = await business(req.user!.businessId);
  await ensureLeaveTypes(b);
  if (await prisma.leaveType.findFirst({ where: { businessId: b.id, name: { equals: body.data.name, mode: 'insensitive' } } })) return res.status(409).json({ error: 'There is already a leave type with that name.' });
  const t = await prisma.leaveType.create({ data: { businessId: b.id, name: body.data.name, paid: body.data.paid, paidDaysPerYear: body.data.paid ? body.data.paidDaysPerYear : 0 } });
  await audit(b.id, req.user!.id, 'leave-type.add', `${t.name}: ${t.paid ? `${t.paidDaysPerYear} paid days a year` : 'unpaid'}`);
  res.status(201).json({ id: t.id });
});

owner.patch('/leave-types/:id', async (req, res) => {
  const body = typeBody.partial().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const t = await prisma.leaveType.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!t) return res.status(404).json({ error: 'That leave type isn’t there any more.' });
  if (t.isDefault && (body.data.active === false || body.data.paid === false)) return res.status(409).json({ error: `${t.name} is the leave your own Leave marks count against, so it stays on and paid.` });
  if (body.data.name && body.data.name.toLowerCase() !== t.name.toLowerCase() && await prisma.leaveType.findFirst({ where: { businessId: t.businessId, name: { equals: body.data.name, mode: 'insensitive' } } })) return res.status(409).json({ error: 'There is already a leave type with that name.' });
  const paid = body.data.paid ?? t.paid;
  await prisma.leaveType.update({ where: { id: t.id }, data: { ...body.data, paidDaysPerYear: paid ? body.data.paidDaysPerYear : 0 } });
  if (t.isDefault && body.data.paidDaysPerYear != null) await prisma.business.update({ where: { id: t.businessId }, data: { paidLeavePerYear: body.data.paidDaysPerYear } });
  await audit(t.businessId, req.user!.id, 'leave-type.edit', `${t.name}: ${Object.keys(body.data).join(', ')}`);
  res.json({ ok: true });
});

owner.get('/leaves', async (req, res) => {
  const b = await business(req.user!.businessId);
  await ensureLeaveTypes(b);
  const today = todayIst();
  const list = await prisma.leaveRequest.findMany({ where: { businessId: b.id }, include: { leaveType: true, user: { select: { name: true } } }, orderBy: [{ fromDate: 'desc' }, { createdAt: 'desc' }], take: 300 });
  const views = list.map(leaveView);
  res.json({
    today,
    // So the record sheet can count working days the way the server will (holidays aren't leave days).
    holidays: [...(await holidayMap(b.id, `${today.slice(0, 4)}-01-01`, `${Number(today.slice(0, 4)) + 1}-12-31`)).keys()],
    requests: views.filter((l) => l.status === 'Requested').sort((x, y) => x.fromDate.localeCompare(y.fromDate)),
    onLeaveToday: views.filter((l) => l.status === 'Approved' && l.fromDate <= today && l.toDate >= today),
    upcoming: views.filter((l) => l.status === 'Approved' && l.fromDate > today).sort((x, y) => x.fromDate.localeCompare(y.fromDate)),
    past: views.filter((l) => (l.status === 'Approved' && l.toDate < today) || l.status === 'Rejected' || l.status === 'Cancelled'),
  });
});

owner.get('/leaves/balances/:userId', async (req, res) => {
  const u = await prisma.user.findFirst({ where: { id: req.params.userId, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const year = (isoDate.safeParse(req.query.date).data ?? todayIst()).slice(0, 4);
  res.json({ year, balances: await balances(await business(u.businessId), u.id, year) });
});

const leaveSend = (res: import('express').Response, e: unknown) => {
  if (e instanceof LeaveError) return res.status(e.status).json({ error: e.message });
  throw e;
};

/** The owner records leave directly (a phone call, a note on paper): it is approved at once. */
owner.post('/leaves', async (req, res) => {
  const body = z.object({ userId: z.string(), leaveTypeId: z.string(), fromDate: isoDate, toDate: isoDate, halfDay: z.boolean().optional(), reason: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick the person, the leave type and the days.' });
  const b = await business(req.user!.businessId);
  const u = await prisma.user.findFirst({ where: { id: body.data.userId, businessId: b.id, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const self = selfProblem(req, u.id);
  if (self) return res.status(403).json({ error: self });
  const { fromDate, toDate } = body.data;
  const halfDay = body.data.halfDay ?? false;
  try {
    const { type, dates, amount } = await checkLeave(b, u, body.data.leaveTypeId, fromDate, toDate, undefined, halfDay);
    const problem = leaveRangeProblem(fromDate, toDate, dates.length, halfDay);
    if (problem) return res.status(400).json({ error: problem });
    const unpaid = await overBalance(b, u.id, type.id, fromDate, amount);
    const r = await prisma.$transaction(async (tx) => {
      const r = await tx.leaveRequest.create({ data: { businessId: b.id, userId: u.id, leaveTypeId: type.id, fromDate, toDate, days: dates.length, halfDay, reason: body.data.reason || null,
        status: 'Approved', requestedBy: 'Owner', decidedByUserId: req.user!.id } });
      await writeLeaveMarks(tx, r, type.name, dates, req.user!.id);
      return r;
    });
    await audit(b.id, req.user!.id, 'leave.record', `${u.name} ${type.name} ${fromDate}${toDate !== fromDate ? ` to ${toDate}` : ''} (${halfDay ? 'half day' : `${dates.length} days`})`);
    res.status(201).json({ id: r.id, days: amount, unpaidDays: type.paid ? unpaid : amount });
  } catch (e) { leaveSend(res, e); }
});

owner.post('/leaves/:id/decide', async (req, res) => {
  const body = z.object({ approve: z.boolean(), note: z.string().trim().max(120).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Choose to approve or turn down the leave.' });
  const b = await business(req.user!.businessId);
  const r = await prisma.leaveRequest.findFirst({ where: { id: req.params.id, businessId: b.id }, include: { user: true, leaveType: true } });
  if (!r) return res.status(404).json({ error: 'That request isn’t there any more.' });
  const self = selfProblem(req, r.userId);
  if (self) return res.status(403).json({ error: self });
  if (r.status !== 'Requested') return res.status(409).json({ error: 'This request has already been answered.' });
  if (!body.data.approve) {
    await prisma.leaveRequest.update({ where: { id: r.id }, data: { status: 'Rejected', decidedByUserId: req.user!.id, decisionNote: body.data.note || null } });
    await audit(b.id, req.user!.id, 'leave.reject', `${r.user.name} ${r.leaveType.name} ${r.fromDate} to ${r.toDate}`);
    return res.json({ ok: true });
  }
  try {
    const { dates, amount } = await checkLeave(b, r.user, r.leaveTypeId, r.fromDate, r.toDate, r.id, r.halfDay);
    const unpaid = await overBalance(b, r.userId, r.leaveTypeId, r.fromDate, amount);
    await prisma.$transaction(async (tx) => {
      // Only a request still waiting is approved, so two taps can't write it twice.
      const done = await tx.leaveRequest.updateMany({ where: { id: r.id, status: 'Requested' }, data: { status: 'Approved', days: dates.length, decidedByUserId: req.user!.id, decisionNote: body.data.note || null } });
      if (done.count !== 1) throw new LeaveError(409, 'This request has already been answered.');
      await writeLeaveMarks(tx, r, r.leaveType.name, dates, req.user!.id);
    });
    await audit(b.id, req.user!.id, 'leave.approve', `${r.user.name} ${r.leaveType.name} ${r.fromDate} to ${r.toDate} (${r.halfDay ? 'half day' : `${dates.length} days`})`);
    res.json({ ok: true, days: amount, unpaidDays: r.leaveType.paid ? unpaid : amount });
  } catch (e) { leaveSend(res, e); }
});

/** Cancelling approved leave takes its marks off again, as long as no payslip for those months is saved. */
owner.post('/leaves/:id/cancel', async (req, res) => {
  const r = await prisma.leaveRequest.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, include: { user: true, leaveType: true } });
  if (!r) return res.status(404).json({ error: 'That leave isn’t there any more.' });
  const self = selfProblem(req, r.userId);
  if (self) return res.status(403).json({ error: self });
  try { await cancelLeave(r, req.user!.id); } catch (e) { return leaveSend(res, e); }
  await audit(r.businessId, req.user!.id, 'leave.cancel', `${r.user.name} ${r.leaveType.name} ${r.fromDate} to ${r.toDate}`);
  res.json({ ok: true });
});

owner.get('/payslips/:id.pdf', async (req, res) => {
  const slip = await prisma.payslip.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, include: { user: true, business: true } });
  if (!slip) return res.status(404).json({ error: 'Payslip not found.' });
  sendPayslip(res, slip, slip.user, slip.business);
});

// ---- Roll Call billing (the plan, invoices, mark as paid; no money is collected here) ----
owner.get('/billing', async (req, res) => {
  const b = await business(req.user!.businessId);
  const today = todayIst();
  await syncInvoices(b, today);
  const list = await prisma.invoice.findMany({ where: { businessId: b.id }, orderBy: { month: 'desc' } });
  const invoices = list.map((i) => invoiceView(i, today));
  const thisMonth = today.slice(0, 7);
  const signupMonth = todayIst(b.createdAt).slice(0, 7);
  const freeUntil = nextMonth(signupMonth, PLAN.freeMonths - 1);
  const staffSoFar = await staffTracked(b.id, thisMonth);
  res.json({
    plan: { name: PLAN.name, perStaffMinor: PLAN.perStaffMinor, minimumMinor: PLAN.minimumMinor, placeholderPrice: PLAN.placeholderPrice, dueDays: PLAN.dueDays, gst: !!SELLER.gstin },
    details: { name: b.billingName || b.name, gstin: b.billingGstin, address: b.billingAddress },
    thisMonth: { month: thisMonth, free: thisMonth <= freeUntil, staffSoFar, estimateMinor: invoiceAmounts(staffSoFar).totalMinor, billOn: invoiceDates(thisMonth).issuedOn },
    freeUntil,
    invoices,
    dueMinor: invoices.filter((i) => i.status !== 'Paid').reduce((s, i) => s + i.totalMinor, 0),
    payMethods: PAY_METHODS,
  });
});

owner.patch('/billing/details', async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(100), gstin: z.string().trim().max(20).optional(), address: z.string().trim().max(200).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Enter the name to put on your invoices.' });
  const gstin = body.data.gstin ? body.data.gstin.toUpperCase().replace(/\s+/g, '') : null;
  if (gstin && !isValidGstin(gstin)) return res.status(400).json({ error: 'That GSTIN doesn’t look right. It has 15 characters, like 29ABCDE1234F1ZW. Leave it empty if you don’t have one.' });
  await prisma.$transaction(async (tx) => {
    const b = await tx.business.update({ where: { id: req.user!.businessId }, data: { billingName: body.data.name, billingGstin: gstin, billingAddress: body.data.address || null } });
    await refreshUnpaidBuyer(tx, b);
  });
  await audit(req.user!.businessId, req.user!.id, 'billing.details', `${body.data.name}${gstin ? `, GSTIN ${gstin}` : ''}`);
  res.json({ ok: true });
});

owner.post('/billing/invoices/:id/paid', async (req, res) => {
  const today = todayIst();
  const body = z.object({ paidOn: isoDate, method: z.enum(PAY_METHODS), reference: z.string().trim().max(60).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick how and when you paid.' });
  const inv = await prisma.invoice.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!inv) return res.status(404).json({ error: 'That invoice isn’t there.' });
  if (body.data.paidOn > today) return res.status(400).json({ error: 'The payment date can’t be in the future.' });
  if (body.data.paidOn < `${inv.month}-01`) return res.status(400).json({ error: 'The payment date is before the month this invoice is for.' });
  const n = await prisma.invoice.updateMany({ where: { id: inv.id, status: 'Due' }, data: { status: 'Paid', paidOn: body.data.paidOn, paidMethod: body.data.method, paidReference: body.data.reference || null, markedByUserId: req.user!.id } });
  if (!n.count) return res.status(409).json({ error: 'This invoice is already marked as paid.' });
  await audit(inv.businessId, req.user!.id, 'billing.paid', `${inv.number} ${rupees(inv.totalMinor)} on ${body.data.paidOn} by ${body.data.method}`);
  res.json({ ok: true });
});

/** Undo a "paid" tapped by mistake. */
owner.post('/billing/invoices/:id/unpaid', async (req, res) => {
  const inv = await prisma.invoice.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!inv) return res.status(404).json({ error: 'That invoice isn’t there.' });
  const n = await prisma.invoice.updateMany({ where: { id: inv.id, status: 'Paid' }, data: { status: 'Due', paidOn: null, paidMethod: null, paidReference: null, markedByUserId: null } });
  if (!n.count) return res.status(409).json({ error: 'This invoice isn’t marked as paid.' });
  await audit(inv.businessId, req.user!.id, 'billing.unpaid', inv.number);
  res.json({ ok: true });
});

owner.get('/billing/invoices/:id.pdf', async (req, res) => {
  const inv = await prisma.invoice.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId } });
  if (!inv) return res.status(404).json({ error: 'That invoice isn’t there.' });
  sendInvoice(res, inv);
});

owner.patch('/business', async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(80).optional(), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
    radiusMeters: z.number().int().min(30).max(1000).optional(), shiftStart: z.string().regex(/^\d{2}:\d{2}$/).optional(), graceMinutes: z.number().int().min(0).max(120).optional(),
    weeklyOff: z.number().int().min(0).max(6).optional(), paidLeavePerYear: z.number().int().min(0).max(60).optional(),
    shiftMinutes: z.number().int().min(4 * 60, 'A shift is at least 4 hours.').max(16 * 60, 'A shift is at most 16 hours.').refine((m) => m % 15 === 0, 'Shift length goes in steps of 15 minutes.').optional(),
    overtimeRate: z.number().refine((r) => (OVERTIME_RATES as readonly number[]).includes(r), 'Pick how overtime is paid: not paid, 1×, 1.5× or 2×.').optional(),
    pfEnabled: z.boolean().optional(), esiEnabled: z.boolean().optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  await prisma.business.update({ where: { id: req.user!.businessId }, data: body.data });
  // The old single allowance is now the default leave type's allowance.
  if (body.data.paidLeavePerYear != null) await prisma.leaveType.updateMany({ where: { businessId: req.user!.businessId, isDefault: true }, data: { paidDaysPerYear: body.data.paidLeavePerYear } });
  // PF / ESI say which way they went: it changes take-home pay for everyone.
  const said = (k: string) => (k === 'pfEnabled' ? `PF ${body.data.pfEnabled ? 'on' : 'off'}` : k === 'esiEnabled' ? `ESI ${body.data.esiEnabled ? 'on' : 'off'}` : k);
  await audit(req.user!.businessId, req.user!.id, 'settings', Object.keys(body.data).map(said).join(', '));
  res.json({ ok: true });
});

owner.get('/export.xlsx', async (req, res) => {
  await exportWorkbook(res, await business(req.user!.businessId));
});
