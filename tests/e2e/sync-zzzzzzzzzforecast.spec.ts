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

/** What the forecast card says should be left, in cents. */
async function forecastCents(page: Page): Promise<number> {
  const card = page.getByRole('region', { name: 'Previsão do fim do mês' });
  const text = await card.getByRole('definition').last().innerText();
  const digits = Number(text.replace(/\D/g, ''));
  return /[-−]/.test(text) ? -digits : digits;
}

test('FIN-20, FIN-21: a new bill takes its amount off the forecast and asks for attention, and paying it leaves the forecast as it was, at 360 px', async ({
  page,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Previsão do fim do mês' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 30_000 });
  const before = await forecastCents(page);

  await page.getByRole('link', { name: 'Recorrentes' }).click();
  await page.getByRole('button', { name: 'Novo recorrente' }).click();
  const rule = page.getByRole('dialog', { name: 'Novo recorrente' });
  await rule.getByLabel('O que é').fill('Água E2E');
  await rule.getByLabel('Valor estimado').fill('55,55');
  await rule.getByLabel('Categoria').selectOption({ index: 1 });
  await rule.getByRole('button', { name: 'Salvar' }).click();

  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect.poll(() => forecastCents(page), { timeout: 30_000 }).toBe(before - 5555);
  await expect(page.getByTestId('finances-badge')).toBeVisible();
  const bills = page.getByRole('link', { name: 'Contas a pagar' });
  await expect(bills).toContainText('vencendo');
  expect(await scrollsSideways(page)).toBe(false);

  await bills.click();
  await page
    .getByRole('button', { name: /Confirmar Água E2E/ })
    .first()
    .click();
  const payment = page.getByRole('dialog', { name: 'Confirmar pagamento' });
  await payment.getByRole('button', { name: 'Paguei' }).click();
  await expect(payment).toHaveCount(0);

  await page.getByRole('link', { name: 'Início', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Previsão do fim do mês' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await expect.poll(() => forecastCents(page)).toBe(before - 5555);
});
