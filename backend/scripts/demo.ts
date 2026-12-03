// A clearly labelled DEMO shop for local testing only: "Demo Textiles". Never run against live.
import { crc32, deflateSync } from 'node:zlib';
import PDFDocument from 'pdfkit';
import { hashPassword } from '../src/lib/auth.js';
import { syncInvoices } from '../src/lib/billing.js';
import { prisma } from '../src/lib/db.js';
import { ensureLeaveTypes, writeLeaveMarks } from '../src/lib/leaves.js';
import { releasePayslips } from '../src/lib/service.js';
import { addDays, addMinutes, datesOfMonth, dayWords, leaveWorkingDays, nextMonth, todayIst, weekday } from '../src/lib/rules.js';

if (!/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? '')) throw new Error('Demo data is for the local database only.');
await prisma.business.deleteMany({ where: { name: 'Demo Textiles (demo)' } });
const b = await prisma.business.create({ data: { name: 'Demo Textiles (demo)', latitude: 12.9255, longitude: 77.5937, shiftStart: '09:30', weeklyOff: 0 } });
const pw = await hashPassword('demo-pass-123');
await prisma.user.create({ data: { businessId: b.id, role: 'Owner', name: 'Demo Owner', mobile: '9000000001', passwordHash: pw } });
const people = [['Sunita Rao', 'Cashier', 18000], ['Ravi Kumar', 'Sales', 14000], ['Imran Shaikh', 'Sales', 14000], ['Priya Nair', 'Accounts', 26000], ['Arjun Gowda', 'Stock room', 12000], ['Meena Pillai', 'Sales', 14000], ['Kiran Desai', 'Delivery', 11000], ['Faisal Khan', 'Tailor', 16000],
  // Pay types: Lakshmi is paid by the day (₹650 for each day worked), Rohan by the hour (₹110, from his punches).
  ['Lakshmi Devi', 'Helper', 650, 'Daily'], ['Rohan Shetty', 'Packing', 110, 'Hourly'],
  // Deepa does the billing counter; Suresh (security) joined on the 10th of last month, so his first salary is part of a month.
  ['Deepa Hegde', 'Billing', 15000], ['Suresh Babu', 'Security', 13000],
  // Anita left on the 20th of last month (marked as left below). Her last salary isn't saved yet and her bank details,
  // contact and one paper are still on file, so the whole leaving flow shows on first open.
  ['Anita Joseph', 'Sales', 13000]] as const;
const today = todayIst();
const prev = new Date(); prev.setUTCDate(1); prev.setUTCMonth(prev.getUTCMonth() - 1);
const anitaLastDay = `${prev.toISOString().slice(0, 7)}-20`;
const lastDay = (name: string) => (name === 'Anita Joseph' ? anitaLastDay : null);
// Two months of history: the month before last (payslips saved at the end, so My pay has payslips to open) and last
// month (left open, so the owner can try marks, fixes and "Save payslips" herself), plus this month so far.
const prev2Month = nextMonth(prev.toISOString().slice(0, 7), -1);
const joined = (name: string) => (name === 'Suresh Babu' ? `${prev.toISOString().slice(0, 7)}-10` : '2026-01-01');
// Holidays: one last month (the shop was shut, nobody punched) and one coming up soon.
const prevHoliday = datesOfMonth(prev.toISOString().slice(0, 7)).filter((d) => weekday(d) !== 0)[3];
const nextHoliday = leaveWorkingDays(addDays(today, 3), addDays(today, 10), 0)[0];
await prisma.holiday.createMany({ data: [{ businessId: b.id, date: prevHoliday, name: 'Shop anniversary (demo)' }, { businessId: b.id, date: nextHoliday, name: 'Festival (demo)' }] });
const dates = [...datesOfMonth(prev2Month), ...datesOfMonth(prev.toISOString().slice(0, 7)), ...datesOfMonth(today.slice(0, 7))].filter((d) => d < today && weekday(d) !== 0 && d !== prevHoliday);
let n = 2;
// Shifts: Imran works the Evening shift (12:00 for 9 hours, till 21:00), so his day runs 2½ hours later than the main 09:30 shift.
const eveningShift = await prisma.shift.create({ data: { businessId: b.id, name: 'Evening', start: '12:00', minutes: 540 } });
// Suresh (security) is the night watchman: Night, 22:00 for 8 hours, till 06:00. His punches go on the date the shift
// began, so an In at 22:05 and an Out at 06:10 sit on the same day. Yesterday he left without punching out, so the
// owner's Today board shows him under "Still in from <yesterday>" until 14:00, with a way to fix the Out.
const nightShift = await prisma.shift.create({ data: { businessId: b.id, name: 'Night', start: '22:00', minutes: 480 } });
const yesterday = addDays(today, -1);
for (const [name, designation, salary, payType = 'Monthly'] of people) {
  const night = name === 'Suresh Babu';
  const shiftId = name === 'Imran Shaikh' ? eveningShift.id : night ? nightShift.id : null;
  const later = night ? 750 : shiftId ? 150 : 0;
  const u = await prisma.user.create({ data: { businessId: b.id, name, designation, mobile: `90000000${String(n++).padStart(2, '0')}`, passwordHash: pw, monthlySalaryMinor: salary * 100, payType, joiningDate: joined(name), shiftId,
    // Priya (9000000005) is the manager: the team's day, leaves and claims, but no pay, billing or settings.
    isManager: name === 'Priya Nair' } });
  for (const date of dates.filter((d) => d >= joined(name) && d <= (lastDay(name) ?? d))) {
    const r = (date.charCodeAt(9) * 7 + name.length * 13) % 29;
    if (r === 0) continue; // absent
    if (r === 1) { await prisma.dayMark.create({ data: { businessId: b.id, userId: u.id, date, status: 'Leave', byUserId: u.id } }); continue; }
    const time = addMinutes(r === 2 ? '10:05' : `09:${String(15 + (r % 14)).padStart(2, '0')}`, later);
    await prisma.punch.create({ data: { businessId: b.id, userId: u.id, date, kind: 'In', time, distanceMeters: 20 + r, accuracyMeters: 15, lateReason: r === 2 ? 'Bus late' : null } });
    // Out at the end of the day. The tailor stays late on busy days (overtime); everyone else leaves on time.
    const late = name === 'Faisal Khan' && r % 4 === 0;
    if (night && date === yesterday) continue;
    if (night) { await prisma.punch.create({ data: { businessId: b.id, userId: u.id, date, kind: 'Out', time: `06:${String(5 + (r % 10)).padStart(2, '0')}`, distanceMeters: 18 + r, accuracyMeters: 15 } }); continue; }
    await prisma.punch.create({ data: { businessId: b.id, userId: u.id, date, kind: 'Out', time: late ? '20:45' : addMinutes(`18:${String(35 + (r % 10)).padStart(2, '0')}`, later), distanceMeters: 18 + r, accuracyMeters: 15 } });
    // Rohan (hourly) punches his lunch, so his paid hours leave out the 45 minutes.
    if (payType === 'Hourly') await prisma.punch.createMany({ data: [{ businessId: b.id, userId: u.id, date, kind: 'LunchOut', time: '13:30', distanceMeters: 20, accuracyMeters: 15 },
      { businessId: b.id, userId: u.id, date, kind: 'LunchIn', time: '14:15', distanceMeters: 20, accuracyMeters: 15 }] });
  }
}
// Overtime: paid at time and a half here. Kiran also worked four hours on a Sunday last month (all of it overtime).
// PF and ESI are on. Priya (₹26,000) is above the ESI limit, so only PF comes off her pay; Kiran isn't enrolled in PF.
await prisma.business.update({ where: { id: b.id }, data: { overtimeRate: 1.5, pfEnabled: true, esiEnabled: true } });
await prisma.user.updateMany({ where: { businessId: b.id, name: 'Kiran Desai' }, data: { noPf: true } });
// Allowances on top of the salary: Kiran gets travel for deliveries, Sunita a food allowance.
await prisma.user.updateMany({ where: { businessId: b.id, name: 'Kiran Desai' }, data: { allowances: [{ name: 'Travel', amountMinor: 150_000 }] } });
await prisma.user.updateMany({ where: { businessId: b.id, name: 'Sunita Rao' }, data: { allowances: [{ name: 'Food', amountMinor: 80_000 }] } });
const kiran0 = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Kiran Desai' } });
const prevSunday = datesOfMonth(prev.toISOString().slice(0, 7)).find((d) => weekday(d) === 0)!;
await prisma.punch.createMany({ data: [{ businessId: b.id, userId: kiran0.id, date: prevSunday, kind: 'In', time: '10:00', distanceMeters: 25, accuracyMeters: 15 },
  { businessId: b.id, userId: kiran0.id, date: prevSunday, kind: 'Out', time: '14:00', distanceMeters: 25, accuracyMeters: 15 }] });
// Advances: one given last month and being repaid, one a staff member has asked for and is waiting on the owner.
const owner = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, role: 'Owner' } });
const ravi = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Ravi Kumar' } });
const meena = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Meena Pillai' } });
const prevMonth = prev.toISOString().slice(0, 7);
// A punch the owner fixed: Ravi's phone died on one day last month, so his Out was added by hand at 18:30.
const raviOut = await prisma.punch.findFirstOrThrow({ where: { userId: ravi.id, kind: 'Out', date: { startsWith: prevMonth } }, orderBy: { date: 'desc' } });
await prisma.punch.update({ where: { id: raviOut.id }, data: { time: '18:30', distanceMeters: null, accuracyMeters: null, editedByUserId: owner.id, editReason: 'Phone died, left at 18:30 (demo)', editedAt: new Date() } });
await prisma.auditEvent.create({ data: { businessId: b.id, byUserId: owner.id, action: 'punch.fix', detail: `Ravi Kumar ${raviOut.date}: Out added 18:30 (Phone died, left at 18:30 (demo))` } });
await prisma.advance.create({ data: { businessId: b.id, userId: ravi.id, amountMinor: 600_000, monthlyRepayMinor: 200_000, startMonth: prevMonth, reason: 'Sister’s wedding',
  status: 'Active', requestedBy: 'Owner', givenOn: `${prevMonth}-05`, decidedByUserId: owner.id } });
await prisma.advance.create({ data: { businessId: b.id, userId: meena.id, amountMinor: 300_000, monthlyRepayMinor: 100_000, startMonth: nextMonth(today.slice(0, 7)),
  reason: 'School fees for my son', status: 'Requested', requestedBy: 'Staff' } });
// Leaves: two approved last month (one Casual, one Unpaid so the salary cut shows) and one Sick request waiting.
const types = await ensureLeaveTypes(b);
const type = (name: string) => types.find((t) => t.name === name)!;
const prevWork = datesOfMonth(prevMonth).filter((d) => weekday(d) !== 0 && d !== prevHoliday);
const approve = async (who: string, typeName: string, from: string, to: string, reason: string, requestedBy: 'Owner' | 'Staff', halfDay = false) => {
  const u = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: who } });
  const t = type(typeName);
  const dates = leaveWorkingDays(from, to, b.weeklyOff, u.joiningDate, new Set([prevHoliday, nextHoliday]));
  await prisma.$transaction(async (tx) => {
    const r = await tx.leaveRequest.create({ data: { businessId: b.id, userId: u.id, leaveTypeId: t.id, fromDate: from, toDate: to, days: dates.length, halfDay, reason, status: 'Approved', requestedBy, decidedByUserId: owner.id } });
    // Half-day leave keeps the punch: they worked the other half.
    if (!halfDay) await tx.punch.deleteMany({ where: { userId: u.id, date: { in: dates } } });
    await writeLeaveMarks(tx, r, t.name, dates, owner.id);
  });
};
await approve('Sunita Rao', 'Casual', prevWork[9], prevWork[10], 'Cousin’s wedding in Mysuru', 'Staff');
await approve('Imran Shaikh', 'Unpaid', prevWork[14], prevWork[14], 'Personal work', 'Owner');
// Half days: Meena took the afternoon off (half-day Casual leave); Arjun left at lunch, so the owner marked a half day.
await approve('Meena Pillai', 'Casual', prevWork[11], prevWork[11], 'Bank work in the afternoon', 'Staff', true);
const arjun = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Arjun Gowda' } });
await prisma.dayMark.upsert({ where: { userId_date: { userId: arjun.id, date: prevWork[7] } },
  create: { businessId: b.id, userId: arjun.id, date: prevWork[7], status: 'HalfDay', note: 'Left at lunch, unwell', byUserId: owner.id },
  update: { status: 'HalfDay', note: 'Left at lunch, unwell', byUserId: owner.id, leaveTypeId: null, leaveRequestId: null, half: false } });
const priya = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Priya Nair' } });
const soon = leaveWorkingDays(addDays(today, 5), addDays(today, 12), b.weeklyOff, null, new Set([nextHoliday])).slice(0, 2).filter((d, _, all) => d.slice(0, 4) === all[0].slice(0, 4));
await prisma.leaveRequest.create({ data: { businessId: b.id, userId: priya.id, leaveTypeId: type('Sick').id, fromDate: soon[0], toDate: soon[1], days: soon.length,
  reason: 'Minor surgery, doctor says two days rest', status: 'Requested', requestedBy: 'Staff' } });
// Expense claims: one approved and going with last month's salary, two waiting (one with a bill photo), one paid in
// cash, one turned down.
const bill = demoBillPng();
const claim = async (who: string, data: { spentOn: string; category: string; rupees: number; note: string; status: string; payMonth?: string; paidInCash?: boolean; decisionNote?: string; photo?: boolean }) => {
  const u = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: who } });
  await prisma.expenseClaim.create({ data: { businessId: b.id, userId: u.id, spentOn: data.spentOn, category: data.category, amountMinor: data.rupees * 100, note: data.note, status: data.status,
    payMonth: data.payMonth ?? null, paidInCash: data.paidInCash ?? false, decisionNote: data.decisionNote ?? null, decidedByUserId: data.status === 'Requested' ? null : owner.id,
    photo: data.photo ? new Uint8Array(bill) : null, photoType: data.photo ? 'image/png' : null } });
};
await claim('Kiran Desai', { spentOn: prevWork[17], category: 'Fuel', rupees: 450, note: 'Petrol for deliveries in Jayanagar', status: 'Approved', payMonth: prevMonth, photo: true });
await claim('Faisal Khan', { spentOn: addDays(today, -1), category: 'Supplies', rupees: 1280, note: 'Thread and buttons for the wedding order', status: 'Requested', photo: true });
await claim('Arjun Gowda', { spentOn: addDays(today, -2), category: 'Travel', rupees: 180, note: 'Auto to the transport office for a parcel', status: 'Requested' });
await claim('Sunita Rao', { spentOn: prevWork[5], category: 'Phone', rupees: 299, note: 'Shop phone recharge', status: 'Paid', paidInCash: true });
await claim('Ravi Kumar', { spentOn: prevWork[12], category: 'Food', rupees: 350, note: 'Lunch with a customer', status: 'Rejected', decisionNote: 'Lunch isn’t covered. Ask me first next time.' });

// The month before last is closed: Arjun's small advance (₹2,000, all in one go) and Imran's auto fare are on it.
const prev2Work = datesOfMonth(prev2Month).filter((d) => weekday(d) !== 0);
await prisma.advance.create({ data: { businessId: b.id, userId: arjun.id, amountMinor: 200_000, monthlyRepayMinor: 200_000, startMonth: prev2Month, reason: 'Gas cylinder and rent top-up',
  status: 'Active', requestedBy: 'Staff', givenOn: prev2Work[2], decidedByUserId: owner.id } });
await claim('Imran Shaikh', { spentOn: prev2Work[8], category: 'Travel', rupees: 220, note: 'Auto to the wholesale market for fabric rolls', status: 'Approved', payMonth: prev2Month });
// Saved the same way the owner's "Save payslips" does it: the repayment closes Arjun's advance, Imran's claim is Paid.
const staffIds = (await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff' }, select: { id: true } })).map((u) => u.id);
await releasePayslips(await prisma.business.findUniqueOrThrow({ where: { id: b.id } }), prev2Month, staffIds, owner.id);

// Profiles and papers: everyone has an emergency contact and most have bank details (made-up numbers). Ravi's offer
// letter (a PDF the owner added) and his passbook photo (added by Ravi himself) are on file; Kiran has no bank
// details yet, so the owner sees what is missing.
const staffList = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff' }, orderBy: { mobile: 'asc' } });
for (const [i, u] of staffList.entries()) {
  await prisma.user.update({ where: { id: u.id }, data: { emergencyName: `${['Lakshmi', 'Suresh', 'Anand', 'Kavya', 'Ramesh', 'Geetha'][i % 6]} (family)`, emergencyMobile: `98450${String(10000 + i * 137).slice(-5)}`,
    address: `${12 + i}, ${['3rd Cross, Jayanagar', 'BTM 2nd Stage', 'Wilson Garden', 'Banashankari 2nd Stage'][i % 4]}, Bengaluru`,
    ...(u.name === 'Kiran Desai' ? {} : { bankAccount: `5010${String(40000000 + i * 7919).padStart(8, '0')}`, bankIfsc: ['HDFC0001234', 'SBIN0040411', 'CNRB0000567'][i % 3] }) } });
}
const letter = await demoLetterPdf('Ravi Kumar');
await prisma.staffDocument.create({ data: { businessId: b.id, userId: ravi.id, kind: 'Letter', label: 'Offer letter (demo)', file: new Uint8Array(letter), fileType: 'application/pdf',
  sizeBytes: letter.length, uploadedByUserId: owner.id } });
await prisma.staffDocument.create({ data: { businessId: b.id, userId: ravi.id, kind: 'Bank', label: 'Passbook first page (demo)', file: new Uint8Array(bill), fileType: 'image/png', sizeBytes: bill.length, uploadedByUserId: ravi.id } });

// Anita left on the 20th of last month, marked as left the way the owner's sheet does it (signed out, logged). Her
// last salary (last month, up to the 20th) is waiting on Salaries, and her ID copy and bank details are still kept.
const anita = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Anita Joseph' } });
await prisma.user.update({ where: { id: anita.id }, data: { active: false, leftOn: anitaLastDay, sessionVersion: { increment: 1 } } });
await prisma.auditEvent.create({ data: { businessId: b.id, byUserId: owner.id, action: 'staff.edit', detail: `Anita Joseph (marked as left, last day ${dayWords(anitaLastDay)})` } });
await prisma.staffDocument.create({ data: { businessId: b.id, userId: anita.id, kind: 'Aadhaar', label: 'ID card copy (demo)', file: new Uint8Array(bill), fileType: 'image/png', sizeBytes: bill.length, uploadedByUserId: owner.id } });

// Billing: the shop "signed up" at the start of the month before last (its free month), so last month has a
// Roll Call invoice waiting to be marked as paid.
const signup = new Date(`${nextMonth(prevMonth, -1)}-01T06:00:00Z`);
const billed = await prisma.business.update({ where: { id: b.id }, data: { createdAt: signup, billingAddress: '14 Market Road, Jayanagar, Bengaluru 560041' } });
await syncInvoices(billed);

console.log('Demo shop ready. Owner: 9000000001 / demo-pass-123. Staff: 9000000002 to 9000000013, same password (Anita, 9000000014, has left). Manager: Priya, 9000000005.');
await prisma.$disconnect();

/** A one-page made-up offer letter as a PDF, so the demo has a paper on file. */
function demoLetterPdf(name: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  const parts: Buffer[] = [];
  doc.on('data', (c: Buffer) => parts.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(parts))));
  doc.fontSize(18).text('Demo Textiles (demo)').moveDown(0.3).fontSize(10).fillColor('#555').text('14 Market Road, Jayanagar, Bengaluru 560041').moveDown(2);
  doc.fillColor('#000').fontSize(12).text(`Dear ${name},`).moveDown()
    .text('We are glad to offer you the post of Sales staff at our shop. Your monthly salary will be Rs 14,000, paid on the 1st of each month to your bank account. Shop hours are 09:30 to 18:30, with Sunday off.')
    .moveDown().text('This letter is made-up demo data for Roll Call.').moveDown(2).text('Demo Owner');
  doc.end();
  return done;
}

/** A plain drawn "receipt" (white paper, grey text lines, a darker total line) as a small PNG, so the demo has a bill photo. */
function demoBillPng(): Buffer {
  const w = 240, h = 340;
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3, 0);
    for (let x = 0; x < w; x++) {
      const paper = x >= 20 && x < w - 20 && y >= 10 && y < h - 10;
      const line = paper && x >= 40 && ((y >= 40 && y < 52 && x < 200) || (y % 26 < 6 && y > 80 && y < 260 && x < 120 + ((y * 7) % 70)));
      const total = paper && y >= 286 && y < 300 && x >= 120 && x < 200;
      const v = total ? 40 : line ? 150 : paper ? 252 : 205;
      row.fill(v, 1 + x * 3, 4 + x * 3);
    }
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
