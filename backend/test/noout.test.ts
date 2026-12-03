// Days with an In and no Out: when the owner should add the Out, and the wording on Month and Salaries.
import { describe, expect, it } from 'vitest';
import { outMissing, stillInFromYesterday } from '../src/lib/rules.js';
import { noOutLine, noOutPayNote, shortDay } from '../../frontend/src/stillin';

const DAY = { start: '09:30', minutes: 540 };
const NIGHT = { start: '22:00', minutes: 480 };
const EARLY = { start: '04:00', minutes: 480 };
// Today is Thursday 12 Nov 2026; yesterday is Wednesday the 11th.
const base = { today: '2026-11-12', now: '11:00', shift: DAY, status: 'Present' as const, timeIn: '09:35', timeOut: null };

describe('outMissing', () => {
  it('flags a worked past day with an In and no Out', () => {
    expect(outMissing({ ...base, date: '2026-11-10' })).toBe(true);
    expect(outMissing({ ...base, date: '2026-11-10', status: 'Late' })).toBe(true);
    expect(outMissing({ ...base, date: '2026-11-10', status: 'HalfDay' })).toBe(true);
  });

  it('leaves alone a day with its Out, no In, today, or one the owner marked as not worked', () => {
    expect(outMissing({ ...base, date: '2026-11-10', timeOut: '18:30' })).toBe(false);
    expect(outMissing({ ...base, date: '2026-11-10', timeIn: null })).toBe(false);
    expect(outMissing({ ...base, date: '2026-11-12' })).toBe(false);
    for (const status of ['Leave', 'Absent', 'Off', 'Holiday', 'NotYet'] as const) expect(outMissing({ ...base, date: '2026-11-10', status })).toBe(false);
  });

  it('yesterday on a day shift: not while the phone can still close it (before 05:00 or the shift start)', () => {
    const y = { ...base, date: '2026-11-11' };
    expect(outMissing({ ...y, now: '01:30' })).toBe(false);
    expect(outMissing({ ...y, now: '04:59' })).toBe(false);
    expect(outMissing({ ...y, now: '05:00' })).toBe(true);
    // A 04:00 bakery shift closes the window at 04:00.
    expect(outMissing({ ...y, shift: EARLY, now: '03:59' })).toBe(false);
    expect(outMissing({ ...y, shift: EARLY, now: '04:00' })).toBe(true);
  });

  it('yesterday on a day shift: at once when they punch In today, since the phone stops offering that Out', () => {
    const y = { ...base, date: '2026-11-11' };
    expect(outMissing({ ...y, now: '04:20', todayIn: '04:15' })).toBe(true);
    expect(outMissing({ ...y, now: '04:20', todayIn: null })).toBe(false);
    // The Still in card uses the same rule, so the person moves from that card to Month, never off both.
    expect(stillInFromYesterday({ now: '04:20', shift: DAY, yesterdayIn: '09:35', todayIn: '04:15' })).toBe(false);
    expect(stillInFromYesterday({ now: '04:20', shift: DAY, yesterdayIn: '09:35' })).toBe(true);
    // A night shift's early hours sit on yesterday's date: a punch dated today doesn't close it before the split.
    expect(outMissing({ ...y, shift: NIGHT, timeIn: '22:05', now: '07:00', todayIn: '06:55' })).toBe(false);
  });

  it('every hour of the early morning, a day-shift person with yesterday open is on exactly one of Still in or Month', () => {
    for (let h = 0; h < 12; h++) for (const todayIn of [null, '00:30']) {
      const now = `${String(h).padStart(2, '0')}:45`;
      if (todayIn && now < todayIn) continue;
      const still = stillInFromYesterday({ now, shift: DAY, yesterdayIn: '09:35', todayIn });
      const month = outMissing({ ...base, date: '2026-11-11', now, todayIn });
      expect(still !== month, `${now} todayIn=${todayIn}`).toBe(true);
    }
  });

  it('yesterday on a night shift: not until the split (14:00 for 22:00 to 06:00)', () => {
    const y = { ...base, date: '2026-11-11', shift: NIGHT, timeIn: '22:05' };
    expect(outMissing({ ...y, now: '07:00' })).toBe(false);
    expect(outMissing({ ...y, now: '13:59' })).toBe(false);
    expect(outMissing({ ...y, now: '14:00' })).toBe(true);
    // Two nights ago is always the owner's to fix.
    expect(outMissing({ ...y, date: '2026-11-10', now: '03:00' })).toBe(true);
  });
});

describe('no-Out wording', () => {
  it('Month line: short date, In time, and the shift name only for a named shift', () => {
    expect(shortDay('2026-11-10')).toBe('Tue 10 Nov');
    expect(noOutLine({ date: '2026-11-10', timeIn: '09:35', shift: { id: null, name: 'Main' } })).toBe('Tue 10 Nov · in at 9:35');
    expect(noOutLine({ date: '2026-11-14', timeIn: '22:00', shift: { id: 's1', name: 'Night' } })).toBe('Sat 14 Nov · in at 22:00 · Night');
  });

  it('Salaries note says what the missing Out costs for the pay type', () => {
    expect(noOutPayNote('Monthly', 0)).toBe('');
    expect(noOutPayNote('Monthly', 1)).toBe('1 day with no Out: overtime not counted');
    expect(noOutPayNote('Daily', 3)).toBe('3 days with no Out: overtime not counted');
    expect(noOutPayNote('Hourly', 1)).toBe('1 day with no Out: no hours paid for it');
    expect(noOutPayNote('Hourly', 2)).toBe('2 days with no Out: no hours paid for them');
  });
});
