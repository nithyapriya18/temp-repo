// Small fetch wrapper and shared helpers.
import { isLang, serverErrorIn, translate, type Lang } from './i18n';

export class ApiError extends Error { constructor(message: string, public status: number, public data: Record<string, unknown>) { super(message); } }

/**
 * The language a call's errors come back in. The staff's own /me calls, sign-in and the first-password screen use the
 * language picked on this phone (ui.tsx keeps it on <html lang>); owner screens and owner sign-up stay English.
 */
export function langFor(path: string, picked: string | undefined): Lang {
  const staffSide = path.startsWith('/me') || path === '/auth/login' || path === '/auth/password';
  return staffSide && isLang(picked) ? picked : 'en';
}

/** A 401 on anything but the sign-in itself means the session ended (expired, password changed, or turned off by the owner). */
export const endsSession = (path: string, status: number) => status === 401 && path !== '/auth/login';
const signedOut = new Set<() => void>();
/** App listens, so a session that ends mid-use goes back to sign-in with a note instead of an error on every card. */
export function onSignedOut(f: () => void) { signedOut.add(f); return () => { signedOut.delete(f); }; }

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  const lang = langFor(path, typeof document === 'undefined' ? undefined : document.documentElement.lang);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(translate(lang, 'errOffline'), 0, {});
  }
  const data = await res.json().catch(() => ({}));
  if (endsSession(path, res.status)) signedOut.forEach((f) => f());
  if (!res.ok) throw new ApiError(serverErrorIn(lang, data), res.status, data);
  return data as T;
}

export const rupees = (minor: number) => `₹${Math.round(minor / 100).toLocaleString('en-IN')}`;
/** 195 -> "3h 15m". */
export const hours = (minutes: number) => [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h` : '', minutes % 60 ? `${minutes % 60}m` : ''].filter(Boolean).join(' ') || '0h';
/** How the owner pays overtime: 0 = recorded only. */
export const OT_RATES: { value: number; label: string }[] = [{ value: 0, label: 'Record it, don’t pay extra' }, { value: 1, label: 'Normal hourly pay (1×)' }, { value: 1.5, label: 'Time and a half (1.5×)' }, { value: 2, label: 'Double (2×)' }];
export const short =(hhmm?: string | null) => (hhmm ? hhmm.replace(/^0/, '') : '—');
export const LABEL: Record<string, string> = { Present: 'Present', Late: 'Late', HalfDay: 'Half day', Leave: 'Leave', Absent: 'Absent', Off: 'Off', Holiday: 'Holiday', NotYet: 'Not in' };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const dayName = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export type Theme = 'light' | 'dark' | 'device';
export function applyTheme(t: Theme) {
  if (t === 'device') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('rc-theme', t); } catch { /* private mode */ }
}
export function savedTheme(): Theme {
  try { return (localStorage.getItem('rc-theme') as Theme) || 'device'; } catch { return 'device'; }
}

/** One location reading, asked for only at the moment of a punch. */
export function readLocation(lang: Lang = 'en'): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error(translate(lang, 'errNoGeo')));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(translate(lang, e.code === 1 ? 'errGeoBlocked' : 'errGeoFailed'))),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
