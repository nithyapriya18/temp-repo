import { useCallback, useEffect, useState } from 'react';
import type { Me } from '../App';
import { api, ApiError, dayName, hours, LABEL, monthName, readLocation, rupees, short } from '../api';
import { Icon, Sheet, ThemeSwitch } from '../ui';
import { StaffAdvances } from './Advances';
import { StaffClaims } from './Claims';
import { StaffLeaves } from './Leaves';

interface Today { date: string; now: string; shiftStart: string; shiftName?: string | null; shiftEnd?: string; graceMinutes: number; radiusMeters: number; hasLocation: boolean; businessName: string;
  punches: Record<string, { time: string; distance: number | null; fixedByOwner?: boolean }>; next: 'In' | 'LunchOut' | 'LunchIn' | 'Out' | null; mark: string | null; markHalf?: boolean;
  holiday: string | null; nextHoliday: { date: string; name: string } | null }

const STEP: Record<string, { title: string; button: string; done: string }> = {
  In: { title: 'Punch in', button: 'Punch in', done: 'In' },
  LunchOut: { title: 'Lunch break', button: 'Start lunch', done: 'Lunch from' },
  LunchIn: { title: 'Back from lunch', button: 'I’m back', done: 'Back at' },
  Out: { title: 'Punch out', button: 'Punch out', done: 'Out' },
};
const REASONS = ['Bus or traffic', 'Doctor', 'Family', 'Rain'];

export function StaffHome({ me }: { me: Me }) {
  const [t, setT] = useState<Today | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const load = useCallback(() => api<Today>('/me/today').then(setT).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); const i = setInterval(() => setClock(new Date()), 20_000); return () => clearInterval(i); }, [load]);

  const punch = async (lateReason?: string) => {
    if (!t?.next) return;
    setBusy(true); setError('');
    try {
      const pos = await readLocation();
      await api('/me/punch', { kind: t.next, ...pos, lateReason });
      setAskReason(false); setReason('');
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.data.needReason) setAskReason(true);
      else setError((e as Error).message);
    } finally { setBusy(false); }
  };

  if (!t) return error ? <div className="error">{error}</div> : <p className="meta">Loading…</p>;
  const now = clock.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  const inTime = t.punches.In?.time;
  const first = me.user!.name.split(' ')[0];
  // Half-day leave still leaves half a day to work, so the punch button stays.
  const halfLeave = t.mark === 'Leave' && Boolean(t.markHalf);
  const offToday = (t.mark === 'Leave' && !halfLeave) || t.mark === 'Off';
  const lateLine = halfLeave ? 'Half day of leave today. Punch in for the half you work.'
    : `${t.shiftName ? (/shift$/i.test(t.shiftName) ? t.shiftName : `${t.shiftName} shift`) : 'Shift'} ${!inTime && now > t.shiftStart ? 'started' : 'starts'} at ${short(t.shiftStart)}${t.shiftName && t.shiftEnd ? `, ends ${short(t.shiftEnd)}` : ''}`;

  return <>
    <div className="top"><div><div className="meta">{dayName(t.date)}</div><div className="meta">{t.businessName}</div></div></div>
    <div className="punch-wrap">
      <div className="meta">Hello {first}</div>
      <div className="clock">{now}</div>
      <div className="meta" style={{ fontSize: 15 }}>{offToday ? `You’re marked ${LABEL[t.mark!].toLowerCase()} today` : inTime ? `In since ${short(inTime)}` : t.holiday ? `Holiday today: ${t.holiday}. Working anyway? Punch in as usual.` : lateLine}</div>
      {!offToday && (
        <div className="ring">
          <button className={`big${t.next ? '' : ' done'}`} disabled={busy || !t.next || !t.hasLocation} onClick={() => (t.next === 'In' ? punch() : setConfirm(true))}>
            <b>{busy ? 'Checking…' : t.next ? STEP[t.next].button : 'Done for today'}</b>
            <span style={{ fontSize: 14, opacity: .85 }}>{t.next ? (t.next === 'In' ? 'Hold your phone steady' : `${STEP[t.next].title}`) : `Out at ${short(t.punches.Out?.time)}`}</span>
          </button>
        </div>
      )}
      {!t.hasLocation && <div className="error">The owner hasn’t set the shop location yet, so punching is off. Ask them to open Settings.</div>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="place"><Icon name="pin" size={16} /><span>{inTime && t.punches.In.distance != null ? `Punched in ${t.punches.In.distance} m from the shop` : `Punch within ${t.radiusMeters} m of the shop`}</span></div>
      <div className="meta">Location is checked only when you tap. It is never tracked after.</div>
      {t.nextHoliday && <div className="row" style={{ gap: 8 }}><span className="pill s-Holiday">Next holiday</span><span className="meta">{t.nextHoliday.name}, {dayName(t.nextHoliday.date)}</span></div>}
    </div>

    <div className="card stack" style={{ gap: 0 }}>
      <div className="label" style={{ marginBottom: 12 }}>Your day</div>
      {(['In', 'LunchOut', 'LunchIn', 'Out'] as const).map((k, i, all) => {
        const done = t.punches[k];
        const isNow = t.next === k;
        return (
          <div className="tl" key={k}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span className={`tl-dot${done ? ' done' : isNow ? ' now' : ''}`} />
              {i < all.length - 1 && <span className="tl-line" />}
            </div>
            <div className="grow row" style={{ paddingBottom: 14, alignItems: 'flex-start' }}>
              <span className="grow" style={{ fontWeight: 600, color: done || isNow ? 'var(--ink)' : 'var(--muted)' }}>{STEP[k].title}</span>
              <span className="num meta">{done ? `${short(done.time)}${done.fixedByOwner ? ' · set by owner' : ''}` : isNow ? 'Next' : ''}</span>
            </div>
          </div>
        );
      })}
    </div>

    {confirm && t.next && (
      <Sheet title={`${STEP[t.next].button} now?`} onClose={() => setConfirm(false)}>
        <p className="meta" style={{ margin: 0 }}>This saves the time as {now}. You can’t undo it from your phone; the owner can correct it.</p>
        <button className="btn" disabled={busy} onClick={async () => { setConfirm(false); await punch(); }}>{STEP[t.next].button}</button>
      </Sheet>
    )}

    {askReason && (
      <Sheet title="You’re late today" onClose={() => setAskReason(false)}>
        <p className="meta" style={{ margin: 0 }}>Pick a reason so the owner knows. It shows next to your name.</p>
        <div className="choices">{REASONS.map((r) => <button key={r} className="choice" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
        <label className="field"><span>Or type it</span><input id="lateReason" value={REASONS.includes(reason) ? '' : reason} onChange={(e) => setReason(e.target.value)} maxLength={120} /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy || reason.replace(/\W/g, '').length < 3} onClick={() => punch(reason)}>{busy ? 'Checking…' : 'Punch in'}</button>
      </Sheet>
    )}
  </>;
}

interface Pay { month: string; monthlyMinor: number | null; payType?: 'Monthly' | 'Daily' | 'Hourly'; workedMinutes?: number; earnedSoFarMinor: number; days: { date: string; status: string; half?: boolean; overtimeMinutes?: number }[];
  overtime?: { minutes: number; payMinor: number; rate: number }; allowances?: { name: string; amountMinor: number }[];
  counts: { present: number; late: number; halfDay?: number; leave: number; absent: number }; payslips: { id: string; month: string; netMinor: number; unpaidDays: number }[] }

export function StaffPay() {
  const [p, setP] = useState<Pay | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<Pay>('/me/pay').then(setP).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="error">{error}</div>;
  if (!p) return <p className="meta">Loading…</p>;
  return <>
    <div className="band stack" style={{ gap: 4, marginTop: -16 }}>
      <div style={{ height: 12 }} />
      <div style={{ fontSize: 13, opacity: .85 }}>Earned so far in {monthName(p.month).split(' ')[0]}</div>
      <div className="big-money">{rupees(p.earnedSoFarMinor)}</div>
      <div style={{ fontSize: 13, opacity: .85 }}>{!p.monthlyMinor ? 'The owner hasn’t added your salary yet'
        : p.payType === 'Daily' ? `at ${rupees(p.monthlyMinor)} a day worked`
        : p.payType === 'Hourly' ? `${hours(p.workedMinutes ?? 0)} at ${rupees(p.monthlyMinor)} an hour`
        : `of ${rupees(p.monthlyMinor)} a month`}</div>
      {p.monthlyMinor && p.allowances?.length ? <div style={{ fontSize: 13, opacity: .85 }}>plus {p.allowances.map((a) => `${a.name} ${rupees(a.amountMinor)}`).join(', ')}</div> : null}
    </div>
    <div className="counts">
      <div className="count s-Present"><b>{p.counts.present}</b><span>present</span></div>
      <div className="count s-Late"><b>{p.counts.late}</b><span>late</span></div>
      <div className="count s-Leave"><b>{p.counts.leave}</b><span>leave</span></div>
      <div className="count s-Absent"><b>{p.counts.absent}</b><span>absent</span></div>
    </div>
    <div className="card stack">
      <div className="label">{monthName(p.month)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
        {p.days.map((d) => <div key={d.date} className={`s-${d.status}${d.half ? ' half' : ''}`} title={`${d.date}: ${d.half ? 'Half-day leave' : LABEL[d.status]}${d.overtimeMinutes ? `, overtime ${hours(d.overtimeMinutes)}` : ''}`} style={{ aspectRatio: '1', borderRadius: 8, display: 'grid', placeItems: 'center', fontSize: 12 }}>{Number(d.date.slice(8))}</div>)}
      </div>
      {p.counts.halfDay ? <p className="meta" style={{ margin: 0 }}>{p.counts.halfDay === 1 ? '1 half day' : `${p.counts.halfDay} half days`} this month, each paid as half a day.</p> : null}
      {p.overtime?.minutes ? <p className="meta" style={{ margin: 0 }}>Overtime this month: <b className="num">{hours(p.overtime.minutes)}</b>{p.overtime.payMinor ? `, ${rupees(p.overtime.payMinor)} on top of your salary.` : '. The owner records it; it isn’t paid extra.'}</p> : null}
    </div>
    <StaffLeaves />
    <StaffAdvances />
    <StaffClaims />
    <div className="stack">
      <h2>Payslips</h2>
      {p.payslips.length === 0 && <p className="meta" style={{ margin: 0 }}>Your payslips appear here once the owner sends them.</p>}
      {p.payslips.map((s) => (
        <div key={s.id} className="card row">
          <div className="grow"><div style={{ fontWeight: 600 }}>{monthName(s.month)}</div><div className="meta">{s.unpaidDays ? `${s.unpaidDays} unpaid day${s.unpaidDays === 1 ? '' : 's'}` : 'Full month'}</div></div>
          <span className="num" style={{ fontWeight: 700 }}>{rupees(s.netMinor)}</span>
          <a className="btn small soft" href={`/api/me/payslips/${s.id}.pdf`} target="_blank" rel="noreferrer" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>PDF</a>
        </div>
      ))}
    </div>
    <div className="card stack"><h2>Look</h2><ThemeSwitch /></div>
    <button className="link" onClick={async () => { await api('/auth/logout', {}); location.hash = ''; location.reload(); }}>Sign out</button>
  </>;
}
