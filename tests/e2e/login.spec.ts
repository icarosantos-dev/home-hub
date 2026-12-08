import { expect, test, type Page } from '@playwright/test';
import {
  E2E_MEMBER_EMAIL,
  E2E_NEW_PHRASE,
  E2E_TEMP_PHRASE,
  E2E_WRONG_PHRASE,
} from '../../scripts/e2e/config.ts';

/** The `theme-color` of the Grafite theme (its background). */
const DARK_BAR_COLOR = '#0a0b0c';

/** Fills the login form and submits it. */
async function signIn(page: Page, password: string): Promise<void> {
  await page.getByLabel('E-mail').fill(E2E_MEMBER_EMAIL);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

/** The only console errors this flow is expected to cause: the API answering 401 (no session yet, wrong password). */
const EXPECTED_CONSOLE_ERROR =
  /^Failed to load resource: the server responded with a status of 401\b/;

/** Collects everything the strict CSP or the page itself would complain about in a real browser (SEG-03). */
function collectBrowserProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !EXPECTED_CONSOLE_ERROR.test(message.text()))
      problems.push(`console: ${message.text().slice(0, 200)}`);
  });
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  return problems;
}

test('AUTH-01/AUTH-02/TEMA-01: wrong password is refused, the temporary password forces a new one, sign out, back in, and the theme sticks', async ({
  page,
}) => {
  const problems = collectBrowserProblems(page);

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();

  await signIn(page, E2E_WRONG_PHRASE);
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');

  await signIn(page, E2E_TEMP_PHRASE);
  await expect(page.getByRole('heading', { name: 'Crie sua senha' })).toBeVisible();

  await page.getByLabel('Senha atual (temporária)').fill(E2E_TEMP_PHRASE);
  await page.getByLabel('Nova senha', { exact: true }).fill(E2E_NEW_PHRASE);
  await page.getByLabel('Repita a nova senha').fill(E2E_NEW_PHRASE);
  await page.getByRole('button', { name: 'Salvar senha' }).click();

  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await page.getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();

  await signIn(page, E2E_NEW_PHRASE);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();

  // TEMA-01: the chosen theme is saved in the account and is already there on the next first paint.
  await page.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'tema-a');
  await page.getByText('Grafite', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'tema-b');
  // The browser bar follows the theme, so no pink stripe shows on a gray theme.
  const bar = page.locator('meta[name="theme-color"]');
  await expect(bar).toHaveAttribute('content', DARK_BAR_COLOR);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'tema-b');
  await expect(bar).toHaveAttribute('content', DARK_BAR_COLOR);

  expect(problems).toEqual([]);
});
