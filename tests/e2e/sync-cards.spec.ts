// The specs share one database and run in file-name order; login.spec.ts needs the member's first-ever login,
// so this file must sort after it.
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

test('FIN-11/FIN-12/FIN-15: a card purchase and its invoice payment sync to the other phone, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();

  await page.getByRole('button', { name: 'Nova conta' }).click();
  await page.getByLabel('Nome da conta').fill('Conta E2E');
  await page.getByLabel('Saldo inicial (R$)').fill('1000,00');
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await page.getByRole('button', { name: 'Novo cartão' }).click();
  await page.getByLabel('Nome do cartão').fill('Cartão E2E');
  await page.getByLabel('Dia do fechamento').fill('10');
  await page.getByLabel('Dia do vencimento').fill('20');
  await page.getByRole('button', { name: 'Criar cartão' }).click();
  await expect(page.getByRole('button', { name: 'Editar o cartão Cartão E2E' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const purchase = page.getByRole('dialog', { name: 'Novo lançamento' });
  await purchase.getByLabel('Valor').fill('40,00');
  await purchase.getByLabel('Pago com').selectOption({ label: 'Cartão E2E' });
  await purchase.getByLabel('Categoria').selectOption({ index: 1 });
  await expect(purchase.getByLabel('Fatura')).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await purchase.getByRole('button', { name: 'Salvar' }).click();

  const card = page.getByRole('button', { name: 'Editar o cartão Cartão E2E' });
  await expect(card).toContainText('A pagar: R$ 40,00');
  await expect(page.getByTestId('accounts-total')).toContainText('R$ 1.000,00');

  await page.getByRole('button', { name: 'Pagar a fatura do cartão Cartão E2E' }).click();
  const payment = page.getByRole('dialog', { name: 'Pagar fatura' });
  await expect(payment.getByLabel('Valor pago')).toHaveValue('40,00');
  expect(await scrollsSideways(page)).toBe(false);
  await payment.getByRole('button', { name: 'Registrar pagamento' }).click();
  await expect(page.getByTestId('accounts-total')).toContainText('R$ 960,00');
  await expect(
    page.getByRole('button', { name: 'Pagar a fatura do cartão Cartão E2E' }),
  ).toHaveCount(0);

  // The other phone only sees what this one already sent.
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 20_000 });

  const context = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: NARROW_PHONE,
  });
  const other = await context.newPage();
  await signIn(other);
  await other.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect(other.getByRole('button', { name: 'Editar o cartão Cartão E2E' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(other.getByTestId('accounts-total')).toContainText('R$ 960,00', {
    timeout: 20_000,
  });
  await context.close();
});
