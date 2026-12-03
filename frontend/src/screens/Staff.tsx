import { useCallback, useEffect, useState } from 'react';
import type { Me } from '../App';
import { api, ApiError, hours, LABEL, readLocation, rupees, short } from '../api';
import { dayNameIn, monthNameIn, monthOnlyIn, type Key } from '../i18n';
import { Icon, LangSwitch, Sheet, ThemeSwitch, useT } from '../ui';
import { StaffAdvances } from './Advances';
import { StaffClaims } from './Claims';
import { StaffPapers } from './Documents';
import { StaffLeaves } from './Leaves';

interface Today { date: string; today?: string; night?: boolean; now: string; shiftStart: string; shiftName?: string | null; shiftEnd?: string; graceMinutes: number; radiusMeters: number; hasLocation: boolean; businessName: string;
  punches: Record<string, { time: string; distance: number | null; fixedByOwner?: boolean }>; next: 'In' | 'LunchOut' | 'LunchIn' | 'Out' | null; mark: string | null; markHalf?: boolean;
  holiday: string | null; nextHoliday: { date: string; name: string } | null;
  /** Day shift, after midnight, yesterday has an In and no Out: the Out can still go on yesterday. */
  lateOut?: { date: string; timeIn: string } | null;
  /** Yesterday was closed after midnight and today hasn't started: say where that Out went. */
  yesterdayOut?: { date: string; timeIn: string; timeOut: string; fixedByOwner: boolean } | null }

/** Each punch step's timeline title and button, as dictionary keys (the same words in every language). */
const STEP: Record<string, { title: Key; button: Key }> = {
  In: { title: 'punchIn', button: 'punchIn' },
  LunchOut: { title: 'stepLunchOut', button: 'startLunch' },
  LunchIn: { title: 'stepLunchIn', button: 'imBack' },
  Out: { title: 'punchOut', button: 'punchOut' },
};
// The reason the owner sees stays in English (it goes on their screen and the Excel); only the button text is translated.
const REASONS: { value: string; key: Key }[] = [
  { value: 'Bus or traffic', key: 'reasonBus' }, { value: 'Doctor', key: 'reasonDoctor' }, { value: 'Family', key: 'reasonFamily' }, { value: 'Rain', key: 'reasonRain' },
];

export function StaffHome({ me }: { me: Me }) {
  const tr = useT();
  const [t, setT] = useState<Today | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const load = useCallback(() => api<Today>('/me/today').then(setT).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); const i = setInterval(() => setClock(new Date()), 20_000); return () => clearInterval(i); }, [load]);

  const punch = async (lateReason?: string, forYesterday = false) => {
    if (!t?.next && !forYesterday) return;
    setBusy(true); setError('');
    try {
      const pos = await readLocation(tr.lang);
      await api('/me/punch', forYesterday ? { kind: 'Out', ...pos, forYesterday } : { kind: t!.next, ...pos, lateReason });
      setAskReason(false); setReason('');
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.data.needReason) setAskReason(true);
      else setError((e as Error).message);
    } finally { setBusy(false); }
  };

  if (!t) return error ? <div className="error">{error}</div> : <p className="meta">{tr('loading')}</p>;
  const now = clock.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  const inTime = t.punches.In?.time;
  const first = me.user!.name.split(' ')[0];
  // Half-day leave still leaves half a day to work, so the punch button stays.
  const halfLeave = t.mark === 'Leave' && Boolean(t.markHalf);
  const offToday = (t.mark === 'Leave' && !halfLeave) || t.mark === 'Off';
  // The shift's own name is the owner's text, so it is shown as typed; English adds "shift" when the name doesn't say it.
  const shift = !t.shiftName ? tr('shiftWord') : tr.lang === 'en' && !/shift$/i.test(t.shiftName) ? `${t.shiftName} shift` : t.shiftName;
  // On a night shift after midnight, `date` is still the day the shift began, so it has started whatever the clock says.
  const lateNight = Boolean(t.today && t.date !== t.today);
  const started = lateNight || now > t.shiftStart;
  const endLine = t.shiftEnd && (t.shiftName || t.night) ? tr(t.night ? 'shiftEndsNextDay' : 'shiftEnds', { time: short(t.shiftEnd) }) : '';
  const lateLine = halfLeave ? tr('halfLeave') : tr(!inTime && started ? 'shiftStarted' : 'shiftStarts', { shift, time: short(t.shiftStart) }) + endLine;
  const reasonKey = REASONS.find((r) => r.value === reason);

  return <>
    <div className="top"><div><div className="meta">{dayNameIn(tr.lang, t.today ?? t.date)}</div>
      {lateNight && <div className="meta">{tr('nightShiftFrom', { day: dayNameIn(tr.lang, t.date) })}</div>}
      <div className="meta">{t.businessName}</div></div></div>
    <div className="punch-wrap">
      <div className="meta">{tr('hello', { name: first })}</div>
      <div className="clock">{now}</div>
      {t.lateOut && (
        <div className="card stack" role="region" aria-label={tr('lateOutTitle', { day: dayNameIn(tr.lang, t.lateOut.date) })} style={{ textAlign: 'left', width: '100%' }}>
          <b>{tr('lateOutTitle', { day: dayNameIn(tr.lang, t.lateOut.date) })}</b>
          <p className="meta" style={{ margin: 0 }}>{tr('lateOutBody', { time: short(t.lateOut.timeIn), day: dayNameIn(tr.lang, t.lateOut.date) })}</p>
          <button className="btn" disabled={busy || !t.hasLocation} onClick={() => punch(undefined, true)}>{busy ? tr('checking') : tr('lateOutButton', { day: dayNameIn(tr.lang, t.lateOut.date) })}</button>
        </div>
      )}
      {t.yesterdayOut && (
        <div className="card stack" role="status" style={{ textAlign: 'left', width: '100%', gap: 4 }}>
          <b>{tr('lateOutSaved', { time: short(t.yesterdayOut.timeOut), day: dayNameIn(tr.lang, t.yesterdayOut.date) })}</b>
          <p className="meta" style={{ margin: 0 }}>{tr('lateOutSavedBody', { timeIn: short(t.yesterdayOut.timeIn), time: short(t.yesterdayOut.timeOut), day: dayNameIn(tr.lang, t.yesterdayOut.date) })}{t.yesterdayOut.fixedByOwner ? ` · ${tr('setByOwner')}` : ''}</p>
        </div>
      )}
      <div className="meta" style={{ fontSize: 15 }}>{offToday ? tr(t.mark === 'Leave' ? 'onLeaveToday' : 'offToday') : inTime ? tr('inSince', { time: short(inTime) }) : t.holiday ? tr('holidayWorking', { name: t.holiday }) : lateLine}</div>
      {!offToday && (
        <div className="ring">
          <button className={`big${t.next ? '' : ' done'}`} disabled={busy || !t.next || !t.hasLocation} onClick={() => (t.next === 'In' ? punch() : setConfirm(true))}>
            <b>{busy ? tr('checking') : t.next ? tr(STEP[t.next].button) : tr('doneForToday')}</b>
            <span style={{ fontSize: 14, opacity: .85 }}>{t.next ? (t.next === 'In' ? tr('holdSteady') : tr(STEP[t.next].title)) : tr('outAt', { time: short(t.punches.Out?.time) })}</span>
          </button>
        </div>
      )}
      {!t.hasLocation && <div className="error">{tr('noLocation')}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="place"><Icon name="pin" size={16} /><span>{inTime && t.punches.In.distance != null ? tr('punchedFrom', { m: t.punches.In.distance }) : tr('punchWithin', { m: t.radiusMeters })}</span></div>
      <div className="meta">{tr('locationNote')}</div>
      {t.nextHoliday && <div className="row" style={{ gap: 8 }}><span className="pill s-Holiday">{tr('nextHoliday')}</span><span className="meta">{t.nextHoliday.name}, {dayNameIn(tr.lang, t.nextHoliday.date)}</span></div>}
    </div>

    <div className="card stack" style={{ gap: 0 }}>
      <div className="label" style={{ marginBottom: 12 }}>{tr('yourDay')}</div>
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
              <span className="grow" style={{ fontWeight: 600, color: done || isNow ? 'var(--ink)' : 'var(--muted)' }}>{tr(STEP[k].title)}</span>
              <span className="num meta">{done ? `${short(done.time)}${done.fixedByOwner ? ` · ${tr('setByOwner')}` : ''}` : isNow ? tr('nextStep') : ''}</span>
            </div>
          </div>
        );
      })}
    </div>

    {confirm && t.next && (
      <Sheet title={tr('confirmTitle', { action: tr(STEP[t.next].button) })} onClose={() => setConfirm(false)} closeLabel={tr('close')}>
        <p className="meta" style={{ margin: 0 }}>{tr('confirmBody', { time: now })}</p>
        <button className="btn" disabled={busy} onClick={async () => { setConfirm(false); await punch(); }}>{tr(STEP[t.next].button)}</button>
      </Sheet>
    )}

    {askReason && (
      <Sheet title={tr('lateTitle')} onClose={() => setAskReason(false)} closeLabel={tr('close')}>
        <p className="meta" style={{ margin: 0 }}>{tr('lateBody')}</p>
        <div className="choices">{REASONS.map((r) => <button key={r.value} className="choice" aria-pressed={reason === r.value} onClick={() => setReason(r.value)}>{tr(r.key)}</button>)}</div>
        <label className="field"><span>{tr('orType')}</span><input id="lateReason" value={reasonKey ? '' : reason} onChange={(e) => setReason(e.target.value)} maxLength={120} /></label>
        {error && <div className="error">{error}</div>}
        {/* Typed reasons in Hindi, Kannada or Tamil have no \w letters, so the length check counts letters of any script. */}
        <button className="btn" disabled={busy || reason.replace(/[^\p{L}\p{M}\p{N}]/gu, '').length < 3} onClick={() => punch(reason)}>{busy ? tr('checking') : tr('punchIn')}</button>
      </Sheet>
    )}
  </>;
}

interface Pay { month: string; monthlyMinor: number | null; payType?: 'Monthly' | 'Daily' | 'Hourly'; workedMinutes?: number; earnedSoFarMinor: number; days: { date: string; status: string; half?: boolean; overtimeMinutes?: number }[];
  overtime?: { minutes: number; payMinor: number; rate: number }; allowances?: { name: string; amountMinor: number }[];
  counts: { present: number; late: number; halfDay?: number; leave: number; absent: number }; payslips: Slip[] }

interface Breakdown { payType: 'Monthly' | 'Daily' | 'Hourly'; rateMinor: number | null; workingDays: number; paidDays: number; unpaidDays: number; workedMinutes: number;
  lines: { label: string; amountMinor: number; minus: boolean }[]; earnedMinor: number; deductionsMinor: number; claimsMinor: number; netMinor: number; employer: { pfMinor: number; esiMinor: number } }
interface Slip { id: string; month: string; netMinor: number; unpaidDays: number; breakdown?: Breakdown }

/** One saved payslip, line by line, the same lines as its PDF. */
function SlipSheet({ s, onClose }: { s: Slip; onClose: () => void }) {
  const tr = useT();
  const b = s.breakdown;
  const month = monthNameIn(tr.lang, s.month);
  const pdf = <a className="btn soft" href={`/api/me/payslips/${s.id}.pdf`} target="_blank" rel="noreferrer" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>{tr('openPdf')}</a>;
  if (!b) return <Sheet title={month} onClose={onClose} closeLabel={tr('close')}>{pdf}</Sheet>;
  const rate = b.rateMinor == null ? '' : tr(b.payType === 'Daily' ? 'rateDay' : b.payType === 'Hourly' ? 'rateHour' : 'rateMonth', { amount: rupees(b.rateMinor) });
  const lineRow = (label: string, amount: string, strong = false) => (
    <div className="row" style={{ justifyContent: 'space-between', fontWeight: strong ? 700 : 400 }}><span>{label}</span><span className="num">{amount}</span></div>);
  const employer = [b.employer.pfMinor ? `PF ${rupees(b.employer.pfMinor)}` : '', b.employer.esiMinor ? `ESI ${rupees(b.employer.esiMinor)}` : ''].filter(Boolean);
  return <Sheet title={tr('payslipTitle', { month })} onClose={onClose} closeLabel={tr('close')}>
    <p className="meta" style={{ margin: 0 }}>
      {b.payType === 'Hourly' ? tr('hoursPaid', { hours: hours(b.workedMinutes) }) : tr('daysPaid', { paid: b.paidDays, working: b.workingDays })}{rate ? ` · ${rate}` : ''}
    </p>
    {/* Line names (Basic, Advance, PF…) come from the saved payslip and match its PDF, so they stay as saved. */}
    <div className="stack" style={{ gap: 6 }} aria-label="Payslip lines">
      {b.lines.map((l) => <div key={l.label}>{lineRow(l.label, `${l.minus && l.amountMinor ? '− ' : ''}${rupees(l.amountMinor)}`)}</div>)}
    </div>
    <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      {lineRow(tr('earned'), rupees(b.earnedMinor))}
      {lineRow(tr('takenOff'), b.deductionsMinor ? `− ${rupees(b.deductionsMinor)}` : rupees(0))}
      {b.claimsMinor ? lineRow(tr('billsBack'), rupees(b.claimsMinor)) : null}
      {lineRow(tr('netPay'), rupees(b.netMinor), true)}
    </div>
    {employer.length ? <p className="meta" style={{ margin: 0 }}>{tr('employerPays', { list: employer.join(' + ') })}</p> : null}
    {pdf}
  </Sheet>;
}

export function StaffPay() {
  const tr = useT();
  const [p, setP] = useState<Pay | null>(null);
  const [open, setOpen] = useState<Slip | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<Pay>('/me/pay').then(setP).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="error">{error}</div>;
  if (!p) return <p className="meta">{tr('loading')}</p>;
  return <>
    <div className="band stack" style={{ gap: 4, marginTop: -16 }}>
      <div style={{ height: 12 }} />
      <div style={{ fontSize: 13, opacity: .85 }}>{tr('earnedSoFar', { month: monthOnlyIn(tr.lang, p.month) })}</div>
      <div className="big-money">{rupees(p.earnedSoFarMinor)}</div>
      <div style={{ fontSize: 13, opacity: .85 }}>{!p.monthlyMinor ? tr('noSalary')
        : p.payType === 'Daily' ? tr('perDay', { amount: rupees(p.monthlyMinor) })
        : p.payType === 'Hourly' ? tr('perHour', { hours: hours(p.workedMinutes ?? 0), amount: rupees(p.monthlyMinor) })
        : tr('perMonth', { amount: rupees(p.monthlyMinor) })}</div>
      {p.monthlyMinor && p.allowances?.length ? <div style={{ fontSize: 13, opacity: .85 }}>{tr('plusList', { list: p.allowances.map((a) => `${a.name} ${rupees(a.amountMinor)}`).join(', ') })}</div> : null}
    </div>
    <div className="counts">
      <div className="count s-Present"><b>{p.counts.present}</b><span>{tr('present')}</span></div>
      <div className="count s-Late"><b>{p.counts.late}</b><span>{tr('late')}</span></div>
      <div className="count s-Leave"><b>{p.counts.leave}</b><span>{tr('leave')}</span></div>
      <div className="count s-Absent"><b>{p.counts.absent}</b><span>{tr('absent')}</span></div>
    </div>
    <div className="card stack">
      <div className="label">{monthNameIn(tr.lang, p.month)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
        {p.days.map((d) => <div key={d.date} className={`s-${d.status}${d.half ? ' half' : ''}`} title={`${d.date}: ${d.half ? 'Half-day leave' : LABEL[d.status]}${d.overtimeMinutes ? `, overtime ${hours(d.overtimeMinutes)}` : ''}`} style={{ aspectRatio: '1', borderRadius: 8, display: 'grid', placeItems: 'center', fontSize: 12 }}>{Number(d.date.slice(8))}</div>)}
      </div>
      {p.counts.halfDay ? <p className="meta" style={{ margin: 0 }}>{p.counts.halfDay === 1 ? tr('halfDayOne') : tr('halfDayMany', { n: p.counts.halfDay })}</p> : null}
      {p.overtime?.minutes ? <p className="meta" style={{ margin: 0 }}>{tr('overtime')} <b className="num">{hours(p.overtime.minutes)}</b>{p.overtime.payMinor ? `, ${tr('otPaid', { amount: rupees(p.overtime.payMinor) })}` : `. ${tr('otUnpaid')}`}</p> : null}
    </div>
    <StaffLeaves />
    <StaffAdvances />
    <StaffClaims />
    <div className="stack">
      <h2>{tr('payslips')}</h2>
      {p.payslips.length === 0 && <p className="meta" style={{ margin: 0 }}>{tr('noPayslips')}</p>}
      {p.payslips.map((s) => (
        <div key={s.id} className="card row">
          <div className="grow"><div style={{ fontWeight: 600 }}>{monthNameIn(tr.lang, s.month)}</div><div className="meta">{s.breakdown?.payType === 'Hourly' ? tr('hoursPaid', { hours: hours(s.breakdown.workedMinutes) }) : s.unpaidDays ? (s.unpaidDays === 1 ? tr('unpaidOne') : tr('unpaidMany', { n: s.unpaidDays })) : tr('fullMonth')}</div></div>
          <span className="num" style={{ fontWeight: 700 }}>{rupees(s.netMinor)}</span>
          <button className="btn small soft" onClick={() => setOpen(s)} aria-label={tr('detailsAria', { month: monthNameIn(tr.lang, s.month) })}>{tr('details')}</button>
        </div>
      ))}
    </div>
    {open && <SlipSheet s={open} onClose={() => setOpen(null)} />}
    <StaffPapers />
    <div className="card stack"><h2>{tr('language')}</h2><LangSwitch /></div>
    <div className="card stack"><h2>{tr('look')}</h2><ThemeSwitch /></div>
    <button className="link" onClick={async () => { await api('/auth/logout', {}); location.hash = ''; location.reload(); }}>{tr('signOut')}</button>
  </>;
}
