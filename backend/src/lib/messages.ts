/**
 * The messages a staff member can get back from the server, as English templates with a code each.
 * Staff routes answer `{ error, code, vars }`: `error` stays plain English (owner screens, logs, old clients),
 * and the staff app shows `err_<code>` from frontend/src/i18n.ts in the person's own language.
 * A test checks that every template here is word for word the English line of its err_ key.
 */
import type { NextFunction, Request, Response } from 'express';

export const MESSAGES = {
  // Sign in and session (the sign-in screen is shared, so these follow the language picked on the phone)
  badLogin: 'That mobile number and password don’t match. Ask the owner to reset your password if you’ve forgotten it.',
  tooManyTries: 'Too many tries. Wait 15 minutes and try again.',
  passwordShort: 'Use at least 8 characters.',
  signInAgain: 'Please sign in again.',
  choosePasswordFirst: 'Choose your own password first.',
  // Punch
  noLocation: 'Your phone didn’t share a location. Allow location for this site and try again.',
  noShopLocation: 'The owner hasn’t set the shop location yet. Ask them to open Settings and set it.',
  stepDone: 'That step is already done. Pull down to refresh.',
  lateOutClosed: 'Yesterday can’t be closed from the phone now. Ask the owner to add your Out time.',
  tooRough: 'Your phone’s location is too rough right now. Step near a window or outside, wait a few seconds and tap again.',
  outside: 'You’re {distance} m from the shop. You can punch within {radius} m.',
  lateNeedReason: 'You’re late today. Pick or type a reason so the owner knows.',
  // Advances
  advanceForm: 'Enter how much you need (at least ₹100), how much to repay each month, and why.',
  advanceMonthlyTooBig: 'The monthly repayment can’t be more than the advance.',
  advanceWaiting: 'You already have a request waiting. The owner will answer it first.',
  // Leave
  leaveForm: 'Pick the leave type, the days, and say why.',
  leaveTooFarBack: 'For leave more than a week back, ask the owner to mark it.',
  leaveGone: 'That leave isn’t there any more.',
  leaveStarted: 'This leave has already started. Ask the owner to change it.',
  leaveBackwards: 'The last day can’t be before the first day.',
  leaveHalfOneDay: 'A half day is one day. Pick the same first and last day.',
  leaveCrossYear: 'Leave can’t cross 31 December. Ask for the days in each year separately.',
  leaveTooLong: 'Ask for at most 60 days at a time.',
  leaveAllOff: 'Those days are all weekly offs or holidays, so no leave is needed.',
  leavePickType: 'Pick a leave type.',
  leaveApprovedFor: 'Leave is already approved for {dates}.',
  leaveWaitingFor: 'A leave request is already waiting for {dates}.',
  leaveMonthSaved: '{name}’s payslip for {month} is already saved, so leave in that month can’t change.',
  leaveCancelSaved: '{name}’s payslip for {month} is already saved, so this leave can’t be cancelled.',
  // The same two, said to the person themself (staff asking or cancelling their own leave)
  ownLeaveMonthSaved: 'Your payslip for {month} is already saved, so leave in that month can’t change.',
  ownLeaveCancelSaved: 'Your payslip for {month} is already saved, so this leave can’t be cancelled.',
  leaveClosed: 'This leave is already closed.',
  leaveChanged: 'This leave changed a moment ago. Refresh and try again.',
  // Bills
  claimForm: 'Enter the amount, the date on the bill, what it was for, and a short note.',
  claimAmount: 'Enter the amount on the bill.',
  claimTooBig: 'Claims above {amount} need a word with the owner first.',
  claimFuture: 'The bill date can’t be in the future.',
  claimTooOld: 'Bills older than {days} days can’t be claimed here. Talk to the owner.',
  claimAnswered: 'The owner has already answered this claim.',
  photoBroken: 'The bill photo didn’t come through. Take it again.',
  photoTooLarge: 'The bill photo is too large. Take it again a little further away.',
  photoType: 'Send the bill as a photo (JPEG, PNG or WebP).',
  noBillPhoto: 'No bill photo for this claim.',
  payslipNotFound: 'Payslip not found.',
  // Documents
  docForm: 'Pick what the paper is and add a photo or PDF of it.',
  docBroken: 'The file didn’t come through. Try again.',
  docTooLarge: 'The file is too large. Take a photo instead, or use a PDF under 1.5 MB.',
  docType: 'Send a photo (JPEG, PNG or WebP) or a PDF.',
  docTooMany: 'You can keep at most {n} papers. Remove an old one first.',
  docGone: 'That paper isn’t there any more.',
  docNotYours: 'The owner added this paper, so only the owner can remove it.',
} as const;

export type MessageCode = keyof typeof MESSAGES;
export type MessageVars = Record<string, string | number>;

/** The English line for a code, with its {placeholders} filled. */
export function msg(code: MessageCode, vars: MessageVars = {}): string {
  return MESSAGES[code].replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = (Object.keys(MESSAGES) as MessageCode[]).map((code) => {
  const names: string[] = [];
  const source = MESSAGES[code].split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (!m) return escape(part);
    names.push(m[1]);
    return '(.+?)';
  }).join('');
  return { code, names, re: new RegExp(`^${source}$`) };
});

/**
 * Finds which template an English message came from, and the values in it.
 * The rule helpers (leaveRangeProblem, claimProblem, LeaveError…) are shared with owner routes and return plain text,
 * so staff routes recover the code from the text instead of every helper carrying two return shapes.
 */
export function codeOf(text: string): { code: MessageCode; vars: MessageVars } | null {
  for (const p of PATTERNS) {
    const m = p.re.exec(text);
    if (m) return { code: p.code, vars: Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])) };
  }
  return null;
}

/** Express middleware: any error answer whose text is a known message also carries its code and vars. */
export function withMessageCodes(_req: Request, res: Response, next: NextFunction) {
  const json = res.json.bind(res);
  res.json = (body?: unknown) => {
    if (res.statusCode >= 400 && body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string' && !('code' in body)) {
      const found = codeOf((body as { error: string }).error);
      if (found) return json({ ...body, ...found });
    }
    return json(body);
  };
  next();
}
