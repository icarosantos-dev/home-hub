import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOWS_DIR = '.github/workflows';
const FULL_SHA = /^[0-9a-f]{40}$/;

/** Every workflow file with its text. */
function workflows(): { name: string; text: string }[] {
  return readdirSync(WORKFLOWS_DIR)
    .filter((file) => file.endsWith('.yml'))
    .map((file) => ({ name: file, text: readFileSync(join(WORKFLOWS_DIR, file), 'utf8') }));
}

/** The lines of a workflow that are code, trimmed, without comments. */
function codeLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** The `uses:` references of a workflow, as `owner/action@ref`. */
function usesOf(text: string): string[] {
  return codeLines(text)
    .map((line) => line.replace(/^- /, ''))
    .filter((line) => line.startsWith('uses: '))
    .map((line) => line.slice('uses: '.length).split(' ')[0] ?? '');
}

describe('SEG-09: supply chain rules of the workflows', () => {
  it('has workflows to check', () => {
    expect(workflows().length).toBeGreaterThan(0);
  });

  it.each(workflows())('$name pins every action to a full commit SHA', ({ text }) => {
    for (const reference of usesOf(text)) {
      const ref = reference.slice(reference.indexOf('@') + 1);
      expect(FULL_SHA.test(ref), `${reference} is not pinned`).toBe(true);
    }
  });

  it.each(workflows())('$name declares top-level read-only permissions', ({ text }) => {
    const lines = text.split('\n');
    const start = lines.indexOf('permissions:');
    expect(start, 'no top-level permissions block').toBeGreaterThanOrEqual(0);
    expect(lines[start + 1]?.trim()).toBe('contents: read');
    expect(codeLines(text).filter((line) => line.endsWith(': write'))).toEqual([]);
  });

  it.each(workflows())('$name never uses pull_request_target', ({ text }) => {
    expect(codeLines(text).join('\n')).not.toContain('pull_request_target');
  });

  it('keeps Dependabot on for npm and for the actions', () => {
    const text = readFileSync('.github/dependabot.yml', 'utf8');
    expect(text).toContain('package-ecosystem: npm');
    expect(text).toContain('package-ecosystem: github-actions');
  });
});
