// The specs share one database and run in file-name order: sync-cards.spec.ts makes the account and the card this
// one uses, so this file must sort after it.
import { expect, test, type Page } from '@playwright/test';
import { E2E_MEMBER_EMAIL, E2E_NEW_PHRASE, E2E_TEMP_PHRASE } from '../../scripts/e2e/config.ts';

/** The narrowest phone the app supports (docs/12). */
const NARROW_PHONE = { width: 360, height: 740 };

/** Signs the test member in on a fresh phone; handles the first-ever login (temporary password) as well. */
async function signIn(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('E-mail').fill(E2E_MEMBER_EMAIL);
  await page.getByLabel('Senha').fill(E2E_NEW_PHRASE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  const wrong = page.getByRole('alert');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(wrong.or(nav)).toBeVisible();
  if (await wrong.isVisible()) {
    await page.getByLabel('Senha').fill(E2E_TEMP_PHRASE);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByLabel('Senha atual (temporária)').fill(E2E_TEMP_PHRASE);
    await page.getByLabel('Nova senha', { exact: true }).fill(E2E_NEW_PHRASE);
    await page.getByLabel('Repita a nova senha').fill(E2E_NEW_PHRASE);
    await page.getByRole('button', { name: 'Salvar senha' }).click();
  }
  await expect(nav).toBeVisible();
}

/** Whether the page scrolls sideways, which would mean something does not fit the width. */
async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
}

/** The dates of the planned transactions of a description in a phone's local database, in order. */
async function plannedDates(page: Page, description: string): Promise<string[]> {
  const rows = await page.evaluate(async () => {
    /** Waits for an IndexedDB request to answer. */
    const answer = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error('the local database did not answer'));
      });
    const database = await answer(indexedDB.open('home-hub'));
    const store = database.transaction('transactions').objectStore('transactions');
    const all = await answer(store.getAll());
    database.close();
    return all as { description?: string; status?: string; date: string }[];
  });
  return rows
    .filter((row) => row.description === description && row.status === 'planned')
    .map((row) => row.date)
    .sort();
}

test('FIN-16, FIN-17: a fixed expense makes its planned months once, on both phones, and stays out of the statement, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await page.getByRole('link', { name: 'Recorrentes' }).click();

  await page.getByRole('button', { name: 'Novo recorrente' }).click();
  const form = page.getByRole('dialog', { name: 'Novo recorrente' });
  await form.getByLabel('O que é').fill('Internet E2E');
  await form.getByLabel('Valor estimado').fill('99,90');
  await form.getByLabel('Categoria').selectOption({ index: 1 });
  expect(await scrollsSideways(page)).toBe(false);
  await form.getByRole('button', { name: 'Salvar' }).click();

  const row = page.getByRole('button', { name: 'Editar o recorrente Internet E2E' });
  await expect(row).toContainText('99,90');
  await expect(row).toContainText('Todo mês');
  expect(await scrollsSideways(page)).toBe(false);

  // The rule starts today, on today's day: this month and the two after it.
  await expect.poll(() => plannedDates(page, 'Internet E2E'), { timeout: 30_000 }).toHaveLength(3);
  const dates = await plannedDates(page, 'Internet E2E');
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 30_000 });

  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Recorrentes' })).toBeVisible();
  await expect(page.getByText('Internet E2E')).toHaveCount(0);

  const context = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: NARROW_PHONE,
  });
  const other = await context.newPage();
  await signIn(other);
  await other.getByRole('link', { name: 'Finanças', exact: true }).click();
  await other.getByRole('link', { name: 'Recorrentes' }).click();
  await expect(other.getByRole('button', { name: 'Editar o recorrente Internet E2E' })).toBeVisible(
    { timeout: 20_000 },
  );
  await expect.poll(() => plannedDates(other, 'Internet E2E'), { timeout: 30_000 }).toEqual(dates);
  await context.close();
});
