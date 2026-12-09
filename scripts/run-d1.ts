import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DATABASE_NAME = 'home-hub';

/** `--remote` targets production; without it the local dev database is used. */
export function targetFlag(args: string[]): '--remote' | '--local' {
  return args.includes('--remote') ? '--remote' : '--local';
}

/** Returns the value after a `--name value` pair, or undefined when the flag is absent. */
export function readOption(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

/** Runs SQL through `wrangler d1 execute` using a private temporary file that is always removed; `persistTo` picks another local database folder. */
export function runSql(
  sql: string,
  target: '--remote' | '--local',
  persistTo?: string,
  database: string = DATABASE_NAME,
): void {
  const folder = mkdtempSync(join(tmpdir(), 'home-hub-'));
  const file = join(folder, 'statement.sql');
  try {
    writeFileSync(file, sql, { mode: 0o600 });
    execFileSync(
      'pnpm',
      [
        'exec',
        'wrangler',
        'd1',
        'execute',
        database,
        target,
        ...(persistTo === undefined ? [] : ['--persist-to', persistTo]),
        '--file',
        file,
      ],
      {
        stdio: ['ignore', 'ignore', 'inherit'],
      },
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Runs a read-only query and returns its rows. */
export function queryRows<Row>(
  sql: string,
  target: '--remote' | '--local',
  database: string = DATABASE_NAME,
): Row[] {
  const output = execFileSync(
    'pnpm',
    ['exec', 'wrangler', 'd1', 'execute', database, target, '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const parsed = JSON.parse(output.slice(output.indexOf('['))) as { results: Row[] }[];
  return parsed[0]?.results ?? [];
}
