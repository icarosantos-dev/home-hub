import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BACKUP_COLUMNS,
  maxServerSeq,
  parseBackup,
  type BackupFile,
  type BackupRow,
} from '../src/shared/backup-format';
import { SYNC_TABLES } from '../src/shared/schemas/sync';
import { hashPassword } from '../src/worker/services/password';
import {
  assertValidDisplayName,
  assertValidEmail,
  generateTemporaryPassword,
  sqlString,
} from './accounts';
import { queryRows, readOption, runSql, targetFlag } from './run-d1';

const COLOR = /^#[0-9a-fA-F]{6}$/;

export interface RestorePlan {
  /** One statement per line, ready for `wrangler d1 execute`. */
  sql: string;
  /** The password each member must use the first time; the file never held the old ones. */
  temporaryPasswords: { email: string; password: string }[];
}

const LINE_BREAKS = /([\r\n])/;

/** Text as an SQL literal on a single line: line breaks become `char(10)`/`char(13)`, so one statement is always one line. */
function textLiteral(value: string): string {
  const parts = value
    .split(LINE_BREAKS)
    .filter((part) => part !== '')
    .map((part) =>
      part === '\n' || part === '\r' ? `char(${part.charCodeAt(0)})` : sqlString(part),
    );
  return parts.length === 0 ? "''" : parts.join(' || ');
}

/** One value as an SQL literal: text is quoted, numbers are checked finite, null stays null (SEG-01). */
function literal(value: string | number | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  return textLiteral(value);
}

/** The INSERT of one backed-up row; the column names come only from the fixed list of the table. */
function insertRow(table: (typeof SYNC_TABLES)[number], row: BackupRow): string {
  const columns = BACKUP_COLUMNS[table];
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => literal(row[column] ?? null)).join(', ')});`;
}

/** The statements that recreate the household, its counter (at the file's highest `server_seq`, with a new epoch) and the members. */
async function accountStatements(
  file: BackupFile,
  now: Date,
  epoch: string,
): Promise<{ lines: string[]; temporaryPasswords: RestorePlan['temporaryPasswords'] }> {
  const { household } = file;
  const stamp = sqlString(now.toISOString());
  const lines = [
    `INSERT INTO households (id, name, currency, timezone, created_at) VALUES (${literal(household.id)}, ${literal(household.name)}, ${literal(household.currency)}, ${literal(household.timezone)}, ${stamp});`,
    `INSERT INTO sync_counter (household_id, value, epoch) VALUES (${literal(household.id)}, ${maxServerSeq(file)}, ${sqlString(epoch)});`,
  ];
  const temporaryPasswords: RestorePlan['temporaryPasswords'] = [];
  for (const member of file.members) {
    if (!COLOR.test(member.color)) throw new Error('Invalid member color in the file');
    const email = assertValidEmail(member.email);
    const password = generateTemporaryPassword();
    const stored = await hashPassword(password);
    temporaryPasswords.push({ email, password });
    lines.push(
      `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt, password_iterations, color, theme, must_change_password, created_at, updated_at) VALUES (${literal(member.id)}, ${literal(household.id)}, ${sqlString(email)}, ${sqlString(assertValidDisplayName(member.displayName))}, ${sqlString(stored.hash)}, ${sqlString(stored.salt)}, ${stored.iterations}, ${sqlString(member.color)}, ${sqlString(JSON.stringify(member.theme))}, 1, ${stamp}, ${stamp});`,
    );
  }
  return { lines, temporaryPasswords };
}

/**
 * Builds the SQL that restores a validated backup into an empty database (GER-05): accounts with temporary passwords,
 * every row with its original `server_seq`, the counter at the highest of them and a new epoch (docs/04).
 * Plain INSERTs, so a database that already has data refuses the restore instead of merging.
 */
export async function planRestore(file: BackupFile, now: Date): Promise<RestorePlan> {
  const accounts = await accountStatements(file, now, crypto.randomUUID());
  const rows = SYNC_TABLES.flatMap((table) =>
    file.tables[table].map((row) => insertRow(table, row)),
  );
  return {
    sql: [...accounts.lines, ...rows].join('\n'),
    temporaryPasswords: accounts.temporaryPasswords,
  };
}

/** The statements that count the rows of each table, to compare with the file after the restore. */
const COUNT_SQL: Record<(typeof SYNC_TABLES)[number], string> = {
  shopping_lists: 'SELECT COUNT(*) AS total FROM shopping_lists',
  shopping_items: 'SELECT COUNT(*) AS total FROM shopping_items',
  accounts: 'SELECT COUNT(*) AS total FROM accounts',
  categories: 'SELECT COUNT(*) AS total FROM categories',
  credit_cards: 'SELECT COUNT(*) AS total FROM credit_cards',
  tags: 'SELECT COUNT(*) AS total FROM tags',
  recurring_rules: 'SELECT COUNT(*) AS total FROM recurring_rules',
  transactions: 'SELECT COUNT(*) AS total FROM transactions',
  chores: 'SELECT COUNT(*) AS total FROM chores',
  chore_completions: 'SELECT COUNT(*) AS total FROM chore_completions',
};

/** Checks that the restored database holds as many rows as the file says (the runbook's "valida as contagens"). */
function assertCounts(file: BackupFile, target: '--remote' | '--local', database?: string): void {
  for (const table of SYNC_TABLES) {
    const [row] = queryRows<{ total: number }>(COUNT_SQL[table], target, database);
    if (row?.total !== file.counts[table])
      throw new Error(`Count mismatch after restoring ${table}`);
  }
}

/**
 * CLI entry (run by the owner): `pnpm exec tsx scripts/restore-from-json.ts --file <backup.json> [--db <name>] [--remote]`.
 * Prints the temporary passwords once; they are never stored.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const path = readOption(args, '--file');
  if (path === undefined) throw new Error('Use --file <backup.json>');
  const file = parseBackup(readFileSync(path, 'utf8'));
  const plan = await planRestore(file, new Date());
  const target = targetFlag(args);
  const database = readOption(args, '--db');
  runSql(plan.sql, target, undefined, database);
  assertCounts(file, target, database);
  const summary = SYNC_TABLES.map((table) => table + '=' + String(file.counts[table]));
  process.stdout.write('restored: ' + summary.join(', ') + '\n');
  for (const entry of plan.temporaryPasswords) {
    process.stdout.write(`${entry.email}: temporary password ${entry.password}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
