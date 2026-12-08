/** Shared by the E2E server, the Playwright config and the tests: one place for every fixed value. */
export const E2E_PORT = 4173;
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;

/** Own local D1 files, apart from `pnpm dev`, so a test run never touches the owner's data and always starts clean. */
export const E2E_STATE_DIR = '.wrangler/e2e';

/** The member the seed creates: generic values only, and the password is a temporary one (AUTH-02). */
export const E2E_MEMBER_EMAIL = 'membro-a@example.com';
export const E2E_MEMBER_NAME = 'Membro A';
export const E2E_TEMP_PHRASE = 'senha-temporaria-de-teste';
export const E2E_NEW_PHRASE = 'frase-nova-para-o-teste-e2e';
export const E2E_WRONG_PHRASE = 'frase-errada-para-o-teste';

/** Generic app identity: the real name, colors and domain never reach the build, screenshots or traces (CLAUDE.md rule 3). */
export const E2E_APP_ENV = {
  APP_NAME: 'App de Teste',
  APP_SHORT_NAME: 'Teste',
  APP_DESCRIPTION: 'Aplicativo de teste',
  APP_THEME_COLOR: '#f3e8ee',
  APP_BACKGROUND_COLOR: '#f3e8ee',
  APP_DEFAULT_THEME: 'tema-a',
} as const;
