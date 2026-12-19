import { NavLink, Outlet } from 'react-router';
import { ptBR } from '../../i18n/pt-BR';
import type { IconName } from '../../theme/contract';
import { Icon } from '../../theme/Icon';
import { useAuth } from '../../features/auth/AuthProvider';
import { useAttentionCount } from '../../features/chores/useChores';
import { useBillAttention } from '../../features/finances/hooks/useBills';
import { SyncIndicator } from '../../features/sync/SyncIndicator';
import { badgeDescriptionId, TabBadge, type TabAttention } from './TabBadge';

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
  /** What behind this tab asks for attention, if anything. */
  attention: TabAttention | undefined;
}

/** One tab of the bottom navigation, with a number over its icon when something is waiting (AF-06). */
function TabLink({ tab, attention }: TabLinkProps) {
  return (
    <NavLink
      to={tab.to}
      end={tab.to === '/'}
      aria-describedby={attention === undefined ? undefined : badgeDescriptionId(attention)}
      className={({ isActive }) =>
        `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-bold ${
          isActive ? 'text-accent' : 'text-muted'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              aria-hidden="true"
              data-tab-indicator
              className="bg-tab-indicator absolute inset-x-6 top-0 h-0.5 rounded-pill"
            />
          )}
          <Icon name={tab.icon} className="size-6" />
          {tab.label}
          {attention !== undefined && <TabBadge attention={attention} />}
        </>
      )}
    </NavLink>
  );
}

/** What each tab has waiting, by icon; a tab with nothing waiting is left out. */
function useTabAttention(timeZone: string): Partial<Record<IconName, TabAttention>> {
  const chores = useAttentionCount(timeZone) ?? 0;
  const bills = useBillAttention(timeZone) ?? { overdue: 0, dueSoon: 0 };
  const billCount = bills.overdue + bills.dueSoon;
  return {
    ...(chores > 0 && {
      chores: { name: 'chores', count: chores, description: ptBR.chores.attention(chores) },
    }),
    ...(billCount > 0 && {
      finances: {
        name: 'finances',
        count: billCount,
        description: ptBR.payables.attention(bills.overdue, bills.dueSoon),
      },
    }),
  };
}

/** The bottom navigation, flush with the screen edge and clear of the device's safe area; Finanças and Afazeres carry how many bills and chores are waiting (FIN-21, AF-06). */
function TabBar({ timeZone }: { timeZone: string }) {
  const attention = useTabAttention(timeZone);
  return (
    <nav
      aria-label={ptBR.nav.label}
      className="bg-surface border-line fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md border-t pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map((tab) => (
        <TabLink key={tab.to} tab={tab} attention={attention[tab.icon]} />
      ))}
    </nav>
  );
}

/** Frame of the signed-in app: sync badge and avatar to Configurações on top, bottom navigation (docs/08). */
export function AppShell() {
  const { state } = useAuth();
  const member = state.status === 'authenticated' ? state.me.user : null;
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3 pt-[calc(1rem+env(safe-area-inset-top))] pb-4">
        <SyncIndicator />
        <NavLink
          to="/configuracoes"
          aria-label={ptBR.nav.settings}
          className="bg-icon-bg text-accent font-heading flex size-11 items-center justify-center rounded-pill text-lg font-semibold"
        >
          {member?.displayName.slice(0, 1).toUpperCase()}
        </NavLink>
      </header>
      <Outlet />
      {state.status === 'authenticated' && <TabBar timeZone={state.me.household.timezone} />}
    </div>
  );
}
