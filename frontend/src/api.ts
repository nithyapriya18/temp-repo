// Small fetch wrapper and shared helpers.
export class ApiError extends Error { constructor(message: string, public status: number, public data: Record<string, unknown>) { super(message); } }

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Couldn’t reach Roll Call. Check your internet and try again.', res.status, data);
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
export function readLocation(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This phone’s browser can’t share a location. Try Chrome or Safari.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === 1 ? 'Location is blocked for Roll Call. Open your browser’s site settings, allow Location, and tap again.' : 'Couldn’t get your location. Step near a window or outside and tap again.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
