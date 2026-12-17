import { env, exports } from 'cloudflare:workers';
import { hashPassword } from '../services/password';
import { createSession } from '../services/sessions';

export const ORIGIN = 'https://app.example.com';
export const GOOD_PHRASE = 'frase-senha-de-exemplo';

export interface SeedOptions {
  id?: string;
  householdId?: string;
  email?: string;
  mustChangePassword?: boolean;
  color?: string;
}

/** Empties every core table so each test starts from a known state. */
export async function resetDatabase(): Promise<void> {
  for (const table of [
    'chore_completions',
    'chores',
    'transactions',
    'recurring_rules',
    'credit_cards',
    'tags',
    'shopping_items',
    'shopping_lists',
    'accounts',
    'categories',
    'sessions',
    'login_attempts',
    'users',
    'sync_counter',
    'households',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
}

/** Inserts a household (if new) and a member whose password is GOOD_PHRASE (fast 1000 iterations). */
export async function seedMember(options: SeedOptions = {}): Promise<string> {
  const id = options.id ?? 'u1';
  const householdId = options.householdId ?? 'h1';
  const stored = await hashPassword(GOOD_PHRASE, 1_000);
  await env.DB.prepare(
    `INSERT OR IGNORE INTO households (id, name, currency, timezone, created_at)
     VALUES (?, 'Casa', 'BRL', 'America/Sao_Paulo', '2026-01-01T00:00:00Z')`,
  )
    .bind(householdId)
    .run();
  await env.DB.prepare(
    `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt,
       password_iterations, color, theme, must_change_password, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{"themeId":"tema-a"}', ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  )
    .bind(
      id,
      householdId,
      options.email ?? 'membro-a@example.com',
      `Membro ${id}`,
      stored.hash,
      stored.salt,
      stored.iterations,
      options.color ?? '#c2185b',
      options.mustChangePassword ? 1 : 0,
    )
    .run();
  return id;
}

/** Opens a session for a seeded member and returns the Cookie header value. */
export async function sessionCookieFor(userId: string): Promise<string> {
  const { token } = await createSession(env.DB, userId, 'teste', new Date());
  return `__Host-session=${token}`;
}

export interface CallOptions {
  cookie?: string;
  origin?: string | null;
  contentType?: string | null;
  rawBody?: string;
  headers?: Record<string, string>;
}

/** Sends a JSON POST to the Worker, same-origin by default. */
export function postJson(
  path: string,
  body: unknown,
  options: CallOptions = {},
): Promise<Response> {
  return sendJson('POST', path, body, options);
}

/** Sends a JSON PATCH to the Worker, same-origin by default. */
export function patchJson(
  path: string,
  body: unknown,
  options: CallOptions = {},
): Promise<Response> {
  return sendJson('PATCH', path, body, options);
}

/** Sends a JSON write of the given method to the Worker. */
function sendJson(
  method: 'POST' | 'PATCH',
  path: string,
  body: unknown,
  options: CallOptions,
): Promise<Response> {
  const headers = new Headers();
  if (options.contentType !== null)
    headers.set('Content-Type', options.contentType ?? 'application/json');
  if (options.origin !== null) headers.set('Origin', options.origin ?? ORIGIN);
  if (options.cookie) headers.set('Cookie', options.cookie);
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);
  return exports.default.fetch(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers,
      body: options.rawBody ?? JSON.stringify(body),
    }),
  );
}

/** Sends a GET to the Worker with an optional session cookie. */
export function getWithCookie(
  path: string,
  cookie?: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const headers = new Headers(extraHeaders);
  if (cookie) headers.set('Cookie', cookie);
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { headers }));
}
