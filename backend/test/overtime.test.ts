// Overtime rules: time past the shift on a working day, all time on a day off, paid at the business's rate.
import { describe, expect, it } from 'vitest';
import { computePay, datesOfMonth, dayOvertimeMinutes, dayStatus, hoursText, overtimePayMinor, shiftWorkedMinutes, weekday, type DayStatus } from '../src/lib/rules.js';

const SHIFT = 9 * 60;
const ot = (timeIn: string | null, timeOut: string | null, more: { dayOff?: boolean; mark?: string } = {}) =>
  dayOvertimeMinutes({ timeIn, timeOut, shiftMinutes: SHIFT, dayOff: more.dayOff ?? false, mark: more.mark });

// November 2026: Sundays are 1, 8, 15, 22, 29, so 25 working days.
const MONTH = '2026-11';
const days = () => datesOfMonth(MONTH).map((date) => ({ date, status: (weekday(date) === 0 ? 'Off' : 'Present') as DayStatus, dayOff: weekday(date) === 0, overtimeMinutes: 0 }));

describe('overtime for one day', () => {
  it('counts In to Out, lunch included, and nothing without both punches', () => {
    expect(shiftWorkedMinutes('09:30', '18:30')).toBe(540);
    expect(shiftWorkedMinutes('09:30', null)).toBe(0);
    expect(shiftWorkedMinutes(null, '18:30')).toBe(0);
    expect(shiftWorkedMinutes('18:00', '09:00')).toBe(0);
  });

  it('is the time past the shift length, from 30 minutes, in whole 15 minutes', () => {
    expect(ot('09:30', '18:30')).toBe(0); // exactly the shift
    expect(ot('09:30', '18:59')).toBe(0); // 29 minutes over is packing up, not overtime
    expect(ot('09:30', '19:00')).toBe(30);
    expect(ot('09:30', '19:14')).toBe(30);
    expect(ot('09:30', '20:50')).toBe(135); // 2h 20m over -> 2h 15m
    expect(ot('09:30', '13:00')).toBe(0); // a short day never goes negative
  });

  it('on the weekly off, a holiday or a day the owner marked Off, all the time worked is overtime', () => {
    expect(ot('10:00', '14:00', { dayOff: true })).toBe(240);
    expect(ot('10:00', '10:20', { dayOff: true })).toBe(0);
    expect(ot('10:00', '14:00', { mark: 'Off' })).toBe(240);
  });

  it('a day marked Half day, Leave or Absent has no overtime; Present and Late marks keep it', () => {
    for (const mark of ['HalfDay', 'Leave', 'Absent']) expect(ot('09:30', '21:30', { mark })).toBe(0);
    expect(ot('09:30', '21:30', { mark: 'Present' })).toBe(180);
    expect(ot('09:30', '21:30', { mark: 'Late' })).toBe(180);
  });

  it('a punch on the weekly off or a holiday is Present, never Late', () => {
    const base = { today: '2026-12-31', weeklyOff: 0, shiftStart: '09:30', graceMinutes: 10, timeIn: '11:00' };
    expect(dayStatus({ ...base, date: '2026-11-01' })).toBe('Present'); // a Sunday
    expect(dayStatus({ ...base, date: '2026-11-02', holiday: true })).toBe('Present');
    expect(dayStatus({ ...base, date: '2026-11-02' })).toBe('Late'); // a normal Monday
  });
});

describe('overtime in salary', () => {
  const SALARY = 2_250_000; // ₹22,500: 25 working days × 9 hours, so an hour is ₹100

  it('the hourly rate is a month’s pay over working days and shift length', () => {
    expect(overtimePayMinor(SALARY, 25, SHIFT, 60, 1)).toBe(10_000);
    expect(overtimePayMinor(SALARY, 25, SHIFT, 90, 1.5)).toBe(22_500);
    expect(overtimePayMinor(SALARY, 25, SHIFT, 60, 2)).toBe(20_000);
    expect(overtimePayMinor(SALARY, 25, SHIFT, 60, 0)).toBe(0);
  });

  it('is added on top of the salary at the business’s rate, and recorded but not paid at rate 0', () => {
    const d = days();
    d[1].overtimeMinutes = 120; // 2 Nov
    d[2].overtimeMinutes = 60;
    const paid = computePay({ monthlyMinor: SALARY, month: MONTH, days: d, paidLeaveLeft: 12, overtimeRate: 1.5, shiftMinutes: SHIFT });
    expect(paid.workingDays).toBe(25);
    expect(paid.overtimeMinutes).toBe(180);
    expect(paid.overtimeMinor).toBe(45_000); // 3h × ₹100 × 1.5
    expect(paid.netMinor).toBe(SALARY + 45_000);
    const recorded = computePay({ monthlyMinor: SALARY, month: MONTH, days: d, paidLeaveLeft: 12, overtimeRate: 0, shiftMinutes: SHIFT });
    expect(recorded.overtimeMinutes).toBe(180);
    expect(recorded.overtimeMinor).toBe(0);
    expect(recorded.netMinor).toBe(SALARY);
  });

  it('work on the weekly off is overtime, not an extra working day (mid-month joiners aren’t short-changed)', () => {
    const d = days();
    d[0] = { ...d[0], status: 'Present', overtimeMinutes: 240 }; // punched in on Sunday 1 Nov
    const pay = computePay({ monthlyMinor: SALARY, month: MONTH, days: d, paidLeaveLeft: 12, overtimeRate: 1, shiftMinutes: SHIFT });
    expect(pay.workingDays).toBe(25);
    expect(pay.grossMinor).toBe(SALARY);
    expect(pay.overtimeMinor).toBe(40_000);
    // Someone who joined on 16 Nov and worked Sunday 22 Nov: 13 of 25 working days, plus the Sunday as overtime.
    const j = days();
    j[21] = { ...j[21], status: 'Present', overtimeMinutes: 240 };
    const joiner = computePay({ monthlyMinor: SALARY, month: MONTH, days: j, paidLeaveLeft: 12, joiningDate: '2026-11-16', overtimeRate: 1, shiftMinutes: SHIFT });
    expect(joiner.workingDays).toBe(13);
    expect(joiner.grossMinor).toBe(Math.round(SALARY * 13 / 25));
    expect(joiner.overtimeMinor).toBe(40_000);
  });

  it('overtime before the joining date doesn’t count', () => {
    const d = days();
    d[2].overtimeMinutes = 120; // 3 Nov, before joining
    const pay = computePay({ monthlyMinor: SALARY, month: MONTH, days: d, paidLeaveLeft: 12, joiningDate: '2026-11-16', overtimeRate: 1, shiftMinutes: SHIFT });
    expect(pay.overtimeMinutes).toBe(0);
  });

  it('overtime pay counts towards the professional tax slab', () => {
    const d = days();
    d[1].overtimeMinutes = 600; // 10 hours
    const monthly = 2_475_000; // ₹24,750: just under the ₹25,000 line on its own
    const none = computePay({ monthlyMinor: monthly, month: MONTH, days: days(), paidLeaveLeft: 12, overtimeRate: 1, shiftMinutes: SHIFT });
    expect(none.professionalTaxMinor).toBe(0);
    const pay = computePay({ monthlyMinor: monthly, month: MONTH, days: d, paidLeaveLeft: 12, overtimeRate: 1, shiftMinutes: SHIFT });
    expect(pay.overtimeMinor).toBeGreaterThan(25_000);
    expect(pay.professionalTaxMinor).toBe(20_000);
    expect(pay.netMinor).toBe(monthly + pay.overtimeMinor - 20_000);
  });

  it('earned so far includes overtime already worked', () => {
    const d = days();
    d[1].overtimeMinutes = 60;
    const pay = computePay({ monthlyMinor: SALARY, month: MONTH, days: d, paidLeaveLeft: 12, overtimeRate: 1, shiftMinutes: SHIFT }, '2026-11-02');
    expect(pay.earnedSoFarMinor).toBe(Math.round(SALARY / 25) + 10_000);
  });

  it('hoursText reads as hours and minutes', () => {
    expect(hoursText(195)).toBe('3h 15m');
    expect(hoursText(60)).toBe('1h');
    expect(hoursText(45)).toBe('45m');
    expect(hoursText(0)).toBe('0h');
  });
});
