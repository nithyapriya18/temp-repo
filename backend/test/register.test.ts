// Salary register rules: the columns, each person's line, the Total line and the status line.
import { describe, expect, it } from 'vitest';
import { monthTitle, registerStatus, registerTable } from '../src/lib/register.js';
import type { SalaryRow } from '../src/lib/service.js';

const row = (o: Partial<SalaryRow>): SalaryRow => ({
  userId: 'u', name: 'Asha Rao', mobile: '9000000000', designation: 'Cashier', monthlyMinor: 2_000_000, released: false, payslipId: null,
  payType: 'Monthly', payRateMinor: 2_000_000, workedMinutes: 0, grossMinor: 2_000_000, workingDays: 25, paidDays: 25, unpaidDays: 0,
  unpaidDeductionMinor: 0, overtimeMinutes: 0, overtimeMinor: 0, allowanceMinor: 0, allowanceLines: [], professionalTaxMinor: 0,
  pfMinor: 0, esiMinor: 0, pfEmployerMinor: 0, esiEmployerMinor: 0, advanceDeductionMinor: 0, advanceLines: [], reimbursementMinor: 0, claimLines: [], netMinor: 2_000_000, ...o,
});

/** A line as { column title: value }. */
const named = (t: ReturnType<typeof registerTable>, line: (string | number)[]) => Object.fromEntries(t.cols.map((c, i) => [c.title, line[i]]));

describe('salary register', () => {
  it('a full monthly salary: pay, gross earned, net and cost all the same, saved or not', () => {
    const t = registerTable([row({}), row({ name: 'Ravi', released: true })]);
    const a = named(t, t.lines[0]);
    expect(a).toMatchObject({ Name: 'Asha Rao', Designation: 'Cashier', 'Paid by': 'Month', 'Rate (Rs)': 20000, 'Working days': 25, 'Paid days': 25, 'Unpaid days': 0, 'Hours paid': '',
      'Pay (Rs)': 20000, 'Gross earned (Rs)': 20000, 'Total deductions (Rs)': 0, 'Net pay (Rs)': 20000, 'Cost to business (Rs)': 20000, Payslip: 'Not saved yet' });
    expect(named(t, t.lines[1]).Payslip).toBe('Saved');
    expect(t.cols.map((c) => c.title)).not.toContain('Travel (Rs)');
  });

  it('every earning and deduction: gross earned − deductions + claims is the net; cost adds employer PF and ESI', () => {
    const r = row({ grossMinor: 2_000_000, unpaidDeductionMinor: 160_000, overtimeMinutes: 90, overtimeMinor: 18_000, allowanceMinor: 92_000, allowanceLines: [{ name: 'Travel', amountMinor: 92_000 }],
      professionalTaxMinor: 20_000, pfMinor: 180_000, esiMinor: 0, pfEmployerMinor: 180_000, advanceDeductionMinor: 200_000, reimbursementMinor: 45_050 });
    const earned = 2_000_000 + 18_000 + 92_000 - 160_000;
    const net = earned - 20_000 - 180_000 - 200_000 + 45_050;
    const t = registerTable([{ ...r, netMinor: net }]);
    const a = named(t, t.lines[0]);
    expect(a).toMatchObject({ 'Overtime (hours)': 1.5, 'Overtime pay (Rs)': 180, 'Travel (Rs)': 920, 'Allowances (Rs)': 920, 'Unpaid cut (Rs)': 1600, 'Gross earned (Rs)': earned / 100,
      'Prof. tax (Rs)': 200, 'PF (Rs)': 1800, 'Advance repaid (Rs)': 2000, 'Total deductions (Rs)': 4000, 'Claims paid back (Rs)': 450.5, 'Net pay (Rs)': net / 100,
      'Employer PF (Rs)': 1800, 'Cost to business (Rs)': (earned + 180_000) / 100 });
    expect(Number(a['Gross earned (Rs)']) - Number(a['Total deductions (Rs)']) + Number(a['Claims paid back (Rs)'])).toBeCloseTo(Number(a['Net pay (Rs)']), 2);
  });

  it('one column per allowance name, in the order they first appear; a person without one gets 0', () => {
    const t = registerTable([
      row({ name: 'Kiran', allowanceMinor: 150_000, allowanceLines: [{ name: 'Travel', amountMinor: 150_000 }] }),
      row({ name: 'Sunita', allowanceMinor: 130_000, allowanceLines: [{ name: 'Food', amountMinor: 80_000 }, { name: 'Travel', amountMinor: 50_000 }] }),
      row({ name: 'Ravi' }),
    ]);
    const titles = t.cols.map((c) => c.title);
    expect(titles.slice(titles.indexOf('Overtime pay (Rs)') + 1, titles.indexOf('Allowances (Rs)'))).toEqual(['Travel (Rs)', 'Food (Rs)']);
    expect(t.lines.map((l) => [named(t, l)['Travel (Rs)'], named(t, l)['Food (Rs)']])).toEqual([[1500, 0], [500, 800], [0, 0]]);
    expect(named(t, t.total)).toMatchObject({ 'Travel (Rs)': 2000, 'Food (Rs)': 800, 'Allowances (Rs)': 2800 });
  });

  it('daily and hourly: the rate and type; hourly shows hours paid instead of days', () => {
    const t = registerTable([
      row({ name: 'Lakshmi', payType: 'Daily', payRateMinor: 65_000, grossMinor: 65_000 * 26, workingDays: 26, paidDays: 24, unpaidDays: 2, unpaidDeductionMinor: 130_000, netMinor: 65_000 * 24 }),
      row({ name: 'Rohan', payType: 'Hourly', payRateMinor: 11_000, workedMinutes: 170 * 60 + 30, grossMinor: 1_875_500, workingDays: 25, paidDays: 25, unpaidDays: 0, netMinor: 1_875_500 }),
    ]);
    expect(named(t, t.lines[0])).toMatchObject({ 'Paid by': 'Day', 'Rate (Rs)': 650, 'Paid days': 24, 'Unpaid days': 2, 'Hours paid': '', 'Gross earned (Rs)': 650 * 24 });
    expect(named(t, t.lines[1])).toMatchObject({ 'Paid by': 'Hour', 'Rate (Rs)': 110, 'Paid days': '', 'Unpaid days': '', 'Hours paid': 170.5 });
  });

  it('the Total line adds money and hours, never rates or days, and has no floating-point dust', () => {
    const t = registerTable([row({ netMinor: 10 }), row({ netMinor: 20 }), row({ netMinor: 1, payType: 'Hourly', workedMinutes: 600 })]);
    const total = named(t, t.total);
    expect(total.Name).toBe('Total');
    expect(total['Net pay (Rs)']).toBe(0.31); // 0.1 + 0.2 + 0.01 would be 0.31000000000000005 in floats
    expect(total['Pay (Rs)']).toBe(60000);
    expect(total['Hours paid']).toBe(10);
    expect([total['Rate (Rs)'], total['Working days'], total['Paid days'], total.Payslip]).toEqual(['', '', '', '']);
  });

  it('nobody: just the header and a zero Total line', () => {
    const t = registerTable([]);
    expect(t.lines).toEqual([]);
    expect(named(t, t.total)['Net pay (Rs)']).toBe(0);
  });

  it('the status line says how final the figures are', () => {
    expect(registerStatus([row({})], false)).toMatch(/^Month not over yet/);
    expect(registerStatus([], true)).toBe('Nobody had pay set for this month.');
    expect(registerStatus([row({ released: true })], true)).toBe('All 1 payslip saved: these figures are final.');
    expect(registerStatus([row({ released: true }), row({}), row({})], true)).toMatch(/^1 of 3 payslips saved\. The others/);
    expect(monthTitle('2026-11')).toBe('November 2026');
  });
});
