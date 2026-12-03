// The owner's Today: who is still at work from yesterday in the early hours, and how the card words it.
import { describe, expect, it } from 'vitest';
import { nightShiftOver, stillInFromYesterday } from '../src/lib/rules.js';
import { stillInNote, stillInText, weekdayName } from '../../frontend/src/stillin';

describe('the note on a Today row for someone also on the "Still in" card', () => {
  const night = { id: 'n', timeIn: '22:05', shift: { name: 'Night', end: '06:00', night: true }, onLunch: false, shiftOver: false };
  const day = { id: 'd', timeIn: '09:35', shift: { name: 'Main', end: '18:30', night: false }, onLunch: false, shiftOver: false };
  it('night shift running, night shift over, day shift past midnight, and nobody', () => {
    expect(stillInNote('n', [night, day])).toBe('on last night’s shift');
    expect(stillInNote('n', [{ ...night, shiftOver: true }])).toBe('no Out from last night');
    expect(stillInNote('d', [night, day])).toBe('still in from yesterday');
    expect(stillInNote('x', [night, day])).toBe('');
    expect(stillInNote('n', undefined)).toBe('');
  });
});

const DAY = { start: '09:30', minutes: 540 };
const NIGHT = { start: '22:00', minutes: 480 };
const EARLY = { start: '04:00', minutes: 480 };

describe('still in from yesterday', () => {
  it('a day shift: yesterday open, before 05:00, nothing punched today', () => {
    expect(stillInFromYesterday({ now: '01:30', shift: DAY, yesterdayIn: '09:35' })).toBe(true);
    expect(stillInFromYesterday({ now: '04:59', shift: DAY, yesterdayIn: '09:35' })).toBe(true);
    expect(stillInFromYesterday({ now: '05:00', shift: DAY, yesterdayIn: '09:35' })).toBe(false);
    expect(stillInFromYesterday({ now: '01:30', shift: DAY, yesterdayIn: '09:35', yesterdayOut: '23:50' })).toBe(false);
    expect(stillInFromYesterday({ now: '01:30', shift: DAY, yesterdayIn: null })).toBe(false);
    expect(stillInFromYesterday({ now: '04:40', shift: DAY, yesterdayIn: '09:35', todayIn: '04:35' })).toBe(false);
    // An early bakery shift: its own start closes the window.
    expect(stillInFromYesterday({ now: '03:59', shift: EARLY, yesterdayIn: '04:00' })).toBe(true);
    expect(stillInFromYesterday({ now: '04:00', shift: EARLY, yesterdayIn: '04:00' })).toBe(false);
  });

  it('a night shift: listed until its split (14:00 for 22:00 to 06:00), whether or not the shift is over', () => {
    expect(stillInFromYesterday({ now: '03:00', shift: NIGHT, yesterdayIn: '22:05' })).toBe(true);
    expect(stillInFromYesterday({ now: '13:59', shift: NIGHT, yesterdayIn: '22:05' })).toBe(true);
    expect(stillInFromYesterday({ now: '14:00', shift: NIGHT, yesterdayIn: '22:05' })).toBe(false);
    expect(stillInFromYesterday({ now: '03:00', shift: NIGHT, yesterdayIn: '22:05', yesterdayOut: '02:00' })).toBe(false);
    expect(stillInFromYesterday({ now: '23:00', shift: NIGHT, yesterdayIn: '22:05' })).toBe(false);
  });

  it('a night shift is over between its end and its split; a day shift never is', () => {
    expect(nightShiftOver('05:59', NIGHT)).toBe(false);
    expect(nightShiftOver('06:00', NIGHT)).toBe(true);
    expect(nightShiftOver('13:59', NIGHT)).toBe(true);
    expect(nightShiftOver('14:00', NIGHT)).toBe(false);
    expect(nightShiftOver('23:00', NIGHT)).toBe(false);
    expect(nightShiftOver('20:00', DAY)).toBe(false);
  });

  it('the card says what each person is doing and whether the Out needs fixing', () => {
    const night = { name: 'Night', end: '06:00', night: true };
    expect(stillInText({ timeIn: '22:05', shift: night, onLunch: false, shiftOver: false }))
      .toEqual({ line: 'Night · in at 22:05 · ends 6:00', pill: 'On shift', fix: false });
    expect(stillInText({ timeIn: '22:05', shift: night, onLunch: true, shiftOver: true }))
      .toEqual({ line: 'Night ended 6:00 · in at 22:05, no Out yet · on lunch, not back yet', pill: 'No Out', fix: true });
    expect(stillInText({ timeIn: '09:35', shift: { name: 'Main shift', end: '18:30', night: false }, onLunch: false, shiftOver: false }))
      .toEqual({ line: 'In at 9:35 yesterday · stayed past midnight, no Out yet', pill: 'Stayed late', fix: true });
    expect(weekdayName('2026-11-10')).toBe('Tuesday');
    expect(weekdayName('2026-12-31')).toBe('Thursday');
  });
});
