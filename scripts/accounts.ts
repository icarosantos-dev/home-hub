import { hashPassword } from '../src/worker/services/password';
import { MEMBER_COLORS } from '../src/shared/member-colors';
import { MAX_DISPLAY_NAME_LENGTH } from '../src/shared/schemas/profile';

export { MEMBER_COLORS };

const MAX_EMAIL_LENGTH = 254;
const SIMPLE_EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const CONTROL_CHARACTERS = /\p{Cc}/u;
/** No 0/O/1/l/I: the temporary password is read from a terminal and typed on a phone. */
const READABLE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const PASSWORD_GROUPS = 4;
const PASSWORD_GROUP_LENGTH = 4;
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;
const TIMEZONE_NAME = /^[A-Za-z0-9_+/-]{1,64}$/;
const DEFAULT_THEME = '{"themeId":"tema-a"}';

export type HouseholdChoice =
  { kind: 'new'; timezone: string; currency: string } | { kind: 'existing'; id: string };

export interface CreateUserInput {
  email: string;
  displayName: string;
  password: string;
  color: string;
  household: HouseholdChoice;
}

/** Quotes a value as an SQL text literal. Only used on values validated below or generated here (SEG-01). */
export function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** Normalizes and checks an e-mail; anything outside a plain address is refused (SEG-01). */
export function assertValidEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !SIMPLE_EMAIL.test(email)) {
    throw new Error('Invalid e-mail address');
  }
  return email;
}

/** Trims and checks a display name: 1 to 60 characters, no control characters. */
export function assertValidDisplayName(raw: string): string {
  const name = raw.trim();
  if (name === '' || name.length > MAX_DISPLAY_NAME_LENGTH || CONTROL_CHARACTERS.test(name)) {
    throw new Error('Invalid display name');
  }
  return name;
}

/** Makes a readable temporary password: four groups of four characters, e.g. `Ab3x-Kp9m-...`. */
export function generateTemporaryPassword(): string {
  const picks = crypto.getRandomValues(new Uint8Array(PASSWORD_GROUPS * PASSWORD_GROUP_LENGTH));
  const characters = Array.from(
    picks,
    (byte) => READABLE_CHARACTERS[byte % READABLE_CHARACTERS.length],
  );
  const groups: string[] = [];
  for (let start = 0; start < characters.length; start += PASSWORD_GROUP_LENGTH) {
    groups.push(characters.slice(start, start + PASSWORD_GROUP_LENGTH).join(''));
  }
  return groups.join('-');
}

/** Picks the first fixed color nobody in the household uses; starts over when all are taken (AUTH-04). */
export function pickMemberColor(usedColors: readonly string[]): string {
  return MEMBER_COLORS.find((color) => !usedColors.includes(color)) ?? MEMBER_COLORS[0];
}

/** Checks the household values that end up inside the SQL text (SEG-01). */
function assertSafeHousehold(household: HouseholdChoice): void {
  const valid =
    household.kind === 'existing'
      ? SAFE_ID.test(household.id)
      : CURRENCY_CODE.test(household.currency) && TIMEZONE_NAME.test(household.timezone);
  if (!valid) throw new Error('Invalid household values');
}

/**
 * Builds the SQL that creates a member (and the household with its sync counter when it is new).
 * One statement per line, so it runs the same through `wrangler d1 execute` and in the tests.
 */
export async function buildCreateUserSql(
  input: CreateUserInput,
): Promise<{ sql: string; householdId: string }> {
  const email = assertValidEmail(input.email);
  const displayName = assertValidDisplayName(input.displayName);
  assertSafeHousehold(input.household);
  const stored = await hashPassword(input.password);
  const now = new Date().toISOString();
  const householdId = input.household.kind === 'new' ? crypto.randomUUID() : input.household.id;
  const lines: string[] = [];
  if (input.household.kind === 'new') {
    const { timezone, currency } = input.household;
    lines.push(
      `INSERT INTO households (id, name, currency, timezone, created_at) VALUES (${sqlString(householdId)}, 'Casa', ${sqlString(currency)}, ${sqlString(timezone)}, ${sqlString(now)});`,
      `INSERT INTO sync_counter (household_id, value, epoch) VALUES (${sqlString(householdId)}, 0, ${sqlString(crypto.randomUUID())});`,
    );
  }
  lines.push(
    `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt, password_iterations, color, theme, must_change_password, created_at, updated_at) VALUES (${sqlString(crypto.randomUUID())}, ${sqlString(householdId)}, ${sqlString(email)}, ${sqlString(displayName)}, ${sqlString(stored.hash)}, ${sqlString(stored.salt)}, ${stored.iterations}, ${sqlString(input.color)}, ${sqlString(DEFAULT_THEME)}, 1, ${sqlString(now)}, ${sqlString(now)});`,
  );
  return { sql: lines.join('\n'), householdId };
}

/** Builds the SQL that disables an account and ends all of its sessions at once (AUTH-06). */
export function buildDisableUserSql(rawEmail: string, now: Date): string {
  const email = sqlString(assertValidEmail(rawEmail));
  return [
    `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ${email});`,
    `UPDATE users SET disabled_at = ${sqlString(now.toISOString())}, updated_at = ${sqlString(now.toISOString())} WHERE email = ${email};`,
  ].join('\n');
}
