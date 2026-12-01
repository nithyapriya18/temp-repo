import { describe, expect, it } from 'vitest';
import { checkPlace, computePay, datesOfMonth, dayStatus, isLate, normaliseMobile, professionalTaxMinor, type DayStatus } from '../src/lib/rules.js';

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
});

describe('checkPlace', () => {
  const shop = { latitude: 12.9255, longitude: 77.5937 };
  it('inside', () => expect(checkPlace({ latitude: 12.9257, longitude: 77.5937, accuracy: 20 }, shop, 100).result).toBe('inside'));
  it('outside', () => expect(checkPlace({ latitude: 12.935, longitude: 77.5937, accuracy: 20 }, shop, 100).result).toBe('outside'));
  it('too rough', () => expect(checkPlace({ latitude: 12.9255, longitude: 77.5937, accuracy: 500 }, shop, 100).result).toBe('too-rough'));
});

describe('normaliseMobile', () => {
  it('accepts common forms', () => {
    expect(normaliseMobile('+91 98450 12345')).toBe('9845012345');
    expect(normaliseMobile('09845012345')).toBe('9845012345');
    expect(normaliseMobile('12345')).toBeNull();
  });
});
