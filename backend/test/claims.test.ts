// Expense claim rules: which bills can be claimed, which salary pays them back, which photos are kept.
import { describe, expect, it } from 'vitest';
import { MAX_PHOTO_BYTES, parsePhoto } from '../src/lib/claims.js';
import { claimPayMonth, claimProblem } from '../src/lib/rules.js';

const today = '2027-03-03';
const dataUrl = (bytes: number[] | Buffer, type = 'image/jpeg') => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const WEBP = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 ')];

describe('which bills can be claimed', () => {
  it('accepts a bill from today or the last 90 days', () => {
    expect(claimProblem({ spentOn: today, amountRupees: 450 }, today)).toBeNull();
    expect(claimProblem({ spentOn: '2026-12-03', amountRupees: 450 }, today)).toBeNull(); // exactly 90 days back
  });
  it('refuses future dates, bills older than 90 days, zero and very large amounts', () => {
    expect(claimProblem({ spentOn: '2027-03-04', amountRupees: 450 }, today)).toMatch(/future/);
    expect(claimProblem({ spentOn: '2026-12-02', amountRupees: 450 }, today)).toMatch(/90 days/);
    expect(claimProblem({ spentOn: today, amountRupees: 0 }, today)).toMatch(/amount/);
    expect(claimProblem({ spentOn: today, amountRupees: 100_001 }, today)).toMatch(/owner/);
  });
});

describe('which salary pays a claim back', () => {
  it('last month’s salary when it is not saved yet (it is usually paid in the first days of this month)', () => {
    expect(claimPayMonth(today, '2026-01-01', null)).toBe('2027-02');
  });
  it('the month after the latest saved payslip', () => {
    expect(claimPayMonth(today, '2026-01-01', '2027-02')).toBe('2027-03');
    expect(claimPayMonth(today, '2026-01-01', '2027-03')).toBe('2027-04');
    expect(claimPayMonth(today, '2026-01-01', '2026-11')).toBe('2027-02'); // an older saved month changes nothing
  });
  it('never a month before the person joined', () => {
    expect(claimPayMonth(today, '2027-03-01', null)).toBe('2027-03');
  });
  it('crosses the year end', () => {
    expect(claimPayMonth('2027-01-10', null, null)).toBe('2026-12');
    expect(claimPayMonth('2027-01-10', null, '2026-12')).toBe('2027-01');
  });
});

describe('bill photos', () => {
  it('keeps JPEG, PNG and WebP, known by their first bytes', () => {
    expect(parsePhoto(dataUrl(JPEG))).toMatchObject({ type: 'image/jpeg' });
    expect(parsePhoto(dataUrl(PNG, 'image/png'))).toMatchObject({ type: 'image/png' });
    expect(parsePhoto(dataUrl(WEBP, 'image/webp'))).toMatchObject({ type: 'image/webp' });
  });
  it('goes by the bytes, not the type the phone claims', () => {
    expect(parsePhoto(dataUrl(PNG, 'image/jpeg'))).toMatchObject({ type: 'image/png' });
    expect(parsePhoto(dataUrl(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml'))).toHaveProperty('error');
    expect(parsePhoto(dataUrl(Buffer.from('<html><script>x</script></html>')))).toHaveProperty('error');
  });
  it('refuses anything that is not an image data URL, and photos that are too large', () => {
    expect(parsePhoto('data:text/html;base64,PGh0bWw+')).toHaveProperty('error');
    expect(parsePhoto('https://example.com/bill.jpg')).toHaveProperty('error');
    expect(parsePhoto(dataUrl(Buffer.concat([Buffer.from(JPEG), Buffer.alloc(MAX_PHOTO_BYTES)])))).toMatchObject({ error: expect.stringMatching(/too large/) });
  });
});
