import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { AppShell } from '../components/layout/AppShell';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { ChoresLayout } from '../features/chores/ChoresLayout';
import { ChoresPage } from '../features/chores/ChoresPage';
import { DonePage } from '../features/chores/DonePage';
import { CategoriesPage } from '../features/finances/CategoriesPage';
import { DefaultCategoriesKeeper } from '../features/finances/DefaultCategoriesKeeper';
import { PlannedKeeper } from '../features/finances/PlannedKeeper';
import { PayablesPage } from '../features/finances/PayablesPage';
import { RecurringPage } from '../features/finances/RecurringPage';
import { TagsPage } from '../features/finances/TagsPage';
import {
  CategoriesReportPage,
  EvolutionReportPage,
  ReportsLayout,
  TagsReportPage,
} from '../features/finances/insights/ReportsLayout';
import { FinancesPage } from '../features/finances/FinancesPage';
import { InvoicesPage } from '../features/finances/InvoicesPage';
import { HomePage } from '../features/home/HomePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SyncProvider } from '../features/sync/SyncProvider';
import { FixedListsKeeper } from '../features/shopping/FixedListsKeeper';
import { ShoppingListPage } from '../features/shopping/ShoppingListPage';
import { ShoppingPage } from '../features/shopping/ShoppingPage';
import { ptBR } from '../i18n/pt-BR';
import { requestPersistentStorage } from '../pwa/storage-persistence';
import { UpdatePrompt } from '../pwa/UpdatePrompt';
import { useAppUpdate } from '../pwa/useAppUpdate';
import { isThemeId, readStoredThemeId } from '../theme/storage';
import { ThemeProvider } from '../theme/ThemeProvider';

interface AppProps {
  appName: string;
  defaultThemeId: string;
}

/** Picks the theme: the signed-in member's choice, else the one remembered on this device, else the default (TEMA-01). */
function useActiveThemeId(defaultThemeId: string): string {
  const { state } = useAuth();
  const memberTheme = state.status === 'authenticated' ? state.me.user.theme.themeId : undefined;
  if (isThemeId(memberTheme)) return memberTheme;
  return readStoredThemeId() ?? defaultThemeId;
}

/** Decides what to show from the auth state: connection problem, login, forced password change or the app. */
function Screens({ appName, defaultThemeId }: AppProps) {
  const { state, reload } = useAuth();
  const themeId = useActiveThemeId(defaultThemeId);
  const { updateAvailable, update } = useAppUpdate();
  const signedIn = state.status === 'authenticated';
  useEffect(() => {
    if (signedIn) void requestPersistentStorage();
  }, [signedIn]);
  return (
    <ThemeProvider themeId={themeId}>
      <UpdatePrompt updateAvailable={updateAvailable} onUpdate={update} />
      {renderScreen()}
    </ThemeProvider>
  );

  /** Chooses the screen for the current state. */
  function renderScreen() {
    if (state.status === 'loading') return <p className="p-6">{ptBR.common.loading}</p>;
    if (state.status === 'offline') {
      return (
        <main className="mx-auto flex max-w-md flex-col items-start gap-4 p-6">
          <p>{ptBR.connection.unreachable}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="bg-accent text-on-accent min-h-12 rounded-full px-6 font-bold"
          >
            {ptBR.connection.retry}
          </button>
        </main>
      );
    }
    if (state.status === 'anonymous') return <LoginPage appName={appName} />;
    if (state.me.user.mustChangePassword) return <ChangePasswordPage />;
    return (
      <SyncProvider onOutdated={update}>
        <FixedListsKeeper />
        <DefaultCategoriesKeeper />
        <PlannedKeeper />
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="financas" element={<FinancesPage />} />
            <Route path="financas/a-pagar" element={<PayablesPage />} />
            <Route path="financas/recorrentes" element={<RecurringPage />} />
            <Route path="financas/relatorios" element={<ReportsLayout />}>
              <Route index element={<CategoriesReportPage />} />
              <Route path="evolucao" element={<EvolutionReportPage />} />
              <Route path="etiquetas" element={<TagsReportPage />} />
            </Route>
            <Route path="financas/cartoes/:cardId" element={<InvoicesPage />} />
            <Route path="compras" element={<ShoppingPage />} />
            <Route path="compras/:listId" element={<ShoppingListPage />} />
            <Route path="afazeres" element={<ChoresLayout />}>
              <Route index element={<ChoresPage />} />
              <Route path="feitos" element={<DonePage />} />
            </Route>
            <Route path="configuracoes" element={<SettingsPage />} />
            <Route path="configuracoes/categorias" element={<CategoriesPage />} />
            <Route path="configuracoes/etiquetas" element={<TagsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </SyncProvider>
    );
  }
}

/** Root of the app: auth first, then theme, then the screens. The router is provided by the caller. */
export function App(props: AppProps) {
  return (
    <AuthProvider>
      <Screens {...props} />
    </AuthProvider>
  );
}
