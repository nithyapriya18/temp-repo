// Settings → Holidays: days the whole shop is shut. Paid like the weekly off; nobody is marked absent and leave skips them.
import { useCallback, useEffect, useState } from 'react';
import { api, dayName } from '../api';

interface Holiday { id: string; date: string; name: string; locked: boolean }
interface Data { year: string; today: string; holidays: Holiday[]; nationalMissing: { date: string; name: string }[] }

export function HolidaysCard() {
  const [year, setYear] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({ date: '', name: '' });
  const load = useCallback(() => api<Data>(`/owner/holidays${year ? `?year=${year}` : ''}`).then(setData).catch((e) => setError(e.message)), [year]);
  useEffect(() => { load(); }, [load]);
  const run = async (fn: () => Promise<string>) => { setError(''); setMsg(''); try { setMsg(await fn()); load(); } catch (e) { setError((e as Error).message); } };
  if (!data) return error ? <div className="error">{error}</div> : null;
  const shown = Number(data.year);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ onLeave: number }>('/owner/holidays', { date: f.date, name: f.name });
      setF({ date: '', name: '' });
      return `${f.name} added.${r.onLeave ? ` ${r.onLeave} ${r.onLeave === 1 ? 'person has' : 'people have'} leave that day; it still counts as leave.` : ''}`;
    });
  };

  return (
    <div className="card stack">
      <div className="row">
        <h2 className="grow">Holidays</h2>
        <button className="link" aria-label="Year before" onClick={() => setYear(String(shown - 1))}>{shown - 1}</button>
        <b className="num">{shown}</b>
        <button className="link" aria-label="Next year" onClick={() => setYear(String(shown + 1))}>{shown + 1}</button>
      </div>
      <p className="meta" style={{ margin: 0 }}>Days the whole shop is shut. They’re paid like your weekly off: nobody is marked absent, and leave doesn’t count them.</p>
      {data.holidays.length === 0 && <p className="meta" style={{ margin: 0 }}>No holidays in {shown} yet.</p>}
      {data.holidays.map((h) => (
        <div key={h.id} className="row" style={{ opacity: h.date < data.today ? 0.6 : 1 }}>
          <span className="grow"><span style={{ display: 'block', fontWeight: 600 }}>{h.name}</span><span className="meta">{dayName(h.date)}</span></span>
          {h.locked
            ? <span className="meta" title="Payslips for this month are saved">Saved</span>
            : <button className="link" onClick={() => run(async () => { await api(`/owner/holidays/${h.id}`, undefined, 'DELETE'); return `${h.name} removed.`; })}>Remove</button>}
        </div>
      ))}
      {data.nationalMissing.length > 0 && (
        <button className="btn soft" onClick={() => run(async () => {
          const r = await api<{ added: number; lockedMonths: string[] }>('/owner/holidays/national', { year: data.year });
          return r.added ? `Added ${r.added} national holiday${r.added === 1 ? '' : 's'}.` : 'Those months’ payslips are already saved, so nothing was added.';
        })}>Add {data.nationalMissing.map((h) => h.name).join(', ')}</button>
      )}
      <form className="row" style={{ flexWrap: 'wrap' }} onSubmit={add}>
        <input id="holidayDate" aria-label="Holiday date" type="date" value={f.date} min={`${shown}-01-01`} max={`${shown}-12-31`} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        <input id="holidayName" aria-label="Holiday name" className="grow" placeholder="Diwali, Pongal, Eid…" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={40} />
        <button className="btn small">Add</button>
      </form>
      <p className="meta" style={{ margin: 0 }}>Festival dates change every year, so add them here. Once a month’s payslips are saved, its holidays can’t change.</p>
      {msg && <div className="okmsg">{msg}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  );
}
