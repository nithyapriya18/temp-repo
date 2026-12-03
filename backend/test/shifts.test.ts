// Shifts: which shift a person works, and what a valid shift is.
import { describe, expect, it } from 'vitest';
import { clockAfter, dayOvertimeMinutes, dayStatus, isLate, isOvernight, MAIN_SHIFT_NAME, nightSplit, paidMinutes, punchTimesProblem, shiftHoursText, shiftOf, shiftProblem, shiftWorkedMinutes, workDate } from '../src/lib/rules.js';

const b = { shiftStart: '09:30', shiftMinutes: 540 };
const evening = { id: 's1', name: 'Evening', start: '14:00', minutes: 480 };

describe('shifts', () => {
  it('a person on a named shift gets it; no shift, or a shift that is gone, means the main shift', () => {
    expect(shiftOf(b, 's1', [evening])).toEqual({ id: 's1', name: 'Evening', start: '14:00', minutes: 480 });
    expect(shiftOf(b, null, [evening])).toEqual({ id: null, name: MAIN_SHIFT_NAME, start: '09:30', minutes: 540 });
    expect(shiftOf(b, 'deleted', [evening])).toMatchObject({ id: null, start: '09:30' });
  });

  it('late and overtime follow the shift: 14:05 is on time for Evening, a 14:00–23:00 day is 1h overtime on an 8h shift', () => {
    const s = shiftOf(b, 's1', [evening]);
    const day = { date: '2026-11-03', today: '2026-12-03', weeklyOff: 0, graceMinutes: 10, timeIn: '14:05' };
    expect(dayStatus({ ...day, shiftStart: s.start })).toBe('Present');
    expect(dayStatus({ ...day, shiftStart: b.shiftStart })).toBe('Late');
    expect(dayStatus({ ...day, timeIn: '14:11', shiftStart: s.start })).toBe('Late');
    expect(dayOvertimeMinutes({ timeIn: '14:00', timeOut: '23:00', shiftMinutes: s.minutes, dayOff: false })).toBe(60);
    expect(dayOvertimeMinutes({ timeIn: '14:00', timeOut: '23:00', shiftMinutes: b.shiftMinutes, dayOff: false })).toBe(0);
  });

  it('a valid shift has a name, a clock start, and 4–16 hours in 15-minute steps; it may run past midnight', () => {
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 480 })).toBeNull();
    expect(shiftProblem({ name: 'Late', start: '15:00', minutes: 540 })).toBeNull(); // ends exactly 24:00
    expect(shiftProblem({ name: 'E', start: '14:00', minutes: 480 })).toMatch(/name/);
    expect(shiftProblem({ name: 'main SHIFT', start: '14:00', minutes: 480 })).toMatch(/main shift/);
    expect(shiftProblem({ name: 'Evening', start: '2pm', minutes: 480 })).toMatch(/09:30/);
    expect(shiftProblem({ name: 'Evening', start: '24:00', minutes: 480 })).toMatch(/09:30/);
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 180 })).toMatch(/at least 4/);
    expect(shiftProblem({ name: 'Evening', start: '06:00', minutes: 17 * 60 })).toMatch(/at most 16/);
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 490 })).toMatch(/15 minutes/);
    expect(shiftProblem({ name: 'Night', start: '22:00', minutes: 480 })).toBeNull();
    expect(shiftProblem({ name: 'Watch', start: '20:00', minutes: 16 * 60 })).toBeNull();
  });

  it('shows hours as start–end, with "next day" for a night shift', () => {
    expect(shiftHoursText(evening)).toBe('14:00–22:00');
    expect(shiftHoursText({ start: '06:30', minutes: 510 })).toBe('06:30–15:00');
    expect(shiftHoursText({ start: '15:00', minutes: 540 })).toBe('15:00–00:00');
    expect(shiftHoursText({ start: '22:00', minutes: 480 })).toBe('22:00–06:00 next day');
  });
});

describe('night shifts', () => {
  const night = { start: '22:00', minutes: 480 };

  it('a shift is overnight only when it ends after midnight; the split sits halfway between its end and next start', () => {
    expect(isOvernight(night)).toBe(true);
    expect(isOvernight({ start: '15:00', minutes: 540 })).toBe(false); // ends exactly at midnight
    expect(isOvernight(evening)).toBe(false);
    expect(nightSplit(evening)).toBeNull();
    expect(nightSplit(night)).toBe(14 * 60); // ends 06:00, starts again 22:00
    expect(nightSplit({ start: '20:00', minutes: 16 * 60 })).toBe(16 * 60); // ends 12:00, starts 20:00
    expect(nightSplit({ start: '23:30', minutes: 240 })).toBe(3 * 60 + 30 + 600); // ends 03:30, gap 20h
    expect(clockAfter('22:00', 480)).toBe('06:00');
    expect(clockAfter('23:55', 15)).toBe('00:10');
    expect(clockAfter('09:30', 10)).toBe('09:40');
  });

  it('a punch in the early hours belongs to the shift that began the evening before', () => {
    const split = nightSplit(night);
    expect(workDate('2026-12-04', '02:00', split)).toBe('2026-12-03');
    expect(workDate('2026-12-04', '13:59', split)).toBe('2026-12-03');
    expect(workDate('2026-12-04', '14:00', split)).toBe('2026-12-04');
    expect(workDate('2026-12-04', '21:50', split)).toBe('2026-12-04');
    expect(workDate('2027-01-01', '05:00', split)).toBe('2026-12-31'); // the New Year's Eve night shift
    expect(workDate('2026-12-04', '02:00', null)).toBe('2026-12-04'); // a day shift never looks back
  });

  it('late: 22:05 is on time, 00:30 and 03:00 are late (after midnight is the next day), 21:50 is early', () => {
    const split = nightSplit(night);
    const day = { date: '2026-11-03', today: '2026-12-03', weeklyOff: 0, graceMinutes: 10, shiftStart: '22:00', nightSplit: split };
    expect(dayStatus({ ...day, timeIn: '22:05' })).toBe('Present');
    expect(dayStatus({ ...day, timeIn: '21:50' })).toBe('Present');
    expect(dayStatus({ ...day, timeIn: '22:11' })).toBe('Late');
    expect(dayStatus({ ...day, timeIn: '00:30' })).toBe('Late');
    expect(isLate('03:00', '22:00', 10, split)).toBe(true);
    // A shift starting 23:55 with 10 minutes' grace: 00:04 is on time, 00:06 late (the old clamp at 23:59 got this wrong).
    const late = nightSplit({ start: '23:55', minutes: 480 });
    expect(isLate('00:04', '23:55', 10, late)).toBe(false);
    expect(isLate('00:06', '23:55', 10, late)).toBe(true);
    // Day shifts are unchanged.
    expect(isLate('09:41', '09:30', 10)).toBe(true);
    expect(isLate('09:40', '09:30', 10)).toBe(false);
  });

  it('hours and overtime run across midnight: 22:00 to 07:00 is 9h, 1h over an 8h shift; lunch at 02:00 to 02:30 comes off', () => {
    expect(shiftWorkedMinutes('22:00', '06:00', true)).toBe(480);
    expect(dayOvertimeMinutes({ timeIn: '22:00', timeOut: '07:00', shiftMinutes: 480, dayOff: false, night: true })).toBe(60);
    expect(dayOvertimeMinutes({ timeIn: '22:00', timeOut: '06:20', shiftMinutes: 480, dayOff: false, night: true })).toBe(0); // under 30 minutes
    expect(paidMinutes({ timeIn: '22:00', lunchOut: '02:00', lunchIn: '02:30', timeOut: '06:00', night: true })).toBe(450);
    expect(paidMinutes({ timeIn: '22:00', lunchOut: '23:45', lunchIn: '00:15', timeOut: '06:00', night: true })).toBe(450); // lunch over midnight
    // On a day shift, Out before In is a mistake and counts as nothing.
    expect(shiftWorkedMinutes('22:00', '06:00')).toBe(0);
    expect(paidMinutes({ timeIn: '22:00', timeOut: '06:00' })).toBe(0);
    expect(shiftWorkedMinutes('09:30', '18:30')).toBe(540);
    expect(shiftWorkedMinutes('09:30', '09:30', true)).toBe(0);
  });

  it('owner fixes on a night shift: Out at 06:00 is after In at 22:00; times must still run in order and not be in the future', () => {
    const nightSplitMin = nightSplit(night);
    const past = { date: '2026-11-03', today: '2026-12-03', now: '10:00', nightSplit: nightSplitMin };
    expect(punchTimesProblem({ In: '22:00', LunchOut: '02:00', LunchIn: '02:30', Out: '06:00' }, past)).toBeNull();
    expect(punchTimesProblem({ In: '22:00', Out: '21:00' }, past)).toBe('Out (21:00) has to be after In (22:00).');
    expect(punchTimesProblem({ In: '22:00', LunchOut: '02:00', LunchIn: '01:30' }, past)).toBe('Back from lunch (01:30 next morning) has to be after Lunch out (02:00 next morning).');
    // Last night's shift, fixed at 03:00 today: 02:30 has happened, 06:00 hasn't.
    const lastNight = { date: '2026-12-02', today: '2026-12-03', now: '03:00', nightSplit: nightSplitMin };
    expect(punchTimesProblem({ In: '22:00', LunchOut: '02:30' }, lastNight)).toBeNull();
    expect(punchTimesProblem({ In: '22:00', Out: '06:00' }, lastNight)).toBe('Out (06:00 next morning) is later than now.');
    // Tonight's shift at 23:00: In at 22:00 is fine, an Out at 06:00 tomorrow isn't yet.
    const tonight = { date: '2026-12-03', today: '2026-12-03', now: '23:00', nightSplit: nightSplitMin };
    expect(punchTimesProblem({ In: '22:00' }, tonight)).toBeNull();
    expect(punchTimesProblem({ In: '22:00', Out: '06:00' }, tonight)).toMatch(/later than now/);
    // A day shift still refuses Out before In.
    expect(punchTimesProblem({ In: '09:30', Out: '09:00' }, { date: '2026-11-03', today: '2026-12-03', now: '10:00' })).toBe('Out (09:00) has to be after In (09:30).');
  });
});
