import { describe, expect, it } from 'vitest';
import { dayWords, earliestLeftOn, leftOnProblem, checkPlace, computePay, datesOfMonth, dayStatus, isLate, normaliseMobile, professionalTaxMinor, type DayStatus } from '../src/lib/rules.js';

const base = { today: '2026-12-01', weeklyOff: 0, shiftStart: '09:30', graceMinutes: 10 };

describe('dayStatus', () => {
  it('owner mark wins over the punch', () => expect(dayStatus({ ...base, date: '2026-12-01', timeIn: '09:00', mark: 'Leave' })).toBe('Leave'));
  it('on time within grace', () => expect(dayStatus({ ...base, date: '2026-12-01', timeIn: '09:40' })).toBe('Present'));
  it('late after grace', () => expect(dayStatus({ ...base, date: '2026-12-01', timeIn: '09:41' })).toBe('Late'));
  it('weekly off', () => expect(dayStatus({ ...base, date: '2026-11-29' })).toBe('Off')); // a Sunday
  it('past day with nothing is absent', () => expect(dayStatus({ ...base, date: '2026-11-30' })).toBe('Absent'));
  it('today with nothing is not yet', () => expect(dayStatus({ ...base, date: '2026-12-01' })).toBe('NotYet'));
});

describe('isLate', () => {
  it('handles hours', () => { expect(isLate('10:05', '09:55', 10)).toBe(false); expect(isLate('10:06', '09:55', 10)).toBe(true); });
});

function month(statusFor: (date: string) => DayStatus) {
  return datesOfMonth('2026-11').map((date) => ({ date, status: new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? ('Off' as DayStatus) : statusFor(date) }));
}

describe('computePay', () => {
  it('full month is full pay', () => {
    const pay = computePay({ monthlyMinor: 1_400_000, month: '2026-11', days: month(() => 'Present'), paidLeaveLeft: 12 });
    expect(pay.workingDays).toBe(25);
    expect(pay.netMinor).toBe(1_400_000);
  });
  it('one absent day is one day unpaid', () => {
    const pay = computePay({ monthlyMinor: 1_400_000, month: '2026-11', days: month((d) => (d === '2026-11-13' ? 'Absent' : 'Present')), paidLeaveLeft: 12 });
    expect(pay.unpaidDays).toBe(1);
    expect(pay.netMinor).toBe(1_400_000 - 56_000);
  });
  it('leave is paid until the allowance runs out', () => {
    const leave = new Set(['2026-11-02', '2026-11-03', '2026-11-04']);
    const pay = computePay({ monthlyMinor: 1_400_000, month: '2026-11', days: month((d) => (leave.has(d) ? 'Leave' : 'Present')), paidLeaveLeft: 2 });
    expect(pay.unpaidDays).toBe(1);
    expect(pay.leaveUsed).toBe(3);
  });
  it('professional tax from Rs 25,000', () => {
    expect(professionalTaxMinor(2_499_900, '2026-11')).toBe(0);
    expect(professionalTaxMinor(2_500_000, '2026-11')).toBe(20_000);
    expect(professionalTaxMinor(2_500_000, '2027-02')).toBe(30_000);
  });
  it('earned so far counts only days up to today', () => {
    const pay = computePay({ monthlyMinor: 2_600_000, month: '2026-11', days: month((d) => (d <= '2026-11-03' ? 'Present' : 'NotYet')), paidLeaveLeft: 12 }, '2026-11-03');
    expect(pay.earnedSoFarMinor).toBe(Math.round((2_600_000 * 2) / 25)); // 1 Nov 2026 is a Sunday
  });
  it('joining mid-month pays the share', () => {
    const pay = computePay({ monthlyMinor: 2_500_000, month: '2026-11', days: month(() => 'Present'), paidLeaveLeft: 12, joiningDate: '2026-11-16' });
    expect(pay.workingDays).toBe(13);
  });
  it('leaving mid-month pays up to the day they left; the days after are not absences', () => {
    // Left on Sat 14 Nov: 12 working days (Sundays 1 and 8 are off). After that nobody punches, so the days read Absent.
    const days = month((d) => (d <= '2026-11-14' ? 'Present' : 'Absent'));
    const pay = computePay({ monthlyMinor: 2_500_000, month: '2026-11', days, paidLeaveLeft: 12, leftOn: '2026-11-14', allowances: [{ name: 'Travel', amountMinor: 250_000 }] });
    expect(pay.workingDays).toBe(12);
    expect(pay.unpaidDays).toBe(0);
    expect(pay.grossMinor).toBe(1_200_000);
    expect(pay.allowanceMinor).toBe(120_000);
    // A day rate pays the days on the books only.
    expect(computePay({ monthlyMinor: 100_000, payType: 'Daily', month: '2026-11', days, paidLeaveLeft: 0, leftOn: '2026-11-14' }).grossMinor).toBe(1_200_000);
    // Hourly: hours after the day they left aren't paid (none should exist, but a stray punch shouldn't count).
    const hourly = computePay({ monthlyMinor: 10_000, payType: 'Hourly', month: '2026-11', days: days.map((d) => ({ ...d, workedMinutes: d.status === 'Off' ? 0 : 480 })), paidLeaveLeft: 0, leftOn: '2026-11-14' });
    expect(hourly.workedMinutes).toBe(12 * 480);
  });
  it('days off the books arrive from the month grid as Off: they still count in the month, so joining on the 16th pays 13 of 25 days', () => {
    // What monthDays hands over: before joining (and after leaving) reads Off and is flagged notEmployed. Before the
    // fix those Off days fell out of the month's working days too, so a mid-month joiner was paid the whole month.
    const sunday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;
    const days = datesOfMonth('2026-11').map((date) => (date < '2026-11-16'
      ? { date, status: 'Off' as DayStatus, notEmployed: true, dayOff: sunday(date) || undefined }
      : { date, status: (sunday(date) ? 'Off' : 'Present') as DayStatus, dayOff: sunday(date) || undefined }));
    const pay = computePay({ monthlyMinor: 2_500_000, month: '2026-11', days, paidLeaveLeft: 12, joiningDate: '2026-11-16', allowances: [{ name: 'Food', amountMinor: 250_000 }] });
    expect(pay).toMatchObject({ workingDays: 13, paidDays: 13, unpaidDays: 0, grossMinor: 1_300_000, allowanceMinor: 130_000 });
    // A day rate: the 13 days at the rate, not the rate times 13 over 13.
    expect(computePay({ monthlyMinor: 100_000, payType: 'Daily', month: '2026-11', days, paidLeaveLeft: 0, joiningDate: '2026-11-16' }).grossMinor).toBe(1_300_000);
    // Leaving on Sat 14 Nov, with the days after flagged the same way: 12 of 25.
    const leaver = datesOfMonth('2026-11').map((date) => (date > '2026-11-14'
      ? { date, status: 'Off' as DayStatus, notEmployed: true, dayOff: sunday(date) || undefined }
      : { date, status: (sunday(date) ? 'Off' : 'Present') as DayStatus, dayOff: sunday(date) || undefined }));
    expect(computePay({ monthlyMinor: 2_500_000, month: '2026-11', days: leaver, paidLeaveLeft: 12, leftOn: '2026-11-14' })).toMatchObject({ workingDays: 12, unpaidDays: 0, grossMinor: 1_200_000 });
  });
  it('joining and leaving in the same month pays only the days between', () => {
    const pay = computePay({ monthlyMinor: 2_500_000, month: '2026-11', days: month(() => 'Present'), paidLeaveLeft: 12, joiningDate: '2026-11-09', leftOn: '2026-11-21' });
    expect(pay.workingDays).toBe(12); // 9 to 21 Nov, less Sunday 15
    expect(pay.grossMinor).toBe(1_200_000);
  });
});

describe('checkPlace', () => {
  const shop = { latitude: 12.9255, longitude: 77.5937 };
  it('inside', () => expect(checkPlace({ latitude: 12.9257, longitude: 77.5937, accuracy: 20 }, shop, 100).result).toBe('inside'));
  it('outside', () => expect(checkPlace({ latitude: 12.935, longitude: 77.5937, accuracy: 20 }, shop, 100).result).toBe('outside'));
  it('too rough', () => expect(checkPlace({ latitude: 12.9255, longitude: 77.5937, accuracy: 500 }, shop, 100).result).toBe('too-rough'));
});

describe('the last day at work', () => {
  it('earliest is the later of joining and the end of the last saved month (a year boundary too)', () => {
    expect(earliestLeftOn(null, null)).toBeNull();
    expect(earliestLeftOn('2026-03-09', null)).toBe('2026-03-09');
    expect(earliestLeftOn(null, '2026-02')).toBe('2026-02-28');
    expect(earliestLeftOn(null, '2024-02')).toBe('2024-02-29');
    expect(earliestLeftOn(null, '2025-12')).toBe('2025-12-31');
    expect(earliestLeftOn('2026-01-05', '2025-12')).toBe('2026-01-05');
    expect(earliestLeftOn('2025-06-01', '2025-12')).toBe('2025-12-31');
  });
  it('says why a day can’t be used', () => {
    const ctx = { today: '2026-12-04', joiningDate: '2026-03-09', lastSavedMonth: '2026-10', firstName: 'Ravi' };
    expect(leftOnProblem('2026-11-01', ctx)).toBeNull();
    expect(leftOnProblem('2026-10-31', ctx)).toBeNull();
    expect(leftOnProblem('2026-12-04', ctx)).toBeNull();
    expect(leftOnProblem('2026-12-05', ctx)).toBe('The last day can’t be after today.');
    expect(leftOnProblem('2026-10-30', ctx)).toBe('Ravi’s payslip for October 2026 is already saved and pays the whole month. Pick 31 Oct 2026 or later.');
    expect(leftOnProblem('2026-03-08', { ...ctx, lastSavedMonth: null })).toBe('Ravi joined on 9 Mar 2026. Pick that day or later.');
    expect(leftOnProblem('2026-02-30', ctx)).toBe('Pick the last day they worked.');
    expect(dayWords('2026-01-07')).toBe('7 Jan 2026');
  });
});

describe('normaliseMobile', () => {
  it('accepts common forms', () => {
    expect(normaliseMobile('+91 98450 12345')).toBe('9845012345');
    expect(normaliseMobile('09845012345')).toBe('9845012345');
    expect(normaliseMobile('12345')).toBeNull();
  });
});
