import { fileURLToPath } from 'node:url';

export interface SmokeObservation {
  healthStatus: number;
  healthBody: string;
  pageStatus: number;
  pageContentType: string;
  /** Value of the `cf-mitigated` header on either response ('' when absent). */
  edgeMitigation: string;
  /** Lower-case security headers seen on the home page and on /api/health. */
  pageSecurityHeaders: Record<string, string>;
  healthSecurityHeaders: Record<string, string>;
}

const EXPECTED_HEALTH_BODY = '{"status":"ok"}';

/** Security headers every answer must carry; `nosniff` must match exactly (SEG-10). */
const REQUIRED_SECURITY_HEADERS: Record<string, string | null> = {
  'content-security-policy': null,
  'x-content-type-options': 'nosniff',
  'referrer-policy': null,
  'strict-transport-security': null,
};

/** Names the required headers that are absent, empty or have the wrong value. */
function findMissingHeaders(headers: Record<string, string>): string[] {
  return Object.entries(REQUIRED_SECURITY_HEADERS)
    .filter(([name, expected]) => {
      const value = headers[name] ?? '';
      return value === '' || (expected !== null && value !== expected);
    })
    .map(([name]) => name);
}

/**
 * Judges what the deployed app answered and returns problems as short messages.
 * Messages carry status codes only: the CI log is public, so no URL or body content (SEG-07).
 * Security headers (SEG-10) are checked by name only, never by value.
 */
export function evaluateSmoke(observation: SmokeObservation): string[] {
  const problems: string[] = [];
  if (observation.healthStatus !== 200) {
    problems.push(`health returned status ${observation.healthStatus}`);
  } else if (observation.healthBody !== EXPECTED_HEALTH_BODY) {
    problems.push('health returned an unexpected body');
  }
  if (observation.pageStatus !== 200) {
    problems.push(`page returned status ${observation.pageStatus}`);
  } else if (!observation.pageContentType.includes('text/html')) {
    problems.push('page is not html');
  }
  for (const name of findMissingHeaders(observation.pageSecurityHeaders)) {
    problems.push(`page is missing header ${name}`);
  }
  for (const name of findMissingHeaders(observation.healthSecurityHeaders)) {
    problems.push(`health is missing header ${name}`);
  }
  return problems;
}

/**
 * Tells whether Cloudflare's own bot protection answered instead of the app.
 * Bot Fight Mode cannot be skipped on the free plan, so GitHub's data-center IPs get challenged:
 * the result says nothing about the app's health and must not trigger a rollback.
 */
export function isBlockedByEdgeProtection(observation: SmokeObservation): boolean {
  const wasChallenged = observation.healthStatus === 403 || observation.pageStatus === 403;
  return observation.edgeMitigation !== '' && wasChallenged;
}

/** Keeps only the required security headers of a response, by lower-case name. */
function pickSecurityHeaders(headers: Headers): Record<string, string> {
  return Object.fromEntries(
    Object.keys(REQUIRED_SECURITY_HEADERS).map((name) => [name, headers.get(name) ?? '']),
  );
}

/** Fetches health and the home page of the deployed app, without ever printing the address. */
async function observeDeployment(baseUrl: string): Promise<SmokeObservation> {
  const health = await fetch(new URL('/api/health', baseUrl));
  const page = await fetch(new URL('/', baseUrl));
  return {
    healthStatus: health.status,
    healthBody: await health.text(),
    pageStatus: page.status,
    pageContentType: page.headers.get('content-type') ?? '',
    edgeMitigation: health.headers.get('cf-mitigated') ?? page.headers.get('cf-mitigated') ?? '',
    pageSecurityHeaders: pickSecurityHeaders(page.headers),
    healthSecurityHeaders: pickSecurityHeaders(health.headers),
  };
}

/** Attempts and pause between them: a freshly deployed version may take a few seconds to answer. */
const SMOKE_ATTEMPTS = 4;
const SMOKE_RETRY_DELAY_MS = 5000;

type SmokeVerdict =
  { kind: 'ok' } | { kind: 'inconclusive' } | { kind: 'failed'; problems: string[] };

/** Observes and judges the deployment once, turning network errors into a failure verdict. */
async function judgeOnce(baseUrl: string): Promise<SmokeVerdict> {
  try {
    const observation = await observeDeployment(baseUrl);
    if (isBlockedByEdgeProtection(observation)) return { kind: 'inconclusive' };
    const problems = evaluateSmoke(observation);
    return problems.length === 0 ? { kind: 'ok' } : { kind: 'failed', problems };
  } catch {
    return { kind: 'failed', problems: ['request error'] };
  }
}

/** Judges the deployment, retrying only real failures while the new version warms up. */
async function runSmokeWithRetries(baseUrl: string): Promise<SmokeVerdict> {
  let verdict: SmokeVerdict = { kind: 'failed', problems: ['not attempted'] };
  for (let attempt = 1; attempt <= SMOKE_ATTEMPTS && verdict.kind === 'failed'; attempt += 1) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, SMOKE_RETRY_DELAY_MS));
    verdict = await judgeOnce(baseUrl);
  }
  return verdict;
}

/** CLI entry: reads PROD_URL, prints only the verdict and status codes; exits non-zero on real failures. */
async function main(): Promise<void> {
  const baseUrl = process.env.PROD_URL;
  if (!baseUrl) {
    process.stderr.write('smoke test failed: PROD_URL is missing\n');
    process.exit(1);
  }
  const verdict = await runSmokeWithRetries(baseUrl);
  if (verdict.kind === 'failed') {
    process.stderr.write(`smoke test failed: ${verdict.problems.join('; ')}\n`);
    process.exit(1);
  }
  const message =
    verdict.kind === 'ok'
      ? 'smoke test ok'
      : 'smoke test inconclusive: challenged by Cloudflare bot protection; run pnpm smoke from a trusted network';
  process.stdout.write(`${message}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
