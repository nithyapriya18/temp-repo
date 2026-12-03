// The lines of a saved payslip, in the order the payslip PDF prints them. The PDF and the staff "My pay" screen both
// use this, so what a person sees on their phone is exactly what is on their payslip.
import { allowanceList, asPayType, hoursText, type PayType } from './rules.js';

/** The saved-payslip fields the lines are made from (a Prisma `Payslip` fits). */
export type SlipFigures = {
  payType: string | null; payRateMinor: number | null; workingDays: number; paidDays: number; unpaidDays: number; workedMinutes: number;
  grossMinor: number; overtimeMinutes: number; overtimeMinor: number; allowanceMinor: number; allowanceLines: unknown; unpaidDeductionMinor: number;
  professionalTaxMinor: number; pfMinor: number; esiMinor: number; pfEmployerMinor: number; esiEmployerMinor: number;
  advanceDeductionMinor: number; reimbursementMinor: number; netMinor: number;
};

/** One payslip line. `minus` lines are taken off; `amountMinor` is always the positive amount. */
export type SlipLine = { label: string; amountMinor: number; minus: boolean };

export type SlipBreakdown = {
  payType: PayType; rateMinor: number | null; workingDays: number; paidDays: number; unpaidDays: number; workedMinutes: number;
  lines: SlipLine[]; earnedMinor: number; deductionsMinor: number; claimsMinor: number; netMinor: number;
  employer: { pfMinor: number; esiMinor: number };
};

export function slipLines(s: SlipFigures): SlipLine[] {
  const payType = asPayType(s.payType);
  const first = payType === 'Hourly' ? `Pay for ${hoursText(Math.max(s.workedMinutes - s.overtimeMinutes, 0))}`
    : payType === 'Daily' ? `Pay for ${s.workingDays} working days` : 'Monthly salary (earned share)';
  const lines: SlipLine[] = [{ label: first, amountMinor: s.grossMinor, minus: false }];
  if (s.overtimeMinor) lines.push({ label: `Overtime pay (${hoursText(s.overtimeMinutes)})`, amountMinor: s.overtimeMinor, minus: false });
  // Each allowance by name, as it was when the payslip was saved (an older payslip has only the total).
  const allowances = allowanceList(s.allowanceLines);
  if (allowances.length) for (const a of allowances) lines.push({ label: `${a.name} allowance`, amountMinor: a.amountMinor, minus: false });
  else if (s.allowanceMinor) lines.push({ label: 'Allowances', amountMinor: s.allowanceMinor, minus: false });
  // Hourly pay has no unpaid days to take off (hours not worked were never added).
  if (payType !== 'Hourly') lines.push({ label: s.unpaidDays ? `Unpaid days (${s.unpaidDays})` : 'Unpaid days', amountMinor: s.unpaidDeductionMinor, minus: true });
  lines.push({ label: 'Professional tax', amountMinor: s.professionalTaxMinor, minus: true });
  if (s.pfMinor) lines.push({ label: 'Provident fund (PF, 12%)', amountMinor: s.pfMinor, minus: true });
  if (s.esiMinor) lines.push({ label: 'ESI (0.75%)', amountMinor: s.esiMinor, minus: true });
  if (s.advanceDeductionMinor) lines.push({ label: 'Advance repayment', amountMinor: s.advanceDeductionMinor, minus: true });
  if (s.reimbursementMinor) lines.push({ label: 'Expense claims paid back', amountMinor: s.reimbursementMinor, minus: false });
  return lines;
}

/**
 * A saved payslip, explained: its lines plus the three sums a person checks.
 * Earned = pay + overtime + allowances − unpaid cut. Deductions = PT + PF + ESI + advance. Net = earned − deductions + claims.
 */
export function slipBreakdown(s: SlipFigures): SlipBreakdown {
  const earnedMinor = s.grossMinor + s.overtimeMinor + s.allowanceMinor - s.unpaidDeductionMinor;
  const deductionsMinor = s.professionalTaxMinor + s.pfMinor + s.esiMinor + s.advanceDeductionMinor;
  return { payType: asPayType(s.payType), rateMinor: s.payRateMinor, workingDays: s.workingDays, paidDays: s.paidDays, unpaidDays: s.unpaidDays, workedMinutes: s.workedMinutes,
    lines: slipLines(s), earnedMinor, deductionsMinor, claimsMinor: s.reimbursementMinor, netMinor: s.netMinor,
    employer: { pfMinor: s.pfEmployerMinor, esiMinor: s.esiEmployerMinor } };
}
