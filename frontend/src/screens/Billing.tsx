// Roll Call's own bill to the owner: the plan, this month so far, invoices as PDF, and "I've paid this".
// No money moves in the app: the owner records a payment made by UPI, bank transfer, cash or cheque.
import { useCallback, useEffect, useState } from 'react';
import { api, monthName, rupees } from '../api';
import { Sheet } from '../ui';

interface Invoice {
  id: string; number: string; month: string; staffCount: number; ratePerStaffMinor: number; minimumMinor: number; minimumApplied: boolean; totalMinor: number;
  gstMinor: number; issuedOn: string; dueOn: string; status: 'Due' | 'Overdue' | 'Paid'; paidOn: string | null; paidMethod: string | null; paidReference: string | null; placeholderPrice: boolean;
}
interface BillingData {
  plan: { name: string; perStaffMinor: number; minimumMinor: number; placeholderPrice: boolean; dueDays: number; gst: boolean };
  details: { name: string; gstin: string | null; address: string | null };
  thisMonth: { month: string; free: boolean; staffSoFar: number; estimateMinor: number; billOn: string };
  freeUntil: string; invoices: Invoice[]; dueMinor: number; payMethods: string[];
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const PILL = { Paid: 's-Present', Due: 's-Late', Overdue: 's-Absent' } as const;
const LABEL = { Paid: 'Paid', Due: 'Due', Overdue: 'Overdue' } as const;
const pdf = (i: Invoice) => `/api/owner/billing/invoices/${i.id}.pdf`;
const todayLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

export function OwnerBilling() {
  const [d, setD] = useState<BillingData | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Invoice | null>(null);
  const [editing, setEditing] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const load = useCallback(() => api<BillingData>('/owner/billing').then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="error">{error}</div>;
  if (!d) return null;
  const unpaid = d.invoices.filter((i) => i.status !== 'Paid');
  const paid = d.invoices.filter((i) => i.status === 'Paid');
  const p = d.plan;

  return (
    <section className="card stack" aria-labelledby="billing-h">
      <div className="row">
        <div className="grow"><h2 id="billing-h">Your Roll Call plan</h2><div className="meta">{p.name}</div></div>
        {d.dueMinor > 0 && <div style={{ textAlign: 'right' }}><div className="num" style={{ fontWeight: 700 }}>{rupees(d.dueMinor)}</div><div className="meta">to pay</div></div>}
      </div>
      <p style={{ margin: 0 }}>{rupees(p.perStaffMinor)} a month for each staff member you track, at least {rupees(p.minimumMinor)} a month. Your first month is free.</p>
      {p.placeholderPrice && <p className="meta" style={{ margin: 0 }}>Trial price: Studio NPV hasn’t set the final price yet. {p.gst ? '' : 'No GST is charged for now.'}</p>}

      <div className="card stack" style={{ background: 'var(--chip)', borderColor: 'transparent', gap: 4 }}>
        <div className="meta">{monthName(d.thisMonth.month)} so far</div>
        {d.thisMonth.free
          ? <div style={{ fontWeight: 600 }}>Free month · {d.thisMonth.staffSoFar} staff tracked</div>
          : <div className="row"><span className="grow" style={{ fontWeight: 600 }}>{d.thisMonth.staffSoFar} staff tracked</span><span className="num" style={{ fontWeight: 700 }}>about {rupees(d.thisMonth.estimateMinor)}</span></div>}
        <div className="meta" style={{ fontSize: 13 }}>{d.thisMonth.free ? `Billing starts with ${monthName(nextMonth(d.freeUntil))}, invoiced at the start of the month after.` :`Billed on ${shortDate(d.thisMonth.billOn)}. Staff tracked = anyone with a punch or a mark that month.`}</div>
      </div>

      {unpaid.map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setOpen(i)} />)}
      {paid.length > 0 && (showPaid
        ? paid.map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setOpen(i)} />)
        : <button className="link" onClick={() => setShowPaid(true)}>Show {paid.length} paid invoice{paid.length === 1 ? '' : 's'}</button>)}
      {d.invoices.length === 0 && <p className="meta" style={{ margin: 0 }}>No invoices yet.</p>}

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow meta" style={{ fontSize: 13 }}>Invoices go to <b style={{ color: 'var(--ink)' }}>{d.details.name}</b>{d.details.gstin ? ` · GSTIN ${d.details.gstin}` : ''}{d.details.address ? ` · ${d.details.address}` : ''}</div>
        <button className="link" onClick={() => setEditing(true)}>Change</button>
      </div>

      {open && <InvoiceSheet i={open} methods={d.payMethods} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); load(); }} />}
      {editing && <DetailsSheet d={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </section>
  );
}

function nextMonth(m: string) { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); }

function InvoiceRow({ i, onOpen }: { i: Invoice; onOpen: () => void }) {
  return (
    <button className="row" onClick={onOpen} style={{ textAlign: 'left', background: 'transparent', border: 0, borderTop: '1px solid var(--line)', padding: '12px 0 2px', color: 'inherit', font: 'inherit', cursor: 'pointer' }}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{monthName(i.month)}</div>
        <div className="meta" style={{ fontSize: 13 }}>{i.number} · {i.status === 'Paid' ? `paid ${shortDate(i.paidOn!)}` : `due ${shortDate(i.dueOn)}`}</div>
      </div>
      <span className="num" style={{ fontWeight: 700 }}>{rupees(i.totalMinor)}</span>
      <span className={`pill ${PILL[i.status]}`}>{LABEL[i.status]}</span>
    </button>
  );
}

function InvoiceSheet({ i, methods, onClose, onChanged }: { i: Invoice; methods: string[]; onClose: () => void; onChanged: () => void }) {
  const [f, setF] = useState({ paidOn: todayLocal(), method: methods[0] ?? 'UPI', reference: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body: unknown) => {
    setError(''); setBusy(true);
    try { await api(`/owner/billing/invoices/${i.id}/${path}`, body); onChanged(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const usage = i.staffCount * i.ratePerStaffMinor;
  return (
    <Sheet title={`${monthName(i.month)}: ${rupees(i.totalMinor)}`} onClose={onClose}>
      <div className="stack" style={{ gap: 4 }}>
        <div className="row meta"><span className="grow">{i.staffCount} staff × {rupees(i.ratePerStaffMinor)}</span><span className="num">{rupees(usage)}</span></div>
        {i.minimumApplied && <div className="row meta"><span className="grow">Up to the {rupees(i.minimumMinor)} monthly minimum</span><span className="num">+{rupees(i.minimumMinor - usage)}</span></div>}
        {i.gstMinor > 0 && <div className="row meta"><span className="grow">GST</span><span className="num">{rupees(i.gstMinor)}</span></div>}
        <div className="row" style={{ fontWeight: 700 }}><span className="grow">Total</span><span className="num">{rupees(i.totalMinor)}</span></div>
        <div className="meta" style={{ fontSize: 13 }}>{i.number} · dated {shortDate(i.issuedOn)} · due {shortDate(i.dueOn)}</div>
      </div>
      <a className="btn soft" href={pdf(i)} target="_blank" rel="noreferrer" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>{i.status === 'Paid' ? 'Open receipt (PDF)' : 'Open invoice (PDF)'}</a>
      {i.status === 'Paid' ? <>
        <div className="okmsg">Paid on {shortDate(i.paidOn!)} by {i.paidMethod}{i.paidReference ? ` · ${i.paidReference}` : ''}</div>
        <button className="link" disabled={busy} onClick={() => act('unpaid', {})}>Not paid yet? Undo</button>
      </> : <form className="stack" onSubmit={(e) => { e.preventDefault(); act('paid', { paidOn: f.paidOn, method: f.method, reference: f.reference || undefined }); }}>
        <h2 style={{ fontSize: 17 }}>Paid it already?</h2>
        <div className="choices" role="group" aria-label="How you paid">
          {methods.map((m) => <button type="button" key={m} className="choice" aria-pressed={f.method === m} onClick={() => setF({ ...f, method: m })}>{m}</button>)}
        </div>
        <div className="row">
          <label className="field grow"><span>Paid on</span><input id="paidOn" type="date" value={f.paidOn} max={todayLocal()} onChange={(e) => setF({ ...f, paidOn: e.target.value })} required /></label>
          <label className="field grow"><span>Reference (optional)</span><input id="paidRef" value={f.reference} maxLength={60} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="UPI ref no." /></label>
        </div>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Mark as paid'}</button>
        <p className="meta" style={{ margin: 0 }}>Roll Call doesn’t take payments. This records what you paid, and the PDF becomes your receipt.</p>
      </form>}
      {error && <div className="error">{error}</div>}
    </Sheet>
  );
}

function DetailsSheet({ d, onClose, onSaved }: { d: BillingData; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: d.details.name, gstin: d.details.gstin ?? '', address: d.details.address ?? '' });
  const [error, setError] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    try { await api('/owner/billing/details', { name: f.name, gstin: f.gstin || undefined, address: f.address || undefined }, 'PATCH'); onSaved(); } catch (err) { setError((err as Error).message); }
  };
  return (
    <Sheet title="Name on your invoices" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Business name</span><input id="billName" value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
        <label className="field"><span>GSTIN (optional)</span><input id="billGstin" value={f.gstin} maxLength={20} autoCapitalize="characters" onChange={(e) => setF({ ...f, gstin: e.target.value })} placeholder="29ABCDE1234F1ZW" /></label>
        <label className="field"><span>Address (optional)</span><input id="billAddress" value={f.address} maxLength={200} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn">Save</button>
        <p className="meta" style={{ margin: 0 }}>Changes go on invoices you haven’t paid yet. Paid ones stay as they were.</p>
      </form>
    </Sheet>
  );
}
