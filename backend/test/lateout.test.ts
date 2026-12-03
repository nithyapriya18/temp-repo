// Staying past midnight on a day shift: the Out tapped after midnight belongs to the day the person came in.
import { describe, expect, it } from 'vitest';
import { crossesMidnight, dayOvertimeMinutes, LATE_OUT_UNTIL, lateOutOpen, nightSplit, outPastMidnight, paidMinutes, punchTimesProblem } from '../src/lib/rules.js';

const day = { start: '09:30', minutes: 540 };
const night = { start: '22:00', minutes: 480 };

describe('day shift, Out after midnight', () => {
  it('an Out before 05:00 that reads earlier than In is past midnight; anything else is not', () => {
    expect(LATE_OUT_UNTIL).toBe(300);
    expect(outPastMidnight('09:30', '01:30')).toBe(true);
    expect(outPastMidnight('09:30', '04:59')).toBe(true);
    expect(outPastMidnight('09:30', '05:00')).toBe(false); // too far: a typing slip, not a late night
    expect(outPastMidnight('09:30', '18:30')).toBe(false);
    expect(outPastMidnight('03:00', '02:00')).toBe(true);
    expect(outPastMidnight('09:30', null)).toBe(false);
    expect(outPastMidnight(null, '01:00')).toBe(false);
  });

  it('the phone can close yesterday only before 05:00 and before the person’s own shift, and never on a night shift', () => {
    expect(lateOutOpen('00:10', day)).toBe(true);
    expect(lateOutOpen('04:59', day)).toBe(true);
    expect(lateOutOpen('05:00', day)).toBe(false);
    expect(lateOutOpen('12:00', day)).toBe(false);
    expect(lateOutOpen('03:59', { start: '04:00', minutes: 480 })).toBe(true); // an early bakery shift
    expect(lateOutOpen('04:00', { start: '04:00', minutes: 480 })).toBe(false); // their new day has started
    expect(lateOutOpen('02:00', night)).toBe(false); // a night shift already puts the early hours on yesterday
  });

  it('hours and overtime run round midnight for such a day; a normal day is unchanged', () => {
    expect(crossesMidnight(null, '09:30', '01:30')).toBe(true);
    expect(crossesMidnight(null, '09:30', '18:30')).toBe(false);
    expect(crossesMidnight(nightSplit(night), '22:00', '06:00')).toBe(true);
    const late = crossesMidnight(null, '09:35', '01:30');
    // 09:35 to 01:30 is 15h 55m: 6h 55m over a 9-hour shift, in whole 15 minutes.
    expect(dayOvertimeMinutes({ timeIn: '09:35', timeOut: '01:30', shiftMinutes: 540, dayOff: false, night: late })).toBe(405);
    expect(paidMinutes({ timeIn: '09:35', lunchOut: '13:00', lunchIn: '13:30', timeOut: '01:30', night: late })).toBe(925);
    expect(dayOvertimeMinutes({ timeIn: '09:30', timeOut: '18:30', shiftMinutes: 540, dayOff: false, night: crossesMidnight(null, '09:30', '18:30') })).toBe(0);
  });

  it('the owner can save In 09:00, Out 01:30 on a day shift; the order and "later than now" still hold', () => {
    const past = { date: '2026-11-10', today: '2026-12-03', now: '10:00' };
    expect(punchTimesProblem({ In: '09:00', LunchOut: '13:00', LunchIn: '13:30', Out: '01:30' }, past)).toBeNull();
    expect(punchTimesProblem({ In: '09:30', Out: '09:00' }, past)).toBe('Out (09:00) has to be after In (09:30).'); // after 05:00: a slip
    expect(punchTimesProblem({ In: '09:30', Out: '06:00' }, past)).toBe('Out (06:00) has to be after In (09:30).');
    // Lunch never goes past midnight on a day shift.
    expect(punchTimesProblem({ In: '09:30', LunchOut: '01:00', LunchIn: '01:30' }, past)).toBe('Lunch out (01:00) has to be after In (09:30).');
    // Yesterday's Out at 01:30 when it is only 01:00 today is still to come.
    expect(punchTimesProblem({ In: '09:00', Out: '01:30' }, { date: '2026-12-02', today: '2026-12-03', now: '01:00' })).toBe('Out (01:30 next morning) is later than now.');
    expect(punchTimesProblem({ In: '09:00', Out: '01:30' }, { date: '2026-12-02', today: '2026-12-03', now: '02:00' })).toBeNull();
    // Today's day can't have a next-morning Out yet.
    expect(punchTimesProblem({ In: '09:00', Out: '01:30' }, { date: '2026-12-03', today: '2026-12-03', now: '23:00' })).toBe('Out (01:30 next morning) is later than now.');
  });
});
