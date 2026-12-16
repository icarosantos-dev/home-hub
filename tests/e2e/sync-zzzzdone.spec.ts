// The specs share one database: the chore of this file has a title no other file uses, and it sorts after the other chores file.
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

const TITLE = 'Trocar o filtro E2E';
/** A date long gone, so the chore is overdue whatever the clock of the runner says. */
const PAST_DATE = '2000-01-02';

test('AF-05, AF-06: an overdue chore is counted on the tab and on Início and, once done without signal, is in Feitos on the other phone, at 360 px', async ({
  page,
  context,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  const tab = page.getByRole('link', { name: 'Afazeres', exact: true });
  await tab.click();

  await page.getByRole('button', { name: 'Novo afazer' }).click();
  const form = page.getByRole('dialog', { name: 'Novo afazer' });
  await form.getByLabel('O que precisa ser feito').fill(TITLE);
  await form.getByLabel('Data (opcional)').fill(PAST_DATE);
  await form.getByRole('button', { name: 'Criar afazer' }).click();

  await expect(tab.getByTestId('chores-badge')).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await page.getByRole('link', { name: 'Início', exact: true }).click();
  await expect(page.getByRole('link', { name: /^Afazeres .*ou para hoje$/ })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 20_000 });

  await tab.click();
  await context.setOffline(true);
  await page.getByRole('button', { name: `Marcar ${TITLE} como feito` }).click();
  await page.getByRole('link', { name: 'Feitos', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: TITLE })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);

  await context.setOffline(false);
  // The other phone only sees what this one already sent.
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 30_000 });

  const otherContext = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: NARROW_PHONE,
  });
  const other = await otherContext.newPage();
  await signIn(other);
  await other.getByRole('link', { name: 'Afazeres', exact: true }).click();
  await other.getByRole('link', { name: 'Feitos', exact: true }).click();
  const done = other.getByRole('listitem').filter({ hasText: TITLE });
  await expect(done).toContainText(/ · \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/, { timeout: 20_000 });
  await expect(done).not.toContainText('Alguém');
  await otherContext.close();
});
