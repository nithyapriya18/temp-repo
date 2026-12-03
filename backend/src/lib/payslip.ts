// Payslip PDF: employee details, earnings and deductions, net pay in figures and words.
// Number-to-words carried over from Montessori Management (Studio NPV, Nov 2026).
import type { Business, Payslip, User } from '@prisma/client';
import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import { allowanceList, asPayType, hoursText } from './rules.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below1000(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const restWords = rest < 20 ? ONES[rest] : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? ` ${ONES[rest % 10]}` : ''}`;
  return [hundred ? `${ONES[hundred]} Hundred` : '', restWords].filter(Boolean).join(' ');
}
export function rupeesInWords(rupees: number): string {
  let n = Math.floor(Math.abs(rupees));
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand) parts.push(`${below1000(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(' ');
}
const inr = (minor: number) => `Rs. ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)}`;

export function sendPayslip(res: Response, slip: Payslip, user: User, b: Business) {
  const [y, m] = slip.month.split('-').map(Number);
  const period = `${MONTHS[m - 1]} ${y}`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Payslip-${user.name.replace(/[^\w]+/g, '-')}-${slip.month}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(res);
  const ink = '#171A33', muted = '#555A78', line = '#DDD9CE', left = 48, width = doc.page.width - 96;
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(18).text(b.name, left, 48);
  doc.font('Helvetica').fontSize(11).fillColor(muted).text(`Payslip for ${period}`);
  doc.moveTo(left, doc.y + 10).lineTo(left + width, doc.y + 10).strokeColor(line).stroke();
  doc.moveDown(1.5);
  const rows: [string, string][] = [['Employee', user.name], ['Designation', user.designation ?? '-'], ['Mobile', user.mobile], ['Working days', String(slip.workingDays)], ['Paid days', String(slip.paidDays)], ['Unpaid days', String(slip.unpaidDays)]];
  const payType = asPayType(slip.payType);
  const per = payType === 'Daily' ? 'a day' : 'an hour';
  if (payType !== 'Monthly' && slip.payRateMinor != null) rows.splice(3, 0, ['Pay', `${inr(slip.payRateMinor)} ${per}`]);
  if (payType === 'Hourly') rows.push(['Hours paid', hoursText(slip.workedMinutes)]);
  if (slip.overtimeMinutes) rows.push(['Overtime', `${hoursText(slip.overtimeMinutes)}${slip.overtimeMinor ? '' : ' (recorded, not paid)'}`]);
  for (const [k, v] of rows) { const yy = doc.y; doc.fillColor(muted).text(k, left, yy); doc.fillColor(ink).text(v, left + 160, yy); doc.moveDown(0.4); }
  doc.moveDown(1);
  const first = payType === 'Hourly' ? `Pay for ${hoursText(Math.max(slip.workedMinutes - slip.overtimeMinutes, 0))}` : payType === 'Daily' ? `Pay for ${slip.workingDays} working days` : 'Monthly salary (earned share)';
  const table: [string, number, boolean][] = [[first, slip.grossMinor, false]];
  if (slip.overtimeMinor) table.push([`Overtime pay (${hoursText(slip.overtimeMinutes)})`, slip.overtimeMinor, false]);
  // Each allowance by name, as it was when the payslip was saved (an older payslip has only the total).
  const allowances = allowanceList(slip.allowanceLines);
  if (allowances.length) for (const a of allowances) table.push([`${a.name} allowance`, a.amountMinor, false]);
  else if (slip.allowanceMinor) table.push(['Allowances', slip.allowanceMinor, false]);
  // Hourly pay has no unpaid days to take off (hours not worked were never added).
  if (payType !== 'Hourly') table.push(['Unpaid days', -slip.unpaidDeductionMinor, true]);
  table.push(['Professional tax', -slip.professionalTaxMinor, true]);
  if (slip.pfMinor) table.push(['Provident fund (PF, 12%)', -slip.pfMinor, true]);
  if (slip.esiMinor) table.push(['ESI (0.75%)', -slip.esiMinor, true]);
  if (slip.advanceDeductionMinor) table.push(['Advance repayment', -slip.advanceDeductionMinor, true]);
  if (slip.reimbursementMinor) table.push(['Expense claims paid back', slip.reimbursementMinor, false]);
  for (const [k, v, minus] of table) { const yy = doc.y; doc.fillColor(ink).text(k, left, yy); doc.text(`${minus && v ? '- ' : ''}${inr(Math.abs(v))}`, left, yy, { width, align: 'right' }); doc.moveDown(0.5); }
  doc.moveTo(left, doc.y + 4).lineTo(left + width, doc.y + 4).strokeColor(line).stroke();
  doc.moveDown(0.8);
  const yy = doc.y;
  doc.font('Helvetica-Bold').fontSize(13).text('Net pay', left, yy); doc.text(inr(slip.netMinor), left, yy, { width, align: 'right' });
  doc.moveDown(0.4).font('Helvetica').fontSize(10).fillColor(muted).text(`Rupees ${rupeesInWords(slip.netMinor / 100)} only`, left);
  const employer = [slip.pfEmployerMinor ? `PF ${inr(slip.pfEmployerMinor)}` : '', slip.esiEmployerMinor ? `ESI ${inr(slip.esiEmployerMinor)}` : ''].filter(Boolean);
  if (employer.length) doc.moveDown(0.8).text(`Paid by ${b.name} on top of this salary: ${employer.join(', ')}.`, left);
  doc.moveDown(3).fontSize(9).text('Worked out from attendance in Roll Call. This is a computer-made payslip and needs no signature.', left);
  doc.end();
}
