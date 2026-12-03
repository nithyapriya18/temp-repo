// PF and ESI: what is taken from a salary and what the employer pays on top.
import { describe, expect, it } from 'vitest';
import { computePay, datesOfMonth, esiMinor, pfMinor, weekday } from '../src/lib/rules.js';

// November 2026: Sundays off, 25 working days.
const MONTH = '2026-11';
const days = (absent = 0, overtimeOn: string[] = []) => {
  let left = absent;
  return datesOfMonth(MONTH).map((date) => {
    if (weekday(date) === 0) return { date, status: 'Off' as const };
    const ot = overtimeOn.includes(date) ? 120 : 0;
    if (left > 0) { left--; return { date, status: 'Absent' as const }; }
    return { date, status: 'Present' as const, ...(ot ? { overtimeMinutes: ot } : {}) };
  });
};
const pay = (monthlyMinor: number, opts: { pf?: boolean; esi?: boolean; absent?: number; ot?: string[]; rate?: number } = {}) =>
  computePay({ monthlyMinor, month: MONTH, days: days(opts.absent, opts.ot), paidLeaveLeft: 0, pf: opts.pf, esi: opts.esi, overtimeRate: opts.rate ?? 0, shiftMinutes: 540 });

describe('PF', () => {
  it('is 12% of earned salary, rounded to the rupee, for employee and employer alike', () => {
    expect(pfMinor(1_200_000)).toEqual({ employee: 144_000, employer: 144_000 });
    expect(pfMinor(1_234_567)).toEqual({ employee: 148_100, employer: 148_100 }); // 1481.48 → 1481
  });

  it('stops at the ₹15,000 wage ceiling (₹1,800 at most), and is nothing on no pay', () => {
    expect(pfMinor(1_500_000).employee).toBe(180_000);
    expect(pfMinor(5_000_000).employee).toBe(180_000);
    expect(pfMinor(0).employee).toBe(0);
    expect(pfMinor(-5).employee).toBe(0);
  });
});

describe('ESI', () => {
  it('is 0.75% (employee) and 3.25% (employer) of wages, each rounded up to the rupee', () => {
    expect(esiMinor(1_400_000, 1_400_000)).toEqual({ employee: 10_500, employer: 45_500 });
    expect(esiMinor(1_800_000, 1_234_500)).toEqual({ employee: 9_300, employer: 40_200 }); // 92.59 → 93, 401.21 → 402
  });

  it('applies up to a ₹21,000 monthly salary, not above, and float noise never adds a rupee', () => {
    expect(esiMinor(2_100_000, 2_100_000).employee).toBe(15_800); // 157.5 → 158
    expect(esiMinor(2_100_100, 2_100_100)).toEqual({ employee: 0, employer: 0 });
    expect(esiMinor(2_000_000, 2_000_000).employee).toBe(15_000); // exactly 150, not 151
    expect(esiMinor(1_400_000, 0)).toEqual({ employee: 0, employer: 0 });
  });
});

describe('salary with PF and ESI', () => {
  it('both off (the default): nothing is taken', () => {
    const p = pay(1_400_000);
    expect(p).toMatchObject({ pfMinor: 0, esiMinor: 0, pfEmployerMinor: 0, esiEmployerMinor: 0, netMinor: 1_400_000 });
  });

  it('₹14,000 present all month: PF ₹1,680 and ESI ₹105 come off; the employer pays ₹1,680 + ₹455 on top', () => {
    const p = pay(1_400_000, { pf: true, esi: true });
    expect(p).toMatchObject({ pfMinor: 168_000, esiMinor: 10_500, pfEmployerMinor: 168_000, esiEmployerMinor: 45_500 });
    expect(p.netMinor).toBe(1_400_000 - 168_000 - 10_500);
  });

  it('works on earned pay: 5 unpaid days of 25 lower both', () => {
    const p = pay(1_400_000, { pf: true, esi: true, absent: 5 });
    expect(p.unpaidDeductionMinor).toBe(280_000);
    expect(p.pfMinor).toBe(134_400); // 12% of 11,200
    expect(p.esiMinor).toBe(8_400); // 0.75% of 11,200
    expect(p.netMinor).toBe(1_120_000 - 134_400 - 8_400);
  });

  it('₹26,000: PF at the cap and no ESI (above the limit); professional tax still comes off', () => {
    const p = pay(2_600_000, { pf: true, esi: true });
    expect(p).toMatchObject({ pfMinor: 180_000, esiMinor: 0, professionalTaxMinor: 20_000 });
    expect(p.netMinor).toBe(2_600_000 - 180_000 - 20_000);
  });

  it('overtime counts for ESI but not for PF', () => {
    const ot = datesOfMonth(MONTH).filter((d) => weekday(d) !== 0).slice(0, 5); // 5 × 2h = 10h at 1×
    const p = pay(1_350_000, { pf: true, esi: true, ot, rate: 1 });
    expect(p.overtimeMinor).toBeGreaterThan(0);
    expect(p.pfMinor).toBe(162_000); // 12% of 13,500, overtime left out
    expect(p.esiMinor).toBe(Math.ceil((1_350_000 + p.overtimeMinor) * 0.0075 / 100 - 1e-6) * 100);
  });

  it('a person left out (pf / esi false) pays neither, and pay never goes below zero', () => {
    expect(pay(1_400_000, { pf: false, esi: true })).toMatchObject({ pfMinor: 0, esiMinor: 10_500 });
    const none = pay(1_400_000, { pf: true, esi: true, absent: 25 });
    expect(none).toMatchObject({ pfMinor: 0, esiMinor: 0, netMinor: 0 });
  });
});
