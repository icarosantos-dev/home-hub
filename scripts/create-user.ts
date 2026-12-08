import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  assertValidEmail,
  buildCreateUserSql,
  generateTemporaryPassword,
  pickMemberColor,
  sqlString,
  type HouseholdChoice,
} from './accounts';
import { queryRows, readOption, runSql, targetFlag } from './run-d1';

/** Reads a key from the environment or the local, git-ignored .env.prod file. */
function readConfig(key: string): string {
  if (process.env[key]) return process.env[key];
  const line = readFileSync('.env.prod', 'utf8')
    .split('\n')
    .find((candidate) => candidate.startsWith(`${key}=`));
  const value = line?.slice(key.length + 1).trim();
  if (!value) throw new Error(`Missing config key: ${key} (see docs/15-configuracao-local.md)`);
  return value;
}

/** Decides between creating the household and joining an existing one, from the flags. */
function readHousehold(args: string[]): HouseholdChoice {
  const existingId = readOption(args, '--household');
  if (existingId) return { kind: 'existing', id: existingId };
  if (args.includes('--new-household')) {
    return {
      kind: 'new',
      timezone: readConfig('HOUSEHOLD_TIMEZONE'),
      currency: readConfig('HOUSEHOLD_CURRENCY'),
    };
  }
  throw new Error('Use --new-household or --household <id>');
}

/** Colors already used by the members of the household, so the new member gets a different one. */
function usedColors(household: HouseholdChoice, target: '--remote' | '--local'): string[] {
  if (household.kind === 'new') return [];
  const rows = queryRows<{ color: string }>(
    `SELECT color FROM users WHERE household_id = ${sqlString(household.id)}`,
    target,
  );
  return rows.map((row) => row.color);
}

/**
 * CLI entry (run by the owner on their own machine; AUTH-05):
 * `pnpm exec tsx scripts/create-user.ts --email <e-mail> --name <name> (--new-household | --household <id>) [--remote]`.
 * Prints the temporary password once; nothing about the member is stored in the repository.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const target = targetFlag(args);
  const household = readHousehold(args);
  const password = generateTemporaryPassword();
  const plan = await buildCreateUserSql({
    email: assertValidEmail(readOption(args, '--email') ?? ''),
    displayName: readOption(args, '--name') ?? '',
    password,
    color: pickMemberColor(usedColors(household, target)),
    household,
  });
  runSql(plan.sql, target);
  process.stdout.write(`household id: ${plan.householdId}\ntemporary password: ${password}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
