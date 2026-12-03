import { describe, expect, it } from 'vitest';
import { computePay, datesOfMonth, dayStatus, leaveRangeProblem, leaveWorkingDays, nationalHolidays, weekday, type DayStatus } from '../src/lib/rules.js';

// November 2026: 30 days, Sundays on 1, 8, 15, 22, 29. Weekly off is Sunday (0).
const base = { today: '2026-12-15', weeklyOff: 0, shiftStart: '09:30', graceMinutes: 10 };
const DIWALI = '2026-11-09'; // a Monday

describe('holidays in the day status', () => {
  it('a holiday with no punch or mark is a Holiday, past or future', () => {
    expect(dayStatus({ ...base, date: DIWALI, holiday: true })).toBe('Holiday');
    expect(dayStatus({ ...base, date: '2026-12-25', holiday: true })).toBe('Holiday');
    expect(dayStatus({ ...base, date: DIWALI })).toBe('Absent');
  });
  it('a punch on a holiday still shows the work, and the owner’s mark still wins', () => {
    expect(dayStatus({ ...base, date: DIWALI, holiday: true, timeIn: '09:20' })).toBe('Present');
    // No shift on a holiday, so nobody is late: the work is overtime (round 14).
    expect(dayStatus({ ...base, date: DIWALI, holiday: true, timeIn: '10:30' })).toBe('Present');
    expect(dayStatus({ ...base, date: DIWALI, holiday: true, mark: 'Leave' })).toBe('Leave');
  });
  it('a holiday on the weekly off reads as a holiday (both are days off)', () => {
    expect(dayStatus({ ...base, date: '2026-11-08', holiday: true })).toBe('Holiday');
  });
});

describe('holidays in salary', () => {
  const month = '2026-11';
  const days = (f: (d: string) => DayStatus) => datesOfMonth(month).map((date) => ({ date, status: weekday(date) === 0 ? ('Off' as const) : f(date) }));
  const pay = (f: (d: string) => DayStatus) => computePay({ monthlyMinor: 2_500_000, month, days: days(f), paidLeaveLeft: 0 });

  it('a 30-day month with 5 Sundays and 1 holiday has 24 working days, and the holiday is paid', () => {
    const p = pay((d) => (d === DIWALI ? 'Holiday' : 'Present'));
    expect(p.workingDays).toBe(24);
    expect(p.unpaidDays).toBe(0);
    expect(p.grossMinor).toBe(2_500_000);
  });
  it('someone absent every working day is paid nothing, holiday or not', () => {
    const p = pay((d) => (d === DIWALI ? 'Holiday' : 'Absent'));
    expect(p.unpaidDays).toBe(24);
    expect(p.grossMinor - p.unpaidDeductionMinor).toBe(0);
  });
  it('one absent day costs 1/24 of the salary when there is a holiday (not 1/25)', () => {
    const p = pay((d) => (d === DIWALI ? 'Holiday' : d === '2026-11-10' ? 'Absent' : 'Present'));
    expect(p.unpaidDeductionMinor).toBe(Math.round(2_500_000 / 24));
  });
});

describe('holidays and leave', () => {
  const hol = new Set([DIWALI]);
  it('leave across a holiday counts one day fewer', () => {
    expect(leaveWorkingDays('2026-11-09', '2026-11-11', 0)).toHaveLength(3);
    expect(leaveWorkingDays('2026-11-09', '2026-11-11', 0, null, hol)).toEqual(['2026-11-10', '2026-11-11']);
  });
  it('leave asked only for a holiday (and the Sunday before) needs no leave', () => {
    const days = leaveWorkingDays('2026-11-08', DIWALI, 0, null, hol);
    expect(days).toEqual([]);
    expect(leaveRangeProblem('2026-11-08', DIWALI, days.length)).toMatch(/weekly offs or holidays/);
  });
  it('national holidays are the three fixed-date ones, for the year asked', () => {
    expect(nationalHolidays('2027')).toEqual([
      { date: '2027-01-26', name: 'Republic Day' }, { date: '2027-08-15', name: 'Independence Day' }, { date: '2027-10-02', name: 'Gandhi Jayanti' }]);
  });
});
