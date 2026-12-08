import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { buildCreateUserSql, MEMBER_COLORS } from '../accounts.ts';
import { runSql } from '../run-d1.ts';
import {
  E2E_APP_ENV,
  E2E_MEMBER_EMAIL,
  E2E_MEMBER_NAME,
  E2E_PORT,
  E2E_STATE_DIR,
  E2E_TEMP_PHRASE,
} from './config.ts';

/** Runs a pnpm command with the generic app identity, so nothing real reaches the build. */
function pnpm(args: string[]): void {
  execFileSync('pnpm', args, { stdio: 'inherit', env: { ...process.env, ...E2E_APP_ENV } });
}

/** Starts from an empty database: no leftover sessions, and the failure counters are reset. */
function prepareDatabase(): Promise<void> {
  rmSync(E2E_STATE_DIR, { recursive: true, force: true });
  pnpm([
    'exec',
    'wrangler',
    'd1',
    'migrations',
    'apply',
    'home-hub',
    '--local',
    '--persist-to',
    E2E_STATE_DIR,
  ]);
  return seedMember();
}

/** Creates the one test member, still on the temporary password (so the forced change is part of the flow). */
async function seedMember(): Promise<void> {
  const plan = await buildCreateUserSql({
    email: E2E_MEMBER_EMAIL,
    displayName: E2E_MEMBER_NAME,
    password: E2E_TEMP_PHRASE,
    color: MEMBER_COLORS[0],
    household: { kind: 'new', timezone: 'America/Sao_Paulo', currency: 'BRL' },
  });
  runSql(plan.sql, '--local', E2E_STATE_DIR);
}

/**
 * Entry of Playwright's webServer: fresh database, production-like build with generic values, then the preview
 * server (the Worker running in workerd with the strict CSP and `_headers`), kept in the foreground.
 */
async function main(): Promise<void> {
  await prepareDatabase();
  pnpm(['exec', 'vite', 'build', '--mode', 'e2e']);
  const server = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--mode', 'e2e', '--port', String(E2E_PORT), '--strictPort'],
    { stdio: 'inherit', env: { ...process.env, ...E2E_APP_ENV } },
  );
  server.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => server.kill(signal));
}

await main();
