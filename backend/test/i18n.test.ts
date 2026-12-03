// The staff screens' dictionary (frontend/src/i18n.ts) is a plain module, so it is checked here with the backend's tests.
import { describe, expect, it } from 'vitest';
import {
  advancePlanIn, categoryIn, claimStatusIn, dayNameIn, daysWordIn, LANGS, leaveHintIn, leaveStatusIn, monthNameIn, monthOnlyIn,
  NEEDS_HUMAN_CHECK, placeholders, rangeIn, shortDateIn, shortMonthIn, STRINGS, translate, type Key,
} from '../../frontend/src/i18n';
import { CLAIM_CATEGORIES, LATE_REASON_MIN, reasonLetters } from '../src/lib/rules';

const keys = Object.keys(STRINGS) as Key[];
const scripts = { hi: /\p{Script=Devanagari}/u, kn: /\p{Script=Kannada}/u, ta: /\p{Script=Tamil}/u } as const;

describe('staff screen languages', () => {
  it('has English, Hindi, Kannada and Tamil, and says which still need a person to check them', () => {
    expect(LANGS.map((l) => l.id)).toEqual(['en', 'hi', 'kn', 'ta']);
    expect(NEEDS_HUMAN_CHECK).toEqual(['hi', 'kn', 'ta']);
    expect(keys.length).toBeGreaterThan(80);
  });

  it('every line is filled in all four languages with the same {placeholders}', () => {
    const problems: string[] = [];
    for (const k of keys) {
      const entry = STRINGS[k];
      for (const l of LANGS) {
        const text = entry[l.id];
        if (!text?.trim()) problems.push(`${k}.${l.id} is empty`);
        else if (placeholders(text).join() !== placeholders(entry.en).join()) problems.push(`${k}.${l.id} has {${placeholders(text)}} but English has {${placeholders(entry.en)}}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('each translation is written in its own script, not left in English', () => {
    const problems: string[] = [];
    for (const k of keys) {
      for (const [l, re] of Object.entries(scripts)) {
        if (!re.test(STRINGS[k][l as keyof typeof scripts])) problems.push(`${k}.${l}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('fills placeholders, and leaves an unknown one visible rather than blank', () => {
    expect(translate('en', 'hello', { name: 'Ravi' })).toBe('Hello Ravi');
    expect(translate('hi', 'hello', { name: 'Ravi' })).toBe('नमस्ते Ravi');
    expect(translate('ta', 'daysPaid', { paid: 24, working: 26 })).toBe('26 வேலை நாட்களில் 24 நாட்களுக்குச் சம்பளம்');
    expect(translate('kn', 'confirmTitle', { action: translate('kn', 'punchOut') })).toBe('ಈಗ ಪಂಚ್ ಔಟ್?');
    expect(translate('en', 'hello')).toBe('Hello {name}');
  });

  it('day and month names come in the chosen language', () => {
    expect(dayNameIn('en', '2026-12-04')).toMatch(/Friday/);
    expect(dayNameIn('hi', '2026-12-04')).toMatch(/शुक्रवार/);
    expect(dayNameIn('kn', '2026-12-04')).toMatch(scripts.kn);
    expect(dayNameIn('ta', '2026-12-04')).toMatch(scripts.ta);
    expect(monthNameIn('en', '2026-12')).toBe('December 2026');
    expect(monthNameIn('hi', '2026-01')).toMatch(/जनवरी 2026/);
    expect(monthOnlyIn('en', '2026-11')).toBe('November');
  });

  it('a late reason typed in any of the four languages counts its letters', () => {
    expect(reasonLetters('Bus was late')).toBe(10);
    expect(reasonLetters(' . . ')).toBe(0);
    for (const l of ['hi', 'kn', 'ta'] as const) {
      expect(reasonLetters(translate(l, 'reasonBus'))).toBeGreaterThanOrEqual(LATE_REASON_MIN);
      expect(reasonLetters(translate(l, 'reasonRain'))).toBeGreaterThanOrEqual(LATE_REASON_MIN);
    }
    // The old check (strip \W) found no letters at all in Hindi.
    expect('बारिश'.replace(/\W/g, '').length).toBe(0);
  });
});

describe('leave, advance and bill wording on My pay', () => {
  const casual = { name: 'Casual', paid: true, left: 3, pending: 0 };

  it('English keeps the exact wording the owner screens had before', () => {
    expect(rangeIn('en', { fromDate: '2027-01-04', toDate: '2027-01-04' })).toBe('4 Jan');
    expect(rangeIn('en', { fromDate: '2027-01-04', toDate: '2027-01-06' })).toBe('4 to 6 Jan');
    expect(rangeIn('en', { fromDate: '2027-01-30', toDate: '2027-02-02' })).toBe('30 Jan to 2 Feb');
    expect([0.5, 1, 3].map((n) => daysWordIn('en', n))).toEqual(['half a day', '1 day', '3 days']);
    expect(leaveStatusIn('en', 'Rejected')).toBe('Turned down');
    expect(leaveHintIn('en', casual, 2)).toBe('2 days, paid. 1 casual left after this.');
    expect(leaveHintIn('en', casual, 5)).toBe('5 days: 3 paid, 2 unpaid (only 3 casual left this year).');
    expect(leaveHintIn('en', { ...casual, pending: 3 }, 1)).toBe('1 day: 0 paid, 1 unpaid (only 0 casual left this year).');
    expect(leaveHintIn('en', { name: 'Unpaid', paid: false, left: 0, pending: 0 }, 0.5)).toBe('half a day of unpaid leave: this comes off salary.');
    expect(leaveHintIn('en', casual, 0)).toBe('');
    expect(leaveHintIn('en', undefined, 2)).toBe('');
    expect(shortDateIn('en', '2026-09-07')).toBe('7 Sep');
    expect(shortMonthIn('en', '2027-03')).toBe('Mar');
  });

  it('Hindi, Kannada and Tamil give the same numbers in their own words', () => {
    expect(leaveHintIn('hi', casual, 5)).toBe('5 दिन: 3 वेतन सहित, 2 बिना वेतन (इस साल Casual की सिर्फ़ 3 बची हैं)।');
    expect(leaveHintIn('ta', casual, 2)).toBe('2 நாட்கள், சம்பளத்துடன். இதற்குப் பிறகு Casual 1 மீதம்.');
    expect(daysWordIn('kn', 0.5)).toBe('ಅರ್ಧ ದಿನ');
    for (const l of ['hi', 'kn', 'ta'] as const) {
      const re = { hi: /\p{Script=Devanagari}/u, kn: /\p{Script=Kannada}/u, ta: /\p{Script=Tamil}/u }[l];
      // Both ends of a range carry a month name in that language, so "4 to 6" never loses its month.
      const r = rangeIn(l, { fromDate: '2027-01-04', toDate: '2027-01-06' });
      expect(r).toMatch(re);
      expect(r).toMatch(/^4\D.*6\D/);
      expect(shortMonthIn(l, '2027-03')).toBe(monthOnlyIn(l, '2027-03'));
      expect(leaveStatusIn(l, 'Requested')).toMatch(re);
    }
  });

  it('every claim category the server allows has a translation, and an unknown one passes through', () => {
    for (const c of CLAIM_CATEGORIES) {
      expect(categoryIn('en', c)).toBe(c);
      for (const l of ['hi', 'kn', 'ta'] as const) expect(categoryIn(l, c)).not.toBe(c);
    }
    expect(categoryIn('hi', 'Fuel')).toBe('ईंधन');
    expect(categoryIn('ta', 'Stationery')).toBe('Stationery');
  });

  it('claim status lines', () => {
    const c = { status: 'Approved' as const, paidInCash: false, payMonth: '2027-02', decisionNote: null };
    expect(claimStatusIn('en', c)).toBe('Comes with Feb salary');
    expect(claimStatusIn('en', { ...c, payMonth: null })).toBe('Comes with the next salary');
    expect(claimStatusIn('en', { ...c, status: 'Paid' })).toBe('Paid with Feb salary');
    // Before, a paid claim with no month read "Paid with  salary".
    expect(claimStatusIn('en', { ...c, status: 'Paid', payMonth: null })).toBe('Paid with salary');
    expect(claimStatusIn('en', { ...c, paidInCash: true })).toBe('Paid in cash');
    expect(claimStatusIn('en', { ...c, status: 'Rejected', decisionNote: 'No bill' })).toBe('Turned down: No bill');
    expect(claimStatusIn('en', { ...c, status: 'Requested' })).toBe('Waiting for the owner');
    expect(claimStatusIn('hi', c)).toBe('फ़रवरी की तनख़्वाह के साथ आएगा');
  });

  it('advance plan lines', () => {
    const a = { status: 'Active' as const, monthlyRepayMinor: 200000, startMonth: '2027-01', decisionNote: null,
      schedule: [{ month: '2027-01' }, { month: '2027-02' }, { month: '2027-03' }], repayments: [] as { month: string }[] };
    expect(advancePlanIn('en', a)).toBe('₹2,000 a month from Jan · last in Mar');
    expect(advancePlanIn('en', { ...a, status: 'Repaid', schedule: [], repayments: [{ month: '2027-03' }] })).toBe('Fully repaid in Mar');
    expect(advancePlanIn('en', { ...a, status: 'Rejected' })).toBe('Turned down');
    expect(advancePlanIn('kn', a)).toMatch(/^ಜನವರಿ ರಿಂದ ತಿಂಗಳಿಗೆ ₹2,000 · ಕೊನೆಯ ಕಂತು ಮಾರ್ಚ್ ರಲ್ಲಿ$/);
    expect(advancePlanIn('ta', { ...a, status: 'Rejected', decisionNote: 'Next month' })).toBe('நிராகரிக்கப்பட்டது: Next month');
  });
});
