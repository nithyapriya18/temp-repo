// Owner reports: attendance, late, overtime and salary cost, month by month. The sums are pure (unit-tested);
// `reportMonths` gathers the months from the same month grid and salary rows the other screens use, so a report
// never disagrees with Month, Salaries or the salary register.
import type { Business } from '@prisma/client';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { prisma } from './db.js';
import { costToBusinessMinor, monthTitle } from './register.js';
import { datesOfMonth, nextMonth, todayIst } from './rules.js';
import { monthDays, registerRows, type MonthDay, type SalaryRow } from './service.js';

/** One person's month in the report. Days are counted only on working days (not the weekly off or a holiday). */
export type PersonMonth = {
  userId: string; name: string;
  /** Working days so far that month (before today for the current month), after the person joined. */
  workingDays: number;
  /** Days they came: a full day counts 1; a half day, or the worked half of half-day leave, counts ½. */
  attendedDays: number;
  lateDays: number; halfDays: number; leaveDays: number; absentDays: number;
  overtimeMinutes: number;
  /** What their month costs the business (the salary register's figure); null when they have no pay set. */
  costMinor: number | null;
  netMinor: number | null;
  saved: boolean;
};

export type ReportMonth = {
  month: string;
  /** The month is over (the current month shows figures so far). */
  finished: boolean;
  people: number;
  workingDays: number; attendedDays: number;
  /** Attended ÷ working days, as a whole percent; null with no working days yet. */
  attendancePct: number | null;
  lateDays: number; halfDays: number; leaveDays: number; absentDays: number;
  overtimeMinutes: number;
  costMinor: number; netMinor: number;
  /** Payslips saved / people with pay that month. */
  savedPayslips: number; payslips: number;
  staff: PersonMonth[];
};

/** The working days and attendance in one person's month grid. */
export function personDays(days: MonthDay[]) {
  const out = { workingDays: 0, attendedDays: 0, lateDays: 0, halfDays: 0, leaveDays: 0, absentDays: 0, overtimeMinutes: 0 };
  for (const d of days) {
    out.overtimeMinutes += d.overtimeMinutes ?? 0;
    // A day off, a holiday, before joining (Off), or a day still to come doesn't count, even if someone came in
    // (work on a day off shows up as overtime instead).
    if (d.dayOff || d.status === 'Off' || d.status === 'Holiday' || d.status === 'NotYet') continue;
    out.workingDays += 1;
    if (d.status === 'Present') out.attendedDays += 1;
    else if (d.status === 'Late') { out.attendedDays += 1; out.lateDays += 1; }
    else if (d.status === 'HalfDay') { out.attendedDays += 0.5; out.halfDays += 1; }
    else if (d.status === 'Leave') { out.leaveDays += d.half ? 0.5 : 1; if (d.half) out.attendedDays += 0.5; }
    else if (d.status === 'Absent') out.absentDays += 1;
  }
  return out;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** Adds up one month: each person's attendance from their days, and their cost from their salary row. */
export function summariseMonth(month: string, finished: boolean, people: { userId: string; name: string; days: MonthDay[] }[], rows: SalaryRow[]): ReportMonth {
  const byUser = new Map(rows.map((r) => [r.userId, r]));
  const names = new Map(people.map((p) => [p.userId, p.name]));
  // Everyone with days that month, plus anyone paid that month whose days we don't have (switched off since).
  const ids = [...new Set([...people.map((p) => p.userId), ...rows.map((r) => r.userId)])];
  const staff: PersonMonth[] = ids.map((userId) => {
    const days = people.find((p) => p.userId === userId)?.days ?? [];
    const row = byUser.get(userId);
    return {
      userId, name: names.get(userId) ?? row?.name ?? '',
      ...personDays(days),
      costMinor: row ? costToBusinessMinor(row) : null,
      netMinor: row ? row.netMinor : null,
      saved: Boolean(row?.released),
    };
  }).filter((p) => p.workingDays > 0 || p.costMinor !== null).sort((a, z) => a.name.localeCompare(z.name));
  const sum = (f: (p: PersonMonth) => number) => staff.reduce((s, p) => s + f(p), 0);
  const workingDays = sum((p) => p.workingDays);
  const attendedDays = sum((p) => p.attendedDays);
  return {
    month, finished, people: staff.length, workingDays, attendedDays, attendancePct: pct(attendedDays, workingDays),
    lateDays: sum((p) => p.lateDays), halfDays: sum((p) => p.halfDays), leaveDays: sum((p) => p.leaveDays), absentDays: sum((p) => p.absentDays),
    overtimeMinutes: sum((p) => p.overtimeMinutes),
    costMinor: sum((p) => p.costMinor ?? 0), netMinor: sum((p) => p.netMinor ?? 0),
    savedPayslips: staff.filter((p) => p.saved).length, payslips: staff.filter((p) => p.costMinor !== null).length,
    staff,
  };
}

/** The months a report covers: up to `count` months ending this month, starting no earlier than the first month with any record. */
export function reportRange(thisMonth: string, firstMonth: string | null, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = nextMonth(thisMonth, -i);
    if (!firstMonth || m >= firstMonth) out.push(m);
  }
  return out.length ? out : [thisMonth];
}

/** The month the business signed up (IST), or an earlier month holding a punch, owner mark or payslip (records typed in from before). */
async function firstMonthWithRecords(b: Business) {
  const [punch, mark, slip] = await Promise.all([
    prisma.punch.findFirst({ where: { businessId: b.id }, orderBy: { date: 'asc' }, select: { date: true } }),
    prisma.dayMark.findFirst({ where: { businessId: b.id }, orderBy: { date: 'asc' }, select: { date: true } }),
    prisma.payslip.findFirst({ where: { businessId: b.id }, orderBy: { month: 'asc' }, select: { month: true } }),
  ]);
  const months = [todayIst(b.createdAt).slice(0, 7), punch?.date.slice(0, 7), mark?.date.slice(0, 7), slip?.month].filter((m): m is string => Boolean(m)).sort();
  return months[0];
}

const hrs = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

/** The report as Excel: a sheet by month and a sheet by person (one line per person per month). */
export async function sendReport(res: Response, b: Business, months: ReportMonth[]) {
  const wb = new ExcelJS.Workbook();
  const byMonth = wb.addWorksheet('By month', { views: [{ state: 'frozen', ySplit: 1 }] });
  byMonth.addRow(['Month', 'Figures', 'Staff', 'Working days', 'Days came', 'Attendance %', 'Late days', 'Half days', 'Leave days', 'Absent days', 'Overtime (hours)', 'Salary cost (Rs)', 'Net pay (Rs)', 'Payslips saved']).font = { bold: true };
  for (const m of months) {
    byMonth.addRow([monthTitle(m.month), m.finished ? 'Month over' : 'So far', m.people, m.workingDays, m.attendedDays, m.attendancePct ?? '', m.lateDays, m.halfDays, m.leaveDays, m.absentDays,
      hrs(m.overtimeMinutes), m.costMinor / 100, m.netMinor / 100, `${m.savedPayslips} of ${m.payslips}`]);
  }
  const byPerson = wb.addWorksheet('By person', { views: [{ state: 'frozen', ySplit: 1 }] });
  byPerson.addRow(['Month', 'Name', 'Working days', 'Days came', 'Late days', 'Half days', 'Leave days', 'Absent days', 'Overtime (hours)', 'Cost to business (Rs)', 'Net pay (Rs)', 'Payslip']).font = { bold: true };
  for (const m of months) {
    for (const p of m.staff) {
      byPerson.addRow([monthTitle(m.month), p.name, p.workingDays, p.attendedDays, p.lateDays, p.halfDays, p.leaveDays, p.absentDays, hrs(p.overtimeMinutes),
        p.costMinor === null ? '' : p.costMinor / 100, p.netMinor === null ? '' : p.netMinor / 100, p.costMinor === null ? 'No pay set' : p.saved ? 'Saved' : 'Not saved yet']);
    }
  }
  for (const ws of [byMonth, byPerson]) {
    ws.columns.forEach((c, i) => { c.width = i === 0 ? 16 : i === 1 && ws === byPerson ? 22 : 13; });
    ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
    ws.getRow(1).height = 32;
  }
  for (const col of [12, 13]) byMonth.getColumn(col).numFmt = '#,##0.00';
  for (const col of [10, 11]) byPerson.getColumn(col).numFmt = '#,##0.00';
  byMonth.addRow([]);
  for (const note of [
    'Days are counted on working days only (not the weekly off or holidays), from the day each person joined. The current month counts up to yesterday.',
    'Days came: a full day is 1; a half day, or the worked half of half-day leave, is ½. Attendance % = days came ÷ working days.',
    'Salary cost = gross earned + employer PF + employer ESI, the same as the salary register. Bills paid back to staff are not counted.',
    `${b.name} · made with Roll Call by Studio NPV.`,
  ]) byMonth.addRow([note]).font = { color: { argb: 'FF555A78' } };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Reports-${b.name.replace(/[^\w]+/g, '-')}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

/** The report for the last `count` months (oldest first). */
export async function reportMonths(b: Business, count: number): Promise<ReportMonth[]> {
  const thisMonth = todayIst().slice(0, 7);
  const months = reportRange(thisMonth, await firstMonthWithRecords(b), count);
  const out: ReportMonth[] = [];
  for (const month of months) {
    const last = datesOfMonth(month).at(-1)!;
    const rows = await registerRows(b, month);
    // Attendance for staff joined by the month's end who are still here or left on or after its 1st (their days after
    // the last one read as Off, not absent). Someone switched off with no leaving day keeps only their saved payslip's cost.
    const users = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff',
      AND: [{ OR: [{ joiningDate: null }, { joiningDate: { lte: last } }] }, { OR: [{ active: true }, { leftOn: { gte: `${month}-01` } }] }] }, orderBy: { name: 'asc' } });
    const days = await monthDays(b, users, month);
    out.push(summariseMonth(month, month < thisMonth, users.map((u) => ({ userId: u.id, name: u.name, days: days.get(u.id) ?? [] })), rows));
  }
  return out;
}
