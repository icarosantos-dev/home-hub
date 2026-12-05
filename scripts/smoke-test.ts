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

/** CLI entry: reads PROD_URL, prints only ok/failed plus status codes, exits non-zero on failure. */
async function main(): Promise<void> {
  const baseUrl = process.env.PROD_URL;
  if (!baseUrl) {
    process.stderr.write('smoke test failed: PROD_URL is missing\n');
    process.exit(1);
  }
  try {
    const problems = evaluateSmoke(await observeDeployment(baseUrl));
    if (problems.length > 0) {
      process.stderr.write(`smoke test failed: ${problems.join('; ')}\n`);
      process.exit(1);
    }
    process.stdout.write('smoke test ok\n');
  } catch {
    process.stderr.write('smoke test failed: request error\n');
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
