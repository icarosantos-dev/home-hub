import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CheckDocsInput {
  /** Text of docs/02-requisitos.md, the source of truth for requirement ids. */
  requirementsText: string;
  /** Markdown documents to check, by repository-relative posix path. */
  documents: Record<string, string>;
  /** Test sources whose `it('ID: ...')` names are checked, by path. */
  testSources: Record<string, string>;
  /** Every file in the repository (tracked or not ignored), as posix paths. */
  existingPaths: ReadonlySet<string>;
  /** Cited paths that are planned but do not exist yet (shrinks as phases land). */
  plannedPaths: ReadonlySet<string>;
}

const REQUIREMENT_DEFINITION = /\*\*([A-Z]{2,5}-\d{2})\*\*/g;
const REQUIREMENT_CITATION = /\b([A-Z]{2,5})-(\d{2})(?:\.\.(\d{2}))?\b/g;
const MARKDOWN_LINK = /\]\(([^)\s]+)\)/g;
const BACKTICK_PATH = /`([A-Za-z0-9_./-]+\.(?:md|ts|tsx|json|jsonc|yml|yaml|html))`/g;
const PLACEHOLDER_PATH = /AAAA|MM-DD/;

/** Collects every requirement id defined in the requirements document. */
function collectDefinedIds(requirementsText: string): Set<string> {
  return new Set([...requirementsText.matchAll(REQUIREMENT_DEFINITION)].map((match) => match[1]!));
}

/** Lists the ids cited in a text; for a range like FIN-01..05 only both ends are checked. */
function collectCitedIds(text: string, knownPrefixes: ReadonlySet<string>): string[] {
  const cited: string[] = [];
  for (const [, prefix, start, end] of text.matchAll(REQUIREMENT_CITATION)) {
    if (!knownPrefixes.has(prefix!)) continue;
    cited.push(`${prefix}-${start}`);
    if (end !== undefined) cited.push(`${prefix}-${end}`);
  }
  return cited;
}

/** Reports cited requirement ids that the requirements document does not define. */
function checkRequirementIds(
  sources: Record<string, string>,
  definedIds: ReadonlySet<string>,
): string[] {
  const prefixes = new Set([...definedIds].map((id) => id.split('-')[0]!));
  return Object.entries(sources).flatMap(([file, text]) =>
    collectCitedIds(text, prefixes)
      .filter((id) => !definedIds.has(id))
      .map((id) => `${file}: unknown requirement id ${id}`),
  );
}

/** Tells whether a path cited in a document resolves to an existing file. */
function pathExists(cited: string, documentPath: string, existingPaths: ReadonlySet<string>): boolean {
  if (!cited.includes('/')) {
    return [...existingPaths].some((file) => path.posix.basename(file) === cited);
  }
  const candidates = [cited, `docs/${cited}`, path.posix.join(path.posix.dirname(documentPath), cited)];
  return candidates.some((candidate) => existingPaths.has(candidate));
}

/** Tells whether a link target is an existing file or a directory that holds files. */
function linkTargetExists(resolved: string, existingPaths: ReadonlySet<string>): boolean {
  if (existingPaths.has(resolved)) return true;
  const directoryPrefix = resolved.endsWith('/') ? resolved : `${resolved}/`;
  return [...existingPaths].some((file) => file.startsWith(directoryPrefix));
}

/** Reports markdown links and backtick paths in one document that point to nothing. */
function checkReferences(
  documentPath: string,
  text: string,
  input: CheckDocsInput,
): string[] {
  const problems: string[] = [];
  for (const [, target] of text.matchAll(MARKDOWN_LINK)) {
    const filePart = target!.split('#')[0]!;
    if (filePart === '' || /^[a-z]+:/.test(filePart)) continue;
    const resolved = path.posix.join(path.posix.dirname(documentPath), filePart);
    if (!linkTargetExists(resolved, input.existingPaths)) problems.push(`${documentPath}: link to missing file "${filePart}"`);
  }
  for (const [, cited] of text.matchAll(BACKTICK_PATH)) {
    if (PLACEHOLDER_PATH.test(cited!) || input.plannedPaths.has(cited!)) continue;
    if (!pathExists(cited!, documentPath, input.existingPaths)) {
      problems.push(`${documentPath}: cited path "${cited}" does not exist`);
    }
  }
  return problems;
}

/** Flags planned paths that exist now, forcing the planned list to shrink instead of rot. */
function checkPlannedPaths(input: CheckDocsInput): string[] {
  return [...input.plannedPaths]
    .filter((planned) => pathExists(planned, '', input.existingPaths))
    .map((planned) => `planned path "${planned}" exists now: remove it from the planned list`);
}

/** Runs every documentation consistency rule and returns the problems found (GER-08). */
export function checkDocs(input: CheckDocsInput): string[] {
  const definedIds = collectDefinedIds(input.requirementsText);
  const referenceProblems = Object.entries(input.documents).flatMap(([file, text]) =>
    checkReferences(file, text, input),
  );
  return [
    ...referenceProblems,
    ...checkPlannedPaths(input),
    ...checkRequirementIds({ ...input.documents, ...input.testSources }, definedIds),
  ];
}

/** Lists repository files (tracked, or untracked and not ignored) as posix paths. */
function listRepositoryFiles(): string[] {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  });
  return output.split('\n').filter((file) => file !== '');
}

/** Reads the given files into a path → text map. */
function readTexts(files: string[]): Record<string, string> {
  return Object.fromEntries(files.map((file) => [file, readFileSync(file, 'utf8')]));
}

/** CLI entry: checks the real repository and exits non-zero when anything is inconsistent. */
function main(): void {
  const files = listRepositoryFiles();
  const isTemporaryReference = (file: string) => file.startsWith('docs/temp/');
  const documentFiles = files.filter(
    (file) => file.endsWith('.md') && (file.startsWith('docs/') || file === 'CLAUDE.md') && !isTemporaryReference(file),
  );
  const testFiles = files.filter((file) => /\.test\.tsx?$/.test(file));
  const planned = JSON.parse(readFileSync('scripts/planned-paths.json', 'utf8')) as string[];
  const problems = checkDocs({
    requirementsText: readFileSync('docs/02-requisitos.md', 'utf8'),
    documents: readTexts(documentFiles),
    testSources: readTexts(testFiles),
    existingPaths: new Set(files),
    plannedPaths: new Set(planned),
  });
  if (problems.length > 0) {
    process.stderr.write(`${problems.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write('check:docs ok\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
