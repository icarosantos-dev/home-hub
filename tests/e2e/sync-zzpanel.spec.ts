// The specs share one database and run in file-name order: this one spends from the account sync-cards.spec.ts makes,
// so it must sort after it (hence the zz).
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

/** What the month summary on screen says was spent, in cents. */
async function spentCents(page: Page): Promise<number> {
  const summary = page.getByRole('region', { name: /^Resumo de/u });
  const text = (await summary.getByRole('definition').nth(1).textContent()) ?? '';
  return Number(text.replaceAll(/\D/gu, ''));
}

/** An amount no other spec spends, so the change in the total can only come from this one. */
const EXPENSE = { typed: '7,31', cents: 731 };

test('FIN-10: an expense reaches the month summary on Finanças and on Início, without signal, at 360 px', async ({
  page,
  context,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Editar o lançamento/u }).first()).toBeVisible();
  await context.setOffline(true);
  // The specs share one database, so only the difference this expense makes is asserted.
  const before = await spentCents(page);

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const expense = page.getByRole('dialog', { name: 'Novo lançamento' });
  await expense.getByLabel('Valor').fill(EXPENSE.typed);
  await expense.getByLabel('Pago com').selectOption({ label: 'Conta E2E' });
  await expense.getByLabel('Categoria').selectOption({ index: 1 });
  await expense.getByRole('button', { name: 'Salvar' }).click();

  await expect.poll(() => spentCents(page)).toBe(before + EXPENSE.cents);
  expect(await scrollsSideways(page)).toBe(false);

  await page.getByRole('link', { name: 'Início', exact: true }).click();
  await expect.poll(() => spentCents(page)).toBe(before + EXPENSE.cents);
  await expect(page.getByRole('link', { name: /para comprar/u })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await context.setOffline(false);
});
