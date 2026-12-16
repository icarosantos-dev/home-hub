import { expect, test, type Browser, type Page } from '@playwright/test';
import { E2E_MEMBER_EMAIL, E2E_NEW_PHRASE, E2E_TEMP_PHRASE } from '../../scripts/e2e/config.ts';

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

/** Opens the Mercado list once the first sync created it. */
async function openMarket(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Compras', exact: true }).click();
  await page.getByRole('link', { name: 'Mercado', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Adicionar item' })).toBeVisible();
}

/** Adds an item through the floating + button. */
async function addItem(page: Page, name: string, quantity: string, unit: string): Promise<void> {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Nome do item').fill(name);
  await page.getByLabel('Quantidade').fill(quantity);
  await page.getByLabel('Unidade').fill(unit);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByRole('button', { name: `Editar ${name}` })).toBeVisible();
}

/** A second phone of the same household: its own browser context, so its own local database. */
async function secondPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: { width: 412, height: 915 },
  });
  return context.newPage();
}

test('COMP-09/COMP-10/SYNC-01: a trip to the market with no signal works start to end, and the other phone sees it afterwards', async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Compras', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Farmácia', exact: true })).toBeVisible();
  await openMarket(page);

  await context.setOffline(true);
  await addItem(page, 'Arroz', '2', 'cx');
  await addItem(page, 'Leite', '1', 'L');
  await addItem(page, 'Banana', '6', 'un');
  await page.getByRole('button', { name: 'Marcar Leite como comprado' }).click();
  await expect(page.getByRole('button', { name: 'Desmarcar Leite' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpar comprados (1)' }).click();
  await expect(page.getByText('1 item removido.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Leite' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Editar Arroz' })).toBeVisible();

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Atualizar a lista' }).click();
  await expect(page.getByText('Sincronizado')).toBeVisible({ timeout: 20_000 });

  const other = await secondPhone(browser);
  await signIn(other);
  await openMarket(other);
  await expect(other.getByRole('button', { name: 'Editar Arroz' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(other.getByRole('button', { name: 'Editar Banana' })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Editar Leite' })).toHaveCount(0);
  await other.context().close();
});
