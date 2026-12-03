// The owner's Today card for people still at work from yesterday, and Month's list of days with no Out. A plain module (no React, no browser APIs), so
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

/**
 * The note on someone's row in Today's main list when they are also on the "Still in" card, so the two don't read as
 * the same person twice: a night person shows "Not yet" for tonight while last night's shift is still on the card.
 */
export function stillInNote(id: string, stillIn: (StillInRow & { id: string })[] | undefined): string {
  const p = stillIn?.find((s) => s.id === id);
  if (!p) return '';
  if (p.shift?.night) return p.shiftOver ? 'no Out from last night' : 'on last night’s shift';
  return 'still in from yesterday';
}

/** "Tue 10 Nov" for 2026-11-10. */
export const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The line under a name in Month's "No Out" card: "Tue 10 Nov · in at 9:35 · Night". */
export const noOutLine = (p: { date: string; timeIn: string | null; shift?: { id?: string | null; name: string } }) =>
  `${shortDay(p.date)} · in at ${short(p.timeIn)}${p.shift?.id ? ` · ${p.shift.name}` : ''}`;

/** What a missing Out costs on Salaries: hourly pay counts no hours for the day; other pay misses its overtime. */
export function noOutPayNote(payType: string | undefined, days: number): string {
  if (!days) return '';
  const n = `${days} day${days === 1 ? '' : 's'} with no Out`;
  return payType === 'Hourly' ? `${n}: no hours paid for ${days === 1 ? 'it' : 'them'}` : `${n}: overtime not counted`;
}

/** "Tuesday" for 2026-11-10. */
export const weekdayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
