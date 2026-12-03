// The owner's Today card for people still at work from yesterday. A plain module (no React, no browser APIs), so
// the backend's tests check its wording.

const short = (hhmm?: string | null) => (hhmm ? hhmm.replace(/^0/, '') : '—');

/** Yesterday's board row for someone still at work in the early hours, as `/owner/today` returns it in `stillIn`. */
export interface StillInRow {
  timeIn: string | null;
  shift?: { name: string; end?: string; night?: boolean };
  onLunch: boolean;
  shiftOver: boolean;
}

/** The line under a "still in" name, its pill, and whether the owner probably needs to fix an Out. */
export function stillInText(p: StillInRow): { line: string; pill: string; fix: boolean } {
  const lunch = p.onLunch ? ' · on lunch, not back yet' : '';
  if (p.shift?.night) {
    return p.shiftOver
      ? { line: `${p.shift.name} ended ${short(p.shift.end)} · in at ${short(p.timeIn)}, no Out yet${lunch}`, pill: 'No Out', fix: true }
      : { line: `${p.shift.name} · in at ${short(p.timeIn)} · ends ${short(p.shift.end)}${lunch}`, pill: 'On shift', fix: false };
  }
  return { line: `In at ${short(p.timeIn)} yesterday · stayed past midnight, no Out yet${lunch}`, pill: 'Stayed late', fix: true };
}

/** "Tuesday" for 2026-11-10. */
export const weekdayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
