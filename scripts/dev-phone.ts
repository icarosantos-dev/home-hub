import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Port the dev server listens on while the tunnel is open. */
const DEV_PORT = 5173;
const MAIL_KEY = 'DEV_TUNNEL_ALLOWED_MAIL';
const LOOKS_LIKE_MAIL = /^[^\s@]{1,64}@[^\s@.]{1,255}\.[^\s@]{1,255}$/;

export interface TunnelOptions {
  port: number;
  allowedMail: string;
}

/**
 * Builds the `cloudflared` quick-tunnel arguments, restricted to one e-mail.
 * Refuses to build an open tunnel; errors name the key only, never the value.
 */
export function buildTunnelArgs({ port, allowedMail }: TunnelOptions): string[] {
  if (!LOOKS_LIKE_MAIL.test(allowedMail)) {
    throw new Error(
      `Missing or invalid config key: ${MAIL_KEY} (see docs/15-configuracao-local.md)`,
    );
  }
  return ['tunnel', '--url', `http://localhost:${port}`, '--allowed-mail', allowedMail];
}

/** Reads the allowed e-mail from the environment or the local, git-ignored .env.dev. */
function readAllowedMail(): string {
  if (process.env[MAIL_KEY]) return process.env[MAIL_KEY];
  const line = readFileSync('.env.dev', 'utf8')
    .split('\n')
    .find((candidate) => candidate.startsWith(`${MAIL_KEY}=`));
  return line?.slice(MAIL_KEY.length + 1).trim() ?? '';
}

/** Stops the child processes when the user presses Ctrl+C, so the temporary tunnel disappears. */
function stopOnExit(children: ChildProcess[]): void {
  process.on('SIGINT', () => {
    children.forEach((child) => child.kill());
    process.exit(0);
  });
}

/** CLI entry: starts the dev server and a temporary HTTPS tunnel to test on a real phone. */
function main(): void {
  const args = buildTunnelArgs({ port: DEV_PORT, allowedMail: readAllowedMail() });
  const devServer = spawn(
    'pnpm',
    ['exec', 'vite', '--mode', 'dev', '--port', String(DEV_PORT), '--strictPort'],
    {
      stdio: 'inherit',
    },
  );
  const tunnel = spawn('cloudflared', args, { stdio: 'inherit' });
  stopOnExit([devServer, tunnel]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
