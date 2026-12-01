// "Your data is yours": everything the business has in Roll Call, as one Excel file, any time.
import type { Business } from '@prisma/client';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { prisma } from './db.js';

export async function exportWorkbook(res: Response, b: Business) {
  const [users, punches, marks, slips] = await Promise.all([
    prisma.user.findMany({ where: { businessId: b.id }, orderBy: { name: 'asc' } }),
    prisma.punch.findMany({ where: { businessId: b.id }, orderBy: [{ date: 'asc' }, { time: 'asc' }] }),
    prisma.dayMark.findMany({ where: { businessId: b.id }, orderBy: { date: 'asc' } }),
    prisma.payslip.findMany({ where: { businessId: b.id }, orderBy: { month: 'asc' } }),
  ]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const wb = new ExcelJS.Workbook();
  const sheet = (title: string, cols: string[], rows: unknown[][]) => {
    const ws = wb.addWorksheet(title);
    ws.addRow(cols).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c) => { c.width = 18; });
  };
  sheet('Staff', ['Name', 'Mobile', 'Role', 'Designation', 'Monthly salary (Rs)', 'Joined', 'Active'],
    users.map((u) => [u.name, u.mobile, u.role, u.designation ?? '', u.monthlySalaryMinor != null ? u.monthlySalaryMinor / 100 : '', u.joiningDate ?? '', u.active ? 'Yes' : 'No']));
  sheet('Punches', ['Date', 'Name', 'Step', 'Time', 'Metres from shop', 'Late reason'],
    punches.map((p) => [p.date, name.get(p.userId), p.kind, p.time, p.distanceMeters ?? '', p.lateReason ?? '']));
  sheet('Owner marks', ['Date', 'Name', 'Mark', 'Note', 'Marked by'], marks.map((m) => [m.date, name.get(m.userId), m.status, m.note ?? '', name.get(m.byUserId) ?? '']));
  sheet('Payslips', ['Month', 'Name', 'Gross (Rs)', 'Paid days', 'Unpaid days', 'Unpaid cut (Rs)', 'Prof. tax (Rs)', 'Net (Rs)', 'Status'],
    slips.map((s) => [s.month, name.get(s.userId), s.grossMinor / 100, s.paidDays, s.unpaidDays, s.unpaidDeductionMinor / 100, s.professionalTaxMinor / 100, s.netMinor / 100, s.status]));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Roll-Call-${b.name.replace(/[^\w]+/g, '-')}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}
