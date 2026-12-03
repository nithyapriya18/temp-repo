// Roll Call's invoice to the business as a PDF. Once the owner records payment, the same PDF is the receipt.
import type { Invoice } from '@prisma/client';
import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import { SELLER } from './billing.js';
import { rupeesInWords } from './payslip.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
const inr = (minor: number) => `Rs. ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)}`;

export function sendInvoice(res: Response, inv: Invoice) {
  const paid = inv.status === 'Paid';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Roll-Call-${inv.number}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(res);
  const ink = '#171A33', muted = '#555A78', line = '#DDD9CE', indigo = '#232B7A', left = 48, width = doc.page.width - 96;
  const rule = () => { doc.moveTo(left, doc.y + 6).lineTo(left + width, doc.y + 6).strokeColor(line).stroke(); doc.moveDown(1); };

  doc.fillColor(indigo).font('Helvetica-Bold').fontSize(20).text('Roll Call', left, 48);
  doc.font('Helvetica').fontSize(10).fillColor(muted).text(`by ${SELLER.name}`);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(ink).text(paid ? 'Invoice and receipt' : 'Invoice', left, 48, { width, align: 'right' });
  doc.font('Helvetica').fontSize(10).fillColor(muted).text(inv.number, left, doc.y, { width, align: 'right' });
  doc.moveDown(1.5);
  rule();

  const top = doc.y;
  const col = (x: number, title: string, lines: string[]) => {
    doc.font('Helvetica-Bold').fontSize(9).fillColor(muted).text(title.toUpperCase(), x, top, { width: width / 2 - 10 });
    doc.font('Helvetica').fontSize(11).fillColor(ink);
    for (const l of lines) doc.text(l, x, doc.y, { width: width / 2 - 10 });
  };
  col(left, 'From', [SELLER.name, SELLER.address ?? 'Address: to be added', `GSTIN: ${inv.sellerGstin ?? 'not yet added'}`]);
  const leftBottom = doc.y;
  col(left + width / 2 + 10, 'Bill to', [inv.buyerName, ...(inv.buyerAddress ? [inv.buyerAddress] : []), ...(inv.buyerGstin ? [`GSTIN: ${inv.buyerGstin}`] : [])]);
  doc.y = Math.max(leftBottom, doc.y);
  doc.moveDown(1);
  for (const [k, v] of [['Invoice date', day(inv.issuedOn)], ['Due by', day(inv.dueOn)], ['For', monthName(inv.month)]]) {
    const yy = doc.y; doc.fillColor(muted).text(k, left, yy); doc.fillColor(ink).text(v, left + 120, yy); doc.moveDown(0.3);
  }
  doc.moveDown(1);
  rule();

  const row = (k: string, v: string, bold = false) => {
    const yy = doc.y;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 13 : 11).fillColor(ink).text(k, left, yy, { width: width - 140 });
    doc.text(v, left, yy, { width, align: 'right' });
    doc.moveDown(0.5);
  };
  const usage = inv.staffCount * inv.ratePerStaffMinor;
  row(`${inv.planName}, ${monthName(inv.month)}: ${inv.staffCount} staff tracked x ${inr(inv.ratePerStaffMinor)}`, inr(usage));
  if (usage < inv.minimumMinor) row(`Monthly minimum is ${inr(inv.minimumMinor)}`, `+ ${inr(inv.minimumMinor - usage)}`);
  if (inv.gstMinor) { row('Subtotal', inr(inv.subtotalMinor)); row(`GST ${inv.gstRateBp / 100}%`, inr(inv.gstMinor)); }
  rule();
  row(paid ? 'Total paid' : 'Total due', inr(inv.totalMinor), true);
  doc.font('Helvetica').fontSize(10).fillColor(muted).text(`Rupees ${rupeesInWords(inv.totalMinor / 100)} only`, left);
  doc.moveDown(1.5);

  if (paid) {
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#1F7A4D').text('PAID', left);
    doc.font('Helvetica').fontSize(10).fillColor(ink)
      .text(`Paid on ${inv.paidOn ? day(inv.paidOn) : '-'} by ${inv.paidMethod ?? '-'}${inv.paidReference ? `, reference ${inv.paidReference}` : ''}.`, left)
      .fillColor(muted).text('Payment recorded by the business owner in Roll Call.', left);
    doc.moveDown(1.5);
  }

  doc.fontSize(9).fillColor(muted);
  if (inv.placeholderPrice) doc.text('Placeholder price: Studio NPV has not set the final Roll Call price yet. This invoice is for trying out billing.', left);
  if (!inv.gstMinor) doc.text('No GST charged: the seller GSTIN is not yet added.', left);
  doc.text('Staff tracked = staff with any punch or owner mark in the month. This is a computer-made invoice and needs no signature.', left);
  doc.end();
}
