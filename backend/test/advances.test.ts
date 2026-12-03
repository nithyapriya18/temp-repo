import { describe, expect, it } from 'vitest';
import { advanceBalance, advanceDeductions, nextMonth, repaymentSchedule, type AdvanceInput } from '../src/lib/rules.js';

const adv = (over: Partial<AdvanceInput> = {}): AdvanceInput => ({ id: 'a1', amountMinor: 1_000_000, monthlyRepayMinor: 300_000, startMonth: '2026-12', repaidMinor: 0, ...over });

describe('nextMonth', () => {
  it('rolls over the year', () => { expect(nextMonth('2026-12')).toBe('2027-01'); expect(nextMonth('2026-01', 2)).toBe('2026-03'); expect(nextMonth('2026-03', -3)).toBe('2025-12'); });
});

describe('advanceBalance', () => {
  it('is what is left, never below zero', () => {
    expect(advanceBalance(adv({ repaidMinor: 300_000 }))).toBe(700_000);
    expect(advanceBalance(adv({ repaidMinor: 2_000_000 }))).toBe(0);
  });
});

describe('repaymentSchedule', () => {
  it('splits Rs 10,000 at Rs 3,000 a month into 3,3,3,1', () => {
    expect(repaymentSchedule(adv(), '2026-12')).toEqual([
      { month: '2026-12', amountMinor: 300_000 }, { month: '2027-01', amountMinor: 300_000 },
      { month: '2027-02', amountMinor: 300_000 }, { month: '2027-03', amountMinor: 100_000 }]);
  });
  it('starts no earlier than the start month', () => expect(repaymentSchedule(adv({ startMonth: '2027-02' }), '2026-12')[0].month).toBe('2027-02'));
  it('continues from the current month after some is repaid', () => {
    const s = repaymentSchedule(adv({ repaidMinor: 600_000 }), '2027-02');
    expect(s).toEqual([{ month: '2027-02', amountMinor: 300_000 }, { month: '2027-03', amountMinor: 100_000 }]);
  });
  it('is empty when repaid or when the monthly amount is zero', () => {
    expect(repaymentSchedule(adv({ repaidMinor: 1_000_000 }), '2026-12')).toEqual([]);
    expect(repaymentSchedule(adv({ monthlyRepayMinor: 0 }), '2026-12')).toEqual([]);
  });
});

describe('advanceDeductions', () => {
  it('takes the monthly amount once the start month arrives', () => {
    expect(advanceDeductions([adv()], '2026-11', 1_400_000).totalMinor).toBe(0);
    expect(advanceDeductions([adv()], '2026-12', 1_400_000)).toEqual({ lines: [{ advanceId: 'a1', amountMinor: 300_000 }], totalMinor: 300_000 });
  });
  it('takes only the balance in the last month', () => expect(advanceDeductions([adv({ repaidMinor: 900_000 })], '2027-03', 1_400_000).totalMinor).toBe(100_000));
  it('adds up several advances, oldest first', () => {
    const r = advanceDeductions([adv(), adv({ id: 'a2', amountMinor: 200_000, monthlyRepayMinor: 100_000 })], '2026-12', 1_400_000);
    expect(r.lines.map((l) => l.advanceId)).toEqual(['a1', 'a2']);
    expect(r.totalMinor).toBe(400_000);
  });
  it('never takes more than the pay available, so take-home is never negative', () => {
    const r = advanceDeductions([adv(), adv({ id: 'a2' })], '2026-12', 450_000);
    expect(r.lines).toEqual([{ advanceId: 'a1', amountMinor: 300_000 }, { advanceId: 'a2', amountMinor: 150_000 }]);
    expect(advanceDeductions([adv()], '2026-12', 0).totalMinor).toBe(0);
    expect(advanceDeductions([adv()], '2026-12', -500).totalMinor).toBe(0);
  });
});
