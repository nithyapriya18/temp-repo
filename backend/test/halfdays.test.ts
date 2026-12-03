import { describe, expect, it } from 'vitest';
import { computePay, datesOfMonth, dayStatus, leaveAmount, leaveLeft, leaveRangeProblem, MARKS, weekday, type DayStatus } from '../src/lib/rules.js';

// November 2026: 30 days, Sundays on 1, 8, 15, 22, 29, so 25 working days. Weekly off is Sunday (0).
const month = '2026-11';
type Day = { date: string; status: DayStatus; leaveTypeId?: string | null; half?: boolean };
const days = (f: (d: string) => Partial<Day> | DayStatus): Day[] =>
  datesOfMonth(month).map((date) => {
    if (weekday(date) === 0) return { date, status: 'Off' };
    const v = f(date);
    return typeof v === 'string' ? { date, status: v } : { date, status: 'Present', ...v };
  });
const SALARY = 2_500_000;

describe('half day marks', () => {
  it('the owner can mark a half day, and the mark wins over the punch', () => {
    expect(MARKS).toContain('HalfDay');
    expect(dayStatus({ date: '2026-11-10', today: '2026-12-01', weeklyOff: 0, shiftStart: '09:30', graceMinutes: 10, timeIn: '10:45', mark: 'HalfDay' })).toBe('HalfDay');
  });
  it('a half day costs exactly half of one day’s pay', () => {
    const p = computePay({ monthlyMinor: SALARY, month, days: days((d) => (d === '2026-11-10' ? 'HalfDay' : 'Present')), paidLeaveLeft: 0 });
    expect(p.workingDays).toBe(25);
    expect(p.paidDays).toBe(24.5);
    expect(p.unpaidDays).toBe(0.5);
    expect(p.unpaidDeductionMinor).toBe(Math.round(SALARY * 0.5 / 25));
    expect(p.netMinor).toBe(SALARY - 50_000 - p.professionalTaxMinor);
  });
  it('two half days cost the same as one absent day', () => {
    const halves = computePay({ monthlyMinor: SALARY, month, days: days((d) => (d === '2026-11-10' || d === '2026-11-11' ? 'HalfDay' : 'Present')), paidLeaveLeft: 0 });
    const absent = computePay({ monthlyMinor: SALARY, month, days: days((d) => (d === '2026-11-10' ? 'Absent' : 'Present')), paidLeaveLeft: 0 });
    expect(halves.unpaidDays).toBe(1);
    expect(halves.unpaidDeductionMinor).toBe(absent.unpaidDeductionMinor);
  });
  it('earned so far counts a half day as half', () => {
    const p = computePay({ monthlyMinor: SALARY, month, days: days((d) => (d === '2026-11-02' ? 'HalfDay' : d <= '2026-11-03' ? 'Present' : 'NotYet')), paidLeaveLeft: 0 }, '2026-11-03');
    // 2 Nov half, 3 Nov full: 1.5 days of 25.
    expect(p.earnedSoFarMinor).toBe(Math.round(SALARY * 1.5 / 25));
  });
});

describe('half-day leave', () => {
  const CASUAL = 'casual';
  const UNPAID = 'unpaid';
  const pay = (f: (d: string) => Partial<Day> | DayStatus, casualLeft: number) =>
    computePay({ monthlyMinor: SALARY, month, days: days(f), paidLeaveLeft: casualLeft, leaveLeftByType: { [CASUAL]: casualLeft, [UNPAID]: 0 } });

  it('half-day paid leave within the balance costs nothing', () => {
    const p = pay((d) => (d === '2026-11-10' ? { status: 'Leave', leaveTypeId: CASUAL, half: true } : 'Present'), 1);
    expect(p.unpaidDays).toBe(0);
    expect(p.leaveUsed).toBe(0.5);
    expect(p.netMinor).toBe(SALARY - p.professionalTaxMinor);
  });
  it('half-day leave with nothing left in the pool cuts half a day, not a whole one', () => {
    const p = pay((d) => (d === '2026-11-10' ? { status: 'Leave', leaveTypeId: CASUAL, half: true } : 'Present'), 0);
    expect(p.unpaidDays).toBe(0.5);
  });
  it('half-day unpaid leave cuts half a day', () => {
    const p = pay((d) => (d === '2026-11-10' ? { status: 'Leave', leaveTypeId: UNPAID, half: true } : 'Present'), 5);
    expect(p.unpaidDays).toBe(0.5);
    expect(p.unpaidDeductionMinor).toBe(Math.round(SALARY * 0.5 / 25));
  });
  it('a full leave day with half a day left in the pool is half paid, half unpaid', () => {
    const p = pay((d) => (d === '2026-11-10' ? { status: 'Leave', leaveTypeId: CASUAL } : 'Present'), 0.5);
    expect(p.unpaidDays).toBe(0.5);
  });
  it('a half day then a full day with 1 day left: the full day is half unpaid', () => {
    const p = pay((d) => (d === '2026-11-10' ? { status: 'Leave', leaveTypeId: CASUAL, half: true } : d === '2026-11-11' ? { status: 'Leave', leaveTypeId: CASUAL } : 'Present'), 1);
    expect(p.leaveUsed).toBe(1.5);
    expect(p.unpaidDays).toBe(0.5);
  });
  it('a plain owner Leave mark with half a day left in the default pool is half unpaid', () => {
    const p = computePay({ monthlyMinor: SALARY, month, days: days((d) => (d === '2026-11-10' ? 'Leave' : 'Present')), paidLeaveLeft: 0.5 });
    expect(p.unpaidDays).toBe(0.5);
  });
});

describe('half-day requests', () => {
  it('a half-day request uses 0.5 of the allowance; a normal one uses its working days', () => {
    expect(leaveAmount({ days: 1, halfDay: true })).toBe(0.5);
    expect(leaveAmount({ days: 3, halfDay: false })).toBe(3);
    expect(leaveAmount({ days: 0, halfDay: true })).toBe(0);
    expect(leaveLeft({ paid: true, paidDaysPerYear: 12 }, 0.5)).toBe(11.5);
  });
  it('a half day must be a single day', () => {
    expect(leaveRangeProblem('2026-11-10', '2026-11-11', 2, true)).toMatch(/half day is one day/);
    expect(leaveRangeProblem('2026-11-10', '2026-11-10', 1, true)).toBeNull();
    expect(leaveRangeProblem('2026-11-10', '2026-11-11', 2, false)).toBeNull();
  });
});
