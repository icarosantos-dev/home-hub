import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export interface CommitAuthor {
  sha: string;
  email: string;
}

const NOREPLY_SUFFIX = '@users.noreply.github.com';

/**
 * Returns the short sha of every commit whose author e-mail is not a GitHub noreply address.
 * Only the sha is returned, never the e-mail: the author address is personal data (GER-07).
 */
export function findNonNoreplyAuthors(commits: CommitAuthor[]): string[] {
  return commits
    .filter((commit) => !commit.email.endsWith(NOREPLY_SUFFIX))
    .map((commit) => commit.sha);
}

/** Lists author and committer e-mails of the commits in a git range, with short shas. */
function listCommitAuthors(range: string): CommitAuthor[] {
  const output = execFileSync('git', ['log', '--format=%h %ae %ce', range], { encoding: 'utf8' });
  return output
    .split('\n')
    .filter((line) => line !== '')
    .flatMap((line) => {
      const [sha = '', authorEmail = '', committerEmail = ''] = line.split(' ');
      return [
        { sha, email: authorEmail },
        { sha, email: committerEmail },
      ];
    });
}

/** CLI entry: `tsx scripts/check-commit-authors.ts <range>`; prints only shas on failure. */
function main(): void {
  const range = process.argv[2];
  if (!range) {
    process.stderr.write('usage: check-commit-authors <git-range>\n');
    process.exit(2);
  }
  const offenders = [...new Set(findNonNoreplyAuthors(listCommitAuthors(range)))];
  if (offenders.length > 0) {
    process.stderr.write(
      `commits with a non-noreply author or committer e-mail: ${offenders.join(' ')}\n`,
    );
    process.exit(1);
  }
  process.stdout.write('commit authors ok\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
