// Owner reports: attendance, late days, overtime and salary cost by month. Charts first; tables behind Show details.
import { useEffect, useState } from 'react';
import { api, hours, MONTHS, monthName, rupees } from '../api';
import { Icon } from '../ui';

interface PersonMonth { userId: string; name: string; workingDays: number; attendedDays: number; lateDays: number; halfDays: number; leaveDays: number; absentDays: number; overtimeMinutes: number; costMinor: number | null; netMinor: number | null; saved: boolean }
interface ReportMonth { month: string; finished: boolean; people: number; workingDays: number; attendedDays: number; attendancePct: number | null; lateDays: number; halfDays: number; leaveDays: number; absentDays: number;
  overtimeMinutes: number; costMinor: number; netMinor: number; savedPayslips: number; payslips: number; staff: PersonMonth[] }

const shortMonth = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1].slice(0, 3);
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');
/** ₹1.8L / ₹42k / ₹900: short enough to sit above a bar. */
const shortRupees = (minor: number) => {
  const r = minor / 100;
  if (r >= 1_00_000) return `₹${(r / 1_00_000).toFixed(r >= 10_00_000 ? 0 : 1)}L`;
  if (r >= 1000) return `₹${Math.round(r / 1000)}k`;
  return `₹${Math.round(r)}`;
};

/** One measure, one bar per month. The month still running is drawn lighter and says "so far". Tapping a bar picks the month. */
function BarChart({ title, note, months, value, label, selected, onPick }: {
  title: string; note: string; months: ReportMonth[]; value: (m: ReportMonth) => number | null; label: (m: ReportMonth) => string; selected: string; onPick: (m: string) => void;
}) {
  const H = 96;
  const max = Math.max(1, ...months.map((m) => value(m) ?? 0));
  return (
    <figure className="card chart" style={{ margin: 0 }}>
      <figcaption><b>{title}</b><span className="meta">{note}</span></figcaption>
      <div className="bars" role="list">
        {months.map((m) => {
          const v = value(m);
          const h = v ? Math.max(4, Math.round((v / max) * H)) : 0;
          return (
            <button key={m.month} role="listitem" className="bar-col" aria-pressed={m.month === selected} onClick={() => onPick(m.month)}
              title={`${monthName(m.month)}${m.finished ? '' : ' (so far)'}: ${label(m)}`} aria-label={`${monthName(m.month)}${m.finished ? '' : ', so far'}: ${label(m)}`}>
              <span className="bar-val num">{v === null ? '—' : label(m)}</span>
              <span className="bar-track" style={{ height: H }}><span className={`bar${m.finished ? '' : ' running'}`} style={{ height: h }} /></span>
              <span className="bar-month">{shortMonth(m.month)}{m.finished ? '' : <small> so far</small>}</span>
            </button>
          );
        })}
      </div>
    </figure>
  );
}

export function OwnerReports({ go }: { go: (h: string) => void }) {
  const [data, setData] = useState<ReportMonth[] | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  useEffect(() => { api<{ months: ReportMonth[] }>('/owner/reports').then((d) => setData(d.months)).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="meta">Loading…</p>;
  // Start on the last month that's over (its figures are complete), else this month.
  const selected = picked ?? [...data].reverse().find((m) => m.finished)?.month ?? data.at(-1)!.month;
  const sel = data.find((m) => m.month === selected)!;
  const empty = data.every((m) => m.people === 0);

  return <>
    <div className="top">
      <div><div className="meta">Last {data.length === 1 ? 'month' : `${data.length} months`}</div><h1>Reports</h1></div>
      <button className="icon-btn" aria-label="Back to Month" onClick={() => go('month')}><Icon name="back" /></button>
    </div>
    {empty ? <div className="card stack"><h2>Nothing to show yet</h2><p className="meta" style={{ margin: 0 }}>Reports fill in once your staff start punching in. Add staff under Staff.</p></div> : <>
      <p className="meta" style={{ margin: 0 }}>Tap a month to see it below. Working days leave out your weekly off and holidays.</p>
      <div className="charts">
        <BarChart title="Attendance" note="Days came out of working days" months={data} value={(m) => m.attendancePct} label={(m) => (m.attendancePct === null ? '—' : `${m.attendancePct}%`)} selected={selected} onPick={setPicked} />
        <BarChart title="Late days" note="Came in after the late cut-off" months={data} value={(m) => m.lateDays} label={(m) => String(m.lateDays)} selected={selected} onPick={setPicked} />
        <BarChart title="Overtime" note="Past the shift, and work on days off" months={data} value={(m) => m.overtimeMinutes} label={(m) => hours(m.overtimeMinutes).replace(/ \d+m$/, '')} selected={selected} onPick={setPicked} />
        <BarChart title="Salary cost" note="Pay + employer PF/ESI, as on the register" months={data} value={(m) => m.costMinor} label={(m) => shortRupees(m.costMinor)} selected={selected} onPick={setPicked} />
      </div>

      <div className="card stack" style={{ gap: 6 }}>
        <div className="row"><b className="grow">{monthName(sel.month)}{sel.finished ? '' : ' so far'}</b><span className="meta">{sel.people} staff</span></div>
        <div className="counts">
          <div className="count s-Present"><b className="num">{sel.attendancePct === null ? '—' : `${sel.attendancePct}%`}</b><span>Attendance</span></div>
          <div className="count s-Late"><b className="num">{sel.lateDays}</b><span>Late days</span></div>
          <div className="count s-Absent"><b className="num">{sel.absentDays}</b><span>Absent days</span></div>
          <div className="count s-Leave"><b className="num">{sel.leaveDays}</b><span>Leave days</span></div>
        </div>
        <div className="meta">Overtime {hours(sel.overtimeMinutes)} · Salary cost {rupees(sel.costMinor)} · Net pay {rupees(sel.netMinor)}</div>
        <div className="meta">{sel.payslips === 0 ? 'Nobody had pay set this month.' : !sel.finished ? 'Month not over yet: salary figures so far.' : sel.savedPayslips === sel.payslips ? 'All payslips saved: these figures are final.' : `${sel.savedPayslips} of ${sel.payslips} payslips saved. The rest can still change.`}</div>
      </div>

      <button className="btn soft" aria-expanded={details} onClick={() => setDetails(!details)}>{details ? 'Hide details' : 'Show details'}</button>
      {details && <>
        <div className="card grid-wrap" style={{ padding: 10 }}>
          <table className="rtable">
            <caption>By month</caption>
            <thead><tr><th>Month</th><th>Staff</th><th>Attend.</th><th>Late</th><th>Absent</th><th>Leave</th><th>Half</th><th>OT</th><th>Cost</th></tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.month} aria-selected={m.month === selected} onClick={() => setPicked(m.month)}>
                <td>{shortMonth(m.month)} {m.month.slice(2, 4)}{m.finished ? '' : '*'}</td><td>{m.people}</td><td>{m.attendancePct === null ? '—' : `${m.attendancePct}%`}</td><td>{m.lateDays}</td><td>{m.absentDays}</td><td>{m.leaveDays}</td><td>{m.halfDays}</td><td>{hours(m.overtimeMinutes)}</td><td>{rupees(m.costMinor)}</td>
              </tr>))}</tbody>
          </table>
          {data.some((m) => !m.finished) && <p className="meta" style={{ margin: '6px 0 0' }}>* so far</p>}
        </div>
        <div className="card grid-wrap" style={{ padding: 10 }}>
          <table className="rtable">
            <caption>{monthName(sel.month)}{sel.finished ? '' : ' so far'}, by person</caption>
            <thead><tr><th>Name</th><th>Came</th><th>Attend.</th><th>Late</th><th>Absent</th><th>Leave</th><th>OT</th><th>Cost</th></tr></thead>
            <tbody>{sel.staff.map((p) => (
              <tr key={p.userId}>
                <td>{p.name}</td><td>{p.workingDays ? `${p.attendedDays}/${p.workingDays}` : '—'}</td><td>{pct(p.attendedDays, p.workingDays)}</td><td>{p.lateDays}</td><td>{p.absentDays}</td><td>{p.leaveDays}</td><td>{p.overtimeMinutes ? hours(p.overtimeMinutes) : '—'}</td>
                <td>{p.costMinor === null ? 'No pay' : rupees(p.costMinor)}</td>
              </tr>))}</tbody>
          </table>
          <p className="meta" style={{ margin: '6px 0 0' }}>Came: days came out of working days (a half day counts ½). Someone switched off since shows only their saved payslip’s cost.</p>
        </div>
      </>}
      <a className="btn soft" href="/api/owner/reports.xlsx" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>Download reports (Excel)</a>
    </>}
  </>;
}
