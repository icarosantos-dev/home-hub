import { ESLint } from 'eslint';
import { describe, expect, it, vi } from 'vitest';

// The first ESLint run loads the whole config and can pass 5 s when the machine is busy.
vi.setConfig({ testTimeout: 30_000 });

/** Lints a snippet as if it lived at `filePath` and returns the messages of the security bans only. */
async function bans(code: string, filePath: string): Promise<string[]> {
  const [result] = await new ESLint().lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === 'no-restricted-syntax')
    .map((message) => message.message);
}

const WORKER_FILE = 'src/worker/services/example.ts';
const CLIENT_FILE = 'src/client/features/example.tsx';

describe('SEG-01: SQL is never built from text', () => {
  it.each([
    ['an interpolated template string', 'db.prepare(`SELECT * FROM users WHERE id = ${id}`);'],
    ['a concatenation', "db.prepare('SELECT * FROM users WHERE id = ' + id);"],
    ['an interpolated template in exec', 'db.exec(`DELETE FROM ${table}`);'],
    ['sql.raw', 'sql.raw(userText);'],
  ])('refuses %s in the Worker', async (_name, code) => {
    expect(await bans(code, WORKER_FILE)).not.toEqual([]);
  });

  it.each([
    [
      'a plain string with bound values',
      "db.prepare('SELECT * FROM users WHERE id = ?').bind(id);",
    ],
    [
      'a multi-line template without interpolation',
      'db.prepare(`SELECT id\n FROM users WHERE id = ?`).bind(id);',
    ],
  ])('allows %s', async (_name, code) => {
    expect(await bans(code, WORKER_FILE)).toEqual([]);
  });
});

describe('SEG-03: text never becomes HTML or code', () => {
  it.each([
    ['innerHTML', 'element.innerHTML = text;'],
    ['outerHTML', 'element.outerHTML = text;'],
    ['insertAdjacentHTML', "element.insertAdjacentHTML('beforeend', text);"],
    ['document.write', 'document.write(text);'],
    ['eval', 'eval(text);'],
    ['new Function', 'new Function(text);'],
  ])('refuses %s', async (_name, code) => {
    expect(await bans(code, CLIENT_FILE)).not.toEqual([]);
  });

  it('refuses dangerouslySetInnerHTML', async () => {
    const code =
      'export const View = (props: { text: string }) => <p dangerouslySetInnerHTML={{ __html: props.text }} />;';
    expect(await bans(code, CLIENT_FILE)).not.toEqual([]);
  });
});
