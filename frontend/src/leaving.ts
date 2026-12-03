// What the owner's Staff screen says about someone who has left: whether their last salary is saved yet, and when
// it is safe to remove their papers and bank details. A plain module (no React, no browser APIs), so the backend's
// tests check its wording.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthWords = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** "4 Dec 2026". */
export const leftDay = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${iso.slice(0, 4)}`;

/**
 * Is the last salary of someone who left saved? Their last salary is the month they were marked as left in.
 * `unknown` for people marked as left before leaving dates were kept.
 */
export function lastSalary(leftOn: string | null | undefined, lastSavedMonth: string | null | undefined): { state: 'saved' | 'notSaved' | 'unknown'; month: string | null } {
  if (!leftOn) return { state: 'unknown', month: null };
  const month = leftOn.slice(0, 7);
  return { state: lastSavedMonth && lastSavedMonth >= month ? 'saved' : 'notSaved', month };
}

/** The card at the top of a leaver's sheet. `kept` is what is still on file ("2 papers and bank details"), or empty. */
export function leavingCard(firstName: string, leftOn: string | null | undefined, lastSavedMonth: string | null | undefined, kept: string): { title: string; body: string; removeLabel: string } {
  const title = `${firstName} left${leftOn ? ` on ${leftDay(leftOn)}` : ''}`;
  const { state, month } = lastSalary(leftOn, lastSavedMonth);
  const keeps = kept ? ` Roll Call still keeps their ${kept}.` : '';
  if (state === 'notSaved') {
    return { title, removeLabel: 'Remove anyway',
      body: `Their last salary (${monthWords(month!)}) isn’t saved yet. Save it on Salaries: it counts their days up to ${leftDay(leftOn!)}.${keeps}${kept ? ' Keep the bank details until it is paid, then remove them so a copy of their ID isn’t lying around.' : ''}` };
  }
  if (state === 'saved') {
    return { title, removeLabel: 'Remove papers and details',
      body: `Their last salary (${monthWords(month!)}) is saved.${keeps}${kept ? ' Once it is paid you don’t need these. Remove them so a copy of their ID isn’t lying around. Attendance and payslips stay.' : ''}` };
  }
  return { title, removeLabel: 'Remove papers and details',
    body: `${keeps.trim()}${kept ? ' Once the last salary is paid, you don’t need these. Remove them so a copy of their ID isn’t lying around. Attendance and payslips stay.' : ''}` };
}

/** The second line under a leaver on the Staff list (empty when there is nothing to say). */
export function leftRowNote(kept: string, leftOn: string | null | undefined, lastSavedMonth: string | null | undefined): string {
  const notSaved = lastSalary(leftOn, lastSavedMonth).state === 'notSaved';
  return [notSaved ? 'Last salary not saved yet' : '', kept ? `Still keeping ${kept}` : ''].filter(Boolean).join(' · ');
}
