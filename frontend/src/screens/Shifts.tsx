// Settings → Shifts: named shifts besides the main one (say Morning 07:00 and Evening 14:00). Each person is put on one
// under Staff; their late cut-off and overtime follow that shift. A shift may run past midnight (a night shift).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface Shift { id: string | null; name: string; start: string; minutes: number; hours: string; people: number }
interface Data { main: Shift; shifts: Shift[] }

const EMPTY = { id: '', name: '', start: '', hours: '' };
const hoursOf = (m: number) => String(m / 60);
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

export function ShiftsCard({ graceMinutes }: { graceMinutes: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [f, setF] = useState(EMPTY);
  const load = useCallback(() => api<Data>('/owner/shifts').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (fn: () => Promise<string>) => { setError(''); setMsg(''); try { setMsg(await fn()); load(); } catch (e) { setError((e as Error).message); } };
  if (!data) return error ? <div className="error">{error}</div> : null;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name: f.name, start: f.start, minutes: Math.round(Number(f.hours) * 4) * 15 };
    run(async () => {
      if (f.id) await api(`/owner/shifts/${f.id}`, body, 'PATCH'); else await api('/owner/shifts', body);
      setF(EMPTY);
      return f.id ? `${f.name} saved.` : `${f.name} added. Put people on it under Staff.`;
    });
  };
  const remove = (s: Shift) => run(async () => {
    const r = await api<{ moved: number }>(`/owner/shifts/${s.id}`, undefined, 'DELETE');
    if (f.id === s.id) setF(EMPTY);
    return `${s.name} removed.${r.moved ? ` ${people(r.moved)} moved to the main shift.` : ''}`;
  });

  return (
    <div className="card stack">
      <h2>Shifts</h2>
      <p className="meta" style={{ margin: 0 }}>For staff who don’t all start at the same time, like a Morning and an Evening shift. Each person is late {graceMinutes} minutes after their own shift starts, and overtime counts past their own shift length.</p>
      <div className="row">
        <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>Main shift</span><span className="meta">{data.main.hours} · {people(data.main.people)}</span></span>
        <span className="meta">Set above</span>
      </div>
      {data.shifts.map((s) => (
        <div key={s.id} className="row">
          <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>{s.name}</span><span className="meta">{s.hours} · {people(s.people)}</span></span>
          <button className="link" onClick={() => setF({ id: s.id!, name: s.name, start: s.start, hours: hoursOf(s.minutes) })}>Change</button>
          <button className="link" onClick={() => remove(s)}>Remove</button>
        </div>
      ))}
      <form className="stack" onSubmit={save}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="field grow"><span>{f.id ? 'Shift name' : 'New shift'}</span><input id="shiftName" placeholder="Evening" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={30} /></label>
          <label className="field grow"><span>Starts</span><input id="shiftNewStart" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} required /></label>
          <label className="field grow"><span>Hours</span><input id="shiftNewHours" inputMode="decimal" placeholder="8" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} required /></label>
        </div>
        <div className="row">
          <button className="btn small grow">{f.id ? 'Save shift' : 'Add shift'}</button>
          {f.id && <button type="button" className="link" onClick={() => setF(EMPTY)}>Cancel</button>}
        </div>
      </form>
      <p className="meta" style={{ margin: 0 }}>A shift can run past midnight, like a Night shift from 22:00 for 8 hours. Its punches all go on the day it started, so Out at 06:00 closes the night that began the evening before. Changing a shift changes late and overtime for days not yet on a saved payslip; saved payslips don’t change.</p>
      {msg && <div className="okmsg">{msg}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  );
}
