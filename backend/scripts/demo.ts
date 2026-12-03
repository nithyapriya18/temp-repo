// A clearly labelled DEMO shop for local testing only: "Demo Textiles". Never run against live.
import { hashPassword } from '../src/lib/auth.js';
import { prisma } from '../src/lib/db.js';
import { ensureLeaveTypes, writeLeaveMarks } from '../src/lib/leaves.js';
import { addDays, datesOfMonth, leaveWorkingDays, nextMonth, todayIst, weekday } from '../src/lib/rules.js';

if (!/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? '')) throw new Error('Demo data is for the local database only.');
await prisma.business.deleteMany({ where: { name: 'Demo Textiles (demo)' } });
const b = await prisma.business.create({ data: { name: 'Demo Textiles (demo)', latitude: 12.9255, longitude: 77.5937, shiftStart: '09:30', weeklyOff: 0 } });
const pw = await hashPassword('demo-pass-123');
await prisma.user.create({ data: { businessId: b.id, role: 'Owner', name: 'Demo Owner', mobile: '9000000001', passwordHash: pw } });
const people = [['Sunita Rao', 'Cashier', 18000], ['Ravi Kumar', 'Sales', 14000], ['Imran Shaikh', 'Sales', 14000], ['Priya Nair', 'Accounts', 26000], ['Arjun Gowda', 'Stock room', 12000], ['Meena Pillai', 'Sales', 14000], ['Kiran Desai', 'Delivery', 11000], ['Faisal Khan', 'Tailor', 16000]] as const;
const today = todayIst();
const prev = new Date(); prev.setUTCDate(1); prev.setUTCMonth(prev.getUTCMonth() - 1);
const dates = [...datesOfMonth(prev.toISOString().slice(0, 7)), ...datesOfMonth(today.slice(0, 7))].filter((d) => d < today && weekday(d) !== 0);
let n = 2;
for (const [name, designation, salary] of people) {
  const u = await prisma.user.create({ data: { businessId: b.id, name, designation, mobile: `90000000${String(n++).padStart(2, '0')}`, passwordHash: pw, monthlySalaryMinor: salary * 100, joiningDate: '2026-01-01' } });
  for (const date of dates) {
    const r = (date.charCodeAt(9) * 7 + name.length * 13) % 29;
    if (r === 0) continue; // absent
    if (r === 1) { await prisma.dayMark.create({ data: { businessId: b.id, userId: u.id, date, status: 'Leave', byUserId: u.id } }); continue; }
    const time = r === 2 ? '10:05' : `09:${String(15 + (r % 14)).padStart(2, '0')}`;
    await prisma.punch.create({ data: { businessId: b.id, userId: u.id, date, kind: 'In', time, distanceMeters: 20 + r, accuracyMeters: 15, lateReason: r === 2 ? 'Bus late' : null } });
  }
}
// Advances: one given last month and being repaid, one a staff member has asked for and is waiting on the owner.
const owner = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, role: 'Owner' } });
const ravi = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Ravi Kumar' } });
const meena = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Meena Pillai' } });
const prevMonth = prev.toISOString().slice(0, 7);
await prisma.advance.create({ data: { businessId: b.id, userId: ravi.id, amountMinor: 600_000, monthlyRepayMinor: 200_000, startMonth: prevMonth, reason: 'Sister’s wedding',
  status: 'Active', requestedBy: 'Owner', givenOn: `${prevMonth}-05`, decidedByUserId: owner.id } });
await prisma.advance.create({ data: { businessId: b.id, userId: meena.id, amountMinor: 300_000, monthlyRepayMinor: 100_000, startMonth: nextMonth(today.slice(0, 7)),
  reason: 'School fees for my son', status: 'Requested', requestedBy: 'Staff' } });
// Leaves: two approved last month (one Casual, one Unpaid so the salary cut shows) and one Sick request waiting.
const types = await ensureLeaveTypes(b);
const type = (name: string) => types.find((t) => t.name === name)!;
const prevWork = datesOfMonth(prevMonth).filter((d) => weekday(d) !== 0);
const approve = async (who: string, typeName: string, from: string, to: string, reason: string, requestedBy: 'Owner' | 'Staff') => {
  const u = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: who } });
  const t = type(typeName);
  const dates = leaveWorkingDays(from, to, b.weeklyOff, u.joiningDate);
  await prisma.$transaction(async (tx) => {
    const r = await tx.leaveRequest.create({ data: { businessId: b.id, userId: u.id, leaveTypeId: t.id, fromDate: from, toDate: to, days: dates.length, reason, status: 'Approved', requestedBy, decidedByUserId: owner.id } });
    await tx.punch.deleteMany({ where: { userId: u.id, date: { in: dates } } });
    await writeLeaveMarks(tx, r, t.name, dates, owner.id);
  });
};
await approve('Sunita Rao', 'Casual', prevWork[9], prevWork[10], 'Cousin’s wedding in Mysuru', 'Staff');
await approve('Imran Shaikh', 'Unpaid', prevWork[14], prevWork[14], 'Personal work', 'Owner');
const priya = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Priya Nair' } });
const soon = leaveWorkingDays(addDays(today, 5), addDays(today, 12), b.weeklyOff).slice(0, 2).filter((d, _, all) => d.slice(0, 4) === all[0].slice(0, 4));
await prisma.leaveRequest.create({ data: { businessId: b.id, userId: priya.id, leaveTypeId: type('Sick').id, fromDate: soon[0], toDate: soon[1], days: soon.length,
  reason: 'Minor surgery, doctor says two days rest', status: 'Requested', requestedBy: 'Staff' } });
console.log('Demo shop ready. Owner: 9000000001 / demo-pass-123. Staff: 9000000002 to 9000000009, same password.');
await prisma.$disconnect();
