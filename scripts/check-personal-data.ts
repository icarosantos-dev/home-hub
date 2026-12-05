import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface DenylistHit {
  file: string;
  /** 1-based line of the match; 0 when the match is in the file name. */
  line: number;
}

/** Turns the comma-separated PERSONAL_DATA_DENYLIST value into a clean word list. */
export function parseDenylist(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '');
}

/** Escapes regex metacharacters so a denylist word is matched literally. */
function escapeForRegex(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds denylist words in file names and contents, case-insensitively.
 * Returns only file and line, never the word: the CI log is public (GER-07).
 */
export function findDenylistHits(files: Record<string, string>, words: string[]): DenylistHit[] {
  if (words.length === 0) return [];
  const pattern = new RegExp(words.map(escapeForRegex).join('|'), 'i');
  return Object.entries(files).flatMap(([file, text]) => {
    const hits: DenylistHit[] = pattern.test(file) ? [{ file, line: 0 }] : [];
    text.split('\n').forEach((lineText, index) => {
      if (pattern.test(lineText)) hits.push({ file, line: index + 1 });
    });
    return hits;
  });
}

/** Reads PERSONAL_DATA_DENYLIST from the environment, falling back to the local .env.dev file. */
function readRawDenylist(): string | undefined {
  if (process.env.PERSONAL_DATA_DENYLIST) return process.env.PERSONAL_DATA_DENYLIST;
  if (!existsSync('.env.dev')) return undefined;
  const line = readFileSync('.env.dev', 'utf8')
    .split('\n')
    .find((candidate) => candidate.startsWith('PERSONAL_DATA_DENYLIST='));
  return line?.slice('PERSONAL_DATA_DENYLIST='.length);
}

/** Lists the files to scan: staged ones for the pre-commit hook, all repository files otherwise. */
function listFilesToScan(onlyStaged: boolean): string[] {
  const args = onlyStaged
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR']
    : ['ls-files', '--cached', '--others', '--exclude-standard'];
  return execFileSync('git', args, { encoding: 'utf8' })
    .split('\n')
    .filter((file) => file !== '' && !file.endsWith('pnpm-lock.yaml'));
}

/** Reads a file from the index (staged) or the working tree; unreadable/binary files become empty. */
function readFileText(file: string, onlyStaged: boolean): string {
  try {
    return onlyStaged
      ? execFileSync('git', ['show', `:${file}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
      : readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** CLI entry. `--staged` scans the index; `--require-list` fails when the list is empty (CI). */
function main(): void {
  const onlyStaged = process.argv.includes('--staged');
  const words = parseDenylist(readRawDenylist());
  if (words.length === 0) {
    if (process.argv.includes('--require-list')) {
      process.stderr.write('check:personal-data: PERSONAL_DATA_DENYLIST is empty or missing\n');
      process.exit(1);
    }
    process.stdout.write('check:personal-data skipped: no denylist configured\n');
    return;
  }
  const files = Object.fromEntries(
    listFilesToScan(onlyStaged).map((file) => [file, readFileText(file, onlyStaged)]),
  );
  const hits = findDenylistHits(files, words);
  if (hits.length > 0) {
    const report = hits.map((hit) => `${hit.file}:${hit.line}`).join('\n');
    process.stderr.write(`check:personal-data: forbidden word found at\n${report}\n`);
    process.exit(1);
  }
  process.stdout.write('check:personal-data ok\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
