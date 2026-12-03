import { useState, useSyncExternalStore } from 'react';
import { applyTheme, savedTheme, type Theme } from './api';
import { isLang, LANGS, NEEDS_HUMAN_CHECK, translate, type Key, type Lang, type Vars } from './i18n';

// The staff screens' language, kept on this phone (like the theme) and on <html lang> so screen readers and fonts follow it.
let lang: Lang = (() => { try { const v = localStorage.getItem('rc-lang'); return isLang(v) ? v : 'en'; } catch { return 'en'; } })();
document.documentElement.lang = lang;
const listeners = new Set<() => void>();
export function applyLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('rc-lang', l); } catch { /* private mode */ }
  listeners.forEach((f) => f());
}
/**
 * Re-renders on a language change and returns t(key, vars) for the current language.
 * `english` pins it to English: cards shared with the owner's screens pass the owner flag, so owner and manager screens stay English.
 */
export function useT(english = false) {
  const picked = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => lang);
  const l: Lang = english ? 'en' : picked;
  return Object.assign((key: Key, vars?: Vars) => translate(l, key, vars), { lang: l });
}

export function LangSwitch() {
  const t = useT();
  return <>
    <div className="choices" role="group" aria-label={t('language')}>
      {LANGS.map((l) => <button key={l.id} type="button" className="choice" lang={l.id} aria-pressed={t.lang === l.id} onClick={() => applyLang(l.id)}>{l.name}</button>)}
    </div>
    {NEEDS_HUMAN_CHECK.includes(t.lang) && <p className="meta" style={{ margin: 0 }}>{t('draftNote')}</p>}
  </>;
}

const PATHS: Record<string, string> = {
  today: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  rupee: 'M7 5h10M7 9h10M8 5c5 0 5 8 0 8h-1l7 7',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13',
  back: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
};

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function ThemeSwitch() {
  const t = useT();
  const [theme, setTheme] = useState<Theme>(savedTheme());
  const pick = (th: Theme) => { applyTheme(th); setTheme(th); };
  return (
    <div className="choices" role="group" aria-label="Light or dark">
      {(['light', 'dark', 'device'] as const).map((th) => (
        <button key={th} className="choice" aria-pressed={theme === th} onClick={() => pick(th)}>{th === 'device' ? t('matchPhone') : t(th)}</button>
      ))}
    </div>
  );
}

export function Sheet({ title, children, onClose, closeLabel = 'Close' }: { title: string; children: React.ReactNode; onClose: () => void; closeLabel?: string }) {
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet-in" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row"><h2 className="grow">{title}</h2><button className="link" onClick={onClose}>{closeLabel}</button></div>
        {children}
      </div>
    </div>
  );
}

/** Copy text, falling back to selecting it when the clipboard is refused. */
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
