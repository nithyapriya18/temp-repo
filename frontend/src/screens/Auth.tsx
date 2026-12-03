import { useState } from 'react';
import { api } from '../api';
import { LangSwitch, useT } from '../ui';

function useSubmit(fn: () => Promise<unknown>, onDone: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await fn(); onDone(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return { error, busy, submit };
}

/**
 * Sign in is shared by staff and owners, so it follows the language picked on this phone (with the picker on screen).
 * Owner sign-up stays English, like the owner screens.
 * `signedOut`: the session ended while the app was open, so say why they are back here.
 */
export function Welcome({ onDone, signedOut = false }: { onDone: () => void; signedOut?: boolean }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const t = useT(mode === 'signup');
  const [f, setF] = useState({ mobile: '', password: '', name: '', businessName: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const { error, busy, submit } = useSubmit(() => (mode === 'login' ? api('/auth/login', { mobile: f.mobile, password: f.password }) : api('/auth/signup', f)), onDone);
  const login = mode === 'login';
  return (
    <div className="app">
      <form className="main" onSubmit={submit} style={{ paddingBottom: 32 }} lang={t.lang}>
        <div className="stack" style={{ gap: 6, paddingTop: 40 }}>
          <span className="label">Roll Call</span>
          <h1>{login ? t('signInTitle') : 'Start for your shop'}</h1>
          <p className="meta" style={{ margin: 0 }}>{login ? t('signInLead') : 'Attendance and salary for your staff. Works the same on iPhone and Android.'}</p>
        </div>
        {login && signedOut && <div className="notice" role="status">{t('signedOutNote')}</div>}
        {login && <div className="stack" style={{ gap: 6 }}><LangSwitch /></div>}
        {!login && <>
          <label className="field"><span>Business name</span><input id="businessName" value={f.businessName} onChange={set('businessName')} autoComplete="organization" required /></label>
          <label className="field"><span>Your name</span><input id="name" value={f.name} onChange={set('name')} autoComplete="name" required /></label>
        </>}
        <label className="field"><span>{login ? t('mobileLabel') : 'Mobile number'}</span><input id="mobile" value={f.mobile} onChange={set('mobile')} inputMode="tel" autoComplete="tel" placeholder="98450 12345" required /></label>
        <label className="field"><span>{login ? t('passwordLabel') : 'Password (8 or more characters)'}</span><input id="password" type="password" value={f.password} onChange={set('password')} autoComplete={login ? 'current-password' : 'new-password'} required /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? t('oneMoment') : login ? t('signInTitle') : 'Create my account'}</button>
        <button type="button" className="link" onClick={() => setMode(login ? 'signup' : 'login')}>
          {login ? t('ownerStart') : 'I already have an account'}
        </button>
        <div className="credit">Roll Call by Studio NPV</div>
      </form>
    </div>
  );
}

/** Staff choose their own password after the owner's one-time password (in their language). */
export function ChangePassword({ name, onDone }: { name: string; onDone: () => void }) {
  const t = useT();
  const [p, setP] = useState('');
  const { error, busy, submit } = useSubmit(() => api('/auth/password', { password: p }), onDone);
  return (
    <div className="app">
      <form className="main" onSubmit={submit} style={{ paddingTop: 40 }} lang={t.lang}>
        <h1>{t('choosePwTitle', { name: name.split(' ')[0] })}</h1>
        <p className="meta" style={{ margin: 0 }}>{t('choosePwLead')}</p>
        <label className="field"><span>{t('newPwLabel')}</span><input id="newPassword" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? t('oneMoment') : t('saveContinue')}</button>
        <div className="stack" style={{ gap: 6 }}><LangSwitch /></div>
      </form>
    </div>
  );
}
