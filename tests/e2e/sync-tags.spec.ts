// The specs share one database and run in file-name order: login.spec.ts needs the member's first-ever login and
// sync-cards.spec.ts makes the account this one spends from, so this file must sort after both.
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

test('FIN-07: an expense with a new tag reaches the other phone with the tag, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const form = page.getByRole('dialog', { name: 'Novo lançamento' });
  await form.getByLabel('Valor').fill('15,00');
  await form.getByLabel('Pago com').selectOption({ label: 'Conta E2E' });
  await form.getByLabel('Categoria').selectOption({ index: 1 });
  await form.getByLabel('Descrição (opcional)').fill('Passeio E2E');
  await form.getByLabel('Etiquetas (opcional)').fill('Viagem E2E');
  await form.getByLabel('Etiquetas (opcional)').press('Enter');
  await expect(form.getByRole('button', { name: 'Remover a etiqueta Viagem E2E' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await form.getByRole('button', { name: 'Salvar' }).click();

  const row = page.getByRole('button', { name: 'Editar o lançamento Passeio E2E' });
  await expect(row).toContainText('Viagem E2E');
  expect(await scrollsSideways(page)).toBe(false);

  // The other phone only sees what this one already sent.
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 20_000 });

  const context = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: NARROW_PHONE,
  });
  const other = await context.newPage();
  await signIn(other);
  await other.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect(
    other.getByRole('button', { name: 'Editar o lançamento Passeio E2E' }),
  ).toContainText('Viagem E2E', { timeout: 20_000 });

  await other.getByRole('button', { name: 'Novo lançamento' }).click();
  const suggestion = other
    .getByRole('dialog', { name: 'Novo lançamento' })
    .getByRole('group', { name: 'Etiquetas que já existem' });
  await expect(suggestion.getByRole('button', { name: 'Viagem E2E' })).toBeVisible();
  await context.close();
});
