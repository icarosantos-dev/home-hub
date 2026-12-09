import { expect, test, type Page } from '@playwright/test';
import { E2E_MEMBER_EMAIL, E2E_NEW_PHRASE, E2E_TEMP_PHRASE } from '../../scripts/e2e/config.ts';

/** Signs the test member in; handles the very first login (temporary password) too. */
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

test('PWA-01: after one visit, the installed app opens again with no connection, on the home and on a deep link', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible({
    timeout: 15_000,
  });

  await page.goto('/compras');
  await expect(page.getByRole('heading', { name: 'Compras' })).toBeVisible({ timeout: 15_000 });
});

test('PWA-01: with a connection that never answers (weak signal), the app still opens from what the device remembers', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  // The phone says it is online, but the server never answers: requests hang instead of failing.
  await context.route('**/api/**', () => new Promise(() => undefined));
  await page.reload();

  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible({
    timeout: 15_000,
  });
});
