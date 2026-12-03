// A date or month sent to the API must be a real one, not only look like one.
import { describe, expect, it } from 'vitest';
import { isRealDate, isRealMonth } from '../src/lib/rules.js';
import { isoDate, isoMonth } from '../src/lib/validate.js';

describe('real dates and months', () => {
  it('accepts real days, including 29 Feb in a leap year and the last day of each month', () => {
    for (const d of ['2026-01-31', '2026-02-28', '2028-02-29', '2026-04-30', '2026-12-31', '1995-06-01']) expect(isRealDate(d), d).toBe(true);
  });

  it('refuses days that are not on the calendar, bad shapes and far-off years', () => {
    for (const d of ['2026-02-29', '2026-02-30', '2026-11-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-05', '2026-01-5', '20260105',
      '2026-01-05T00:00', ' 2026-01-05', '0001-01-01', '2100-01-01', '', 'today']) expect(isRealDate(d), d).toBe(false);
  });

  it('months run 01 to 12', () => {
    for (const m of ['2026-01', '2026-12', '1999-07']) expect(isRealMonth(m), m).toBe(true);
    for (const m of ['2026-00', '2026-13', '2026-1', '2026-012', '2026-01-01', '3026-01', '']) expect(isRealMonth(m), m).toBe(false);
  });

  it('the shared request schemas use the same rules', () => {
    expect(isoDate.safeParse('2026-11-30').success).toBe(true);
    expect(isoDate.safeParse('2026-11-31').success).toBe(false);
    expect(isoDate.safeParse(20261130).success).toBe(false);
    expect(isoMonth.safeParse('2026-11').success).toBe(true);
    expect(isoMonth.safeParse('2026-13').success).toBe(false);
  });
});
