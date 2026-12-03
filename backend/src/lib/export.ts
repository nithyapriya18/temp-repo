// "Your data is yours": everything the business has in Roll Call, as one Excel file, any time.
import type { Business } from '@prisma/client';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { prisma } from './db.js';
import { DOC_KIND_TEXT, type DocKind } from './documents.js';
import { clockAfter, isOvernight, allowanceList, asPayType, leaveAmount, MAIN_SHIFT_NAME, type PayType } from './rules.js';

const PAY_WORDS: Record<PayType, string> = { Monthly: 'Month', Daily: 'Day', Hourly: 'Hour' };

export async function exportWorkbook(res: Response, b: Business) {
  const [users, punches, marks, slips, advances, leaves, claims, invoices, holidays, shifts, docs] = await Promise.all([
    prisma.user.findMany({ where: { businessId: b.id }, orderBy: { name: 'asc' } }),
    prisma.punch.findMany({ where: { businessId: b.id }, orderBy: [{ date: 'asc' }, { time: 'asc' }] }),
    prisma.dayMark.findMany({ where: { businessId: b.id }, orderBy: { date: 'asc' } }),
    prisma.payslip.findMany({ where: { businessId: b.id }, orderBy: { month: 'asc' } }),
    prisma.advance.findMany({ where: { businessId: b.id }, include: { repayments: true }, orderBy: { createdAt: 'asc' } }),
    prisma.leaveRequest.findMany({ where: { businessId: b.id }, include: { leaveType: true }, orderBy: { fromDate: 'asc' } }),
    prisma.expenseClaim.findMany({ where: { businessId: b.id, status: { not: 'Withdrawn' } }, select: { userId: true, spentOn: true, category: true, amountMinor: true, note: true, photoType: true,
      status: true, payMonth: true, paidInCash: true, decisionNote: true }, orderBy: { spentOn: 'asc' } }),
    prisma.invoice.findMany({ where: { businessId: b.id }, orderBy: { month: 'asc' } }),
    prisma.holiday.findMany({ where: { businessId: b.id }, orderBy: { date: 'asc' } }),
    prisma.shift.findMany({ where: { businessId: b.id }, orderBy: [{ start: 'asc' }, { name: 'asc' }] }),
    prisma.staffDocument.findMany({ where: { businessId: b.id }, select: { userId: true, kind: true, label: true, fileType: true, sizeBytes: true, uploadedByUserId: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const wb = new ExcelJS.Workbook();
  const sheet = (title: string, cols: string[], rows: unknown[][]) => {
    const ws = wb.addWorksheet(title);
    ws.addRow(cols).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c) => { c.width = 18; });
  };
  const shiftName = (id: string | null) => (id ? shifts.find((s) => s.id === id)?.name : null) ?? MAIN_SHIFT_NAME;
  // PF / ESI: "Yes" when the business takes it and the person isn't left out; blank for the owner.
  const takes = (on: boolean, left: boolean, u: { role: string }) => (u.role !== 'Staff' ? '' : on && !left ? 'Yes' : 'No');
  // "Pay (Rs)" is a month's salary, or the rate a day or an hour, as "Paid by" says.
  // Profile details and how many papers are on file go at the end, so the older columns keep their places.
  const docCount = new Map<string, number>();
  for (const d of docs) docCount.set(d.userId, (docCount.get(d.userId) ?? 0) + 1);
  sheet('Staff', ['Name', 'Mobile', 'Role', 'Designation', 'Pay (Rs)', 'Joined', 'Active', 'Shift', 'PF', 'ESI', 'Allowances a month (Rs)', 'Allowances', 'Paid by',
    'Bank account', 'IFSC', 'Emergency contact', 'Emergency mobile', 'Address', 'Papers on file', 'Left on'],
    users.map((u) => { const al = allowanceList(u.allowances);
      return [u.name, u.mobile, u.role === 'Staff' && u.isManager ? 'Manager' : u.role, u.designation ?? '', u.monthlySalaryMinor != null ? u.monthlySalaryMinor / 100 : '', u.joiningDate ?? '', u.active ? 'Yes' : 'No', u.role === 'Staff' ? shiftName(u.shiftId) : '',
        takes(b.pfEnabled, u.noPf, u), takes(b.esiEnabled, u.noEsi, u), al.reduce((s, a) => s + a.amountMinor, 0) / 100, al.map((a) => `${a.name} ${a.amountMinor / 100}`).join(', '),
        u.role !== 'Staff' || u.monthlySalaryMinor == null ? '' : PAY_WORDS[asPayType(u.payType)],
        // Text, so Excel keeps an account number's leading zeros and doesn't turn it into 1.23E+11.
        u.bankAccount ?? '', u.bankIfsc ?? '', u.emergencyName ?? '', u.emergencyMobile ?? '', u.address ?? '', u.role === 'Staff' ? docCount.get(u.id) ?? 0 : '', u.leftOn ?? '']; }));
  sheet('Staff papers', ['Name', 'Paper', 'Label', 'File', 'Size (KB)', 'Added by', 'Added on'],
    docs.map((d) => [name.get(d.userId), DOC_KIND_TEXT[d.kind as DocKind] ?? d.kind, d.label ?? '', d.fileType === 'application/pdf' ? 'PDF' : 'Photo', Math.max(1, Math.round(d.sizeBytes / 1024)),
      name.get(d.uploadedByUserId) ?? '', d.createdAt.toISOString().slice(0, 10)]));
  sheet('Shifts', ['Shift', 'Starts', 'Ends', 'Hours (lunch included)', 'People'],
    [{ id: null, name: MAIN_SHIFT_NAME, start: b.shiftStart, minutes: b.shiftMinutes }, ...shifts].map((s) => [s.name, s.start, `${clockAfter(s.start, s.minutes)}${isOvernight(s) ? ' next day' : ''}`, s.minutes / 60,
      users.filter((u) => u.role === 'Staff' && u.active && (u.shiftId ?? null) === s.id).length]));
  sheet('Punches', ['Date', 'Name', 'Step', 'Time', 'Metres from shop', 'Late reason', 'Fixed by', 'Punched on phone at', 'Why fixed'],
    punches.map((p) => [p.date, name.get(p.userId), p.kind, p.time, p.distanceMeters ?? '', p.lateReason ?? '',
      p.editedByUserId ? name.get(p.editedByUserId) ?? 'Owner' : '', p.editedByUserId ? p.originalTime ?? 'Added by owner' : '', p.editReason ?? '']));
  const markName = (m: { status: string; half: boolean }) => (m.status === 'HalfDay' ? 'Half day' : m.status === 'Leave' && m.half ? 'Leave (half day)' : m.status);
  sheet('Owner marks', ['Date', 'Name', 'Mark', 'Note', 'Marked by'], marks.map((m) => [m.date, name.get(m.userId), markName(m), m.note ?? '', name.get(m.byUserId) ?? '']));
  sheet('Payslips', ['Month', 'Name', 'Gross (Rs)', 'Paid days', 'Unpaid days', 'Unpaid cut (Rs)', 'Prof. tax (Rs)', 'Advance repaid (Rs)', 'Claims paid back (Rs)', 'Overtime (hours)', 'Overtime pay (Rs)', 'Net (Rs)', 'Status',
    'PF (Rs)', 'ESI (Rs)', 'Employer PF (Rs)', 'Employer ESI (Rs)', 'Allowances (Rs)', 'Paid by', 'Rate (Rs)', 'Hours paid'],
    slips.map((s) => [s.month, name.get(s.userId), s.grossMinor / 100, s.paidDays, s.unpaidDays, s.unpaidDeductionMinor / 100, s.professionalTaxMinor / 100, s.advanceDeductionMinor / 100, s.reimbursementMinor / 100,
      Math.round((s.overtimeMinutes / 60) * 100) / 100, s.overtimeMinor / 100, s.netMinor / 100, s.status,
      s.pfMinor / 100, s.esiMinor / 100, s.pfEmployerMinor / 100, s.esiEmployerMinor / 100, s.allowanceMinor / 100,
      PAY_WORDS[asPayType(s.payType)], s.payRateMinor != null ? s.payRateMinor / 100 : '', asPayType(s.payType) === 'Hourly' ? Math.round((s.workedMinutes / 60) * 100) / 100 : '']));
  sheet('Advances', ['Name', 'Amount (Rs)', 'Monthly repayment (Rs)', 'From month', 'Reason', 'Status', 'Asked by', 'Given on', 'Repaid (Rs)', 'Balance (Rs)'],
    advances.map((a) => { const repaid = a.repayments.reduce((s, r) => s + r.amountMinor, 0);
      return [name.get(a.userId), a.amountMinor / 100, a.monthlyRepayMinor / 100, a.startMonth, a.reason ?? '', a.status, a.requestedBy, a.givenOn ?? '', repaid / 100, a.status === 'Active' ? (a.amountMinor - repaid) / 100 : 0]; }));
  sheet('Advance repayments', ['Month', 'Name', 'Amount (Rs)'],
    advances.flatMap((a) => a.repayments.map((r) => [r.month, name.get(a.userId), r.amountMinor / 100])));
  sheet('Leave', ['Name', 'Type', 'Paid type', 'From', 'To', 'Working days', 'Reason', 'Status', 'Asked by', 'Owner note'],
    leaves.map((l) => [name.get(l.userId), l.leaveType.name, l.leaveType.paid ? 'Yes' : 'No', l.fromDate, l.toDate, leaveAmount(l), l.reason ?? '', l.status, l.requestedBy, l.decisionNote ?? '']));
  sheet('Holidays', ['Date', 'Holiday'], holidays.map((h) => [h.date, h.name]));
  sheet('Expense claims', ['Bill date', 'Name', 'Type', 'Amount (Rs)', 'Note', 'Bill photo', 'Status', 'Paid with', 'Owner note'],
    claims.map((c) => [c.spentOn, name.get(c.userId), c.category, c.amountMinor / 100, c.note ?? '', c.photoType ? 'Yes' : 'No', c.status,
      c.paidInCash ? 'Cash' : c.payMonth ? `${c.payMonth} salary` : '', c.decisionNote ?? '']));
  sheet('Roll Call invoices', ['Number', 'Month', 'Staff tracked', 'Rate per staff (Rs)', 'Subtotal (Rs)', 'GST (Rs)', 'Total (Rs)', 'Invoice date', 'Due by', 'Status', 'Paid on', 'Paid by', 'Reference'],
    invoices.map((i) => [i.number, i.month, i.staffCount, i.ratePerStaffMinor / 100, i.subtotalMinor / 100, i.gstMinor / 100, i.totalMinor / 100, i.issuedOn, i.dueOn, i.status, i.paidOn ?? '', i.paidMethod ?? '', i.paidReference ?? '']));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Roll-Call-${b.name.replace(/[^\w]+/g, '-')}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}
