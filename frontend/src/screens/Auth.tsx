import { useState } from 'react';
import { api } from '../api';

function useSubmit(fn: () => Promise<unknown>, onDone: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await fn(); onDone(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return { error, busy, submit };
}

export function Welcome({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ mobile: '', password: '', name: '', businessName: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const { error, busy, submit } = useSubmit(() => (mode === 'login' ? api('/auth/login', { mobile: f.mobile, password: f.password }) : api('/auth/signup', f)), onDone);
  return (
    <div className="app">
      <form className="main" onSubmit={submit} style={{ paddingBottom: 32 }}>
        <div className="stack" style={{ gap: 6, paddingTop: 40 }}>
          <span className="label">Roll Call</span>
          <h1>{mode === 'login' ? 'Sign in' : 'Start for your shop'}</h1>
          <p className="meta" style={{ margin: 0 }}>{mode === 'login' ? 'Staff and owners sign in with their mobile number.' : 'Attendance and salary for your staff. Works the same on iPhone and Android.'}</p>
        </div>
        {mode === 'signup' && <>
          <label className="field"><span>Business name</span><input id="businessName" value={f.businessName} onChange={set('businessName')} autoComplete="organization" required /></label>
          <label className="field"><span>Your name</span><input id="name" value={f.name} onChange={set('name')} autoComplete="name" required /></label>
        </>}
        <label className="field"><span>Mobile number</span><input id="mobile" value={f.mobile} onChange={set('mobile')} inputMode="tel" autoComplete="tel" placeholder="98450 12345" required /></label>
        <label className="field"><span>Password{mode === 'signup' ? ' (8 or more characters)' : ''}</span><input id="password" type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create my account'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'I own a business and want to start' : 'I already have an account'}
        </button>
        <div className="credit">Roll Call by Studio NPV</div>
      </form>
    </div>
  );
}

export function ChangePassword({ name, onDone }: { name: string; onDone: () => void }) {
  const [p, setP] = useState('');
  const { error, busy, submit } = useSubmit(() => api('/auth/password', { password: p }), onDone);
  return (
    <div className="app">
      <form className="main" onSubmit={submit} style={{ paddingTop: 40 }}>
        <h1>Hello {name.split(' ')[0]}, choose your password</h1>
        <p className="meta" style={{ margin: 0 }}>The one the owner gave you works only once. Pick your own; nobody else can see it, not even the owner.</p>
        <label className="field"><span>New password (8 or more characters)</span><input id="newPassword" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>Save and continue</button>
      </form>
    </div>
  );
}
