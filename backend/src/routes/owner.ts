// What the owner does: today's board, marks, staff, month grid, salaries, settings, export.
import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, need, tempPassword } from '../lib/auth.js';
import { audit, prisma } from '../lib/db.js';
import { exportWorkbook } from '../lib/export.js';
import { sendPayslip } from '../lib/payslip.js';
import { advanceView } from '../lib/advances.js';
import { addMinutes, MARKS, nextMonth, normaliseMobile, rupees, timeNowIst, todayIst } from '../lib/rules.js';
import { business, dayBoard, monthDays, salaries } from '../lib/service.js';

export const owner = Router();
owner.use(need('Owner'));

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoMonth = z.string().regex(/^\d{4}-\d{2}$/);

owner.get('/today', async (req, res) => {
  const date = isoDate.safeParse(req.query.date).data ?? todayIst();
  const b = await business(req.user!.businessId);
  res.json({ date, today: todayIst(), now: timeNowIst(), shiftStart: b.shiftStart, lateAfter: addMinutes(b.shiftStart, b.graceMinutes), people: await dayBoard(b, date) });
});

owner.post('/marks', async (req, res) => {
  const body = z.object({ userId: z.string(), date: isoDate, status: z.enum([...MARKS, 'Clear']), note: z.string().trim().max(200).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick a mark.' });
  const u = await prisma.user.findFirst({ where: { id: body.data.userId, businessId: req.user!.businessId } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const month = body.data.date.slice(0, 7);
  if (await prisma.payslip.findFirst({ where: { userId: u.id, month, status: 'Released' } })) return res.status(409).json({ error: `${u.name}’s payslip for this month is already saved, so this day can’t change.` });
  if (body.data.status === 'Clear') await prisma.dayMark.deleteMany({ where: { userId: u.id, date: body.data.date } });
  else await prisma.dayMark.upsert({ where: { userId_date: { userId: u.id, date: body.data.date } },
    create: { businessId: u.businessId, userId: u.id, date: body.data.date, status: body.data.status, note: body.data.note, byUserId: req.user!.id },
    update: { status: body.data.status, note: body.data.note, byUserId: req.user!.id } });
  await audit(u.businessId, req.user!.id, 'mark', `${u.name} ${body.data.date}: ${body.data.status}`);
  res.json({ ok: true });
});

const staffBody = z.object({ name: z.string().trim().min(2).max(60), mobile: z.string(), designation: z.string().trim().max(40).optional(),
  monthlySalaryRupees: z.number().int().min(0).max(10_000_000).optional(), joiningDate: isoDate.optional() });

owner.get('/staff', async (req, res) => {
  const people = await prisma.user.findMany({ where: { businessId: req.user!.businessId, role: 'Staff' }, orderBy: [{ active: 'desc' }, { name: 'asc' }] });
  res.json({ people: people.map((p) => ({ id: p.id, name: p.name, mobile: p.mobile, designation: p.designation, monthlySalaryMinor: p.monthlySalaryMinor, joiningDate: p.joiningDate, active: p.active, mustChangePassword: p.mustChangePassword })) });
});

owner.post('/staff', async (req, res) => {
  const body = staffBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const mobile = normaliseMobile(body.data.mobile);
  if (!mobile) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number.' });
  if (await prisma.user.findUnique({ where: { mobile } })) return res.status(409).json({ error: 'Someone already signs in with this mobile number.' });
  const password = tempPassword();
  const u = await prisma.user.create({ data: { businessId: req.user!.businessId, name: body.data.name, mobile, designation: body.data.designation,
    monthlySalaryMinor: body.data.monthlySalaryRupees != null ? body.data.monthlySalaryRupees * 100 : null, joiningDate: body.data.joiningDate ?? todayIst(),
    passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(u.businessId, req.user!.id, 'staff.add', u.name);
  res.status(201).json({ id: u.id, mobile, tempPassword: password });
});

owner.patch('/staff/:id', async (req, res) => {
  const body = staffBody.partial().extend({ active: z.boolean().optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const u = await prisma.user.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId, role: 'Staff' } });
  if (!u) return res.status(404).json({ error: 'That person isn’t on your staff list.' });
  const mobile = body.data.mobile ? normaliseMobile(body.data.mobile) : undefined;
  if (body.data.mobile && !mobile) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number.' });
  await prisma.user.update({ where: { id: u.id }, data: { name: body.data.name, mobile: mobile ?? undefined, designation: body.data.designation, joiningDate: body.data.joiningDate, active: body.data.active,
    monthlySalaryMinor: body.data.monthlySalaryRupees != null ? body.data.monthlySalaryRupees * 100 : undefined,
    sessionVersion: body.data.active === false ? { increment: 1 } : undefined } });
  await audit(u.businessId, req.user!.id, 'staff.edit', u.name);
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
  const users = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff', active: true }, orderBy: { name: 'asc' } });
  const days = await monthDays(b, users, month);
  res.json({ month, people: users.map((u) => ({ id: u.id, name: u.name, days: days.get(u.id) })) });
});

owner.get('/salaries', async (req, res) => {
  const month = isoMonth.safeParse(req.query.month).data ?? todayIst().slice(0, 7);
  const b = await business(req.user!.businessId);
  const rows = await salaries(b, month);
  res.json({ month, finished: month < todayIst().slice(0, 7), businessName: b.name, rows, totalMinor: rows.reduce((s, r) => s + r.netMinor, 0) });
});

owner.post('/salaries/release', async (req, res) => {
  const body = z.object({ month: isoMonth, userIds: z.array(z.string()).min(1) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Pick whose payslips to save.' });
  if (body.data.month >= todayIst().slice(0, 7)) return res.status(409).json({ error: 'Payslips can be saved once the month is over.' });
  const b = await business(req.user!.businessId);
  const rows = (await salaries(b, body.data.month)).filter((r) => body.data.userIds.includes(r.userId) && !r.released);
  const month = body.data.month;
  for (const r of rows) {
    const data = { grossMinor: r.grossMinor, workingDays: r.workingDays, paidDays: r.paidDays, unpaidDays: r.unpaidDays, unpaidDeductionMinor: r.unpaidDeductionMinor,
      professionalTaxMinor: r.professionalTaxMinor, advanceDeductionMinor: r.advanceDeductionMinor, netMinor: r.netMinor, status: 'Released', releasedAt: new Date() };
    // The payslip and the advance repayments it takes are saved together, or not at all.
    await prisma.$transaction(async (tx) => {
      const slip = await tx.payslip.upsert({ where: { userId_month: { userId: r.userId, month } }, create: { ...data, businessId: b.id, userId: r.userId, month }, update: data });
      for (const line of r.advanceLines) {
        await tx.advanceRepayment.create({ data: { advanceId: line.advanceId, payslipId: slip.id, month, amountMinor: line.amountMinor } });
        const a = await tx.advance.findUniqueOrThrow({ where: { id: line.advanceId }, include: { repayments: true } });
        if (a.repayments.reduce((s, x) => s + x.amountMinor, 0) >= a.amountMinor) await tx.advance.update({ where: { id: a.id }, data: { status: 'Repaid' } });
      }
    });
    await audit(b.id, req.user!.id, 'payslip.release', `${r.name} ${month} ${rupees(r.netMinor)}${r.advanceDeductionMinor ? ` (advance ${rupees(r.advanceDeductionMinor)})` : ''}`);
  }
  res.json({ ok: true, released: rows.length });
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

owner.get('/payslips/:id.pdf', async (req, res) => {
  const slip = await prisma.payslip.findFirst({ where: { id: req.params.id, businessId: req.user!.businessId }, include: { user: true, business: true } });
  if (!slip) return res.status(404).json({ error: 'Payslip not found.' });
  sendPayslip(res, slip, slip.user, slip.business);
});

owner.patch('/business', async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(80).optional(), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
    radiusMeters: z.number().int().min(30).max(1000).optional(), shiftStart: z.string().regex(/^\d{2}:\d{2}$/).optional(), graceMinutes: z.number().int().min(0).max(120).optional(),
    weeklyOff: z.number().int().min(0).max(6).optional(), paidLeavePerYear: z.number().int().min(0).max(60).optional() }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  await prisma.business.update({ where: { id: req.user!.businessId }, data: body.data });
  await audit(req.user!.businessId, req.user!.id, 'settings', Object.keys(body.data).join(', '));
  res.json({ ok: true });
});

owner.get('/export.xlsx', async (req, res) => {
  await exportWorkbook(res, await business(req.user!.businessId));
});
