// Server messages to staff: one English template per code here, and the same line in four languages in the app's dictionary.
import { describe, expect, it } from 'vitest';
import { serverErrorIn, STRINGS, type Key } from '../../frontend/src/i18n';
import { endsSession, langFor } from '../../frontend/src/api';
import { codeOf, MESSAGES, msg, type MessageCode } from '../src/lib/messages';
import { claimProblem, leaveRangeProblem } from '../src/lib/rules';
import { parsePhoto } from '../src/lib/claims';

const codes = Object.keys(MESSAGES) as MessageCode[];

describe('server messages to staff', () => {
  it('every server code has an err_ line in the app, and its English is the server’s word for word', () => {
    const problems = codes.filter((c) => STRINGS[`err_${c}` as Key]?.en !== MESSAGES[c]);
    expect(problems).toEqual([]);
    // …and the app has no err_ line the server never sends.
    const extra = Object.keys(STRINGS).filter((k) => k.startsWith('err_') && !(k.slice(4) in MESSAGES));
    expect(extra).toEqual([]);
  });

  it('every template reads back to its own code and values (no two templates can be confused)', () => {
    for (const c of codes) {
      const vars = Object.fromEntries([...MESSAGES[c].matchAll(/\{(\w+)\}/g)].map((m, i) => [m[1], `v${i}x`]));
      expect(codeOf(msg(c, vars))).toEqual({ code: c, vars });
    }
  });

  it('reads codes back from what the shared rule helpers return', () => {
    expect(codeOf(leaveRangeProblem('2027-12-30', '2028-01-02', 3)!)).toEqual({ code: 'leaveCrossYear', vars: {} });
    expect(codeOf(claimProblem({ spentOn: '2026-12-04', amountRupees: 100_001 }, '2026-12-04')!)).toEqual({ code: 'claimTooBig', vars: { amount: '₹1,00,000' } });
    expect(codeOf(claimProblem({ spentOn: '2026-01-01', amountRupees: 10 }, '2026-12-04')!)).toEqual({ code: 'claimTooOld', vars: { days: '90' } });
    expect(codeOf((parsePhoto('https://example.com/bill.jpg') as { error: string }).error)).toEqual({ code: 'photoBroken', vars: {} });
    expect(codeOf(msg('leaveMonthSaved', { name: 'Ravi Kumar', month: '2026-11' }))).toEqual({ code: 'leaveMonthSaved', vars: { name: 'Ravi Kumar', month: '2026-11' } });
    expect(codeOf('Something the server says only to owners.')).toBeNull();
  });

  it('the app shows a coded answer in the person’s language, with the values filled in', () => {
    const outside = { error: msg('outside', { distance: 240, radius: 100 }), code: 'outside', vars: { distance: '240', radius: '100' } };
    expect(serverErrorIn('en', outside)).toBe('You’re 240 m from the shop. You can punch within 100 m.');
    expect(serverErrorIn('hi', outside)).toBe('आप दुकान से 240 मी. दूर हैं। आप 100 मी. के अंदर पंच कर सकते हैं।');
    expect(serverErrorIn('ta', outside)).toBe('நீங்கள் கடையிலிருந்து 240 மீ. தொலைவில் இருக்கிறீர்கள். 100 மீ.க்குள் பஞ்ச் செய்யலாம்.');
    expect(serverErrorIn('kn', { code: 'lateNeedReason', vars: {} })).toBe(STRINGS.err_lateNeedReason.kn);
  });

  it('dates and months from the server read as words, not ISO dates', () => {
    const clash = { code: 'leaveWaitingFor', vars: { dates: '2026-11-10 to 2026-11-12' } };
    expect(serverErrorIn('en', clash)).toBe('A leave request is already waiting for 10 to 12 Nov.');
    expect(serverErrorIn('en', { code: 'leaveApprovedFor', vars: { dates: '2026-11-10' } })).toBe('Leave is already approved for 10 Nov.');
    const hi = serverErrorIn('hi', clash);
    expect(hi).toMatch(/नवंबर/);
    expect(hi).not.toMatch(/2026-11/);
    const saved = serverErrorIn('kn', { code: 'leaveCancelSaved', vars: { name: 'Ravi', month: '2026-11' } });
    expect(saved).toMatch(/^Ravi ಅವರ /);
    expect(saved).not.toMatch(/2026-11/);
    expect(serverErrorIn('en', { code: 'leaveMonthSaved', vars: { name: 'Ravi', month: '2026-11' } })).toBe('Ravi’s payslip for November 2026 is already saved, so leave in that month can’t change.');
  });

  it('staff hear about their own saved payslip as “your”, not by their own name', () => {
    expect(codeOf(msg('ownLeaveMonthSaved', { month: '2026-11' }))).toEqual({ code: 'ownLeaveMonthSaved', vars: { month: '2026-11' } });
    expect(serverErrorIn('en', { code: 'ownLeaveMonthSaved', vars: { month: '2026-11' } })).toBe('Your payslip for November 2026 is already saved, so leave in that month can’t change.');
    expect(serverErrorIn('en', { code: 'ownLeaveCancelSaved', vars: { month: '2026-11' } })).toBe('Your payslip for November 2026 is already saved, so this leave can’t be cancelled.');
    const hi = serverErrorIn('hi', { code: 'ownLeaveMonthSaved', vars: { month: '2026-11' } });
    expect(hi).toMatch(/^आपकी /);
    expect(hi).not.toMatch(/2026-11/);
    expect(serverErrorIn('ta', { code: 'ownLeaveCancelSaved', vars: { month: '2026-11' } })).toMatch(/^உங்கள் /);
    expect(serverErrorIn('kn', { code: 'ownLeaveMonthSaved', vars: { month: '2026-11' } })).toMatch(/^ನಿಮ್ಮ /);
  });

  it('sign-in and the first-password screen follow the phone’s language; owner calls and sign-up stay English', () => {
    expect(langFor('/auth/login', 'hi')).toBe('hi');
    expect(langFor('/auth/password', 'ta')).toBe('ta');
    expect(langFor('/me/today', 'kn')).toBe('kn');
    expect(langFor('/auth/signup', 'hi')).toBe('en');
    expect(langFor('/owner/today', 'hi')).toBe('en');
    expect(langFor('/auth/login', 'fr')).toBe('en');
    expect(langFor('/auth/login', undefined)).toBe('en');
  });

  it('a 401 ends the session everywhere except on the sign-in itself (a wrong password is not a sign-out)', () => {
    expect(endsSession('/me/today', 401)).toBe(true);
    expect(endsSession('/owner/month', 401)).toBe(true);
    expect(endsSession('/auth/password', 401)).toBe(true);
    expect(endsSession('/auth/login', 401)).toBe(false);
    expect(endsSession('/me/today', 403)).toBe(false);
    expect(endsSession('/me/today', 200)).toBe(false);
  });

  it('falls back to the server’s English, then to “couldn’t reach Roll Call”', () => {
    expect(serverErrorIn('hi', { error: 'Session expired. Sign in again.' })).toBe('Session expired. Sign in again.');
    expect(serverErrorIn('hi', { error: 'Plain text', code: 'notAThing' })).toBe('Plain text');
    expect(serverErrorIn('hi', { code: 'toString' })).toBe(STRINGS.errOffline.hi);
    expect(serverErrorIn('en', {})).toBe('Couldn’t reach Roll Call. Check your internet and try again.');
  });
});
