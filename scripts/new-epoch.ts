import { fileURLToPath } from 'node:url';
import { readOption, runSql, targetFlag } from './run-d1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Builds the SQL that gives the database a new epoch, so every device starts over (docs/04 › Época do banco). */
export function buildNewEpochSql(epoch: string): string {
  if (!UUID.test(epoch)) throw new Error('The epoch must be a UUID');
  return `UPDATE sync_counter SET epoch = '${epoch}';`;
}

/**
 * CLI entry (run by the owner after a Time Travel restore): `pnpm exec tsx scripts/new-epoch.ts [--db <name>] [--remote]`.
 * Without it the devices keep the old cursor and skip the changes made after the restore.
 */
function main(): void {
  const args = process.argv.slice(2);
  const epoch = crypto.randomUUID();
  runSql(buildNewEpochSql(epoch), targetFlag(args), undefined, readOption(args, '--db'));
  process.stdout.write(`new epoch: ${epoch}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
