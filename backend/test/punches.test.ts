// Rules for the owner fixing a day's punch times.
import { describe, expect, it } from 'vitest';
import { punchChanges, punchChangeText, punchTimesProblem } from '../src/lib/rules.js';

const past = { date: '2026-11-10', today: '2026-12-03', now: '11:00' };

describe('punch corrections', () => {
  it('accepts a normal day, a day without lunch, only an In, and an empty day', () => {
    expect(punchTimesProblem({ In: '09:30', LunchOut: '13:00', LunchIn: '13:45', Out: '18:30' }, past)).toBeNull();
    expect(punchTimesProblem({ In: '09:30', Out: '18:30' }, past)).toBeNull();
    expect(punchTimesProblem({ In: '09:30' }, past)).toBeNull();
    expect(punchTimesProblem({ In: null, LunchOut: null, LunchIn: null, Out: null }, past)).toBeNull();
    // Lunch out without coming back is a real day (went home sick at lunch).
    expect(punchTimesProblem({ In: '09:30', LunchOut: '13:00' }, past)).toBeNull();
  });

  it('needs an In before anything else, and Lunch out before Back from lunch', () => {
    expect(punchTimesProblem({ Out: '18:30' }, past)).toMatch(/In time first/);
    expect(punchTimesProblem({ In: '09:30', LunchIn: '13:45', Out: '18:30' }, past)).toMatch(/Lunch out/);
  });

  it('times must run in order; equal times are refused', () => {
    expect(punchTimesProblem({ In: '09:30', Out: '09:00' }, past)).toBe('Out (09:00) has to be after In (09:30).');
    expect(punchTimesProblem({ In: '09:30', LunchOut: '13:00', LunchIn: '12:59', Out: '18:00' }, past)).toMatch(/Back from lunch \(12:59\) has to be after Lunch out/);
    expect(punchTimesProblem({ In: '09:30', LunchOut: '13:00', LunchIn: '13:30', Out: '13:30' }, past)).toMatch(/Out \(13:30\) has to be after Back from lunch/);
    expect(punchTimesProblem({ In: '09:30', Out: '09:30' }, past)).toMatch(/after In/);
  });

  it('refuses impossible clock times', () => {
    expect(punchTimesProblem({ In: '24:00' }, past)).toMatch(/look like 09:30/);
    expect(punchTimesProblem({ In: '9:30' }, past)).toMatch(/look like 09:30/);
    expect(punchTimesProblem({ In: '09:30', Out: '18:60' }, past)).toMatch(/Out time/);
  });

  it('no future days, no times later than now today, nothing before joining', () => {
    expect(punchTimesProblem({ In: '09:30' }, { ...past, date: '2026-12-04' })).toMatch(/today or earlier/);
    expect(punchTimesProblem({ In: '09:30', Out: '11:30' }, { ...past, date: '2026-12-03' })).toBe('Out (11:30) is later than now.');
    expect(punchTimesProblem({ In: '09:30', Out: '11:00' }, { ...past, date: '2026-12-03' })).toBeNull();
    expect(punchTimesProblem({ In: '09:30' }, { ...past, joiningDate: '2026-11-15' })).toMatch(/before this person joined/);
    expect(punchTimesProblem({ In: '09:30' }, { ...past, joiningDate: '2026-11-10' })).toBeNull();
  });

  it('lists only what changed, and words it for the log', () => {
    const c = punchChanges({ In: '09:40', LunchOut: '13:00' }, { In: '09:10', LunchOut: '13:00', Out: '18:30' });
    expect(c).toEqual([{ kind: 'In', from: '09:40', to: '09:10' }, { kind: 'Out', from: null, to: '18:30' }]);
    expect(c.map(punchChangeText)).toEqual(['In 09:40 → 09:10', 'Out added 18:30']);
    expect(punchChangeText({ kind: 'LunchIn', from: '14:00', to: null })).toBe('Back from lunch 14:00 removed');
    expect(punchChanges({ In: '09:30' }, { In: '09:30', Out: null })).toEqual([]);
  });
});
