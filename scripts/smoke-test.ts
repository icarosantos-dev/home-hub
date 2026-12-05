import { fileURLToPath } from 'node:url';

export interface SmokeObservation {
  healthStatus: number;
  healthBody: string;
  pageStatus: number;
  pageContentType: string;
}

const EXPECTED_HEALTH_BODY = '{"status":"ok"}';

/**
 * Judges what the deployed app answered and returns problems as short messages.
 * Messages carry status codes only: the CI log is public, so no URL or body content (SEG-07).
 * Security header checks (SEG-10) arrive with the CSP in phase 1b.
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
  return problems;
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
  };
}

/** Attempts and pause between them: a freshly deployed version may take a few seconds to answer. */
const SMOKE_ATTEMPTS = 4;
const SMOKE_RETRY_DELAY_MS = 5000;

/** Observes and judges the deployment, retrying while it is not healthy yet; returns the last problems. */
async function runSmokeWithRetries(baseUrl: string): Promise<string[]> {
  let problems: string[] = ['not attempted'];
  for (let attempt = 1; attempt <= SMOKE_ATTEMPTS && problems.length > 0; attempt += 1) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, SMOKE_RETRY_DELAY_MS));
    try {
      problems = evaluateSmoke(await observeDeployment(baseUrl));
    } catch {
      problems = ['request error'];
    }
  }
  return problems;
}

/** CLI entry: reads PROD_URL, prints only ok/failed plus status codes, exits non-zero on failure. */
async function main(): Promise<void> {
  const baseUrl = process.env.PROD_URL;
  if (!baseUrl) {
    process.stderr.write('smoke test failed: PROD_URL is missing\n');
    process.exit(1);
  }
  const problems = await runSmokeWithRetries(baseUrl);
  if (problems.length > 0) {
    process.stderr.write(`smoke test failed: ${problems.join('; ')}\n`);
    process.exit(1);
  }
  process.stdout.write('smoke test ok\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
