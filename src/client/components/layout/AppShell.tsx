import { NavLink, Outlet } from 'react-router';
import { ptBR } from '../../i18n/pt-BR';
import type { IconName } from '../../theme/contract';
import { Icon } from '../../theme/Icon';
import { useAuth } from '../../features/auth/AuthProvider';
import {
  CHORES_BADGE_DESCRIPTION_ID,
  ChoresTabBadge,
} from '../../features/chores/components/ChoresTabBadge';
import { useAttentionCount } from '../../features/chores/useChores';
import { SyncIndicator } from '../../features/sync/SyncIndicator';

interface Tab {
  to: string;
  label: string;
  icon: IconName;
}

const TABS: readonly Tab[] = [
  { to: '/', label: ptBR.nav.home, icon: 'home' },
  { to: '/financas', label: ptBR.nav.finances, icon: 'finances' },
  { to: '/compras', label: ptBR.nav.shopping, icon: 'shopping' },
  { to: '/afazeres', label: ptBR.nav.chores, icon: 'chores' },
];

interface TabLinkProps {
  tab: Tab;
  /** How many things behind this tab ask for attention; 0 shows no number. */
  attention: number;
}

/** One tab of the bottom navigation, with a number over its icon when something is waiting (AF-06). */
function TabLink({ tab, attention }: TabLinkProps) {
  return (
    <NavLink
      to={tab.to}
      end={tab.to === '/'}
      aria-describedby={attention > 0 ? CHORES_BADGE_DESCRIPTION_ID : undefined}
      className={({ isActive }) =>
        `relative flex min-h-14 min-w-16 flex-col items-center justify-center gap-0.5 rounded-full px-3 text-xs font-bold ${
          isActive ? 'bg-icon-bg text-accent' : 'text-muted'
        }`
      }
    >
      <Icon name={tab.icon} className="size-6" />
      {tab.label}
      {attention > 0 && <ChoresTabBadge count={attention} />}
    </NavLink>
  );
}

/** The floating bottom navigation; Afazeres carries how many chores are overdue or for today (AF-06). */
function TabBar({ timeZone }: { timeZone: string }) {
  const choresWaiting = useAttentionCount(timeZone) ?? 0;
  return (
    <nav
      aria-label={ptBR.nav.label}
      className="bg-surface shadow-card rounded-card fixed inset-x-3 bottom-3 mx-auto flex max-w-md justify-around p-2"
    >
      {TABS.map((tab) => (
        <TabLink key={tab.to} tab={tab} attention={tab.icon === 'chores' ? choresWaiting : 0} />
      ))}
    </nav>
  );
}

/** Frame of the signed-in app: avatar to Configurações on top, floating bottom navigation (docs/08). */
export function AppShell() {
  const { state } = useAuth();
  const member = state.status === 'authenticated' ? state.me.user : null;
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-28">
      <header className="flex items-center justify-between gap-3 py-4">
        <SyncIndicator />
        <NavLink
          to="/configuracoes"
          aria-label={ptBR.nav.settings}
          className="bg-icon-bg text-accent font-heading flex size-14 items-center justify-center rounded-full text-xl font-semibold"
        >
          {member?.displayName.slice(0, 1).toUpperCase()}
        </NavLink>
      </header>
      <Outlet />
      {state.status === 'authenticated' && <TabBar timeZone={state.me.household.timezone} />}
    </div>
  );
}
