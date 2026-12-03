// The staff screens' dictionary (frontend/src/i18n.ts) is a plain module, so it is checked here with the backend's tests.
import { describe, expect, it } from 'vitest';
import { dayNameIn, LANGS, monthNameIn, monthOnlyIn, NEEDS_HUMAN_CHECK, placeholders, STRINGS, translate, type Key } from '../../frontend/src/i18n';
import { LATE_REASON_MIN, reasonLetters } from '../src/lib/rules';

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
