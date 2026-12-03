// Expense claims: staff send a bill (photo, amount, what for); the owner pays it back with salary, marks it paid in
// cash, or turns it down. Nothing is paid from Roll Call itself.
import { useCallback, useEffect, useState } from 'react';
import { api, rupees } from '../api';
import { categoryIn, claimStatusIn, shortDateIn } from '../i18n';
import { Sheet, useT } from '../ui';

export interface ClaimView {
  id: string; userId: string; name?: string; spentOn: string; category: string; amountMinor: number; note: string | null; hasPhoto: boolean;
  status: 'Requested' | 'Approved' | 'Rejected' | 'Paid'; payMonth: string | null; paidInCash: boolean; decisionNote: string | null;
}

// Owner screens stay English; the staff side follows the language picked on My pay (see i18n.ts).
const shortDate = (iso: string) => shortDateIn('en', iso);
const statusLine = (c: ClaimView) => claimStatusIn('en', c);

function ClaimCard({ c, owner, onOpen }: { c: ClaimView; owner: boolean; onOpen: () => void }) {
  const t = useT(owner);
  return (
    <button className="card row" style={{ textAlign: 'left', padding: 12, opacity: c.status === 'Rejected' ? 0.6 : 1 }} onClick={onOpen}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{owner ? c.name : c.note}</div>
        <div className="meta">{categoryIn(t.lang, c.category)} · {shortDateIn(t.lang, c.spentOn)}{owner && c.note ? ` · ${c.note}` : ''}{c.hasPhoto ? '' : ` · ${t('noPhotoShort')}`}</div>
        <div className="meta" style={{ fontSize: 13 }}>{claimStatusIn(t.lang, c)}</div>
      </div>
      <div className="num" style={{ fontWeight: 700 }}>{rupees(c.amountMinor)}</div>
    </button>
  );
}

function BillPhoto({ c, owner }: { c: ClaimView; owner: boolean }) {
  const t = useT(owner);
  if (!c.hasPhoto) return <p className="meta" style={{ margin: 0 }}>{t('noPhotoSent')}</p>;
  const src = `/api/${owner ? 'owner' : 'me'}/claims/${c.id}/photo`;
  const what = owner ? c.category.toLowerCase() : categoryIn(t.lang, c.category);
  return (
    <a href={src} target="_blank" rel="noreferrer" aria-label={t('openPhoto')}>
      <img src={src} alt={t('billAlt', { what, amount: rupees(c.amountMinor) })} style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12, background: 'var(--chip)' }} />
    </a>
  );
}

// ---------------------------------------------------------------- Owner

interface OwnerData { requests: ClaimView[]; approved: ClaimView[]; done: ClaimView[]; toPayMinor: number; waitingMinor: number }

export function OwnerClaims({ onChanged, manager = false }: { onChanged?: () => void; manager?: boolean }) {
  const [d, setD] = useState<OwnerData | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<ClaimView | null>(null);
  const [showDone, setShowDone] = useState(false);
  const load = useCallback(() => api<OwnerData>('/owner/claims').then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="error">{error}</div>;
  if (!d) return null;
  const summary = [d.requests.length ? `${d.requests.length} waiting (${rupees(d.waitingMinor)})` : '', d.approved.length ? `${rupees(d.toPayMinor)} to pay back with salary` : ''].filter(Boolean).join(' · ');
  return (
    <section className="stack" aria-labelledby="claims-h">
      <div style={{ marginTop: 10 }}>
        <h2 id="claims-h">Expense claims</h2>
        <div className="meta">{summary || 'No bills waiting'}</div>
      </div>
      {d.requests.length > 0 && <div className="label" style={{ color: 'var(--bad)' }}>Sent by staff · {d.requests.length}</div>}
      {d.requests.map((c) => <ClaimCard key={c.id} c={c} owner onOpen={() => setOpen(c)} />)}
      {d.approved.length > 0 && <div className="label">Going with salary</div>}
      {d.approved.map((c) => <ClaimCard key={c.id} c={c} owner onOpen={() => setOpen(c)} />)}
      {d.done.length > 0 && <button className="link" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} paid and turned down ({d.done.length})</button>}
      {showDone && d.done.map((c) => <ClaimCard key={c.id} c={c} owner onOpen={() => setOpen(c)} />)}
      <p className="meta" style={{ margin: 0 }}>{manager
        ? 'A bill you approve is added to the next salary the owner hasn’t saved yet, on top of take-home. Your own bills go to the owner.'
        : 'An approved bill is added to the next salary you haven’t saved yet, on top of take-home, and is fixed when you save that payslip.'}</p>
      {open && <DecideSheet c={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); onChanged?.(); }} />}
    </section>
  );
}

function DecideSheet({ c, onClose, onSaved }: { c: ClaimView; onClose: () => void; onSaved: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const first = c.name?.split(' ')[0] ?? 'them';
  const decide = async (body: { approve: boolean; paidInCash?: boolean }) => {
    setError(''); setBusy(true);
    try { await api(`/owner/claims/${c.id}/decide`, { ...body, note: note || undefined }); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`${c.name}: ${rupees(c.amountMinor)}`} onClose={onClose}>
      <p className="meta" style={{ margin: 0 }}>{c.category} on {shortDate(c.spentOn)}{c.note ? ` · “${c.note}”` : ''}</p>
      <BillPhoto c={c} owner />
      <p className="meta" style={{ margin: 0 }}>{statusLine(c)}</p>
      {(c.status === 'Requested' || c.status === 'Approved') && <>
        {c.status === 'Requested' && <label className="field"><span>Note for {first} (optional)</span><input id="claimNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></label>}
        {error && <div className="error">{error}</div>}
        {c.status === 'Requested' && <button className="btn" disabled={busy} onClick={() => decide({ approve: true })}>Pay back with salary</button>}
        <button className="btn soft" disabled={busy} onClick={() => decide({ approve: true, paidInCash: true })}>I paid it in cash</button>
        {c.status === 'Requested' && <button className="btn soft" disabled={busy} onClick={() => decide({ approve: false })}>Turn down</button>}
      </>}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Staff

interface MineData { today: string; categories: string[]; maxAgeDays: number; claims: ClaimView[]; waitingMinor: number; comingMinor: number }

export function StaffClaims() {
  const t = useT();
  const [d, setD] = useState<MineData | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<ClaimView | null>(null);
  const load = useCallback(() => api<MineData>('/me/claims').then(setD).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="error">{error}</div>;
  if (!d) return null;
  const summary = [d.comingMinor ? t('billsComing', { amount: rupees(d.comingMinor) }) : '', d.waitingMinor ? t('billsWaiting', { amount: rupees(d.waitingMinor) }) : ''].filter(Boolean).join(' · ');
  return (
    <section className="stack" aria-labelledby="my-claims-h">
      <div className="row">
        <div className="grow"><h2 id="my-claims-h">{t('billsH')}</h2><div className="meta">{summary || t('billsEmpty')}</div></div>
        <button className="btn small" onClick={() => setAdding(true)}>{t('addBill')}</button>
      </div>
      {d.claims.slice(0, 8).map((c) => <ClaimCard key={c.id} c={c} owner={false} onOpen={() => setOpen(c)} />)}
      {adding && <AddSheet d={d} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {open && <MineSheet c={open} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); load(); }} />}
    </section>
  );
}

function MineSheet({ c, onClose, onChanged }: { c: ClaimView; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const [error, setError] = useState('');
  const withdraw = async () => {
    try { await api(`/me/claims/${c.id}/withdraw`, {}); onChanged(); } catch (err) { setError((err as Error).message); }
  };
  return (
    <Sheet title={`${categoryIn(t.lang, c.category)}: ${rupees(c.amountMinor)}`} onClose={onClose} closeLabel={t('close')}>
      <p className="meta" style={{ margin: 0 }}>{shortDateIn(t.lang, c.spentOn)}{c.note ? ` · ${c.note}` : ''}</p>
      <BillPhoto c={c} owner={false} />
      <p style={{ margin: 0 }}>{claimStatusIn(t.lang, c)}</p>
      {error && <div className="error">{error}</div>}
      {c.status === 'Requested' && <button className="btn soft" onClick={withdraw}>{t('takeItBack')}</button>}
    </Sheet>
  );
}

/** Shrink a phone photo to at most 1400 px on its long side, as JPEG, so it uploads fast on a weak connection. */
export async function shrink(file: File, notAPhoto: string): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(notAPhoto)); i.src = url; });
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally { URL.revokeObjectURL(url); }
}

function AddSheet({ d, onClose, onSaved }: { d: MineData; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [f, setF] = useState({ category: d.categories[0] ?? 'Travel', amount: '', spentOn: d.today, note: '' });
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try { setPhoto(await shrink(file, t('notAPhoto'))); } catch (err) { setError((err as Error).message); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/me/claims', { category: f.category, amountRupees: Math.round(Number(f.amount.replace(/[^\d.]/g, ''))), spentOn: f.spentOn, note: f.note, photo: photo ?? undefined }); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={t('addABill')} onClose={onClose} closeLabel={t('close')}>
      <form className="stack" onSubmit={save}>
        <div className="choices" role="group" aria-label={t('whatFor')}>
          {d.categories.map((c) => <button type="button" key={c} className="choice" aria-pressed={f.category === c} onClick={() => setF({ ...f, category: c })}>{categoryIn(t.lang, c)}</button>)}
        </div>
        <div className="row">
          <label className="field grow"><span>{t('amountRs')}</span><input id="claimAmount" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="450" required /></label>
          <label className="field grow"><span>{t('billDate')}</span><input id="claimDate" type="date" value={f.spentOn} max={d.today} onChange={(e) => setF({ ...f, spentOn: e.target.value })} required /></label>
        </div>
        <label className="field"><span>{t('whatFor')}</span><input id="claimNote" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={120} placeholder={t('billNotePh')} required /></label>
        <label className="btn soft" style={{ display: 'grid', placeItems: 'center', cursor: 'pointer', position: 'relative' }}>
          {photo ? t('retakePhoto') : t('takePhoto')}
          <input type="file" accept="image/*" capture="environment" onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
        </label>
        {photo && <img src={photo} alt={t('yourPhoto')} style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 12, background: 'var(--chip)' }} />}
        {!photo && <p className="meta" style={{ margin: 0 }}>{t('noBillOk')}</p>}
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? t('sending') : t('sendToOwner')}</button>
        <p className="meta" style={{ margin: 0 }}>{t('billsRule', { n: d.maxAgeDays })}</p>
      </form>
    </Sheet>
  );
}
