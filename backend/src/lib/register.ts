// Salary register: one month, one line per person, every earning and deduction, totals, and what the month costs the business.
import type { Business } from '@prisma/client';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import type { PayType } from './rules.js';
import type { SalaryRow } from './service.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PAY_WORDS: Record<PayType, string> = { Monthly: 'Month', Daily: 'Day', Hourly: 'Hour' };
export const monthTitle = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** A register column: `money` columns are in rupees with paise; `total` columns are added up on the Total line. */
type Col = { title: string; money?: boolean; total?: boolean; width?: number };
type Cell = string | number;

const rs = (minor: number) => minor / 100;
const hrs = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

/** Gross earned = pay + overtime + allowances − unpaid cut. */
export const grossEarnedMinor = (r: SalaryRow) => r.grossMinor + r.overtimeMinor + r.allowanceMinor - r.unpaidDeductionMinor;
/** What a person's month costs the business: gross earned + employer PF + employer ESI. Bills paid back aren't pay. */
export const costToBusinessMinor = (r: SalaryRow) => grossEarnedMinor(r) + r.pfEmployerMinor + r.esiEmployerMinor;

/**
 * The register as plain data: columns, one line per person, and the Total line.
 * Gross earned = pay + overtime + allowances − unpaid cut. Net = gross earned − deductions + claims paid back.
 * Cost to business = gross earned + employer PF + employer ESI (claims are the person's own money coming back, not pay).
 */
export function registerTable(rows: SalaryRow[]) {
  // One column per allowance name, in the order they first appear (Travel, Food…), then the allowance total.
  const allowanceNames = [...new Set(rows.flatMap((r) => r.allowanceLines.map((a) => a.name)))];
  const cols: Col[] = [
    { title: 'Name', width: 22 }, { title: 'Designation', width: 16 }, { title: 'Paid by', width: 9 }, { title: 'Rate (Rs)', money: true },
    { title: 'Working days', width: 10 }, { title: 'Paid days', width: 10 }, { title: 'Unpaid days', width: 10 }, { title: 'Hours paid', total: true, width: 10 },
    { title: 'Pay (Rs)', money: true, total: true }, { title: 'Overtime (hours)', total: true, width: 10 }, { title: 'Overtime pay (Rs)', money: true, total: true },
    ...allowanceNames.map((n) => ({ title: `${n} (Rs)`, money: true, total: true })),
    { title: 'Allowances (Rs)', money: true, total: true }, { title: 'Unpaid cut (Rs)', money: true, total: true }, { title: 'Gross earned (Rs)', money: true, total: true },
    { title: 'Prof. tax (Rs)', money: true, total: true }, { title: 'PF (Rs)', money: true, total: true }, { title: 'ESI (Rs)', money: true, total: true },
    { title: 'Advance repaid (Rs)', money: true, total: true }, { title: 'Total deductions (Rs)', money: true, total: true },
    { title: 'Claims paid back (Rs)', money: true, total: true }, { title: 'Net pay (Rs)', money: true, total: true },
    { title: 'Employer PF (Rs)', money: true, total: true }, { title: 'Employer ESI (Rs)', money: true, total: true }, { title: 'Cost to business (Rs)', money: true, total: true },
    { title: 'Payslip', width: 12 },
  ];
  const lines: Cell[][] = rows.map((r) => {
    const grossEarned = grossEarnedMinor(r);
    const deductions = r.professionalTaxMinor + r.pfMinor + r.esiMinor + r.advanceDeductionMinor;
    const hourly = r.payType === 'Hourly';
    return [
      r.name, r.designation ?? '', PAY_WORDS[r.payType], rs(r.payRateMinor),
      r.workingDays, hourly ? '' : r.paidDays, hourly ? '' : r.unpaidDays, hourly ? hrs(r.workedMinutes) : '',
      rs(r.grossMinor), hrs(r.overtimeMinutes), rs(r.overtimeMinor),
      ...allowanceNames.map((n) => rs(r.allowanceLines.find((a) => a.name === n)?.amountMinor ?? 0)),
      rs(r.allowanceMinor), rs(r.unpaidDeductionMinor), rs(grossEarned),
      rs(r.professionalTaxMinor), rs(r.pfMinor), rs(r.esiMinor), rs(r.advanceDeductionMinor), rs(deductions),
      rs(r.reimbursementMinor), rs(r.netMinor),
      rs(r.pfEmployerMinor), rs(r.esiEmployerMinor), rs(costToBusinessMinor(r)),
      r.released ? 'Saved' : 'Not saved yet',
    ];
  });
  // Add up in paise (whole numbers) so the totals never pick up floating-point dust.
  const total: Cell[] = cols.map((c, i) => {
    if (i === 0) return 'Total';
    if (!c.total) return '';
    const sum = lines.reduce((s, l) => s + Math.round(Number(l[i] || 0) * 100), 0);
    return sum / 100;
  });
  return { cols, lines, total };
}

/** What the register's third line says about how final the figures are. */
export function registerStatus(rows: SalaryRow[], finished: boolean) {
  if (!finished) return 'Month not over yet: figures so far, worked out from attendance up to today.';
  const saved = rows.filter((r) => r.released).length;
  if (rows.length === 0) return 'Nobody had pay set for this month.';
  if (saved === rows.length) return `All ${saved} payslip${saved === 1 ? '' : 's'} saved: these figures are final.`;
  return `${saved} of ${rows.length} payslips saved. The others are worked out from attendance now and change if a day changes, until saved.`;
}

export async function sendRegister(res: Response, b: Business, month: string, rows: SalaryRow[], finished: boolean) {
  const { cols, lines, total } = registerTable(rows);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Register ${monthTitle(month).replace(/^(\w{3})\w*/, '$1')}`, { views: [{ state: 'frozen', xSplit: 1, ySplit: 5 }] });
  ws.addRow([b.name]).font = { bold: true, size: 14 };
  ws.addRow([`Salary register · ${monthTitle(month)}`]).font = { bold: true };
  ws.addRow([registerStatus(rows, finished)]).font = { italic: true, color: { argb: 'FF555A78' } };
  ws.addRow([]);
  const head = ws.addRow(cols.map((c) => c.title));
  head.font = { bold: true };
  head.alignment = { wrapText: true, vertical: 'middle' };
  head.height = 32;
  lines.forEach((l) => ws.addRow(l));
  const tot = ws.addRow(total);
  tot.font = { bold: true };
  tot.eachCell((cell) => { cell.border = { top: { style: 'thin' } }; });
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width ?? 14;
    if (c.money) col.numFmt = '#,##0.00';
  });
  ws.addRow([]);
  for (const note of [
    'Gross earned = pay + overtime pay + allowances − unpaid cut.',
    'Net pay = gross earned − prof. tax − PF − ESI − advance repaid + claims paid back.',
    'Cost to business = gross earned + employer PF + employer ESI. Bills paid back to staff are not counted as pay.',
    'Rate is a month’s salary, or the rate a day or an hour, as “Paid by” says. Hourly pay shows hours, not days.',
    'Made with Roll Call by Studio NPV.',
  ]) ws.addRow([note]).font = { color: { argb: 'FF555A78' } };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Salary-register-${b.name.replace(/[^\w]+/g, '-')}-${month}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}
