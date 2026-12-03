// Allowances: fixed monthly amounts on top of the salary, paid in the same share as the salary.
import { describe, expect, it } from 'vitest';
import { allowanceList, allowanceShares, computePay, datesOfMonth, weekday, type Allowance } from '../src/lib/rules.js';

// November 2026: Sundays off, 25 working days.
const MONTH = '2026-11';
const days = (absent = 0) => {
  let left = absent;
  return datesOfMonth(MONTH).map((date) => {
    if (weekday(date) === 0) return { date, status: 'Off' as const };
    if (left > 0) { left--; return { date, status: 'Absent' as const }; }
    return { date, status: 'Present' as const };
  });
};
const TRAVEL: Allowance = { name: 'Travel', amountMinor: 100_000 };
const FOOD: Allowance = { name: 'Food', amountMinor: 50_000 };
const pay = (monthlyMinor: number, allowances: Allowance[], opts: { absent?: number; pf?: boolean; esi?: boolean; joiningDate?: string } = {}, upTo?: string) =>
  computePay({ monthlyMinor, month: MONTH, days: days(opts.absent), paidLeaveLeft: 0, allowances, pf: opts.pf, esi: opts.esi, joiningDate: opts.joiningDate }, upTo);

describe('allowance list', () => {
  it('keeps clean entries only: trimmed names, whole positive paise, at most six', () => {
    expect(allowanceList(null)).toEqual([]);
    expect(allowanceList('Travel')).toEqual([]);
    expect(allowanceList([{ name: ' Travel ', amountMinor: 100_000 }, { name: '', amountMinor: 5 }, { name: 'Food', amountMinor: -1 }, { name: 'Tea', amountMinor: 1.5 }, null, { amountMinor: 100 }]))
      .toEqual([{ name: 'Travel', amountMinor: 100_000 }]);
    expect(allowanceList(Array.from({ length: 8 }, (_, i) => ({ name: `A${i}`, amountMinor: 100 })))).toHaveLength(6);
  });

  it('shares each allowance by paid days over working days, and drops a zero share', () => {
    expect(allowanceShares([TRAVEL, FOOD], 20, 25)).toEqual([{ name: 'Travel', amountMinor: 80_000 }, { name: 'Food', amountMinor: 40_000 }]);
    expect(allowanceShares([{ name: 'Odd', amountMinor: 100_001 }], 1, 3)).toEqual([{ name: 'Odd', amountMinor: 33_334 }]);
    expect(allowanceShares([TRAVEL], 0, 25)).toEqual([]);
    expect(allowanceShares([TRAVEL], 10, 0)).toEqual([]);
  });
});

describe('allowances in the salary', () => {
  it('are paid in full on top of the salary for a full month, each by name', () => {
    const p = pay(1_400_000, [TRAVEL, FOOD]);
    expect(p.allowanceMinor).toBe(150_000);
    expect(p.allowanceLines).toEqual([TRAVEL, FOOD]);
    expect(p.netMinor).toBe(1_550_000);
  });

  it('nothing changes without allowances', () => {
    const p = pay(1_400_000, []);
    expect(p).toMatchObject({ allowanceMinor: 0, allowanceLines: [], netMinor: 1_400_000 });
  });

  it('an unpaid day cuts them the same way it cuts the salary', () => {
    // 5 absent of 25: 20/25 paid.
    const p = pay(1_400_000, [TRAVEL, FOOD], { absent: 5 });
    expect(p.allowanceLines).toEqual([{ name: 'Travel', amountMinor: 80_000 }, { name: 'Food', amountMinor: 40_000 }]);
    expect(p.netMinor).toBe(1_400_000 - 280_000 + 120_000);
  });

  it('someone who joined mid-month gets the share for the days since joining', () => {
    // From Mon 16 Nov: 13 working days of 25 (Sundays 22 and 29 off).
    const p = pay(1_400_000, [{ name: 'Travel', amountMinor: 250_000 }], { joiningDate: '2026-11-16' });
    expect(p.workingDays).toBe(13);
    expect(p.allowanceMinor).toBe(130_000);
  });

  it('PF is on the salary only; ESI counts allowances as wages', () => {
    const p = pay(1_400_000, [{ name: 'Travel', amountMinor: 200_000 }], { pf: true, esi: true });
    expect(p.pfMinor).toBe(168_000); // 12% of ₹14,000, travel left out
    expect(p.esiMinor).toBe(12_000); // 0.75% of ₹16,000
    expect(p.netMinor).toBe(1_600_000 - 168_000 - 12_000);
  });

  it('allowances can take a person over the ₹21,000 ESI limit', () => {
    expect(pay(2_000_000, [], { esi: true }).esiMinor).toBe(15_000);
    expect(pay(2_000_000, [{ name: 'Travel', amountMinor: 150_000 }], { esi: true })).toMatchObject({ esiMinor: 0, esiEmployerMinor: 0 });
  });

  it('allowances count towards the professional tax slab', () => {
    expect(pay(2_400_000, []).professionalTaxMinor).toBe(0);
    expect(pay(2_400_000, [{ name: 'Food', amountMinor: 100_000 }]).professionalTaxMinor).toBe(20_000);
  });

  it('"earned so far" includes the allowance share for days worked so far', () => {
    // Up to Sat 14 Nov: 12 working days paid.
    const p = pay(2_500_000, [{ name: 'Travel', amountMinor: 250_000 }], {}, '2026-11-14');
    expect(p.earnedSoFarMinor).toBe(Math.round((2_750_000 * 12) / 25));
  });
});
