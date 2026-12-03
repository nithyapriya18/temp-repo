// Pay types: monthly salary, a rate for each day worked, or a rate for each hour from the punches.
import { describe, expect, it } from 'vitest';
import { asPayType, computePay, datesOfMonth, paidMinutes, payText, weekday, type PayInput } from '../src/lib/rules.js';

// November 2026: Sundays off, 25 working days.
const MONTH = '2026-11';
type Day = PayInput['days'][number];
const month = (each: (date: string, i: number) => Partial<Day> = () => ({})): Day[] => {
  let i = 0;
  return datesOfMonth(MONTH).map((date) => (weekday(date) === 0 ? { date, status: 'Off' as const } : { date, status: 'Present' as const, ...each(date, i++) }));
};
const pay = (input: Partial<PayInput> & Pick<PayInput, 'monthlyMinor' | 'days'>) => computePay({ month: MONTH, paidLeaveLeft: 0, ...input });

describe('pay type helpers', () => {
  it('reads a stored pay type, falling back to Monthly', () => {
    expect(asPayType('Daily')).toBe('Daily');
    expect(asPayType('Hourly')).toBe('Hourly');
    expect(asPayType(null)).toBe('Monthly');
    expect(asPayType('Weekly')).toBe('Monthly');
  });

  it('says the pay in words', () => {
    expect(payText(1_800_000, 'Monthly')).toBe('₹18,000 a month');
    expect(payText(70_000, 'Daily')).toBe('₹700 a day');
    expect(payText(9_000, 'Hourly')).toBe('₹90 an hour');
  });

  it('counts paid minutes from In to Out, less a punched lunch', () => {
    expect(paidMinutes({ timeIn: '09:00', lunchOut: '13:00', lunchIn: '13:45', timeOut: '18:00' })).toBe(495);
    expect(paidMinutes({ timeIn: '09:00', timeOut: '18:00' })).toBe(540);
    // Lunch out with no return isn't a break we can measure: the whole day counts.
    expect(paidMinutes({ timeIn: '09:00', lunchOut: '13:00', timeOut: '18:00' })).toBe(540);
    expect(paidMinutes({ timeIn: '09:00' })).toBe(0);
    expect(paidMinutes({ timeIn: '09:00', timeOut: '08:00' })).toBe(0);
  });
});

describe('daily pay', () => {
  it('pays the rate for every working day present', () => {
    const p = pay({ monthlyMinor: 70_000, payType: 'Daily', days: month() });
    expect(p).toMatchObject({ payType: 'Daily', grossMinor: 1_750_000, workingDays: 25, paidDays: 25, unpaidDays: 0, unpaidDeductionMinor: 0, netMinor: 1_750_000 });
  });

  it('takes the rate off for each absent day', () => {
    const p = pay({ monthlyMinor: 70_000, payType: 'Daily', days: month((_, i) => (i < 3 ? { status: 'Absent' } : {})) });
    expect(p.paidDays).toBe(22);
    expect(p.grossMinor - p.unpaidDeductionMinor).toBe(22 * 70_000);
    expect(p.netMinor).toBe(1_540_000);
  });

  it('doesn’t pay a holiday (a monthly salary would)', () => {
    const days = month((date) => (date === '2026-11-14' ? { status: 'Holiday', dayOff: true } : {}));
    expect(pay({ monthlyMinor: 70_000, payType: 'Daily', days }).netMinor).toBe(24 * 70_000);
    expect(pay({ monthlyMinor: 1_750_000, days }).netMinor).toBe(1_750_000);
  });

  it('pays only from the joining date', () => {
    // 16 to 30 November: 15 days less two Sundays.
    expect(pay({ monthlyMinor: 70_000, payType: 'Daily', days: month(), joiningDate: '2026-11-16' }).netMinor).toBe(13 * 70_000);
  });

  it('pays overtime at the day rate over the shift length', () => {
    const p = pay({ monthlyMinor: 70_000, payType: 'Daily', days: month((_, i) => (i === 0 ? { overtimeMinutes: 120 } : {})), overtimeRate: 1.5, shiftMinutes: 540 });
    expect(p.overtimeMinor).toBe(Math.round((70_000 * 120 * 1.5) / 540)); // 23,333
  });

  it('checks the ESI limit against a full month at the day rate', () => {
    expect(pay({ monthlyMinor: 80_000, payType: 'Daily', days: month(), esi: true }).esiMinor).toBe(15_000); // ₹20,000 a month
    expect(pay({ monthlyMinor: 90_000, payType: 'Daily', days: month(), esi: true }).esiMinor).toBe(0); // ₹22,500 a month
  });
});

describe('hourly pay', () => {
  it('pays every minute worked at the rate, with no unpaid days', () => {
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month(() => ({ workedMinutes: 480 })) });
    expect(p).toMatchObject({ payType: 'Hourly', workedMinutes: 25 * 480, grossMinor: 2_000_000, paidDays: 25, unpaidDays: 0, unpaidDeductionMinor: 0, overtimeMinor: 0, netMinor: 2_000_000 });
  });

  it('pays nothing for a day with no punches, even a Present or Leave mark', () => {
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month((_, i) => (i === 0 ? { status: 'Leave' } : i === 1 ? {} : { workedMinutes: 480 })) });
    expect(p.workedMinutes).toBe(23 * 480);
    expect(p.paidDays).toBe(23);
    expect(p.leaveUsed).toBe(1);
    expect(p.netMinor).toBe(Math.round((10_000 * 23 * 480) / 60));
  });

  it('pays overtime minutes at the overtime rate instead of the normal rate (never twice)', () => {
    const days = month((_, i) => (i === 0 ? { workedMinutes: 600, overtimeMinutes: 60 } : {}));
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days, overtimeRate: 1.5 });
    expect(p.grossMinor).toBe(90_000); // 9 hours
    expect(p.overtimeMinor).toBe(15_000); // 1 hour at 1.5×
    expect(p.workedMinutes).toBe(600);
    // "Record only" still pays the hour at the normal rate: time worked is time paid.
    expect(pay({ monthlyMinor: 10_000, payType: 'Hourly', days, overtimeRate: 0 }).overtimeMinor).toBe(10_000);
  });

  it('pays work on the weekly off (all of it overtime)', () => {
    const days = month();
    const sunday = days.findIndex((d) => d.status === 'Off');
    days[sunday] = { ...days[sunday], workedMinutes: 240, overtimeMinutes: 240, dayOff: true };
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days, overtimeRate: 2 });
    expect(p.grossMinor).toBe(0);
    expect(p.overtimeMinor).toBe(80_000);
  });

  it('doesn’t pay hours before the joining date', () => {
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month(() => ({ workedMinutes: 480 })), joiningDate: '2026-11-16' });
    expect(p.workedMinutes).toBe(13 * 480);
  });

  it('shares allowances by days with hours over working days', () => {
    const p = pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month((_, i) => (i < 20 ? { workedMinutes: 480 } : {})), allowances: [{ name: 'Travel', amountMinor: 100_000 }] });
    expect(p.allowanceLines).toEqual([{ name: 'Travel', amountMinor: 80_000 }]);
    expect(p.netMinor).toBe(Math.round((10_000 * 20 * 480) / 60) + 80_000);
    expect(p.earnedSoFarMinor).toBe(p.grossMinor + p.allowanceMinor);
  });

  it('takes PF on pay for hours (capped) and ESI on what the month paid', () => {
    expect(pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month(() => ({ workedMinutes: 480 })), pf: true }).pfMinor).toBe(180_000);
    // 15 days × 8 hours × ₹100 = ₹12,000: under the ESI limit, so 0.75% (₹90) is taken.
    const part = pay({ monthlyMinor: 10_000, payType: 'Hourly', days: month((_, i) => (i < 15 ? { workedMinutes: 480 } : {})), esi: true });
    expect(part).toMatchObject({ grossMinor: 1_200_000, esiMinor: 9_000, esiEmployerMinor: 39_000 });
    // A full month at ₹25,000 is above it.
    expect(pay({ monthlyMinor: 12_500, payType: 'Hourly', days: month(() => ({ workedMinutes: 480 })), esi: true }).esiMinor).toBe(0);
  });

  it('takes professional tax once the month’s pay reaches ₹25,000', () => {
    expect(pay({ monthlyMinor: 12_500, payType: 'Hourly', days: month(() => ({ workedMinutes: 480 })) }).professionalTaxMinor).toBe(20_000);
  });
});

describe('monthly pay is unchanged', () => {
  it('reports its pay type and no hours', () => {
    expect(pay({ monthlyMinor: 1_400_000, days: month() })).toMatchObject({ payType: 'Monthly', workedMinutes: 0, netMinor: 1_400_000 });
  });
});
