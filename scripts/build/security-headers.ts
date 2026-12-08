import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const SCRIPT_OPEN = '<script';
const SCRIPT_CLOSE = '</script>';
const ONE_YEAR_SECONDS = 31_536_000;

/** Returns the text of every inline `<script>` (the ones without a `src`), which the CSP must allow by hash. */
export function extractInlineScripts(html: string): string[] {
  const scripts: string[] = [];
  let cursor = html.indexOf(SCRIPT_OPEN);
  while (cursor !== -1) {
    const openEnd = html.indexOf('>', cursor);
    const close = html.indexOf(SCRIPT_CLOSE, openEnd);
    if (openEnd === -1 || close === -1) break;
    const openingTag = html.slice(cursor, openEnd);
    if (!openingTag.includes(' src=')) scripts.push(html.slice(openEnd + 1, close));
    cursor = html.indexOf(SCRIPT_OPEN, close);
  }
  return scripts;
}

/** The CSP source expression of a script: `'sha256-<base64 of the exact text>'` (SEG-03). */
export function hashScript(script: string): string {
  return `'sha256-${createHash('sha256').update(script).digest('base64')}'`;
}

/** Strict CSP: own origin only, inline scripts only by hash, no framing (SEG-03, SEG-04, SEG-07). */
export function buildContentSecurityPolicy(scriptHashes: string[]): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** The Cloudflare `_headers` file for the static assets, which the Worker never sees (docs/07). */
export function buildHeadersFile(scriptHashes: string[]): string {
  return [
    '/*',
    `  Content-Security-Policy: ${buildContentSecurityPolicy(scriptHashes)}`,
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '',
    '/assets/*',
    `  Cache-Control: public, max-age=${ONE_YEAR_SECONDS}, immutable`,
    '',
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
  ].join('\n');
}

/** Vite plugin: after the client build, writes `_headers` with the hash of the page's inline scripts. */
export function securityHeadersPlugin(): Plugin {
  return {
    name: 'home-hub:security-headers',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page === undefined || page.type !== 'asset') return;
      const html =
        typeof page.source === 'string' ? page.source : new TextDecoder().decode(page.source);
      const hashes = extractInlineScripts(html).map(hashScript);
      this.emitFile({ type: 'asset', fileName: '_headers', source: buildHeadersFile(hashes) });
    },
  };
}
