import { env } from 'cloudflare:test';

const MIGRATION_FILES = import.meta.glob('/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** drizzle-kit separates the statements of one migration file with this marker. */
const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

/** Applies every migration file, in name order, to the empty local test database. */
export async function applyAllMigrations(): Promise<void> {
  const files = Object.entries(MIGRATION_FILES).sort(([a], [b]) => a.localeCompare(b));
  for (const [, sql] of files) {
    for (const statement of sql.split(STATEMENT_BREAKPOINT)) {
      if (statement.trim() !== '') await env.DB.prepare(statement).run();
    }
  }
}
