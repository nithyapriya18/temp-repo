// Staff papers and profile details: which files are kept, and how typed bank and contact details are tidied.
import { describe, expect, it } from 'vitest';
import { cleanProfile, isIfsc, maskAccount, MAX_DOC_BYTES, parseDocument } from '../src/lib/documents.js';

const dataUrl = (bytes: number[] | Buffer, type = 'image/jpeg') => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const WEBP = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 ')];
const PDF = [...Buffer.from('%PDF-1.4\n%demo')];

describe('which papers are kept', () => {
  it('keeps photos and PDFs, typed by their first bytes', () => {
    expect(parseDocument(dataUrl(JPEG))).toMatchObject({ type: 'image/jpeg' });
    expect(parseDocument(dataUrl(PNG, 'image/png'))).toMatchObject({ type: 'image/png' });
    expect(parseDocument(dataUrl(WEBP, 'image/webp'))).toMatchObject({ type: 'image/webp' });
    expect(parseDocument(dataUrl(PDF, 'application/pdf'))).toMatchObject({ type: 'application/pdf' });
    // What the phone claims doesn't matter: a PDF labelled as a photo is still stored as a PDF.
    expect(parseDocument(dataUrl(PDF, 'image/jpeg'))).toMatchObject({ type: 'application/pdf' });
  });

  it('turns away anything else, even dressed up as a photo or PDF', () => {
    expect(parseDocument(dataUrl([...Buffer.from('<html><script>alert(1)</script>')], 'image/png'))).toEqual({ error: 'Send a photo (JPEG, PNG or WebP) or a PDF.' });
    expect(parseDocument(dataUrl([...Buffer.from('<svg onload=alert(1)>')], 'application/pdf'))).toEqual({ error: 'Send a photo (JPEG, PNG or WebP) or a PDF.' });
    expect(parseDocument(`data:text/html;base64,${Buffer.from('<p>').toString('base64')}`)).toEqual({ error: 'The file didn’t come through. Try again.' });
    expect(parseDocument('not a data url')).toEqual({ error: 'The file didn’t come through. Try again.' });
    expect(parseDocument('data:application/pdf;base64,')).toEqual({ error: 'The file didn’t come through. Try again.' });
  });

  it('turns away files over the size limit', () => {
    const big = Buffer.concat([Buffer.from(PDF), Buffer.alloc(MAX_DOC_BYTES)]);
    expect(parseDocument(dataUrl(big, 'application/pdf'))).toEqual({ error: 'The file is too large. Take a photo instead, or use a PDF under 1.5 MB.' });
    const justFits = Buffer.concat([Buffer.from(PDF), Buffer.alloc(MAX_DOC_BYTES - PDF.length)]);
    expect(parseDocument(dataUrl(justFits, 'application/pdf'))).toMatchObject({ type: 'application/pdf' });
  });
});

describe('profile details', () => {
  it('tidies what was typed: spaces out of the account, IFSC in capitals, mobile to 10 digits', () => {
    expect(cleanProfile({ bankAccount: ' 5010 1234 5678 ', bankIfsc: 'hdfc 0001234', emergencyMobile: '+91 98450 12345', emergencyName: ' Lakshmi ', address: '' }))
      .toEqual({ data: { bankAccount: '501012345678', bankIfsc: 'HDFC0001234', emergencyMobile: '9845012345', emergencyName: 'Lakshmi', address: null } });
  });

  it('leaves out what wasn’t sent, and an empty box clears the field', () => {
    expect(cleanProfile({})).toEqual({ data: { bankAccount: undefined, bankIfsc: undefined, emergencyMobile: undefined, emergencyName: undefined, address: undefined } });
    expect(cleanProfile({ bankAccount: '', bankIfsc: null })).toMatchObject({ data: { bankAccount: null, bankIfsc: null } });
  });

  it('says plainly what is wrong', () => {
    expect(cleanProfile({ bankAccount: '12345' })).toEqual({ error: 'A bank account number is 9 to 18 digits.' });
    expect(cleanProfile({ bankAccount: '5010ABC45678' })).toEqual({ error: 'A bank account number is 9 to 18 digits.' });
    expect(cleanProfile({ bankIfsc: 'HDFC1001234' })).toMatchObject({ error: expect.stringContaining('SBIN0001234') });
    expect(cleanProfile({ emergencyMobile: '12345' })).toEqual({ error: 'Enter the emergency contact’s 10-digit mobile number.' });
  });

  it('knows an IFSC and hides all but the last 4 digits of an account', () => {
    expect(isIfsc('SBIN0040411')).toBe(true);
    expect(isIfsc('SBIN040411')).toBe(false);
    expect(isIfsc('sbin0040411')).toBe(false);
    expect(maskAccount('501012345678')).toBe('••••5678');
    expect(maskAccount('123456789')).toBe('••••6789');
    expect(maskAccount('1234')).toBe('1234');
  });
});
