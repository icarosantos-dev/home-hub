import { NavLink, Outlet } from 'react-router';
import { ptBR } from '../../i18n/pt-BR';
import type { IconName } from '../../theme/contract';
import { Icon } from '../../theme/Icon';
import { useAuth } from '../../features/auth/AuthProvider';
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
      <nav
        aria-label={ptBR.nav.label}
        className="bg-surface shadow-card rounded-card fixed inset-x-3 bottom-3 mx-auto flex max-w-md justify-around p-2"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.to === '/'}
            className={({ isActive }) =>
              `flex min-h-14 min-w-16 flex-col items-center justify-center gap-0.5 rounded-full px-3 text-xs font-bold ${
                isActive ? 'bg-icon-bg text-accent' : 'text-muted'
              }`
            }
          >
            <Icon name={tab.icon} className="size-6" />
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
