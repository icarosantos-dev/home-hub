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

test('FIN-23, FIN-24, FIN-25: the reports draw their bars under the production CSP, and a category opens its expenses, at 360 px', async ({
  page,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await page.getByRole('link', { name: 'Relatórios' }).click();

  const categories = page.getByRole('list', { name: 'Gastos por categoria' });
  const bar = categories.getByTestId('bar').first();
  await expect(bar).toBeVisible({ timeout: 30_000 });
  expect((await bar.boundingBox())?.width ?? 0).toBeGreaterThan(20);
  // A bar with no stylesheet is a 150 px black block, which is visible and wide.
  expect((await bar.boundingBox())?.height ?? 0).toBeLessThan(12);
  expect(await scrollsSideways(page)).toBe(false);

  await categories.getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Extrato do mês' })).toBeInViewport();
  await expect(page.getByRole('button', { name: /Filtros.*2/ })).toBeVisible();

  await page.getByRole('link', { name: 'Relatórios' }).click();
  await page.getByRole('link', { name: 'Mês a mês' }).click();
  const months = page.getByRole('list', { name: 'Últimos 12 meses' });
  await expect(months.getByRole('listitem')).toHaveCount(12);
  await expect(months.getByTestId('bar').first()).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);

  await page.getByRole('link', { name: 'Etiquetas' }).click();
  const tags = page.getByRole('list', { name: 'Gastos por etiqueta' });
  await expect(tags.getByTestId('bar').first()).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
});
