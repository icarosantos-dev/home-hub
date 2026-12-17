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

test('FIN-13, FIN-15: a past invoice shows as closed, then partly paid, then paid, also on the other phone, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const purchase = page.getByRole('dialog', { name: 'Novo lançamento' });
  await purchase.getByLabel('Valor').fill('90,00');
  await purchase.getByLabel('Pago com').selectOption({ label: 'Cartão E2E' });
  await purchase.getByLabel('Categoria').selectOption({ index: 1 });
  await purchase.getByLabel('Descrição').fill('Compra antiga E2E');
  // The invoice field offers a few months around the calculated one; three back is closed whatever today is.
  const oldest = await purchase
    .getByLabel('Fatura')
    .locator('option')
    .first()
    .getAttribute('value');
  await purchase.getByLabel('Fatura').selectOption(oldest ?? '');
  await purchase.getByRole('button', { name: 'Salvar' }).click();

  await page.getByRole('link', { name: 'Ver as faturas do cartão Cartão E2E' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Cartão E2E' })).toBeVisible();
  const older = page.getByRole('button', { name: '‹ Anterior' });
  const row = page.getByRole('button', { name: 'Editar o lançamento Compra antiga E2E' });
  // The invoice paid by sync-cards.spec.ts is listed too; this purchase is on the oldest one.
  await expect(async () => {
    if (await older.isEnabled()) await older.click();
    await expect(row).toBeVisible({ timeout: 500 });
  }).toPass();
  const status = page.getByTestId('invoice-status');
  await expect(status).toHaveText('Fechada');
  expect(await scrollsSideways(page)).toBe(false);

  await page.getByRole('button', { name: 'Pagar fatura' }).click();
  const part = page.getByRole('dialog', { name: 'Pagar fatura' });
  await expect(part.getByLabel('Valor pago')).toHaveValue('90,00');
  await part.getByLabel('Valor pago').fill('30,00');
  await part.getByRole('button', { name: 'Registrar pagamento' }).click();
  await expect(status).toHaveText('Paga parcialmente');

  await page.getByRole('button', { name: 'Pagar fatura' }).click();
  const rest = page.getByRole('dialog', { name: 'Pagar fatura' });
  await expect(rest.getByLabel('Valor pago')).toHaveValue('60,00');
  await rest.getByRole('button', { name: 'Registrar pagamento' }).click();
  await expect(status).toHaveText('Paga');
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
  await other
    .getByRole('link', { name: 'Ver as faturas do cartão Cartão E2E' })
    .click({ timeout: 20_000 });
  const otherOlder = other.getByRole('button', { name: '‹ Anterior' });
  await expect(async () => {
    if (await otherOlder.isEnabled()) await otherOlder.click();
    await expect(
      other.getByRole('button', { name: 'Editar o lançamento Compra antiga E2E' }),
    ).toBeVisible({ timeout: 500 });
    await expect(other.getByTestId('invoice-status')).toHaveText('Paga', { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await context.close();
});
