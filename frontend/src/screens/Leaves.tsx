// Leaves: staff ask, the owner approves or turns down (or records leave directly); both see balances.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Sheet } from '../ui';

export interface LeaveView {
  /** `days` is what the leave uses: 0.5 for a half day. */
  id: string; userId: string; name?: string; type: string; leaveTypeId: string; paid: boolean; fromDate: string; toDate: string; days: number; halfDay?: boolean;
  reason: string | null; status: 'Requested' | 'Approved' | 'Rejected' | 'Cancelled'; requestedBy: 'Owner' | 'Staff'; decisionNote: string | null;
}
interface Balance { id: string; name: string; paid: boolean; allowance: number; used: number; pending: number; left: number }
interface LeaveType { id: string; name: string; paid: boolean; paidDaysPerYear: number; isDefault: boolean; active: boolean }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const d = (iso: string) => `${Number(iso.slice(8))} ${MON[Number(iso.slice(5, 7)) - 1]}`;
/** "4 Jan" or "4 to 6 Jan" or "30 Jan to 2 Feb" */
export const range = (l: { fromDate: string; toDate: string }) =>
  l.fromDate === l.toDate ? d(l.fromDate) : l.fromDate.slice(0, 7) === l.toDate.slice(0, 7) ? `${Number(l.fromDate.slice(8))} to ${d(l.toDate)}` : `${d(l.fromDate)} to ${d(l.toDate)}`;
const daysWord = (n: number) => (n === 0.5 ? 'half a day' : `${n} day${n === 1 ? '' : 's'}`);

/** "Full day / Half day", shown only when the leave is a single working day. */
function HalfDayChoice({ half, onChange }: { half: boolean; onChange: (half: boolean) => void }) {
  return (
    <div className="choices" role="group" aria-label="Full or half day">
      <button type="button" className="choice" aria-pressed={!half} onClick={() => onChange(false)}>Full day</button>
      <button type="button" className="choice" aria-pressed={half} onClick={() => onChange(true)}>Half day</button>
    </div>
  );
}
const STATUS: Record<LeaveView['status'], string> = { Requested: 'Waiting', Approved: 'Approved', Rejected: 'Turned down', Cancelled: 'Cancelled' };

function LeaveCard({ l, owner, onOpen }: { l: LeaveView; owner: boolean; onOpen: () => void }) {
  return (
    <button className="card row" style={{ textAlign: 'left', padding: 12, opacity: l.status === 'Rejected' || l.status === 'Cancelled' ? 0.6 : 1 }} onClick={onOpen}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{owner ? l.name : `${l.type} leave`}</div>
        <div className="meta">{owner ? `${l.type} · ` : ''}{range(l)} · {daysWord(l.days)}{l.reason ? ` · ${l.reason}` : ''}</div>
      </div>
      <span className={`pill ${l.status === 'Approved' ? 's-Leave' : l.status === 'Requested' ? 's-Late' : 's-Off'}`}>{STATUS[l.status]}</span>
    </button>
  );
}

function Balances({ list }: { list: Balance[] }) {
  return (
    <div className="counts" style={{ gridTemplateColumns: `repeat(${Math.min(list.length, 4)}, minmax(0, 1fr))` }}>
      {list.map((b) => (
        <div key={b.id} className={`count ${b.paid ? 's-Leave' : 's-Off'}`}>
          <b className="num">{b.paid ? b.left : b.used}</b>
          <span>{b.paid ? `${b.name} left of ${b.allowance}` : `${b.name} taken`}</span>
        </div>
      ))}
    </div>
  );
}

/** Tells the person how many days of what they picked will be unpaid, before they send it. */
function unpaidHint(b: Balance | undefined, days: number) {
  if (!b || days <= 0) return '';
  if (!b.paid) return `${daysWord(days)} of unpaid leave: ${days <= 1 ? 'it comes' : 'they come'} off salary.`;
  const free = Math.max(0, b.left - b.pending);
  if (days <= free) return `${daysWord(days)}, paid. ${free - days} ${b.name.toLowerCase()} left after this.`;
  return `${daysWord(days)}: ${free} paid, ${days - free} unpaid (only ${free} ${b.name.toLowerCase()} left this year).`;
}

/** Working days in a range, skipping the weekly off and the shop's holidays: the same rule the server uses. */
function countDays(from: string, to: string, weeklyOff: number, holidays: string[] = []) {
  if (!from || !to || to < from) return 0;
  let n = 0;
  for (let x = new Date(`${from}T00:00:00Z`); x.toISOString().slice(0, 10) <= to && n < 400; x.setUTCDate(x.getUTCDate() + 1))
    if (x.getUTCDay() !== weeklyOff && !holidays.includes(x.toISOString().slice(0, 10))) n++;
  return n;
}

// ---------------------------------------------------------------- Owner

interface OwnerData { today: string; holidays: string[]; requests: LeaveView[]; onLeaveToday: LeaveView[]; upcoming: LeaveView[]; past: LeaveView[] }

export function OwnerLeaves({ weeklyOff, onChanged }: { weeklyOff: number; onChanged?: () => void }) {
  const [data, setData] = useState<OwnerData | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<LeaveView | null>(null);
  const [recording, setRecording] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const load = useCallback(() => api<OwnerData>('/owner/leaves').then((x) => { setData(x); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const changed = () => { setOpen(null); setRecording(false); load(); onChanged?.(); };
  if (error) return <div className="error">{error}</div>;
  if (!data) return null;
  return (
    <section className="stack" aria-labelledby="leave-h">
      <div className="row" style={{ marginTop: 10 }}>
        <div className="grow"><h2 id="leave-h">Leave</h2>
          <div className="meta">{data.onLeaveToday.length ? `${data.onLeaveToday.map((l) => l.name?.split(' ')[0]).join(', ')} on leave today` : 'Nobody on leave today'}</div>
        </div>
        <button className="btn small" onClick={() => setRecording(true)}>Record leave</button>
      </div>
      {data.requests.length > 0 && <div className="label" style={{ color: 'var(--bad)' }}>Asked by staff · {data.requests.length}</div>}
      {data.requests.map((l) => <LeaveCard key={l.id} l={l} owner onOpen={() => setOpen(l)} />)}
      {data.upcoming.length > 0 && <div className="label">Coming up</div>}
      {data.upcoming.map((l) => <LeaveCard key={l.id} l={l} owner onOpen={() => setOpen(l)} />)}
      {data.past.length > 0 && <button className="link" onClick={() => setShowPast(!showPast)}>{showPast ? 'Hide' : 'Show'} past leave ({data.past.length})</button>}
      {showPast && data.past.map((l) => <LeaveCard key={l.id} l={l} owner onOpen={() => setOpen(l)} />)}
      {open && <OwnerLeaveSheet l={open} today={data.today} onClose={() => setOpen(null)} onSaved={changed} />}
      {recording && <RecordSheet weeklyOff={weeklyOff} holidays={data.holidays} today={data.today} onClose={() => setRecording(false)} onSaved={changed} />}
    </section>
  );
}

function OwnerLeaveSheet({ l, today, onClose, onSaved }: { l: LeaveView; today: string; onClose: () => void; onSaved: () => void }) {
  const [bal, setBal] = useState<Balance[] | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ balances: Balance[] }>(`/owner/leaves/balances/${l.userId}?date=${l.fromDate}`).then((r) => setBal(r.balances)).catch(() => setBal([])); }, [l]);
  const act = async (path: string, body: object) => {
    setError(''); setBusy(true);
    try { await api(path, body); onSaved(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const mine = bal?.find((b) => b.id === l.leaveTypeId);
  return (
    <Sheet title={`${l.name}: ${l.type} leave`} onClose={onClose}>
      <p className="meta" style={{ margin: 0 }}>{range(l)} · {daysWord(l.days)}{l.reason ? ` · “${l.reason}”` : ''}{l.status !== 'Requested' ? ` · ${STATUS[l.status]}` : ''}{l.decisionNote ? ` · your note: ${l.decisionNote}` : ''}</p>
      {bal && bal.length > 0 && <Balances list={bal} />}
      {l.status === 'Requested' && <>
        {mine && <p className="meta" style={{ margin: 0 }}>{unpaidHint({ ...mine, pending: Math.max(0, mine.pending - l.days) }, l.days)}</p>}
        <label className="field"><span>Note for {l.name?.split(' ')[0]} (optional)</span><input id="leaveNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy} onClick={() => act(`/owner/leaves/${l.id}/decide`, { approve: true, note: note || undefined })}>Approve {daysWord(l.days)}</button>
        <button className="btn soft" disabled={busy} onClick={() => act(`/owner/leaves/${l.id}/decide`, { approve: false, note: note || undefined })}>Turn down</button>
        <p className="meta" style={{ margin: 0 }}>Approving marks each day as leave on the register. Paid days beyond the balance, and all unpaid leave, come off that month’s salary.</p>
      </>}
      {l.status === 'Approved' && <>
        {error && <div className="error">{error}</div>}
        <button className="btn soft" disabled={busy} onClick={() => act(`/owner/leaves/${l.id}/cancel`, {})}>Cancel this leave</button>
        <p className="meta" style={{ margin: 0 }}>{l.toDate < today ? 'The days go back to what the punches say. ' : ''}You can’t cancel leave in a month whose payslip is saved.</p>
      </>}
    </Sheet>
  );
}

interface StaffLite { id: string; name: string; active: boolean }

function RecordSheet({ weeklyOff, holidays, today, onClose, onSaved }: { weeklyOff: number; holidays: string[]; today: string; onClose: () => void; onSaved: () => void }) {
  const [staff, setStaff] = useState<StaffLite[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [bal, setBal] = useState<Balance[]>([]);
  const [f, setF] = useState({ userId: '', leaveTypeId: '', fromDate: today, toDate: today, reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ people: StaffLite[] }>('/owner/staff').then((r) => setStaff(r.people.filter((p) => p.active))).catch((e) => setError(e.message));
    api<{ types: LeaveType[] }>('/owner/leave-types').then((r) => { const t = r.types.filter((x) => x.active); setTypes(t); setF((v) => ({ ...v, leaveTypeId: t.find((x) => x.isDefault)?.id ?? t[0]?.id ?? '' })); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { if (f.userId) api<{ balances: Balance[] }>(`/owner/leaves/balances/${f.userId}?date=${f.fromDate}`).then((r) => setBal(r.balances)).catch(() => setBal([])); }, [f.userId, f.fromDate]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, ...(k === 'fromDate' && f.toDate < e.target.value ? { toDate: e.target.value } : {}) });
  const [halfPicked, setHalf] = useState(false);
  const working = countDays(f.fromDate, f.toDate, weeklyOff, holidays);
  // A half day is only offered for one working day.
  const half = halfPicked && f.fromDate === f.toDate && working === 1;
  const days = half ? 0.5 : working;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/owner/leaves', { ...f, halfDay: half, reason: f.reason || undefined }); onSaved(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Record leave" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Who</span>
          <select id="lvUser" value={f.userId} onChange={set('userId')} required><option value="">Pick a person</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <label className="field"><span>Type</span>
          <select id="lvType" value={f.leaveTypeId} onChange={set('leaveTypeId')} required>{types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.paid ? '' : ' (unpaid)'}</option>)}</select>
        </label>
        <div className="row">
          <label className="field grow"><span>From</span><input id="lvFrom" type="date" value={f.fromDate} onChange={set('fromDate')} required /></label>
          <label className="field grow"><span>To</span><input id="lvTo" type="date" value={f.toDate} min={f.fromDate} onChange={set('toDate')} required /></label>
        </div>
        {f.fromDate === f.toDate && working === 1 && <HalfDayChoice half={half} onChange={setHalf} />}
        <label className="field"><span>Reason (optional)</span><input id="lvReason" value={f.reason} onChange={set('reason')} maxLength={120} /></label>
        {f.userId && <p className="meta" style={{ margin: 0 }}>{unpaidHint(bal.find((b) => b.id === f.leaveTypeId), days) || 'Those days are all weekly offs.'}</p>}
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save leave'}</button>
        <p className="meta" style={{ margin: 0 }}>For leave told to you by phone or on paper. It’s approved at once and marked on the register.</p>
      </form>
    </Sheet>
  );
}

/** Settings: the business's leave types and how many paid days a year each gives. */
export function LeaveTypesCard() {
  const [types, setTypes] = useState<LeaveType[] | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [adding, setAdding] = useState({ name: '', days: '', paid: true });
  const load = useCallback(() => api<{ types: LeaveType[] }>('/owner/leave-types').then((r) => setTypes(r.types)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setError(''); setMsg(''); try { await fn(); setMsg(ok); load(); } catch (e) { setError((e as Error).message); } };
  if (!types) return error ? <div className="error">{error}</div> : null;
  return (
    <div className="card stack">
      <h2>Leave types</h2>
      <p className="meta" style={{ margin: 0 }}>Paid days each person gets a year (January to December). Leave beyond that, and unpaid leave, comes off salary. Your own “Leave” marks count as {types.find((t) => t.isDefault)?.name ?? 'Casual'}.</p>
      {types.map((t) => (
        <div key={t.id} className="row" style={{ opacity: t.active ? 1 : 0.55 }}>
          <span className="grow" style={{ fontWeight: 600 }}>{t.name}{t.active ? '' : ' (off)'}</span>
          {t.paid
            ? <label className="row meta" style={{ gap: 6 }}><input aria-label={`${t.name} paid days a year`} inputMode="numeric" defaultValue={t.paidDaysPerYear} style={{ width: 56 }}
                onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n !== t.paidDaysPerYear && n >= 0) run(() => api(`/owner/leave-types/${t.id}`, { paidDaysPerYear: n }, 'PATCH'), `${t.name}: ${n} paid days a year.`); }} />days</label>
            : <span className="meta">Unpaid</span>}
          {!t.isDefault && <button className="link" onClick={() => run(() => api(`/owner/leave-types/${t.id}`, { active: !t.active }, 'PATCH'), t.active ? `${t.name} switched off.` : `${t.name} is back on.`)}>{t.active ? 'Switch off' : 'Turn on'}</button>}
        </div>
      ))}
      <form className="row" style={{ flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); run(() => api('/owner/leave-types', { name: adding.name, paid: adding.paid, paidDaysPerYear: adding.paid ? Math.round(Number(adding.days) || 0) : 0 }), `${adding.name} added.`).then(() => setAdding({ name: '', days: '', paid: true })); }}>
        <input id="ltName" aria-label="New leave type" placeholder="New type, e.g. Festival" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} className="grow" required minLength={2} maxLength={30} />
        {adding.paid && <input id="ltDays" aria-label="Paid days a year" placeholder="Days" inputMode="numeric" value={adding.days} onChange={(e) => setAdding({ ...adding, days: e.target.value })} style={{ width: 64 }} />}
        <label className="row meta" style={{ gap: 4 }}><input type="checkbox" checked={!adding.paid} onChange={(e) => setAdding({ ...adding, paid: !e.target.checked })} />Unpaid</label>
        <button className="btn small">Add</button>
      </form>
      {msg && <div className="okmsg">{msg}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Staff

interface MineData { today: string; year: string; weeklyOff: number; holidays: string[]; balances: Balance[]; types: { id: string; name: string; paid: boolean }[]; leaves: LeaveView[] }

export function StaffLeaves() {
  const [data, setData] = useState<MineData | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<LeaveView | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState('');
  const load = useCallback(() => api<MineData>('/me/leaves').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="error">{error}</div>;
  if (!data) return null;
  const canCancel = (l: LeaveView) => l.status === 'Requested' || (l.status === 'Approved' && l.fromDate > data.today);
  const cancel = async (l: LeaveView) => {
    setBusy(true); setSheetError('');
    try { await api(`/me/leaves/${l.id}/cancel`, {}); setOpen(null); load(); } catch (e) { setSheetError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="stack" aria-labelledby="my-leave-h">
      <div className="row">
        <div className="grow"><h2 id="my-leave-h">Leave</h2><div className="meta">{data.year}: what you have left</div></div>
        <button className="btn small" onClick={() => setAsking(true)}>Ask for leave</button>
      </div>
      <Balances list={data.balances} />
      {data.leaves.slice(0, 8).map((l) => <LeaveCard key={l.id} l={l} owner={false} onOpen={() => { setSheetError(''); setOpen(l); }} />)}
      {asking && <AskLeaveSheet data={data} onClose={() => setAsking(false)} onSaved={() => { setAsking(false); load(); }} />}
      {open && (
        <Sheet title={`${open.type} leave · ${range(open)}`} onClose={() => setOpen(null)}>
          <p className="meta" style={{ margin: 0 }}>{daysWord(open.days)} · {STATUS[open.status]}{open.requestedBy === 'Owner' ? ' · recorded by the owner' : ''}{open.reason ? ` · “${open.reason}”` : ''}</p>
          {open.decisionNote && <p style={{ margin: 0 }}>Owner’s note: {open.decisionNote}</p>}
          {sheetError && <div className="error">{sheetError}</div>}
          {canCancel(open) && <button className="btn soft" disabled={busy} onClick={() => cancel(open)}>{open.status === 'Requested' ? 'Take back my request' : 'Cancel this leave'}</button>}
        </Sheet>
      )}
    </section>
  );
}

function AskLeaveSheet({ data, onClose, onSaved }: { data: MineData; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ leaveTypeId: data.types[0]?.id ?? '', fromDate: data.today, toDate: data.today, reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, ...(k === 'fromDate' && f.toDate < e.target.value ? { toDate: e.target.value } : {}) });
  const [halfPicked, setHalf] = useState(false);
  const working = countDays(f.fromDate, f.toDate, data.weeklyOff, data.holidays);
  // A half day is only offered for one working day.
  const half = halfPicked && f.fromDate === f.toDate && working === 1;
  const days = half ? 0.5 : working;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/me/leaves', { ...f, halfDay: half }); onSaved(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Ask for leave" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="choices" role="group" aria-label="Leave type">
          {data.types.map((t) => <button type="button" key={t.id} className="choice" aria-pressed={f.leaveTypeId === t.id} onClick={() => setF({ ...f, leaveTypeId: t.id })}>{t.name}</button>)}
        </div>
        <div className="row">
          <label className="field grow"><span>From</span><input id="askFrom" type="date" value={f.fromDate} onChange={set('fromDate')} required /></label>
          <label className="field grow"><span>To</span><input id="askTo" type="date" value={f.toDate} min={f.fromDate} onChange={set('toDate')} required /></label>
        </div>
        {f.fromDate === f.toDate && working === 1 && <HalfDayChoice half={half} onChange={setHalf} />}
        <label className="field"><span>Why?</span><input id="askLeaveReason" value={f.reason} onChange={set('reason')} maxLength={120} required minLength={3} placeholder="Fever, family function, travel…" /></label>
        <p className="meta" style={{ margin: 0 }}>{unpaidHint(data.balances.find((b) => b.id === f.leaveTypeId), days) || 'Those days are all your weekly off.'}</p>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy || days === 0}>{busy ? 'Sending…' : 'Send to owner'}</button>
      </form>
    </Sheet>
  );
}
