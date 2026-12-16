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

test('FIN-09: the statement is searched, filtered and read month by month, without signal, at 360 px', async ({
  page,
  context,
}) => {
  await page.setViewportSize(NARROW_PHONE);
  await signIn(page);
  await page.getByRole('link', { name: 'Finanças', exact: true }).click();
  await context.setOffline(true);

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const expense = page.getByRole('dialog', { name: 'Novo lançamento' });
  await expense.getByLabel('Valor').fill('12,00');
  await expense.getByLabel('Pago com').selectOption({ label: 'Conta E2E' });
  await expense.getByLabel('Categoria').selectOption({ index: 1 });
  await expense.getByLabel('Descrição (opcional)').fill('Pão do extrato');
  await expense.getByRole('button', { name: 'Salvar' }).click();

  const rows = page.getByRole('button', { name: /^Editar o lançamento/u });
  const bread = page.getByRole('button', { name: 'Editar o lançamento Pão do extrato' });
  await expect(bread).toBeVisible();

  await page.getByLabel('Buscar na descrição').fill('pao do extrato');
  await expect(rows).toHaveCount(1);

  await page.getByRole('button', { name: 'Filtros' }).click();
  expect(await scrollsSideways(page)).toBe(false);
  await page.getByLabel('Tipo').selectOption({ label: 'Receita' });
  await expect(page.getByText('passa pela busca e pelos filtros')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(bread).toBeVisible();

  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(bread).toBeHidden();
  expect(await scrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Voltar ao mês atual' }).click();
  await expect(bread).toBeVisible();
  await context.setOffline(false);
});
