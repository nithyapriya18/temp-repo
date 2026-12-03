// Rules for Roll Call's own billing to the business: amounts, which months are billed, dates, numbers, GSTIN.
import { describe, expect, it } from 'vitest';
import { billableMonths, financialYear, invoiceAmounts, invoiceDates, invoiceNumber, invoiceStatus, isValidGstin, PLAN } from '../src/lib/billing.js';

describe('billing rules', () => {
  const plan = { perStaffMinor: 4_900, minimumMinor: 29_900 };

  it('charges per staff member tracked, with the monthly minimum for small teams', () => {
    expect(invoiceAmounts(8, plan, null)).toMatchObject({ usageMinor: 39_200, minimumApplied: false, subtotalMinor: 39_200, gstMinor: 0, totalMinor: 39_200 });
    expect(invoiceAmounts(3, plan, null)).toMatchObject({ usageMinor: 14_700, minimumApplied: true, subtotalMinor: 29_900, totalMinor: 29_900 });
    expect(invoiceAmounts(0, plan, null).totalMinor).toBe(29_900);
    // Exactly at the minimum: not "applied".
    expect(invoiceAmounts(1, { perStaffMinor: 29_900, minimumMinor: 29_900 }, null).minimumApplied).toBe(false);
  });

  it('adds 18% GST only once the seller has a GSTIN', () => {
    expect(invoiceAmounts(10, plan, null)).toMatchObject({ gstRateBp: 0, gstMinor: 0, totalMinor: 49_000 });
    expect(invoiceAmounts(10, plan, '29ABCDE1234F1ZW')).toMatchObject({ gstRateBp: 1800, gstMinor: 8_820, totalMinor: 57_820 });
    expect(invoiceAmounts(7, { perStaffMinor: 4_999, minimumMinor: 0 }, 'x').gstMinor).toBe(Math.round(34_993 * 0.18)); // rounds to the paisa
  });

  it('the sign-up month is free; finished months after it are billed, never the current month', () => {
    expect(billableMonths('2026-12', '2026-12', 1)).toEqual([]);
    expect(billableMonths('2026-11', '2026-12', 1)).toEqual([]); // November is the free month, December isn't over
    expect(billableMonths('2026-09', '2026-12', 1)).toEqual(['2026-10', '2026-11']);
    expect(billableMonths('2026-10', '2027-02', 1)).toEqual(['2026-11', '2026-12', '2027-01']); // across the year end
    expect(billableMonths('2026-10', '2026-12', 0)).toEqual(['2026-10', '2026-11']);
    expect(PLAN.placeholderPrice).toBe(true); // flip only when Studio NPV sets the real price
  });

  it('dates an invoice on the 1st of the next month, due 15 days later', () => {
    expect(invoiceDates('2026-11')).toEqual({ issuedOn: '2026-12-01', dueOn: '2026-12-16' });
    expect(invoiceDates('2026-12')).toEqual({ issuedOn: '2027-01-01', dueOn: '2027-01-16' });
  });

  it('numbers invoices within the Indian financial year (April to March)', () => {
    expect(financialYear('2026-12-01')).toBe('2627');
    expect(financialYear('2027-03-31')).toBe('2627');
    expect(financialYear('2027-04-01')).toBe('2728');
    expect(financialYear('2099-06-01')).toBe('9900');
    expect(invoiceNumber('2627', 1)).toBe('RC-2627-00001');
    expect(invoiceNumber('2627', 1).length).toBeLessThanOrEqual(16);
  });

  it('a due invoice becomes overdue the day after its due date', () => {
    expect(invoiceStatus({ status: 'Due', dueOn: '2026-12-16' }, '2026-12-16')).toBe('Due');
    expect(invoiceStatus({ status: 'Due', dueOn: '2026-12-16' }, '2026-12-17')).toBe('Overdue');
    expect(invoiceStatus({ status: 'Paid', dueOn: '2026-12-16' }, '2027-02-01')).toBe('Paid');
  });

  it('checks a GSTIN by its pattern and its check character', () => {
    expect(isValidGstin('27AAPFU0939F1ZV')).toBe(true);
    expect(isValidGstin('29ABCDE1234F1ZW')).toBe(true);
    expect(isValidGstin(' 29abcde1234f1zw ')).toBe(true); // spaces and lower case are tidied
    expect(isValidGstin('29ABCDE1234F1Z5')).toBe(false); // wrong check character
    expect(isValidGstin('27AAPFU0939F1V')).toBe(false); // too short
    expect(isValidGstin('27AAPFU0939F1XV')).toBe(false); // 14th character must be Z
    expect(isValidGstin('')).toBe(false);
  });
});
