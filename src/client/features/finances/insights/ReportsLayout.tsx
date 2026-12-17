import { NavLink, Outlet } from 'react-router';
import { ptBR } from '../../../i18n/pt-BR';
import { useAuth } from '../../auth/AuthProvider';
import { CategoriesReport } from './CategoriesReport';
import { EvolutionReport } from './EvolutionReport';
import { TagsReport } from './TagsReport';

/** The classes of one tab of the reports, by whether its report is the one open. */
function tabClass({ isActive }: { isActive: boolean }): string {
  return `flex min-h-11 flex-1 items-center justify-center rounded-full px-2 text-center text-sm font-bold ${
    isActive ? 'bg-accent text-on-accent' : 'bg-icon-bg text-accent'
  }`;
}

/** The frame of the reports: the title and the way between the three of them (FIN-23..25). */
export function ReportsLayout() {
  const copy = ptBR.reports;
  return (
    <main className="flex flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      <nav aria-label={copy.title} className="flex gap-2">
        <NavLink to="/financas/relatorios" end className={tabClass}>
          {copy.categories.tab}
        </NavLink>
        <NavLink to="/financas/relatorios/evolucao" className={tabClass}>
          {copy.evolution.tab}
        </NavLink>
        <NavLink to="/financas/relatorios/etiquetas" className={tabClass}>
          {copy.tags.tab}
        </NavLink>
      </nav>
      <Outlet />
    </main>
  );
}

/** The time zone of the household, which decides what the current month is; null without a session. */
function useHouseholdTimeZone(): string | null {
  const { state } = useAuth();
  return state.status === 'authenticated' ? state.me.household.timezone : null;
}

/** The route of the spending by category. */
export function CategoriesReportPage() {
  const timeZone = useHouseholdTimeZone();
  return timeZone === null ? null : <CategoriesReport timeZone={timeZone} />;
}

/** The route of the monthly evolution. */
export function EvolutionReportPage() {
  const timeZone = useHouseholdTimeZone();
  return timeZone === null ? null : <EvolutionReport timeZone={timeZone} />;
}

/** The route of the spending by tag. */
export function TagsReportPage() {
  const timeZone = useHouseholdTimeZone();
  return timeZone === null ? null : <TagsReport timeZone={timeZone} />;
}
