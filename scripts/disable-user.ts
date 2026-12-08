import { fileURLToPath } from 'node:url';
import { buildDisableUserSql } from './accounts';
import { readOption, runSql, targetFlag } from './run-d1';

/**
 * CLI entry (run by the owner on their own machine; AUTH-06):
 * `pnpm exec tsx scripts/disable-user.ts --email <e-mail> [--remote]`.
 * Disables the account and deletes all of its sessions in the same run.
 */
function main(): void {
  const args = process.argv.slice(2);
  runSql(buildDisableUserSql(readOption(args, '--email') ?? '', new Date()), targetFlag(args));
  process.stdout.write('account disabled and sessions ended\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
