import { useCallback, useEffect, useState } from 'react';
import type { Me } from '../App';
import { api, dayName, hours, LABEL, monthName, OT_RATES, readLocation, rupees, short } from '../api';
import { lastDayHint, lastSalary, leavingCard, leftDay, leftRowNote, todayInIndia } from '../leaving';
import { noOutLine, noOutPayNote, stillInNote, stillInText, weekdayName } from '../stillin';
import { copy, Icon, Sheet, ThemeSwitch } from '../ui';
import { OwnerAdvances } from './Advances';
import { OwnerBilling } from './Billing';
import { OwnerClaims } from './Claims';
import { OwnerPapers } from './Documents';
import { HolidaysCard } from './Holidays';
import { LeaveTypesCard, OwnerLeaves } from './Leaves';
import { ShiftsCard } from './Shifts';

type Status = 'Present' | 'Late' | 'HalfDay' | 'Leave' | 'Absent' | 'Off' | 'Holiday' | 'NotYet';
interface Person { id: string; name: string; designation: string | null; mobile: string; timeIn: string | null; lateReason: string | null; status: Status; markedByOwner: boolean; note: string | null; punches: Record<string, string>; fixed?: string[];
  shift?: { id: string | null; name: string; start: string; end?: string; night?: boolean }; lateAfter?: string }
/** Yesterday's row for someone still at work in the early hours (night shift, or a day shift past midnight). */
interface StillIn extends Person { date: string; onLunch: boolean; shiftOver: boolean }
/** A past day with an In and no Out (Month's list): that date's board row. */
interface NoOut extends Person { date: string }

const shiftDate = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<T>(path).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
}

function MarkSheet({ person, date, onClose, onSaved }: { person: Person; date: string; onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState('');
  const save = async (status: string) => {
    try { await api('/owner/marks', { userId: person.id, date, status }); onSaved(); onClose(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Sheet title={person.name} onClose={onClose}>
      <p className="meta" style={{ margin: 0 }}>{dayName(date)}{person.timeIn ? ` · punched in at ${short(person.timeIn)}` : ' · no punch'}{person.lateReason ? ` · said: ${person.lateReason}` : ''}</p>
      <div className="choices">
        {(['Present', 'Late', 'HalfDay', 'Leave', 'Absent', 'Off'] as const).map((s) => <button key={s} className="choice" aria-pressed={person.status === s} onClick={() => save(s)}>{LABEL[s]}</button>)}
      </div>
      <p className="meta" style={{ margin: 0 }}>Half day: came for only part of the day. It is paid as half a day.</p>
      {person.markedByOwner && <button className="link" onClick={() => save('Clear')}>Remove my mark and go by the punch</button>}
      <p className="meta" style={{ margin: 0 }}>Your mark is saved with your name and wins over the punch. It changes this month’s salary.</p>
      {error && <div className="error">{error}</div>}
      <PunchFix person={person} date={date} onSaved={() => { onSaved(); onClose(); }} />
    </Sheet>
  );
}

const PUNCH_FIELDS = [['In', 'In'], ['LunchOut', 'Lunch out'], ['LunchIn', 'Back from lunch'], ['Out', 'Out']] as const;

/** Fix or add a day's punch times (forgot to punch Out, phone died). Needs a reason; saved in the log with the owner's name. */
function PunchFix({ person, date, onSaved }: { person: Person; date: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [times, setTimes] = useState<Record<string, string>>(() => Object.fromEntries(PUNCH_FIELDS.map(([k]) => [k, person.punches[k] ?? ''])));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fixed = new Set(person.fixed ?? []);
  const summary = PUNCH_FIELDS.filter(([k]) => person.punches[k]).map(([k, label]) => `${label} ${short(person.punches[k])}${fixed.has(k) ? ' (fixed)' : ''}`).join(' · ');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/owner/punches', { userId: person.id, date, reason, times: Object.fromEntries(PUNCH_FIELDS.map(([k]) => [k, times[k] || null])) }, 'PUT');
      onSaved();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="stack" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <div className="row"><span className="grow meta">{summary || 'No punches this day'}</span>{!open && <button className="link" onClick={() => setOpen(true)}>Fix punch times</button>}</div>
      {open && <form className="stack" style={{ gap: 8 }} onSubmit={submit}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {PUNCH_FIELDS.map(([k, label]) => <label key={k} className="field"><span>{label}</span><input type="time" value={times[k]} onChange={(e) => setTimes({ ...times, [k]: e.target.value })} /></label>)}
        </div>
        <p className="meta" style={{ margin: 0 }}>Empty a box to remove that punch. Late, overtime and salary follow the new times.</p>
        <label className="field"><span>Why are you changing it?</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Forgot to punch out, left at 6:30" required /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save times'}</button>
      </form>}
    </div>
  );
}

export function OwnerToday({ me, go }: { me: Me; go: (h: string) => void }) {
  const [date, setDate] = useState<string | null>(null);
  const { data, error, load } = useLoad<{ date: string; today: string; now: string; shiftStart: string; lateAfter: string; holiday: string | null; people: Person[]; stillIn?: StillIn[] }>(`/owner/today${date ? `?date=${date}` : ''}`);
  const [open, setOpen] = useState<Person | null>(null);
  // Someone still in from yesterday opens their sheet on yesterday's date, where the Out belongs.
  const [openYesterday, setOpenYesterday] = useState<StillIn | null>(null);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="meta">Loading…</p>;
  const by = (s: Status) => data.people.filter((p) => p.status === s);
  const isToday = data.date === data.today;
  // Each person is due by their own shift's late cut-off (an Evening shift isn't missing at 11:00).
  const cutoff = (p: Person) => p.lateAfter ?? data.lateAfter;
  const due = (p: Person) => isToday && p.status === 'NotYet' && data.now <= cutoff(p);
  const missing = by('NotYet').filter((p) => !due(p));
  const pastCutoff = missing.length > 0 || by('NotYet').length === 0;
  const nextDue = by('NotYet').map(cutoff).sort()[0] ?? data.lateAfter;
  const b = me.business!;
  // A manager runs the team's day but not settings or the staff list, and answers to the owner for their own days.
  const manager = me.user?.role !== 'Owner';

  return <>
    <div className="top">
      <div><div className="meta">{me.business!.name}</div><h1>{isToday ? 'Today' : dayName(data.date)}</h1></div>
      <div className="row" style={{ gap: 6 }}>
        <button className="icon-btn" aria-label="Day before" onClick={() => setDate(shiftDate(data.date, -1))}><Icon name="back" /></button>
        <button className="icon-btn" aria-label="Next day" disabled={isToday} onClick={() => setDate(shiftDate(data.date, 1))}><Icon name="next" /></button>
      </div>
    </div>
    {!b.hasLocation && !manager && <div className="error">Set your shop’s location so staff can punch in. <button className="link" style={{ color: 'inherit' }} onClick={() => go('settings')}>Open Settings</button></div>}
    {manager && <p className="meta" style={{ margin: 0 }}>You can mark days, fix punch times, and answer leave and bills for the team. Your own days, leave and bills go to the owner.</p>}
    {data.holiday && <div className="card row" style={{ padding: 12 }}><span className="pill s-Holiday">Holiday</span><div className="grow"><div style={{ fontWeight: 600 }}>{data.holiday}</div><div className="meta">The shop is shut. Nobody is marked absent, and pay isn’t cut.</div></div></div>}
    {data.people.length === 0 && !manager && <div className="card stack"><h2>Add your staff</h2><p className="meta" style={{ margin: 0 }}>Each person signs in on their own phone with their mobile number.</p><button className="btn" onClick={() => go('staff')}>Add staff</button></div>}

    {isToday && (data.stillIn?.length ?? 0) > 0 && (
      <div className="card stack" aria-label="Still in from yesterday">
        <div style={{ fontWeight: 700, fontSize: 14 }}>Still in from {weekdayName(data.stillIn![0].date)} · {data.stillIn!.length}</div>
        {data.stillIn!.map((p) => {
          const t = stillInText(p);
          return (
            <button key={p.id} className="reg-row" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => setOpenYesterday(p)}>
              <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>{p.name}</span><span className="meta">{t.line}</span></span>
              <span className={`pill s-${t.fix ? 'Late' : 'Present'}`}>{t.pill}</span>
            </button>
          );
        })}
        <p className="meta" style={{ margin: 0 }}>Their hours go on the day they came in. If someone left without punching out, tap them and fix the Out time.</p>
      </div>
    )}

    {isToday && pastCutoff && missing.length > 0 && (
      <div className="card stack" style={{ background: 'var(--bad-bg)', borderColor: 'transparent' }}>
        <div style={{ fontWeight: 700, color: 'var(--bad)', fontSize: 14 }}>Not in yet · {missing.length}</div>
        {missing.map((p) => (
          <div key={p.id} className="row" style={{ background: 'var(--card)', borderRadius: 16, padding: 12 }}>
            <div className="grow"><div style={{ fontWeight: 700 }}>{p.name}</div><div className="meta">{p.shift?.id ? `${p.shift.name} · ` : ''}Late after {short(cutoff(p))} · {p.mobile}</div></div>
            <button className="btn small" onClick={() => setOpen(p)}>Mark</button>
          </div>
        ))}
      </div>
    )}

    <div className="counts">
      {(['Present', 'Late', 'Leave', isToday ? 'NotYet' : 'Absent'] as const).map((s) => (
        <div key={s} className={`count s-${s === 'NotYet' && !pastCutoff ? 'Off' : s}`}><b className="num">{by(s).length}</b><span>{s === 'NotYet' && !pastCutoff ? `Due by ${short(nextDue)}` : LABEL[s]}</span></div>
      ))}
    </div>

    {data.people.length > 0 && (
      <div className="card" style={{ padding: '4px 14px' }}>
        <div className="reg-row label" style={{ minHeight: 40, cursor: 'default' }}><span>Name</span><span>In at</span><span style={{ textAlign: 'right' }}>Mark</span></div>
        {data.people.map((p) => {
          const meta = [p.lateReason ? `Said: ${p.lateReason}` : p.designation ?? '', p.shift?.id ? p.shift.name : '',
            isToday ? stillInNote(p.id, data.stillIn) : '', p.markedByOwner ? (manager ? 'marked by hand' : 'marked by you') : '', manager && p.id === me.user?.id ? 'you' : ''].filter(Boolean).join(' · ');
          return (
          <button key={p.id} className="reg-row" onClick={() => setOpen(p)}>
            <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>{p.name}</span><span className="meta">{meta}</span></span>
            <span className="num meta">{short(p.timeIn)}</span>
            <span className={`pill s-${due(p) ? 'Off' : p.status}`}>{due(p) ? 'Not yet' : LABEL[p.status]}</span>
          </button>
          );
        })}
      </div>
    )}
    {open && <MarkSheet person={open} date={data.date} onClose={() => setOpen(null)} onSaved={load} />}
    {openYesterday && <MarkSheet person={openYesterday} date={openYesterday.date} onClose={() => setOpenYesterday(null)} onSaved={load} />}
    {data.people.length > 0 && <OwnerLeaves weeklyOff={b.weeklyOff} onChanged={load} selfId={manager ? me.user?.id : undefined} />}
  </>;
}

export function OwnerMonth({ go, manager = false, start = null }: { go: (h: string) => void; manager?: boolean; start?: string | null }) {
  const [month, setMonth] = useState<string | null>(start);
  const { data, error, load } = useLoad<{ month: string; people: { id: string; name: string; days: { date: string; status: Status; half?: boolean; holiday?: string; overtimeMinutes?: number; noOut?: boolean }[] }[]; noOut?: NoOut[] }>(`/owner/month${month ? `?month=${month}` : ''}`);
  // A day with no Out opens the usual mark/fix sheet on that date.
  const [fixing, setFixing] = useState<NoOut | null>(null);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="meta">Loading…</p>;
  const days = data.people[0]?.days ?? [];
  const noOut = data.noOut ?? [];
  const holidays = [...new Map(data.people.flatMap((p) => p.days).filter((d) => d.holiday).map((d) => [d.date, d.holiday!])).entries()].sort();
  return <>
    <div className="top">
      <h1>{monthName(data.month)}</h1>
      <div className="row" style={{ gap: 6 }}>
        <button className="icon-btn" aria-label="Month before" onClick={() => setMonth(shiftMonth(data.month, -1))}><Icon name="back" /></button>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(shiftMonth(data.month, 1))}><Icon name="next" /></button>
      </div>
    </div>
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
      {(['Present', 'Late', 'HalfDay', 'Leave', 'Absent', 'Off', 'Holiday'] as const).map((s) => <span key={s} className={`pill s-${s}`}>{LABEL[s]}</span>)}
      <span className="pill s-Leave half">Half-day leave</span>
      <span className="pill s-Off"><span className="ot-dot inline" aria-hidden="true" /> Overtime</span>
      {noOut.length > 0 && <span className="pill s-Off"><span className="noout-key" aria-hidden="true" />No Out</span>}
    </div>
    {noOut.length > 0 && (
      <div className="card stack" aria-label="Days with no Out">
        <div style={{ fontWeight: 700, fontSize: 14 }}>Days with no Out · {noOut.length}</div>
        {noOut.map((p) => (
          <button key={`${p.id}-${p.date}`} className="reg-row" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => setFixing(p)}>
            <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>{p.name}</span><span className="meta">{noOutLine(p)}</span></span>
            <span className="pill s-Late">Add Out</span>
          </button>
        ))}
        <p className="meta" style={{ margin: 0 }}>Without an Out the day has no hours, so overtime isn’t counted and hourly pay is nothing for that day. Tap a day and fix the Out time before you save payslips.</p>
      </div>
    )}
    {holidays.length > 0 && <p className="meta" style={{ margin: 0 }}>Holidays: {holidays.map(([d, n]) => `${Number(d.slice(8))} ${n}`).join(' · ')}</p>}
    <div className="card grid-wrap" style={{ padding: 10 }}>
      <table className="mgrid">
        <thead><tr><th />{days.map((d) => <th key={d.date}>{Number(d.date.slice(8))}</th>)}<th>Days</th><th>OT</th></tr></thead>
        <tbody>
          {data.people.map((p) => (
            <tr key={p.id}>
              <td className="n">{p.name.split(' ')[0]}</td>
              {p.days.map((d) => <td key={d.date} className={`d s-${d.status === 'NotYet' ? 'Off' : d.status}${d.half ? ' half' : ''}${d.noOut ? ' noout' : ''}`} title={`${p.name}, ${d.date}: ${d.half ? 'Half-day leave' : LABEL[d.status]}${d.holiday ? ` (${d.holiday})` : ''}${d.overtimeMinutes ? `, overtime ${hours(d.overtimeMinutes)}` : ''}${d.noOut ? ', no Out' : ''}`}>{d.overtimeMinutes ? <span className="ot-dot" aria-hidden="true" /> : null}</td>)}
              {/* Days worked: a half day, or the worked half of half-day leave, counts as half. */}
              <td className="num" style={{ paddingLeft: 6 }}>{p.days.reduce((s, d) => s + (d.status === 'Present' || d.status === 'Late' ? 1 : d.status === 'HalfDay' || d.half ? 0.5 : 0), 0)}</td>
              {/* Overtime hours this month, from In/Out punches past the shift and work on days off. */}
              <td className="num meta" style={{ paddingLeft: 6, whiteSpace: 'nowrap' }}>{(() => { const m = p.days.reduce((s, d) => s + (d.overtimeMinutes ?? 0), 0); return m ? hours(m) : '—'; })()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="meta" style={{ margin: 0 }}>To change a day, open {manager ? 'Team' : 'Today'}, go back to that date with the arrows, and tap the name.</p>
    {fixing && <MarkSheet person={fixing} date={fixing.date} onClose={() => setFixing(null)} onSaved={load} />}
    {/* Reports show salary cost, so they stay with the owner. */}
    {!manager && <button className="btn soft" onClick={() => go('reports')}>Reports: attendance, late, overtime and salary cost by month</button>}
  </>;
}

interface SalaryRow { userId: string; name: string; mobile: string; monthlyMinor: number; released: boolean; payslipId: string | null; netMinor: number; paidDays: number; unpaidDays: number; unpaidDeductionMinor: number; professionalTaxMinor: number; advanceDeductionMinor: number; reimbursementMinor: number; overtimeMinutes: number; overtimeMinor: number;
  pfMinor?: number; esiMinor?: number; pfEmployerMinor?: number; esiEmployerMinor?: number; allowanceMinor?: number; payType?: PayType; payRateMinor?: number; workedMinutes?: number;
  /** A saved payslip of someone no longer on Salaries (switched off since): shown read-only so the total matches what was paid. */
  leftNote?: string | null;
  /** Days this month with an In and no Out, still to fix before saving. */
  noOutDays?: number;
  /** Someone marked as left: the day they left (pay counts up to it, and their last payslip can be saved straight away). */
  leftOn?: string | null }

export function OwnerSalaries({ openMonth }: { openMonth?: (month: string) => void }) {
  const [month, setMonth] = useState<string | null>(null);
  const { data, error, load } = useLoad<{ month: string; finished: boolean; businessName: string; rows: SalaryRow[]; totalMinor: number }>(`/owner/salaries${month ? `?month=${month}` : ''}`);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (data && !month && !data.finished) setMonth(shiftMonth(data.month, -1)); }, [data, month]);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="meta">Loading…</p>;
  const release = async (ids: string[]) => {
    setErr(''); setMsg('');
    try { const r = await api<{ released: number }>('/owner/salaries/release', { month: data.month, userIds: ids }); setMsg(`${r.released} payslip${r.released === 1 ? '' : 's'} saved. Staff can see them under My pay.`); load(); } catch (e) { setErr((e as Error).message); }
  };
  const waText = (r: SalaryRow) => encodeURIComponent(`Hello ${r.name.split(' ')[0]}, your ${monthName(data.month)} salary from ${data.businessName} is ${rupees(r.netMinor)} (${r.payType === 'Hourly' ? `${hours(r.workedMinutes ?? 0)} worked` : `${r.paidDays} paid days`}${r.unpaidDays ? `, ${r.unpaidDays} unpaid` : ''}${r.overtimeMinor ? `, including ${rupees(r.overtimeMinor)} for ${hours(r.overtimeMinutes)} overtime` : ''}${r.reimbursementMinor ? `, including ${rupees(r.reimbursementMinor)} for bills you paid` : ''}). Your payslip is in Roll Call under My pay.`);
  const pending = data.rows.filter((r) => !r.released);
  const noOutTotal = pending.reduce((s, r) => s + (r.noOutDays ?? 0), 0);
  const leftCount = data.rows.filter((r) => r.leftNote).length;
  const staffText = `${data.rows.length - leftCount} staff${leftCount ? ` + ${leftCount} who left` : ''}`;
  // PF and ESI the business pays on top of the salaries above (not taken from anyone's pay).
  const employerMinor = data.rows.reduce((s, r) => s + (r.pfEmployerMinor ?? 0) + (r.esiEmployerMinor ?? 0), 0);
  return <>
    <div className="band stack" style={{ gap: 6, marginTop: -16 }}>
      <div style={{ height: 10 }} />
      <div className="row">
        <span className="grow" style={{ fontSize: 13, opacity: .85 }}>{monthName(data.month)} salaries · {staffText}</span>
        <button className="icon-btn" style={{ background: 'transparent', color: 'inherit' }} aria-label="Month before" onClick={() => setMonth(shiftMonth(data.month, -1))}><Icon name="back" /></button>
        <button className="icon-btn" style={{ background: 'transparent', color: 'inherit' }} aria-label="Next month" onClick={() => setMonth(shiftMonth(data.month, 1))}><Icon name="next" /></button>
      </div>
      <div className="big-money">{rupees(data.totalMinor)}</div>
      <div style={{ fontSize: 13, opacity: .85 }}>{data.finished ? `${data.rows.length - pending.length} of ${data.rows.length} payslips saved` : 'Month not over yet: figures so far'}</div>
      {employerMinor > 0 && <div style={{ fontSize: 13, opacity: .85 }}>Plus {rupees(employerMinor)} employer PF/ESI you pay on top</div>}
    </div>
    {msg && <div className="okmsg">{msg}</div>}
    {err && <div className="error">{err}</div>}
    {data.rows.length === 0 && <p className="meta">Add each person’s pay (by the month, day or hour) under Staff to see salaries here.</p>}
    {data.rows.map((r) => (
      <div key={r.userId} className="card row" style={{ padding: 12 }}>
        <div className="grow">
          <div style={{ fontWeight: 600 }}>{r.name}{r.leftOn ? <span className="meta" style={{ fontWeight: 400 }}> · left {leftDay(r.leftOn)}{r.released ? ', payslip saved' : ', paid up to that day'}</span>
            : r.leftNote ? <span className="meta" style={{ fontWeight: 400 }}> · {r.leftNote}, payslip saved</span> : null}</div>
          <div className="meta">{r.payType === 'Hourly' ? <span style={{ whiteSpace: 'nowrap' }}>{hours(r.workedMinutes ?? 0)} at {payLabel(r.payRateMinor ?? 0, 'Hourly')}</span>
            : <>{r.paidDays} days paid{r.payType === 'Daily' ? ` at ${payLabel(r.payRateMinor ?? 0, 'Daily')}` : ''}</>}{r.unpaidDays ? <> · <span style={{ whiteSpace: 'nowrap' }}>{r.unpaidDays} unpaid (−{rupees(r.unpaidDeductionMinor)})</span></> : null}{r.overtimeMinutes ? <> · <span style={{ whiteSpace: 'nowrap' }}>OT {hours(r.overtimeMinutes)}{r.overtimeMinor ? ` +${rupees(r.overtimeMinor)}` : ' (not paid)'}</span></> : null}{r.allowanceMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>Allowances +{rupees(r.allowanceMinor)}</span></> : null}{r.professionalTaxMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>PT −{rupees(r.professionalTaxMinor)}</span></> : null}{r.pfMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>PF −{rupees(r.pfMinor)}</span></> : null}{r.esiMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>ESI −{rupees(r.esiMinor)}</span></> : null}{r.advanceDeductionMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>Advance −{rupees(r.advanceDeductionMinor)}</span></> : null}{r.reimbursementMinor ? <> · <span style={{ whiteSpace: 'nowrap' }}>Bills +{rupees(r.reimbursementMinor)}</span></> : null}</div>
          {!r.released && r.noOutDays ? <div className="meta" style={{ color: 'var(--bad)' }}>{noOutPayNote(r.payType, r.noOutDays)}</div> : null}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="num" style={{ fontWeight: 700 }}>{rupees(r.netMinor)}</div>
          {r.released && r.payslipId && <a className="meta" href={`/api/owner/payslips/${r.payslipId}.pdf`} target="_blank" rel="noreferrer">PDF</a>}
        </div>
        {/* Someone who left can be paid off before the month is over: their pay stops at the day they left. */}
        {(data.finished || r.leftOn) && (r.released ? !r.leftNote || r.leftOn : !r.leftNote) && (r.released
          ? <a className="btn small soft" href={`https://wa.me/91${r.mobile}?text=${waText(r)}`} target="_blank" rel="noreferrer" aria-label={`Tell ${r.name} on WhatsApp`} style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>WhatsApp</a>
          : <button className="btn small" onClick={() => release([r.userId])} aria-label={data.finished ? `Save ${r.name}’s payslip` : `Save ${r.name}’s last payslip`}>{data.finished ? 'Save' : 'Save last'}</button>)}
      </div>
    ))}
    {noOutTotal > 0 && (
      <div className="error" style={{ display: 'block' }}>
        {noOutTotal} day{noOutTotal === 1 ? '' : 's'} in {monthName(data.month)} {noOutTotal === 1 ? 'has' : 'have'} an In and no Out, so those hours aren’t counted. {openMonth ? <button className="link" style={{ color: 'inherit' }} onClick={() => openMonth(data.month)}>Fix them on Month</button> : 'Fix them on Month'}{data.finished ? ' before you save payslips.' : '.'}
      </div>
    )}
    {data.finished && pending.length > 0 && <button className="btn" onClick={() => release(pending.map((r) => r.userId))}>Save all {pending.length} payslips</button>}
    {data.finished && <p className="meta" style={{ margin: 0 }}>Saving a payslip fixes that month for the person: its days can’t change after. WhatsApp opens a ready message for you to send.</p>}
    {data.rows.length > 0 && <a className="btn soft" href={`/api/owner/salary-register.xlsx?month=${data.month}`} style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>Salary register for {monthName(data.month)} (Excel)</a>}
    <OwnerAdvances onChanged={load} />
    <OwnerClaims onChanged={load} />
  </>;
}

type PayType = 'Monthly' | 'Daily' | 'Hourly';
/** "₹700 a day"; a monthly salary is just the amount. */
const payLabel = (minor: number, t: PayType | undefined) => `${rupees(minor)}${t === 'Daily' ? ' a day' : t === 'Hourly' ? ' an hour' : ''}`;
/** What Roll Call still keeps about someone who has left: "3 papers, bank details and contact" (empty when nothing). */
function keptAfterLeaving(p: { documents?: number; bankAccount?: string | null; bankIfsc?: string | null; emergencyName?: string | null; emergencyMobile?: string | null; address?: string | null }): string {
  const parts = [p.documents ? `${p.documents} paper${p.documents === 1 ? '' : 's'}` : '', p.bankAccount || p.bankIfsc ? 'bank details' : '',
    p.emergencyName || p.emergencyMobile || p.address ? 'contact and address' : ''].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '';
}
const leftDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface StaffRow { id: string; name: string; mobile: string; designation: string | null; monthlySalaryMinor: number | null; payType?: PayType; joiningDate: string | null; active: boolean; leftOn?: string | null; mustChangePassword: boolean; shiftId: string | null; shiftName: string | null;
  noPf?: boolean; noEsi?: boolean; allowances?: { name: string; amountMinor: number }[]; manager?: boolean;
  /** Profile details and how many papers are on file (owner only). */
  emergencyName?: string | null; emergencyMobile?: string | null; address?: string | null; bankAccount?: string | null; bankIfsc?: string | null; documents?: number;
  /** Someone who left: the latest month whose payslip is saved (owner only). */
  lastSavedMonth?: string | null }
interface ShiftOption { id: string; name: string; hours: string }
/** Which of PF / ESI the business takes (the staff form shows a "leave out" choice only for those). */
type Statutory = { pf: boolean; esi: boolean };

export function OwnerStaff() {
  const { data, error, load } = useLoad<{ people: StaffRow[]; shifts: ShiftOption[]; pfEnabled?: boolean; esiEnabled?: boolean }>('/owner/staff');
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null);
  const [issued, setIssued] = useState<{ name: string; mobile: string; tempPassword: string } | null>(null);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="meta">Loading…</p>;
  return <>
    <div className="top"><h1>Staff</h1><button className="btn small" onClick={() => setEditing('new')}>Add person</button></div>
    {data.people.length === 0 && <p className="meta">Nobody yet. Add each person with their mobile number; they sign in on their own phone.</p>}
    {data.people.map((p) => (
      <button key={p.id} className="card row" style={{ textAlign: 'left', opacity: p.active ? 1 : .55 }} onClick={() => setEditing(p)}>
        <div className="grow"><div style={{ fontWeight: 600 }}>{p.name}</div><div className="meta">{p.manager ? 'Manager · ' : ''}{p.designation ?? 'No role'}{p.shiftName ? ` · ${p.shiftName}` : ''} · {p.mobile}{p.mustChangePassword ? ' · hasn’t signed in yet' : ''}{p.active ? '' : p.leftOn ? ` · left ${leftDate(p.leftOn)}` : ' · left'}</div>
          {!p.active && leftRowNote(keptAfterLeaving(p), p.leftOn, p.lastSavedMonth) ? <div className="meta" style={{ fontSize: 13 }}>{leftRowNote(keptAfterLeaving(p), p.leftOn, p.lastSavedMonth)}</div> : null}
          {p.active && (p.documents || (p.monthlySalaryMinor != null && !p.bankAccount)) ? <div className="meta" style={{ fontSize: 13 }}>{[p.documents ? `${p.documents} paper${p.documents === 1 ? '' : 's'}` : '', p.monthlySalaryMinor != null && !p.bankAccount ? 'no bank details' : ''].filter(Boolean).join(' · ')}</div> : null}</div>
        <span className="num" style={{ textAlign: 'right' }}>{p.monthlySalaryMinor != null ? payLabel(p.monthlySalaryMinor, p.payType) : 'No salary'}
          {p.allowances?.length ? <div className="meta">+{rupees(p.allowances.reduce((s, a) => s + a.amountMinor, 0))} allowances</div> : null}</span>
      </button>
    ))}
    {editing && <StaffForm person={editing === 'new' ? null : editing} shifts={data.shifts ?? []} statutory={{ pf: Boolean(data.pfEnabled), esi: Boolean(data.esiEnabled) }} onClose={() => setEditing(null)} onSaved={(i) => { setEditing(null); if (i) setIssued(i); load(); }} />}
    {issued && (
      <Sheet title={`Give ${issued.name.split(' ')[0]} this sign-in`} onClose={() => setIssued(null)}>
        <div className="card stack">
          <div><div className="meta">Mobile</div><div className="num" style={{ fontSize: 20 }}>{issued.mobile}</div></div>
          <div><div className="meta">One-time password</div><div className="num" style={{ fontSize: 28, letterSpacing: '.08em', userSelect: 'all' }}>{issued.tempPassword}</div></div>
        </div>
        <p className="meta" style={{ margin: 0 }}>Read it out or send it. It works once: they choose their own password at first sign-in, and you won’t see this one again.</p>
        <button className="btn" onClick={() => copy(`Roll Call sign-in for ${issued.name}: mobile ${issued.mobile}, one-time password ${issued.tempPassword}. Open: ${location.origin}`)}>Copy message</button>
      </Sheet>
    )}
  </>;
}

function StaffForm({ person, shifts, statutory, onClose, onSaved }: { person: StaffRow | null; shifts: ShiftOption[]; statutory: Statutory; onClose: () => void; onSaved: (issued?: { name: string; mobile: string; tempPassword: string }) => void }) {
  const [f, setF] = useState({ name: person?.name ?? '', mobile: person?.mobile ?? '', designation: person?.designation ?? '', salary: person?.monthlySalaryMinor != null ? String(person.monthlySalaryMinor / 100) : '', joiningDate: person?.joiningDate ?? '',
    shiftId: person?.shiftId ?? '', payType: person?.payType ?? 'Monthly',
    emergencyName: person?.emergencyName ?? '', emergencyMobile: person?.emergencyMobile ?? '', address: person?.address ?? '', bankAccount: person?.bankAccount ?? '', bankIfsc: person?.bankIfsc ?? '' });
  const [takePf, setTakePf] = useState(!person?.noPf);
  const [takeEsi, setTakeEsi] = useState(!person?.noEsi);
  const [isManager, setIsManager] = useState(Boolean(person?.manager));
  // Allowances as typed (rupees as text); empty rows are dropped when saving.
  const [allowances, setAllowances] = useState<{ name: string; rupees: string }[]>((person?.allowances ?? []).map((a) => ({ name: a.name, rupees: String(a.amountMinor / 100) })));
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const setAllowance = (i: number, k: 'name' | 'rupees') => (e: React.ChangeEvent<HTMLInputElement>) => setAllowances(allowances.map((a, j) => (j === i ? { ...a, [k]: e.target.value } : a)));
  const filled = allowances.filter((a) => a.name.trim() || a.rupees.trim());
  const body = () => ({ name: f.name, mobile: f.mobile, designation: f.designation || undefined, monthlySalaryRupees: f.salary ? Math.round(Number(f.salary.replace(/[,\s₹]/g, ''))) : undefined, payType: f.payType, joiningDate: f.joiningDate || undefined,
    ...(shifts.length ? { shiftId: f.shiftId || null } : {}), ...(statutory.pf ? { noPf: !takePf } : {}), ...(statutory.esi ? { noEsi: !takeEsi } : {}),
    allowances: filled.map((a) => ({ name: a.name.trim(), rupees: Number(a.rupees.replace(/[,\s₹]/g, '')) })),
    // Sent as typed (an empty box clears it); the server tidies spaces and capitals and checks the IFSC.
    emergencyName: f.emergencyName, emergencyMobile: f.emergencyMobile, address: f.address, bankAccount: f.bankAccount, bankIfsc: f.bankIfsc });
  // ESI only covers monthly wages (salary + allowances) up to Rs 21,000; above that it is never taken, so say so instead of a dead switch.
  // (Only knowable for a monthly salary; day and hour pay is checked each month on what was paid.)
  const esiTooHigh = f.payType === 'Monthly' && Number(f.salary) + filled.reduce((s, a) => s + (Number(a.rupees.replace(/[,\s₹]/g, '')) || 0), 0) > 21000;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    try {
      if (person) { await api(`/owner/staff/${person.id}`, { ...body(), manager: isManager }, 'PATCH'); onSaved(); }
      else { const r = await api<{ mobile: string; tempPassword: string }>('/owner/staff', body()); onSaved({ name: f.name, ...r }); }
    } catch (err) { setError((err as Error).message); }
  };
  const reset = async () => { try { const r = await api<{ tempPassword: string }>(`/owner/staff/${person!.id}/reset-password`, {}); onSaved({ name: person!.name, mobile: person!.mobile, tempPassword: r.tempPassword }); } catch (err) { setError((err as Error).message); } };
  const toggle = async () => { try { await api(`/owner/staff/${person!.id}`, { active: !person!.active }, 'PATCH'); onSaved(); } catch (err) { setError((err as Error).message); } };
  // Marking as left (or fixing the day for someone gone) asks for the last day at work first; pay stops at that day.
  const today = todayInIndia();
  const [lastDay, setLastDay] = useState<string | null>(null);
  const saveLastDay = async () => {
    setError('');
    try { await api(`/owner/staff/${person!.id}`, person!.active ? { active: false, leftOn: lastDay } : { leftOn: lastDay }, 'PATCH'); onSaved(); } catch (err) { setError((err as Error).message); }
  };
  // Someone who has left: offer to remove their papers and personal details (two taps; attendance and payslips stay).
  const kept = person && !person.active ? keptAfterLeaving(person) : '';
  const salaryOpen = Boolean(person && !person.active && lastSalary(person.leftOn, person.lastSavedMonth).state === 'notSaved');
  const card = person && (kept || salaryOpen) ? leavingCard(person.name.split(' ')[0], person.leftOn, person.lastSavedMonth, kept) : null;
  const [confirmClear, setConfirmClear] = useState(false);
  const clearPersonal = async () => { try { await api(`/owner/staff/${person!.id}/clear-personal`, {}); onSaved(); } catch (err) { setError((err as Error).message); } };
  return (
    <Sheet title={person ? person.name : 'Add a person'} onClose={onClose}>
      {card && <div className="card stack" role="region" aria-label="After leaving" style={{ gap: 8 }}>
        <div style={{ fontWeight: 600 }}>{card.title}</div>
        <p className="meta" style={{ margin: 0 }}>{card.body}</p>
        {!kept ? null : confirmClear
          ? <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn grow" onClick={clearPersonal}>Yes, remove for good</button>
              <button type="button" className="btn soft" onClick={() => setConfirmClear(false)}>Keep</button>
            </div>
          : <button type="button" className="btn soft" onClick={() => setConfirmClear(true)}>{card.removeLabel}</button>}
      </div>}
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Name</span><input id="staffName" value={f.name} onChange={set('name')} required /></label>
        <label className="field"><span>Mobile number (they sign in with it)</span><input id="staffMobile" value={f.mobile} onChange={set('mobile')} inputMode="tel" required /></label>
        <label className="field"><span>Role (optional)</span><input id="staffRole" value={f.designation} onChange={set('designation')} placeholder="Sales, Cashier, Tailor…" /></label>
        <label className="field"><span>Paid by</span>
          <select id="staffPayType" value={f.payType} onChange={set('payType')}>
            <option value="Monthly">The month (fixed salary)</option>
            <option value="Daily">The day (rate for each day worked)</option>
            <option value="Hourly">The hour (from In and Out punches)</option>
          </select>
        </label>
        <label className="field"><span>{f.payType === 'Daily' ? 'Rate for one day, in rupees' : f.payType === 'Hourly' ? 'Rate for one hour, in rupees' : 'Monthly salary in rupees'}</span>
          <input id="staffSalary" value={f.salary} onChange={set('salary')} inputMode="numeric" placeholder={f.payType === 'Daily' ? '700' : f.payType === 'Hourly' ? '90' : '14000'} /></label>
        {f.payType === 'Daily' && <p className="meta" style={{ margin: 0 }}>Paid for each working day they come or are on paid leave. The weekly off and holidays aren’t paid; work on them counts as overtime.</p>}
        {f.payType === 'Hourly' && <p className="meta" style={{ margin: 0 }}>Paid for the time from In to Out, less lunch. Fix a missed Out under Today so the hours count. Leave isn’t paid.</p>}
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
          <legend className="meta" style={{ padding: 0, marginBottom: 6 }}>Allowances each month (travel, food…), on top of the salary. An unpaid day cuts them like the salary.</legend>
          {allowances.map((a, i) => (
            <div key={i} className="row" style={{ gap: 8 }}>
              <input className="grow" aria-label={`Allowance ${i + 1} name`} value={a.name} onChange={setAllowance(i, 'name')} placeholder="Travel" maxLength={30} style={{ minWidth: 0 }} />
              <input aria-label={`Allowance ${i + 1} rupees a month`} value={a.rupees} onChange={setAllowance(i, 'rupees')} inputMode="numeric" placeholder="₹ 1000" style={{ width: 96 }} />
              <button type="button" className="link" aria-label={`Remove allowance ${a.name || i + 1}`} onClick={() => setAllowances(allowances.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          {allowances.length < 6 && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setAllowances([...allowances, { name: '', rupees: '' }])}>+ Add allowance</button>}
        </fieldset>
        <label className="field"><span>Joined on</span><input id="staffJoined" type="date" value={f.joiningDate} onChange={set('joiningDate')} /></label>
        {shifts.length > 0 && <label className="field"><span>Shift</span>
          <select id="staffShift" value={f.shiftId} onChange={set('shiftId')}>
            <option value="">Main shift</option>
            {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.hours})</option>)}
          </select>
        </label>}
        {person && f.shiftId !== (person.shiftId ?? '') && <p className="meta" style={{ margin: 0 }}>Late and overtime this month (and any month without saved payslips) will follow the new shift.</p>}
        {statutory.pf && <label className="row" style={{ gap: 8 }}><input id="staffPf" type="checkbox" checked={takePf} onChange={(e) => setTakePf(e.target.checked)} />Take PF from their salary (12%)</label>}
        {statutory.esi && <label className="row" style={{ gap: 8 }}><input id="staffEsi" type="checkbox" checked={takeEsi} onChange={(e) => setTakeEsi(e.target.checked)} />Take ESI from their salary (0.75%){esiTooHigh && takeEsi ? <span className="meta"> · not taken above ₹21,000 a month</span> : null}</label>}
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 10 }}>
          <legend className="meta" style={{ padding: 0, marginBottom: 6 }}>Details (optional). {person ? person.name.split(' ')[0] : 'They'} can see these on My pay to check them; a manager can’t.</legend>
          <div className="row" style={{ gap: 8 }}>
            <label className="field grow"><span>Bank account number</span><input id="staffBank" value={f.bankAccount} onChange={set('bankAccount')} inputMode="numeric" autoComplete="off" placeholder="50100123456789" /></label>
            <label className="field" style={{ width: 136 }}><span>IFSC</span><input id="staffIfsc" value={f.bankIfsc} onChange={set('bankIfsc')} autoComplete="off" autoCapitalize="characters" placeholder="SBIN0001234" maxLength={14} /></label>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <label className="field grow"><span>Emergency contact</span><input id="staffEmergencyName" value={f.emergencyName} onChange={set('emergencyName')} maxLength={60} placeholder="Name and relation" /></label>
            <label className="field" style={{ width: 136 }}><span>Their mobile</span><input id="staffEmergencyMobile" value={f.emergencyMobile} onChange={set('emergencyMobile')} inputMode="tel" placeholder="98450 12345" /></label>
          </div>
          <label className="field"><span>Home address</span><input id="staffAddress" value={f.address} onChange={set('address')} maxLength={200} /></label>
        </fieldset>
        {person && <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}><input id="staffManager" type="checkbox" checked={isManager} onChange={(e) => setIsManager(e.target.checked)} />
          <span>Manager<span className="meta" style={{ display: 'block' }}>Can mark days, fix punch times, and answer leave and bills for the team. Never sees pay, salaries, reports, billing or settings, and can’t answer for their own days.</span></span></label>}
        {error && <div className="error">{error}</div>}
        <button className="btn">{person ? 'Save' : 'Add and get sign-in'}</button>
        {person && lastDay !== null && <div className="card stack" role="region" aria-label={person.active ? 'Mark as left' : 'Change last day'} style={{ gap: 8 }}>
          <label className="field"><span>Last day at work</span>
            <input id="staffLeftOn" type="date" value={lastDay} min={person.joiningDate ?? undefined} max={today} onChange={(e) => setLastDay(e.target.value)} /></label>
          <p className="meta" style={{ margin: 0 }}>{lastDayHint(person.name.split(' ')[0], lastDay, today, person.active)}</p>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn grow" onClick={saveLastDay} disabled={!lastDay}>{person.active ? `Mark ${person.name.split(' ')[0]} as left` : 'Save last day'}</button>
            <button type="button" className="btn soft" onClick={() => { setLastDay(null); setError(''); }}>Cancel</button>
          </div>
        </div>}
        {person && lastDay === null && <div className="row" style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="link" onClick={reset}>Reset password</button>
          {!person.active && person.leftOn && <button type="button" className="link" onClick={() => setLastDay(person.leftOn!)}>Change last day</button>}
          <button type="button" className="link" onClick={person.active ? () => setLastDay(today) : toggle}>{person.active ? 'Mark as left' : 'Bring back'}</button>
        </div>}
      </form>
      {person && <OwnerPapers personId={person.id} first={person.name.split(' ')[0]} />}
    </Sheet>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** PF and ESI switches. Each one saves on tap; saved payslips never change. */
function StatutoryCard({ pf, esi, onSaved }: { pf: boolean; esi: boolean; onSaved: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const flip = async (key: 'pfEnabled' | 'esiEnabled', on: boolean) => {
    setBusy(true); setError('');
    try { await api('/owner/business', { [key]: on }, 'PATCH'); onSaved(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card stack">
      <h2>PF and ESI</h2>
      <label className="row" style={{ gap: 8 }}><input id="pfEnabled" type="checkbox" checked={pf} disabled={busy} onChange={(e) => flip('pfEnabled', e.target.checked)} />
        <span><b>Provident fund (PF)</b><br /><span className="meta">12% of each person’s earned salary, on at most ₹15,000 a month (so at most ₹1,800). You pay the same again on top.</span></span></label>
      <label className="row" style={{ gap: 8 }}><input id="esiEnabled" type="checkbox" checked={esi} disabled={busy} onChange={(e) => flip('esiEnabled', e.target.checked)} />
        <span><b>ESI</b><br /><span className="meta">For people earning ₹21,000 a month or less: 0.75% of their pay including overtime. You pay 3.25% on top.</span></span></label>
      <p className="meta" style={{ margin: 0 }}>Taken from salaries not yet saved. You can leave one person out from their page under Staff. Check the rates with your accountant: Roll Call works them out but doesn’t file them.</p>
      {error && <div className="error">{error}</div>}
    </div>
  );
}

export function OwnerSettings({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const b = me.business!;
  const [f, setF] = useState({ name: b.name, shiftStart: b.shiftStart, graceMinutes: String(b.graceMinutes), weeklyOff: String(b.weeklyOff), radiusMeters: String(b.radiusMeters),
    shiftHours: String((b.shiftMinutes ?? 540) / 60), overtimeRate: String(b.overtimeRate ?? 0) });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setError('');
    try { await api('/owner/business', { name: f.name, shiftStart: f.shiftStart, graceMinutes: Number(f.graceMinutes), weeklyOff: Number(f.weeklyOff), radiusMeters: Number(f.radiusMeters),
      shiftMinutes: Math.round(Number(f.shiftHours) * 4) * 15, overtimeRate: Number(f.overtimeRate) }, 'PATCH'); setMsg('Saved.'); onSaved(); } catch (err) { setError((err as Error).message); }
  };
  const setHere = async () => {
    setBusy(true); setMsg(''); setError('');
    try {
      const pos = await readLocation();
      if (pos.accuracy > 100) throw new Error(`Your phone’s reading is rough (±${Math.round(pos.accuracy)} m). Stand inside the shop near the door, wait a few seconds and try again.`);
      await api('/owner/business', { latitude: pos.latitude, longitude: pos.longitude }, 'PATCH');
      setMsg(`Shop location saved (±${Math.round(pos.accuracy)} m).`); onSaved();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return <>
    <h1 style={{ paddingTop: 14 }}>Settings</h1>
    {msg && <div className="okmsg">{msg}</div>}
    {error && <div className="error">{error}</div>}
    <div className="card stack">
      <h2>Shop location</h2>
      <p className="meta" style={{ margin: 0 }}>{b.hasLocation ? 'Set. Staff can punch within the distance below.' : 'Not set yet. Stand inside your shop and tap the button.'}</p>
      <button className="btn" disabled={busy} onClick={setHere}>{busy ? 'Reading location…' : b.hasLocation ? 'Set it again from here' : 'I’m at the shop: set it here'}</button>
    </div>
    <form className="card stack" onSubmit={save}>
      <h2>Your shop</h2>
      <label className="field"><span>Business name</span><input id="bizName" value={f.name} onChange={set('name')} /></label>
      <div className="row">
        <label className="field grow"><span>Main shift starts</span><input id="shiftStart" type="time" value={f.shiftStart} onChange={set('shiftStart')} /></label>
        <label className="field grow"><span>Late after (minutes)</span><input id="grace" inputMode="numeric" value={f.graceMinutes} onChange={set('graceMinutes')} /></label>
      </div>
      <div className="row">
        <label className="field grow"><span>Weekly off</span><select id="weeklyOff" value={f.weeklyOff} onChange={set('weeklyOff')}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
        <label className="field grow"><span>Punch within (metres)</span><input id="radius" inputMode="numeric" value={f.radiusMeters} onChange={set('radiusMeters')} /></label>
      </div>
      <div className="row">
        <label className="field grow"><span>Shift length (hours)</span><input id="shiftHours" inputMode="decimal" value={f.shiftHours} onChange={set('shiftHours')} placeholder="9" /></label>
        <label className="field grow"><span>Overtime pay</span><select id="overtimeRate" value={f.overtimeRate} onChange={set('overtimeRate')}>{OT_RATES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
      </div>
      <p className="meta" style={{ margin: 0 }}>Shift length is In to Out, lunch included. Staying 30 minutes or more past it is overtime, counted in 15-minute steps. Any work on the weekly off or a holiday is all overtime. Saved payslips don’t change.</p>
      <button className="btn">Save</button>
    </form>
    <StatutoryCard pf={Boolean(b.pfEnabled)} esi={Boolean(b.esiEnabled)} onSaved={onSaved} />
    <ShiftsCard graceMinutes={b.graceMinutes} />
    <LeaveTypesCard />
    <HolidaysCard />
    <OwnerBilling />
    <div className="card stack">
      <h2>Look</h2>
      <ThemeSwitch />
    </div>
    <div className="card stack">
      <h2>Your data</h2>
      <p className="meta" style={{ margin: 0 }}>Download everything (staff, every punch, your marks, payslips) as one Excel file. It’s yours, any time.</p>
      <a className="btn soft" href="/api/owner/export.xlsx" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>Download Excel</a>
    </div>
    <button className="link" onClick={async () => { await api('/auth/logout', {}); location.hash = ''; location.reload(); }}>Sign out</button>
  </>;
}
