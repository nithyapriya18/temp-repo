import { useCallback, useEffect, useState } from 'react';
import { api, onSignedOut } from './api';
import { ChangePassword, Welcome } from './screens/Auth';
import { OwnerMonth, OwnerSalaries, OwnerSettings, OwnerStaff, OwnerToday } from './screens/Owner';
import { OwnerClaims } from './screens/Claims';
import { OwnerReports } from './screens/Reports';
import { StaffHome, StaffPay } from './screens/Staff';
import type { Key } from './i18n';
import { Icon, useT } from './ui';

// Staff tabs are in the staff member's language; the owner's and the manager's team tabs stay English like their screens.
const TAB_KEY: Partial<Record<string, Key>> = { punch: 'tabPunch', pay: 'tabPay' };

export interface Me {
  /** manager: a staff member who also runs the team's day, leaves and claims (never pay, billing or settings). */
  user: { id: string; role: 'Owner' | 'Staff'; manager?: boolean; name: string; mustChangePassword: boolean } | null;
  business?: { name: string; hasLocation: boolean; shiftStart: string; graceMinutes: number; weeklyOff: number; radiusMeters: number; paidLeavePerYear: number; shiftMinutes?: number; overtimeRate?: number; pfEnabled?: boolean; esiEnabled?: boolean };
}

const OWNER_TABS = [['today', 'Today', 'today'], ['month', 'Month', 'calendar'], ['salaries', 'Salaries', 'rupee'], ['staff', 'Staff', 'people'], ['settings', 'Settings', 'gear']] as const;
const STAFF_TABS = [['punch', 'Punch', 'today'], ['pay', 'My pay', 'rupee']] as const;
// A manager keeps their own Punch and My pay, and gets the team's day, month grid and bills (five tabs, as for the owner).
const MANAGER_TABS = [...STAFF_TABS, ['team', 'Team', 'people'], ['month', 'Month', 'calendar'], ['claims', 'Bills', 'receipt']] as const;

function useHash(fallback: string) {
  const read = () => location.hash.slice(1) || fallback;
  const [hash, setHash] = useState(read);
  useEffect(() => { const on = () => setHash(read()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); });
  return [hash, (h: string) => { location.hash = h; }] as const;
}

export function App() {
  const t = useT();
  const [me, setMe] = useState<Me | null>(null);
  const refresh = useCallback(() => api<Me>('/auth/me').then(setMe).catch(() => setMe({ user: null })), []);
  useEffect(() => { refresh(); }, [refresh]);
  // A session that ends mid-use (expired, or the owner reset the password) goes back to sign-in with a note.
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => onSignedOut(() => { setSignedOut(true); setMe({ user: null }); }), []);
  const owner = me?.user?.role === 'Owner';
  const [tab, go] = useHash(owner ? 'today' : 'punch');
  // Salaries' "Fix them on Month" opens Month on the salary month, not the current one.
  const [monthWanted, setMonthWanted] = useState<string | null>(null);
  const openMonth = (m: string) => { setMonthWanted(m); go('month'); };

  if (!me) return <div className="app"><div className="main"><p className="meta">Loading…</p></div></div>;
  if (!me.user) return <Welcome signedOut={signedOut} onDone={() => { setSignedOut(false); refresh(); }} />;
  if (me.user.mustChangePassword) return <ChangePassword name={me.user.name} onDone={refresh} />;

  const manager = !owner && Boolean(me.user.manager);
  const tabs: readonly (readonly [string, string, string])[] = owner ? OWNER_TABS : manager ? MANAGER_TABS : STAFF_TABS;
  // Reports open from the Month tab (no tab of their own, so the bar stays at five on a phone).
  const reports = owner && tab === 'reports';
  const current = reports ? 'month' : tabs.some(([id]) => id === tab) ? tab : tabs[0][0];
  let screen;
  if (reports) {
    screen = <OwnerReports go={go} />;
  } else if (owner) {
    screen = { today: <OwnerToday me={me} go={go} />, month: <OwnerMonth go={go} start={monthWanted} />, salaries: <OwnerSalaries openMonth={openMonth} />, staff: <OwnerStaff />, settings: <OwnerSettings me={me} onSaved={refresh} /> }[current];
  } else if (manager && current === 'team') {
    screen = <OwnerToday me={me} go={go} />;
  } else if (manager && current === 'month') {
    screen = <OwnerMonth go={go} manager />;
  } else if (manager && current === 'claims') {
    screen = <><div className="top"><h1>Bills</h1></div><OwnerClaims manager /></>;
  } else {
    screen = current === 'pay' ? <StaffPay /> : <StaffHome me={me} />;
  }
  return (
    <div className="app">
      <main className="main">{screen}<div className="credit">Roll Call by Studio NPV</div></main>
      <nav className="tabs" aria-label="Sections">
        <div className="tabs-in">
          {tabs.map(([id, label, icon]) => (
            <button key={id} className="tab" aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}>
              <Icon name={icon} />{!owner && TAB_KEY[id] ? t(TAB_KEY[id]!) : label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
