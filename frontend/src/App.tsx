import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { ChangePassword, Welcome } from './screens/Auth';
import { OwnerMonth, OwnerSalaries, OwnerSettings, OwnerStaff, OwnerToday } from './screens/Owner';
import { OwnerReports } from './screens/Reports';
import { StaffHome, StaffPay } from './screens/Staff';
import { Icon } from './ui';

export interface Me {
  user: { id: string; role: 'Owner' | 'Staff'; name: string; mustChangePassword: boolean } | null;
  business?: { name: string; hasLocation: boolean; shiftStart: string; graceMinutes: number; weeklyOff: number; radiusMeters: number; paidLeavePerYear: number; shiftMinutes?: number; overtimeRate?: number; pfEnabled?: boolean; esiEnabled?: boolean };
}

const OWNER_TABS = [['today', 'Today', 'today'], ['month', 'Month', 'calendar'], ['salaries', 'Salaries', 'rupee'], ['staff', 'Staff', 'people'], ['settings', 'Settings', 'gear']] as const;
const STAFF_TABS = [['punch', 'Punch', 'today'], ['pay', 'My pay', 'rupee']] as const;

function useHash(fallback: string) {
  const read = () => location.hash.slice(1) || fallback;
  const [hash, setHash] = useState(read);
  useEffect(() => { const on = () => setHash(read()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); });
  return [hash, (h: string) => { location.hash = h; }] as const;
}

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = useCallback(() => api<Me>('/auth/me').then(setMe).catch(() => setMe({ user: null })), []);
  useEffect(() => { refresh(); }, [refresh]);
  const owner = me?.user?.role === 'Owner';
  const [tab, go] = useHash(owner ? 'today' : 'punch');

  if (!me) return <div className="app"><div className="main"><p className="meta">Loading…</p></div></div>;
  if (!me.user) return <Welcome onDone={refresh} />;
  if (me.user.mustChangePassword) return <ChangePassword name={me.user.name} onDone={refresh} />;

  const tabs = owner ? OWNER_TABS : STAFF_TABS;
  // Reports open from the Month tab (no tab of their own, so the bar stays at five on a phone).
  const reports = owner && tab === 'reports';
  const current = reports ? 'month' : tabs.some(([id]) => id === tab) ? tab : tabs[0][0];
  let screen;
  if (reports) {
    screen = <OwnerReports go={go} />;
  } else if (owner) {
    screen = { today: <OwnerToday me={me} go={go} />, month: <OwnerMonth go={go} />, salaries: <OwnerSalaries />, staff: <OwnerStaff />, settings: <OwnerSettings me={me} onSaved={refresh} /> }[current];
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
              <Icon name={icon} />{label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
