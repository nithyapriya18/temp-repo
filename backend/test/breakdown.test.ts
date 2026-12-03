import { describe, expect, it } from 'vitest';
import { slipBreakdown, slipLines, type SlipFigures } from '../src/lib/breakdown.js';

const base: SlipFigures = {
  payType: 'Monthly', payRateMinor: 2_000_000, workingDays: 26, paidDays: 26, unpaidDays: 0, workedMinutes: 0,
  grossMinor: 2_000_000, overtimeMinutes: 0, overtimeMinor: 0, allowanceMinor: 0, allowanceLines: null, unpaidDeductionMinor: 0,
  professionalTaxMinor: 20_000, pfMinor: 0, esiMinor: 0, pfEmployerMinor: 0, esiEmployerMinor: 0, advanceDeductionMinor: 0, reimbursementMinor: 0,
  netMinor: 1_980_000,
};
const signed = (s: SlipFigures) => slipLines(s).reduce((t, l) => t + (l.minus ? -l.amountMinor : l.amountMinor), 0);

describe('payslip lines', () => {
  it('a plain full month: salary, no unpaid days, PT', () => {
    expect(slipLines(base)).toEqual([
      { label: 'Monthly salary (earned share)', amountMinor: 2_000_000, minus: false },
      { label: 'Unpaid days', amountMinor: 0, minus: true },
      { label: 'Professional tax', amountMinor: 20_000, minus: true },
    ]);
    expect(signed(base)).toBe(base.netMinor);
  });

  it('every line, in PDF order, adding up to net', () => {
    const s: SlipFigures = { ...base, unpaidDays: 2, unpaidDeductionMinor: 161_538, overtimeMinutes: 150, overtimeMinor: 28_846, allowanceMinor: 150_000,
      allowanceLines: [{ name: 'Travel', amountMinor: 100_000 }, { name: 'Food', amountMinor: 50_000 }], pfMinor: 180_000, esiMinor: 1_500, pfEmployerMinor: 180_000, esiEmployerMinor: 6_500,
      advanceDeductionMinor: 100_000, reimbursementMinor: 45_000 };
    s.netMinor = 2_000_000 + 28_846 + 150_000 - 161_538 - 20_000 - 180_000 - 1_500 - 100_000 + 45_000;
    expect(slipLines(s).map((l) => l.label)).toEqual(['Monthly salary (earned share)', 'Overtime pay (2h 30m)', 'Travel allowance', 'Food allowance', 'Unpaid days (2)',
      'Professional tax', 'Provident fund (PF, 12%)', 'ESI (0.75%)', 'Advance repayment', 'Expense claims paid back']);
    expect(signed(s)).toBe(s.netMinor);
    const b = slipBreakdown(s);
    expect(b.earnedMinor).toBe(2_000_000 + 28_846 + 150_000 - 161_538);
    expect(b.deductionsMinor).toBe(20_000 + 180_000 + 1_500 + 100_000);
    expect(b.claimsMinor).toBe(45_000);
    expect(b.earnedMinor - b.deductionsMinor + b.claimsMinor).toBe(b.netMinor);
    expect(b.employer).toEqual({ pfMinor: 180_000, esiMinor: 6_500 });
  });

  it('an older payslip with only an allowance total shows one Allowances line', () => {
    const s = { ...base, allowanceMinor: 50_000, netMinor: base.netMinor + 50_000 };
    expect(slipLines(s).map((l) => l.label)).toContain('Allowances');
    expect(signed(s)).toBe(s.netMinor);
  });

  it('daily pay names the working days; hourly pay names the hours and has no unpaid line', () => {
    const daily = { ...base, payType: 'Daily', payRateMinor: 70_000, workingDays: 21, grossMinor: 1_470_000, netMinor: 1_450_000 };
    expect(slipLines(daily)[0].label).toBe('Pay for 21 working days');
    const hourly = { ...base, payType: 'Hourly', payRateMinor: 10_000, workedMinutes: 12_870 + 120, overtimeMinutes: 120, grossMinor: 2_145_000, overtimeMinor: 30_000, netMinor: 2_155_000 };
    const lines = slipLines(hourly);
    expect(lines[0].label).toBe('Pay for 214h 30m');
    expect(lines.some((l) => l.label.startsWith('Unpaid'))).toBe(false);
    expect(signed(hourly)).toBe(hourly.netMinor);
    expect(slipBreakdown(hourly)).toMatchObject({ payType: 'Hourly', rateMinor: 10_000, workedMinutes: 12_990 });
  });

  it('a missing pay type reads as monthly', () => {
    expect(slipBreakdown({ ...base, payType: null }).payType).toBe('Monthly');
  });
});
