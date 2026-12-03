// Staff papers (ID proof, PAN, bank passbook, offer letter) and the details on file. The owner keeps them for each
// person under Staff; the person sees their own on My pay and can add a missing one. A manager never sees them.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { shortDateIn, type Key } from '../i18n';
import { Sheet, useT } from '../ui';
import { shrink } from './Claims';

export interface DocView { id: string; kind: string; label: string | null; pdf: boolean; sizeKb: number; addedBy: 'Owner' | 'Staff'; mine: boolean; createdAt: string }
interface Details { emergencyName: string | null; emergencyMobile: string | null; address: string | null; bankAccount: string | null; bankIfsc: string | null }

/** Largest PDF sent (photos are shrunk on the phone first, so they always fit). Matches MAX_DOC_BYTES on the server. */
const MAX_PDF_BYTES = 1_500_000;
const KIND_KEY: Record<string, Key> = { Aadhaar: 'doc_Aadhaar', PAN: 'doc_PAN', Bank: 'doc_Bank', Photo: 'doc_Photo', Letter: 'doc_Letter', Other: 'doc_Other' };

/** A picked file as a data URL: a photo shrunk like a bill photo, a PDF as it is (if small enough). */
async function readPaper(file: File, t: ReturnType<typeof useT>): Promise<{ dataUrl: string; pdf: boolean }> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF_BYTES) throw new Error(t('err_docTooLarge'));
    const dataUrl = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error(t('err_docBroken'))); r.readAsDataURL(file); });
    // Some phones label a PDF as octet-stream; the server checks the first bytes either way.
    return { dataUrl: dataUrl.replace(/^data:[^;]*;/, 'data:application/pdf;'), pdf: true };
  }
  return { dataUrl: await shrink(file, t('err_docType')), pdf: false };
}

const masked = (a: string) => (a.length <= 4 ? a : `••••${a.slice(-4)}`);

/** The list of papers and the add form. New papers go to `addPath`; files open and are removed under `fileBase` ('/owner' or '/me'). */
function Papers({ owner, addPath, fileBase, kinds, docs, max, onChanged }: {
  owner: boolean; addPath: string; fileBase: string; kinds: { id: string; name: string }[]; docs: DocView[]; max: number; onChanged: () => void;
}) {
  const t = useT(owner);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState(kinds[0]?.id ?? 'Other');
  const [label, setLabel] = useState('');
  const [picked, setPicked] = useState<{ dataUrl: string; pdf: boolean; name: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    try { setPicked({ ...(await readPaper(f, t)), name: f.name }); } catch (err) { setError((err as Error).message); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picked) { setError(t('err_docForm')); return; }
    setError(''); setBusy(true);
    try { await api(addPath, { kind, label: label.trim() || undefined, file: picked.dataUrl }); setAdding(false); setPicked(null); setLabel(''); onChanged(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const remove = async (d: DocView) => {
    if (confirm !== d.id) { setConfirm(d.id); return; }
    setError('');
    try { await api(`${fileBase}/documents/${d.id}`, undefined, 'DELETE'); setConfirm(null); onChanged(); } catch (err) { setError((err as Error).message); }
  };
  const kindName = (k: string) => (owner ? kinds.find((x) => x.id === k)?.name ?? k : KIND_KEY[k] ? t(KIND_KEY[k]) : k);
  return (
    <div className="stack" style={{ gap: 8 }}>
      {docs.map((d) => {
        const href = `/api${fileBase}/documents/${d.id}/file`;
        const canRemove = owner || d.mine;
        return (
          <div key={d.id} className="card row" style={{ padding: 12 }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{kindName(d.kind)}{d.label ? <span className="meta" style={{ fontWeight: 400 }}> · {d.label}</span> : null}</div>
              <div className="meta">{d.pdf ? 'PDF' : t('photoWord')} · {d.sizeKb} KB · {shortDateIn(t.lang, d.createdAt)} · {owner ? (d.addedBy === 'Owner' ? 'added by you' : 'added by them') : d.addedBy === 'Owner' ? t('addedByOwner') : t('addedByYou')}</div>
              {confirm === d.id && <div className="meta" style={{ color: 'var(--bad)' }}>{owner ? 'Remove this paper? Tap Remove again.' : t('removeSure')}</div>}
            </div>
            <a className="btn small soft" href={href} target={d.pdf ? undefined : '_blank'} rel="noreferrer" download={d.pdf ? `${d.kind.toLowerCase()}.pdf` : undefined}>{owner ? 'Open' : t('openPaper')}</a>
            {canRemove && <button type="button" className="link" onClick={() => remove(d)}>{owner ? 'Remove' : t('removePaper')}</button>}
          </div>
        );
      })}
      {!adding && docs.length < max && <button type="button" className="btn soft" onClick={() => { setAdding(true); setError(''); }}>{owner ? 'Add a paper' : t('addAPaper')}</button>}
      {adding && (
        <form className="card stack" onSubmit={save}>
          <div className="choices" role="group" aria-label={owner ? 'What is it?' : t('whatPaper')}>
            {kinds.map((k) => <button type="button" key={k.id} className="choice" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{kindName(k.id)}</button>)}
          </div>
          <label className="field"><span>{owner ? 'Note (optional)' : t('paperNote')}</span><input id="paperLabel" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder={owner ? 'Front side' : t('paperNotePh')} /></label>
          <label className="btn soft" style={{ display: 'grid', placeItems: 'center', cursor: 'pointer', position: 'relative' }}>
            {picked ? (owner ? 'Pick another' : t('pickAgain')) : (owner ? 'Take a photo or pick a PDF' : t('pickPaper'))}
            <input type="file" accept="image/*,application/pdf" onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
          </label>
          {picked && !picked.pdf && <img src={picked.dataUrl} alt="" style={{ width: '100%', maxHeight: 200, objectFit: 'contain', borderRadius: 12, background: 'var(--chip)' }} />}
          {picked?.pdf && <p className="meta" style={{ margin: 0 }}>{owner ? `PDF chosen: ${picked.name}` : t('pdfChosen', { name: picked.name })}</p>}
          {error && <div className="error">{error}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn grow" disabled={busy || !picked}>{busy ? (owner ? 'Saving…' : t('sending')) : owner ? 'Save paper' : t('savePaper')}</button>
            <button type="button" className="link" onClick={() => { setAdding(false); setPicked(null); setError(''); }}>{owner ? 'Cancel' : t('close')}</button>
          </div>
        </form>
      )}
      {!adding && error && <div className="error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Owner (inside the person's Staff sheet)

export function OwnerPapers({ personId, first }: { personId: string; first: string }) {
  const [d, setD] = useState<{ kinds: { id: string; name: string }[]; max: number; documents: DocView[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<typeof d & object>(`/owner/staff/${personId}/documents`).then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message)), [personId]);
  useEffect(() => { load(); }, [load]);
  return (
    <section className="stack" aria-labelledby="papers-h" style={{ gap: 8 }}>
      <div><h2 id="papers-h">Papers</h2><div className="meta">{d ? (d.documents.length ? `${d.documents.length} on file · ${first} sees these too, a manager never does` : `Nothing on file. Add a photo of ${first}’s ID, PAN or bank passbook, or a PDF.`) : 'Loading…'}</div></div>
      {error && <div className="error">{error}</div>}
      {d && <Papers owner addPath={`/owner/staff/${personId}/documents`} fileBase="/owner" kinds={d.kinds} docs={d.documents} max={d.max} onChanged={load} />}
    </section>
  );
}

// ---------------------------------------------------------------- Staff (My pay)

export function StaffPapers() {
  const t = useT();
  const [d, setD] = useState<{ kinds: string[]; max: number; details: Details; documents: DocView[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<typeof d & object>('/me/documents').then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error && !d) return <div className="error">{error}</div>;
  if (!d) return null;
  const v = d.details;
  const line = (label: string, value: string | null) => <div className="row" style={{ alignItems: 'flex-start' }}><span className="meta grow">{label}</span><span style={{ textAlign: 'right', maxWidth: '62%' }}>{value || <span className="meta">{t('notGiven')}</span>}</span></div>;
  return <>
    <section className="stack" aria-labelledby="my-papers-h">
      <div><h2 id="my-papers-h">{t('papersH')}</h2><div className="meta">{d.documents.length ? `${t('papersCount', { n: d.documents.length })} · ${t('paperOnlyOwner')}` : t('papersEmpty')}</div></div>
      <Papers owner={false} addPath="/me/documents" fileBase="/me" kinds={d.kinds.map((k) => ({ id: k, name: k }))} docs={d.documents} max={d.max} onChanged={load} />
    </section>
    <section className="card stack" aria-labelledby="my-details-h">
      <h2 id="my-details-h">{t('myDetailsH')}</h2>
      {line(t('bankAccount'), v.bankAccount ? `${masked(v.bankAccount)}${v.bankIfsc ? ` · ${v.bankIfsc}` : ''}` : null)}
      {line(t('emergencyContact'), v.emergencyName || v.emergencyMobile ? [v.emergencyName, v.emergencyMobile].filter(Boolean).join(' · ') : null)}
      {line(t('homeAddress'), v.address)}
      <p className="meta" style={{ margin: 0 }}>{t('detailsWrong')}</p>
    </section>
  </>;
}
