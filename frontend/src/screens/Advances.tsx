// Advances and loans: the owner gives or approves; staff ask; both see what's left and what comes off next.
import { useCallback, useEffect, useState } from 'react';
import { api, monthName, rupees } from '../api';
import { advancePlanIn, monthNameIn, shortDateIn, shortMonthIn } from '../i18n';
import { Sheet, useT } from '../ui';

export interface AdvanceView {
  id: string; userId: string; name?: string; amountMinor: number; monthlyRepayMinor: number; startMonth: string; reason: string | null;
  status: 'Requested' | 'Active' | 'Rejected' | 'Repaid'; requestedBy: 'Owner' | 'Staff'; givenOn: string | null; decisionNote: string | null;
  repaidMinor: number; balanceMinor: number; schedule: { month: string; amountMinor: number }[]; repayments: { month: string; amountMinor: number }[];
}

const toRupees = (s: string) => Math.round(Number(s.replace(/[^\d.]/g, '')));
/** "₹2,000 a month from Jan · last in Mar" (owner wording; staff get advancePlanIn in their language). */
const planLine = (a: AdvanceView) => advancePlanIn('en', a);

function Progress({ a, owner }: { a: AdvanceView; owner: boolean }) {
  const t = useT(owner);
  const pct = a.amountMinor ? Math.min(100, Math.round((a.repaidMinor / a.amountMinor) * 100)) : 0;
  return (
    <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('pctRepaid', { pct })}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

function Schedule({ a, owner }: { a: AdvanceView; owner: boolean }) {
  const t = useT(owner);
  const rows = [...a.repayments.map((r) => ({ ...r, done: true })), ...a.schedule.map((s) => ({ ...s, done: false }))];
  if (!rows.length) return null;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {rows.map((r) => (
        <div key={r.month} className="row meta" style={{ fontSize: 13 }}>
          <span className="grow">{owner ? monthName(r.month) : monthNameIn(t.lang, r.month)}</span>
          <span className="num">{rupees(r.amountMinor)}</span>
          <span style={{ minWidth: 64, textAlign: 'right' }}>{r.done ? t('schedTaken') : t('schedDue')}</span>
        </div>
      ))}
    </div>
  );
}

function AdvanceCard({ a, owner, onOpen }: { a: AdvanceView; owner: boolean; onOpen: () => void }) {
  const t = useT(owner);
  const amount = rupees(a.amountMinor);
  return (
    <button className="card stack" style={{ textAlign: 'left', gap: 6, opacity: a.status === 'Rejected' ? 0.6 : 1 }} onClick={onOpen}>
      <div className="row">
        <div className="grow">
          <div style={{ fontWeight: 600 }}>{owner ? a.name : a.reason ?? t('advance')}</div>
          <div className="meta">{owner && a.reason ? `${a.reason} · ` : ''}{a.status === 'Requested' ? t('askedFor', { amount }) : a.givenOn ? t('givenOn', { amount, date: shortDateIn(t.lang, a.givenOn) }) : t('given', { amount })}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="num" style={{ fontWeight: 700 }}>{a.status === 'Active' ? rupees(a.balanceMinor) : a.status === 'Requested' ? amount : '—'}</div>
          <div className="meta">{t(a.status === 'Active' ? 'advLeft' : a.status === 'Requested' ? 'advWaiting' : a.status === 'Repaid' ? 'advRepaid' : 'advNotGiven')}</div>
        </div>
      </div>
      {a.status === 'Active' && <Progress a={a} owner={owner} />}
      <div className="meta" style={{ fontSize: 13 }}>{a.status === 'Requested' ? t('wouldRepay', { amount: rupees(a.monthlyRepayMinor) }) : advancePlanIn(t.lang, a)}</div>
    </button>
  );
}

// ---------------------------------------------------------------- Owner

interface OwnerData { month: string; requests: AdvanceView[]; active: AdvanceView[]; closed: AdvanceView[]; outstandingMinor: number }
interface StaffLite { id: string; name: string; active: boolean; monthlySalaryMinor: number | null }

export function OwnerAdvances({ onChanged }: { onChanged?: () => void }) {
  const [d, setD] = useState<OwnerData | null>(null);
  const [error, setError] = useState('');
  const [giving, setGiving] = useState(false);
  const [open, setOpen] = useState<AdvanceView | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const load = useCallback(() => api<OwnerData>('/owner/advances').then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onChanged?.(); };
  if (error) return <div className="error">{error}</div>;
  if (!d) return null;
  return (
    <section className="stack" aria-labelledby="adv-h">
      <div className="row" style={{ marginTop: 10 }}>
        <div className="grow"><h2 id="adv-h">Advances</h2><div className="meta">{d.active.length ? `${rupees(d.outstandingMinor)} still to come back from ${d.active.length} ${d.active.length === 1 ? 'person' : 'people'}` : 'Nobody owes anything'}</div></div>
        <button className="btn small" onClick={() => setGiving(true)}>Give advance</button>
      </div>
      {d.requests.length > 0 && <div className="label" style={{ color: 'var(--bad)' }}>Asked by staff · {d.requests.length}</div>}
      {d.requests.map((a) => <AdvanceCard key={a.id} a={a} owner onOpen={() => setOpen(a)} />)}
      {d.active.map((a) => <AdvanceCard key={a.id} a={a} owner onOpen={() => setOpen(a)} />)}
      {d.closed.length > 0 && <button className="link" onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Hide' : 'Show'} repaid and turned down ({d.closed.length})</button>}
      {showClosed && d.closed.map((a) => <AdvanceCard key={a.id} a={a} owner onOpen={() => setOpen(a)} />)}
      <p className="meta" style={{ margin: 0 }}>Each month’s repayment comes off that month’s salary and is fixed when you save the payslip. Take-home never goes below zero: anything that doesn’t fit waits for the next month.</p>
      {giving && <GiveSheet month={d.month} onClose={() => setGiving(false)} onSaved={() => { setGiving(false); changed(); }} />}
      {open && (open.status === 'Requested'
        ? <DecideSheet a={open} month={d.month} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); changed(); }} />
        : <Sheet title={`${open.name}: ${rupees(open.amountMinor)}`} onClose={() => setOpen(null)}>
            <p className="meta" style={{ margin: 0 }}>{open.reason ? `${open.reason} · ` : ''}{planLine(open)}</p>
            <div className="row"><span className="grow">Repaid</span><b className="num">{rupees(open.repaidMinor)}</b></div>
            <div className="row"><span className="grow">Left</span><b className="num">{rupees(open.balanceMinor)}</b></div>
            <Schedule a={open} owner />
          </Sheet>)}
    </section>
  );
}

function GiveSheet({ month, onClose, onSaved }: { month: string; onClose: () => void; onSaved: () => void }) {
  const [staff, setStaff] = useState<StaffLite[]>([]);
  const [f, setF] = useState({ userId: '', amount: '', monthly: '', startMonth: month, reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ people: StaffLite[] }>('/owner/staff').then((r) => setStaff(r.people.filter((p) => p.active))).catch((e) => setError(e.message)); }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const amount = toRupees(f.amount), monthly = toRupees(f.monthly);
  const months = amount > 0 && monthly > 0 ? Math.ceil(amount / monthly) : 0;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/owner/advances', { userId: f.userId, amountRupees: amount, monthlyRupees: monthly, startMonth: f.startMonth, reason: f.reason || undefined }); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Give an advance" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>To</span>
          <select id="advUser" value={f.userId} onChange={set('userId')} required>
            <option value="">Pick a person</option>
            {staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="field grow"><span>Amount (₹)</span><input id="advAmount" inputMode="numeric" value={f.amount} onChange={set('amount')} placeholder="6000" required /></label>
          <label className="field grow"><span>Take back each month (₹)</span><input id="advMonthly" inputMode="numeric" value={f.monthly} onChange={set('monthly')} placeholder="2000" required /></label>
        </div>
        <label className="field"><span>First month to take back</span><input id="advStart" type="month" value={f.startMonth} onChange={set('startMonth')} required /></label>
        <label className="field"><span>Reason (optional)</span><input id="advReason" value={f.reason} onChange={set('reason')} maxLength={120} placeholder="Medical, festival, school fees…" /></label>
        {months > 0 && <p className="meta" style={{ margin: 0 }}>Paid back over {months} month{months === 1 ? '' : 's'}, from {monthName(f.startMonth)}.</p>}
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save advance'}</button>
      </form>
    </Sheet>
  );
}

function DecideSheet({ a, month, onClose, onSaved }: { a: AdvanceView; month: string; onClose: () => void; onSaved: () => void }) {
  const [monthly, setMonthly] = useState(String(a.monthlyRepayMinor / 100));
  const [startMonth, setStartMonth] = useState(a.startMonth < month ? month : a.startMonth);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setError(''); setBusy(true);
    try { await api(`/owner/advances/${a.id}/decide`, approve ? { approve, monthlyRupees: toRupees(monthly), startMonth, note: note || undefined } : { approve, note: note || undefined }); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`${a.name} asks for ${rupees(a.amountMinor)}`} onClose={onClose}>
      <p className="meta" style={{ margin: 0 }}>“{a.reason}”</p>
      <div className="row">
        <label className="field grow"><span>Take back each month (₹)</span><input id="decMonthly" inputMode="numeric" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
        <label className="field grow"><span>From</span><input id="decStart" type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} /></label>
      </div>
      <label className="field"><span>Note for {a.name?.split(' ')[0]} (optional)</span><input id="decNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></label>
      {error && <div className="error">{error}</div>}
      <button className="btn" disabled={busy} onClick={() => decide(true)}>Give {rupees(a.amountMinor)}</button>
      <button className="btn soft" disabled={busy} onClick={() => decide(false)}>Turn down</button>
      <p className="meta" style={{ margin: 0 }}>Giving it records the advance; hand over the money as you normally do. Nothing is paid from Roll Call.</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Staff

interface MineData { month: string; advances: AdvanceView[]; owedMinor: number; pending: boolean }

export function StaffAdvances() {
  const t = useT();
  const [d, setD] = useState<MineData | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<AdvanceView | null>(null);
  const load = useCallback(() => api<MineData>('/me/advances').then(setD).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="error">{error}</div>;
  if (!d) return null;
  const next = d.advances.filter((a) => a.status === 'Active').flatMap((a) => a.schedule.slice(0, 1));
  const nextTotal = next.reduce((s, x) => s + x.amountMinor, 0);
  return (
    <section className="stack" aria-labelledby="my-adv-h">
      <div className="row">
        <div className="grow"><h2 id="my-adv-h">{t('advancesH')}</h2>
          <div className="meta">{d.owedMinor ? `${t('youOwe', { amount: rupees(d.owedMinor) })}${nextTotal ? ` · ${t('comesOff', { amount: rupees(nextTotal), month: shortMonthIn(t.lang, next[0].month) })}` : ''}` : t('oweNothing')}</div>
        </div>
        <button className="btn small" disabled={d.pending} onClick={() => setAsking(true)}>{d.pending ? t('asked') : t('ask')}</button>
      </div>
      {d.advances.map((a) => <AdvanceCard key={a.id} a={a} owner={false} onOpen={() => setOpen(a)} />)}
      {asking && <AskSheet onClose={() => setAsking(false)} onSaved={() => { setAsking(false); load(); }} />}
      {open && (
        <Sheet title={`${rupees(open.amountMinor)}${open.reason ? `: ${open.reason}` : ''}`} onClose={() => setOpen(null)} closeLabel={t('close')}>
          <p className="meta" style={{ margin: 0 }}>{open.status === 'Requested' ? t('waitingAnswer') : advancePlanIn(t.lang, open)}</p>
          {(open.status === 'Active' || open.status === 'Repaid') && <>
            <div className="row"><span className="grow">{t('paidBack')}</span><b className="num">{rupees(open.repaidMinor)}</b></div>
            <div className="row"><span className="grow">{t('leftLabel')}</span><b className="num">{rupees(open.balanceMinor)}</b></div>
          </>}
          <Schedule a={open} owner={false} />
        </Sheet>
      )}
    </section>
  );
}

function AskSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [f, setF] = useState({ amount: '', monthly: '', reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const amount = toRupees(f.amount), monthly = toRupees(f.monthly);
  const months = amount > 0 && monthly > 0 ? Math.ceil(amount / monthly) : 0;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/me/advances', { amountRupees: amount, monthlyRupees: monthly, reason: f.reason }); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={t('askAdvance')} onClose={onClose} closeLabel={t('close')}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>{t('howMuch')}</span><input id="askAmount" inputMode="numeric" value={f.amount} onChange={set('amount')} required /></label>
        <label className="field"><span>{t('payBackMonthly')}</span><input id="askMonthly" inputMode="numeric" value={f.monthly} onChange={set('monthly')} required /></label>
        <label className="field"><span>{t('whatFor')}</span><input id="askReason" value={f.reason} onChange={set('reason')} maxLength={120} required /></label>
        {months > 0 && <p className="meta" style={{ margin: 0 }}>{months === 1 ? t('paybackOne') : t('paybackMany', { n: months })}</p>}
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? t('sending') : t('sendToOwner')}</button>
      </form>
    </Sheet>
  );
}
