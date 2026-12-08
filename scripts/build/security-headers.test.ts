import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildContentSecurityPolicy,
  buildHeadersFile,
  extractInlineScripts,
  hashScript,
} from './security-headers';

const HTML = `<!doctype html><html><head>
<script>var a = 1;</script>
<script type="module" crossorigin src="/assets/app.js"></script>
</head><body><div id="root"></div></body></html>`;

describe('extractInlineScripts', () => {
  it('SEG-03: returns the content of inline scripts and skips scripts with a src', () => {
    expect(extractInlineScripts(HTML)).toEqual(['var a = 1;']);
  });

  it('SEG-03: finds every inline script and returns none for a page without any', () => {
    expect(extractInlineScripts('<script>a()</script><p></p><script>b()</script>')).toEqual([
      'a()',
      'b()',
    ]);
    expect(extractInlineScripts('<p>sem script</p>')).toEqual([]);
  });
});

describe('hashScript', () => {
  it('SEG-03: is the CSP sha256 source of the exact script text', () => {
    const expected = createHash('sha256').update('var a = 1;').digest('base64');

    expect(hashScript('var a = 1;')).toBe(`'sha256-${expected}'`);
  });
});

describe('buildContentSecurityPolicy', () => {
  const policy = buildContentSecurityPolicy([`'sha256-abc='`]);

  it('SEG-03: allows only own scripts plus the hashed inline one, never unsafe-inline', () => {
    expect(policy).toContain("script-src 'self' 'sha256-abc='");
    expect(policy).not.toContain('unsafe-inline');
    expect(policy).not.toContain('unsafe-eval');
  });

  it('SEG-04: forbids framing, plugins, foreign bases and foreign form targets', () => {
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
  });

  it('SEG-07: only the own origin can be reached by fetch, fonts, images and workers', () => {
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("connect-src 'self'");
    expect(policy).toContain("worker-src 'self'");
    expect(policy).toContain("manifest-src 'self'");
  });
});

describe('buildHeadersFile', () => {
  const file = buildHeadersFile(["'sha256-abc='"]);

  it('SEG-10: every static response carries the CSP and the basic security headers', () => {
    expect(file).toMatch(/^\/\*\n/);
    expect(file).toContain('  Content-Security-Policy: ');
    expect(file).toContain('  X-Content-Type-Options: nosniff');
    expect(file).toContain('  Referrer-Policy: no-referrer');
    expect(file).toContain('  Permissions-Policy: ');
  });

  it('PWA: the service worker is never cached long, hashed assets are cached for a year', () => {
    expect(file).toContain('/sw.js\n  Cache-Control: no-cache');
    expect(file).toContain('/assets/*\n  Cache-Control: public, max-age=31536000, immutable');
  });
});
