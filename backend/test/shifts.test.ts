// Shifts: which shift a person works, and what a valid shift is.
import { describe, expect, it } from 'vitest';
import { dayOvertimeMinutes, dayStatus, MAIN_SHIFT_NAME, shiftHoursText, shiftOf, shiftProblem } from '../src/lib/rules.js';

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

  it('a valid shift has a name, a clock start, 4–16 hours in 15-minute steps, and ends by midnight', () => {
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 480 })).toBeNull();
    expect(shiftProblem({ name: 'Late', start: '15:00', minutes: 540 })).toBeNull(); // ends exactly 24:00
    expect(shiftProblem({ name: 'E', start: '14:00', minutes: 480 })).toMatch(/name/);
    expect(shiftProblem({ name: 'main SHIFT', start: '14:00', minutes: 480 })).toMatch(/main shift/);
    expect(shiftProblem({ name: 'Evening', start: '2pm', minutes: 480 })).toMatch(/09:30/);
    expect(shiftProblem({ name: 'Evening', start: '24:00', minutes: 480 })).toMatch(/09:30/);
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 180 })).toMatch(/at least 4/);
    expect(shiftProblem({ name: 'Evening', start: '06:00', minutes: 17 * 60 })).toMatch(/at most 16/);
    expect(shiftProblem({ name: 'Evening', start: '14:00', minutes: 490 })).toMatch(/15 minutes/);
    expect(shiftProblem({ name: 'Night', start: '22:00', minutes: 480 })).toMatch(/midnight/);
  });

  it('shows hours as start–end', () => {
    expect(shiftHoursText(evening)).toBe('14:00–22:00');
    expect(shiftHoursText({ start: '06:30', minutes: 510 })).toBe('06:30–15:00');
  });
});
