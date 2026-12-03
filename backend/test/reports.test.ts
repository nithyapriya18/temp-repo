// Rules for owner reports: counting working days and attendance from a month grid, adding a month up, and which months show.
import { describe, expect, it } from 'vitest';
import { personDays, reportRange, summariseMonth } from '../src/lib/reports.js';
import type { MonthDay, SalaryRow } from '../src/lib/service.js';

const d = (date: string, status: MonthDay['status'], extra: Partial<MonthDay> = {}): MonthDay => ({ date, status, ...extra });

function row(userId: string, name: string, over: Partial<SalaryRow> = {}): SalaryRow {
  return { userId, name, mobile: '9000000000', designation: null, monthlyMinor: 2_000_000, released: false, payslipId: null, payType: 'Monthly', payRateMinor: 2_000_000,
    workedMinutes: 0, grossMinor: 2_000_000, workingDays: 26, paidDays: 26, unpaidDays: 0, unpaidDeductionMinor: 0, overtimeMinutes: 0, overtimeMinor: 0,
    allowanceMinor: 0, allowanceLines: [], professionalTaxMinor: 0, pfMinor: 0, esiMinor: 0, pfEmployerMinor: 0, esiEmployerMinor: 0, advanceDeductionMinor: 0,
    advanceLines: [], reimbursementMinor: 0, claimLines: [], netMinor: 2_000_000, ...over };
}

describe('personDays', () => {
  it('counts each kind of working day, with half days and half-day leave as ½ attended', () => {
    const out = personDays([
      d('2026-11-02', 'Present'), d('2026-11-03', 'Late'), d('2026-11-04', 'HalfDay'), d('2026-11-05', 'Leave'),
      d('2026-11-06', 'Leave', { half: true }), d('2026-11-07', 'Absent'),
    ]);
    expect(out).toEqual({ workingDays: 6, attendedDays: 3, lateDays: 1, halfDays: 1, leaveDays: 1.5, absentDays: 1, overtimeMinutes: 0 });
  });

  it('leaves out weekly offs, holidays, days before joining and days still to come, but keeps their overtime', () => {
    const out = personDays([
      d('2026-11-01', 'Present', { dayOff: true, overtimeMinutes: 480 }), // came in on Sunday
      d('2026-11-14', 'Holiday', { dayOff: true, holiday: 'Diwali' }),
      d('2026-11-15', 'Off'), // before joining, or the owner marked a day off
      d('2026-11-16', 'Present', { overtimeMinutes: 60 }),
      d('2026-11-30', 'NotYet'),
    ]);
    expect(out).toMatchObject({ workingDays: 1, attendedDays: 1, absentDays: 0, overtimeMinutes: 540 });
  });

  it('an empty month is all zeros', () => {
    expect(personDays([])).toEqual({ workingDays: 0, attendedDays: 0, lateDays: 0, halfDays: 0, leaveDays: 0, absentDays: 0, overtimeMinutes: 0 });
  });
});

describe('summariseMonth', () => {
  const asha = [d('2026-11-02', 'Present'), d('2026-11-03', 'Late', { overtimeMinutes: 30 }), d('2026-11-04', 'Absent'), d('2026-11-05', 'Present')];
  const hari = [d('2026-11-02', 'Present'), d('2026-11-03', 'Present'), d('2026-11-04', 'HalfDay'), d('2026-11-05', 'Present')];

  it('adds up attendance and uses the register’s cost to business (gross earned + employer PF/ESI)', () => {
    const m = summariseMonth('2026-11', true,
      [{ userId: 'a', name: 'Asha', days: asha }, { userId: 'h', name: 'Hari', days: hari }],
      [row('a', 'Asha', { grossMinor: 2_000_000, overtimeMinor: 10_000, allowanceMinor: 50_000, unpaidDeductionMinor: 76_923, pfEmployerMinor: 180_000, esiEmployerMinor: 0, netMinor: 1_700_000, released: true }),
        row('h', 'Hari', { grossMinor: 1_500_000, pfEmployerMinor: 0, esiEmployerMinor: 48_750, netMinor: 1_480_000, reimbursementMinor: 30_000 })]);
    expect(m).toMatchObject({ people: 2, workingDays: 8, attendedDays: 6.5, attendancePct: 81, lateDays: 1, halfDays: 1, absentDays: 1, overtimeMinutes: 30, savedPayslips: 1, payslips: 2 });
    // Asha: 20,000 + 100 + 500 − 769.23 + 1,800 = 21,630.77. Hari: 15,000 + 487.50 = 15,487.50 (his bill paid back isn't cost).
    expect(m.staff.map((p) => p.costMinor)).toEqual([2_163_077, 1_548_750]);
    expect(m.costMinor).toBe(2_163_077 + 1_548_750);
    expect(m.netMinor).toBe(1_700_000 + 1_480_000);
  });

  it('keeps someone paid that month who has since left (cost only), and someone with no pay set (attendance only)', () => {
    const m = summariseMonth('2026-11', true, [{ userId: 'h', name: 'Hari', days: hari }], [row('k', 'Kamal', { released: true, netMinor: 900_000 })]);
    expect(m.staff.map((p) => [p.name, p.workingDays, p.costMinor === null])).toEqual([['Hari', 4, true], ['Kamal', 0, false]]);
    expect(m).toMatchObject({ people: 2, workingDays: 4, payslips: 1, savedPayslips: 1, netMinor: 900_000 });
  });

  it('leaves out someone with neither working days nor pay (joined after the month), and shows no percent with no working days', () => {
    const m = summariseMonth('2026-12', false, [{ userId: 'x', name: 'New', days: [d('2026-12-01', 'NotYet')] }], []);
    expect(m.people).toBe(0);
    expect(m.attendancePct).toBeNull();
    expect(m.costMinor).toBe(0);
  });
});

describe('reportRange', () => {
  it('ends this month and goes back the asked number of months, across a year end', () => {
    expect(reportRange('2026-02', null, 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
  it('starts no earlier than the first month with records', () => {
    expect(reportRange('2026-12', '2026-10', 6)).toEqual(['2026-10', '2026-11', '2026-12']);
  });
  it('a brand-new business still gets this month', () => {
    expect(reportRange('2026-12', '2027-01', 6)).toEqual(['2026-12']);
  });
});
