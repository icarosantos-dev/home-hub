import type { SYNC_TABLES } from '../../../shared/schemas/sync';
import { CLIENT_SCHEMA_HEADER, CLIENT_SCHEMA_VERSION } from '../../../shared/schema-version';

const UNAUTHORIZED = 401;
const CONFLICT = 409;
const UPGRADE_REQUIRED = 426;
const JSON_TYPE = 'application/json';

/** A mutation as it travels: the server validates it strictly, so the client only has to build it faithfully. */
export interface PushMutation {
  id: string;
  table: (typeof SYNC_TABLES)[number];
  op: 'upsert' | 'delete';
  record?: Record<string, unknown>;
  recordId?: string;
}

/** One row as the server sends it. */
export interface ServerRow {
  id: string;
  server_seq: number;
  created_at: string;
  client_updated_at: string;
  deleted_at?: string | null;
  [column: string]: unknown;
}

/** One page of GET /api/sync (docs/05). */
export interface ChangesPage {
  cursor: number;
  epoch: string;
  changes: Record<string, ServerRow[]>;
  hasMore: boolean;
}

/** The server's answer for one mutation of a batch. */
export interface MutationResult {
  id: string;
  status: 'applied' | 'ignored' | 'rejected';
  error?: { code: string };
  current?: ServerRow | null;
}

/**
 * Why a call did not give an answer. Everything that is not a clear "sign in again", "update the app" or "start
 * over" is treated as the server being away: no answer, 429, 5xx, a Cloudflare page. The queue is kept (SEG-08).
 */
export type Failure =
  { kind: 'unauthorized' } | { kind: 'outdated' } | { kind: 'offline'; status?: number };

export type PullOutcome = { kind: 'ok'; page: ChangesPage } | { kind: 'resync' } | Failure;
export type PushOutcome = { kind: 'ok'; results: MutationResult[]; epoch: string } | Failure;

/** What an answer's status says on its own, or null when the status is a success to be read. */
function failureOf(response: Response): Failure | null {
  if (response.status === UNAUTHORIZED) return { kind: 'unauthorized' };
  if (response.status === UPGRADE_REQUIRED) return { kind: 'outdated' };
  return response.ok ? null : { kind: 'offline', status: response.status };
}

/** Reads a JSON body, or undefined when it is not JSON (an HTML error page, for instance). */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Tells whether a value has the shape of a page of changes. */
function isPage(value: unknown): value is ChangesPage {
  const page = value as Partial<ChangesPage> | null;
  return (
    typeof page === 'object' &&
    page !== null &&
    typeof page.cursor === 'number' &&
    typeof page.epoch === 'string' &&
    typeof page.hasMore === 'boolean' &&
    typeof page.changes === 'object' &&
    page.changes !== null
  );
}

/** Tells whether a value has the shape of the answer to a batch. */
function isPushAnswer(value: unknown): value is { results: MutationResult[]; epoch: string } {
  const answer = value as { results?: unknown; epoch?: unknown } | null;
  return (
    typeof answer === 'object' &&
    answer !== null &&
    Array.isArray(answer.results) &&
    typeof answer.epoch === 'string'
  );
}

/** GET /api/sync: one page of what changed after `since` (SYNC-01). Failures become outcomes, never exceptions. */
export async function getSync(since: number): Promise<PullOutcome> {
  try {
    const response = await fetch(`/api/sync?since=${since}`, {
      credentials: 'same-origin',
      headers: { [CLIENT_SCHEMA_HEADER]: String(CLIENT_SCHEMA_VERSION) },
    });
    if (response.status === CONFLICT) return { kind: 'resync' };
    const failure = failureOf(response);
    if (failure !== null) return failure;
    const body = await readJson(response);
    return isPage(body) ? { kind: 'ok', page: body } : { kind: 'offline' };
  } catch {
    return { kind: 'offline' };
  }
}

/** POST /api/sync: sends up to 10 queued mutations and reads one result for each (SYNC-01). */
export async function postSync(mutations: PushMutation[]): Promise<PushOutcome> {
  try {
    const response = await fetch('/api/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': JSON_TYPE,
        [CLIENT_SCHEMA_HEADER]: String(CLIENT_SCHEMA_VERSION),
      },
      body: JSON.stringify({ mutations }),
    });
    const failure = failureOf(response);
    if (failure !== null) return failure;
    const body = await readJson(response);
    return isPushAnswer(body) ? { kind: 'ok', ...body } : { kind: 'offline' };
  } catch {
    return { kind: 'offline' };
  }
}
