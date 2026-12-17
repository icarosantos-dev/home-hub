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

test('FIN-14: a purchase in 3 installments shows month by month, and deleting from the second on reaches the other phone, at 360 px', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const purchase = page.getByRole('dialog', { name: 'Novo lançamento' });
  await purchase.getByLabel('Valor').fill('100,00');
  await purchase.getByLabel('Pago com').selectOption({ label: 'Cartão E2E' });
  await purchase.getByLabel('Categoria').selectOption({ index: 1 });
  await purchase.getByLabel('Descrição').fill('Geladeira E2E');
  await purchase.getByLabel('Parcelas').selectOption('3');
  await expect(purchase.getByText(/1ª de/)).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await purchase.getByRole('button', { name: 'Salvar' }).click();

  const row = page.getByRole('button', { name: 'Editar o lançamento Geladeira E2E' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('1/3');
  await expect(row).toContainText('33,34');
  const next = page.getByRole('button', { name: 'Próximo mês' });
  await next.click();
  await expect(row).toContainText('2/3');
  await expect(row).toContainText('33,33');

  await row.click();
  const edit = page.getByRole('dialog', { name: 'Editar lançamento' });
  await edit.getByRole('radio', { name: 'Esta e as próximas' }).check();
  await expect(edit.getByLabel('Data')).toBeDisabled();
  expect(await scrollsSideways(page)).toBe(false);
  await edit.getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByText('2 parcelas excluídas')).toBeVisible();
  await expect(row).toHaveCount(0);

  // The deletes wait for the undo window, and the other phone only sees what this one already sent.
  await expect(page.getByText(/Pendente/)).toHaveCount(0, { timeout: 30_000 });

  const context = await browser.newContext({
    baseURL: 'http://localhost:4173',
    viewport: NARROW_PHONE,
  });
  const other = await context.newPage();
  await signIn(other);
  await other.getByRole('link', { name: 'Finanças', exact: true }).click();
  const otherRow = other.getByRole('button', { name: 'Editar o lançamento Geladeira E2E' });
  await expect(otherRow).toContainText('1/3', { timeout: 20_000 });
  await other.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(otherRow).toHaveCount(0);
  await context.close();
});
