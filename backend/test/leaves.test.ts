// Leave rules: counting working days, ranges, balances, and how leave types flow into pay.
import { describe, expect, it } from 'vitest';
import { addDays, computePay, datesOfMonth, leaveLeft, leaveRangeProblem, leaveWorkingDays, monthsOf, rangesOverlap, weekday, type DayStatus } from '../src/lib/rules.js';

// March 2027: the 1st is a Monday; Sundays are 7, 14, 21, 28.
const month = '2027-03';
const allPresent = () => datesOfMonth(month).map((date) => ({ date, status: (weekday(date) === 0 ? 'Off' : 'Present') as DayStatus, leaveTypeId: undefined as string | undefined }));
const withLeave = (dates: string[], leaveTypeId?: string) => allPresent().map((d) => (dates.includes(d.date) ? { ...d, status: 'Leave' as DayStatus, leaveTypeId } : d));
const pay = (days: ReturnType<typeof allPresent>, paidLeaveLeft: number, leaveLeftByType?: Record<string, number>) =>
  computePay({ monthlyMinor: 2_700_000, month, days, paidLeaveLeft, leaveLeftByType });

describe('leave days', () => {
  it('skips the weekly off', () => {
    expect(leaveWorkingDays('2027-03-05', '2027-03-09', 0)).toEqual(['2027-03-05', '2027-03-06', '2027-03-08', '2027-03-09']);
  });
  it('a single day is one day; a lone weekly off is none', () => {
    expect(leaveWorkingDays('2027-03-03', '2027-03-03', 0)).toHaveLength(1);
    expect(leaveWorkingDays('2027-03-07', '2027-03-07', 0)).toHaveLength(0);
  });
  it('skips days before joining', () => {
    expect(leaveWorkingDays('2027-03-01', '2027-03-04', 0, '2027-03-03')).toEqual(['2027-03-03', '2027-03-04']);
  });
  it('crosses month ends', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(monthsOf('2027-02-27', '2027-03-02')).toEqual(['2027-02', '2027-03']);
  });
});

describe('leave ranges', () => {
  it('accepts a normal range', () => expect(leaveRangeProblem('2027-03-01', '2027-03-03', 3)).toBeNull());
  it('refuses a backwards range', () => expect(leaveRangeProblem('2027-03-03', '2027-03-01', 0)).toMatch(/before/));
  it('refuses crossing 31 December', () => expect(leaveRangeProblem('2027-12-30', '2028-01-02', 3)).toMatch(/31 December/));
  it('refuses more than 60 days', () => expect(leaveRangeProblem('2027-03-01', '2027-06-01', 70)).toMatch(/60/));
  it('refuses a range of only weekly offs', () => expect(leaveRangeProblem('2027-03-07', '2027-03-07', 0)).toMatch(/weekly off/));
  it('finds overlaps, touching ends included', () => {
    expect(rangesOverlap('2027-03-01', '2027-03-05', '2027-03-05', '2027-03-08')).toBe(true);
    expect(rangesOverlap('2027-03-01', '2027-03-04', '2027-03-05', '2027-03-08')).toBe(false);
  });
});

describe('leave balance', () => {
  it('is the allowance minus what was used, never below zero', () => {
    expect(leaveLeft({ paid: true, paidDaysPerYear: 12 }, 5)).toBe(7);
    expect(leaveLeft({ paid: true, paidDaysPerYear: 2 }, 5)).toBe(0);
  });
  it('an unpaid type never has paid days', () => expect(leaveLeft({ paid: false, paidDaysPerYear: 10 }, 0)).toBe(0));
});

describe('leave in pay', () => {
  const base = pay(allPresent(), 12);
  it('paid leave within the allowance costs nothing', () => {
    const p = pay(withLeave(['2027-03-02', '2027-03-03'], 'casual'), 0, { casual: 12 });
    expect(p.unpaidDays).toBe(0);
    expect(p.netMinor).toBe(base.netMinor);
  });
  it('every day of an unpaid type is unpaid', () => {
    const p = pay(withLeave(['2027-03-02', '2027-03-03'], 'unpaid'), 12, { unpaid: 0 });
    expect(p.unpaidDays).toBe(2);
    expect(p.unpaidDeductionMinor).toBe(Math.round((2_700_000 * 2) / 27));
  });
  it('days past a type’s balance are unpaid, and other types’ balances don’t help', () => {
    const days = withLeave(['2027-03-02', '2027-03-03', '2027-03-04'], 'sick');
    expect(pay(days, 12, { sick: 1, casual: 12 }).unpaidDays).toBe(2);
  });
  it('each type uses its own pool', () => {
    const days = allPresent().map((d) => d.date === '2027-03-02' ? { ...d, status: 'Leave' as DayStatus, leaveTypeId: 'sick' }
      : d.date === '2027-03-03' ? { ...d, status: 'Leave' as DayStatus, leaveTypeId: 'casual' } : d);
    expect(pay(days, 0, { sick: 1, casual: 1 }).unpaidDays).toBe(0);
  });
  it('untyped leave (an owner’s plain mark) uses the default allowance, as before', () => {
    expect(pay(withLeave(['2027-03-02', '2027-03-03']), 1).unpaidDays).toBe(1);
  });
  it('a type the pay maths doesn’t know falls back to the default allowance', () => {
    expect(pay(withLeave(['2027-03-02'], 'gone'), 1, { casual: 0 }).unpaidDays).toBe(0);
  });
});
