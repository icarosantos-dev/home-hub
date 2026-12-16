// The specs share one database and run in file-name order: sync-cards.spec.ts makes the account this one adjusts and
// asserts its total, so this file must sort after it (hence the z).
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

test('FIN-08: a balance adjustment and what is spent after it give the same balance on the other phone, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();

  await page.getByRole('button', { name: 'Ajustar o saldo da conta Conta E2E' }).click();
  const adjustment = page.getByRole('dialog', { name: 'Ajustar saldo' });
  await adjustment.getByLabel('Saldo no banco (R$)').fill('900,00');
  await expect(adjustment.getByTestId('adjustment-difference')).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await adjustment.getByRole('button', { name: 'Salvar ajuste' }).click();
  await expect(page.getByTestId('accounts-total')).toContainText('R$ 900,00');
  await expect(
    page.getByRole('button', { name: 'Editar o lançamento Ajuste de saldo' }),
  ).toContainText('R$ 900,00');

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const expense = page.getByRole('dialog', { name: 'Novo lançamento' });
  await expense.getByLabel('Valor').fill('10,00');
  await expense.getByLabel('Pago com').selectOption({ label: 'Conta E2E' });
  await expense.getByLabel('Categoria').selectOption({ index: 1 });
  await expense.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByTestId('accounts-total')).toContainText('R$ 890,00');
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
  await expect(other.getByTestId('accounts-total')).toContainText('R$ 890,00', {
    timeout: 20_000,
  });
  await context.close();
});
