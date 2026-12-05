import { describe, expect, it } from 'vitest';
import { findNonNoreplyAuthors } from './check-commit-authors';

describe('findNonNoreplyAuthors', () => {
  it('GER-07: accepts GitHub noreply addresses', () => {
    const commits = [{ sha: 'aaaaaaa', email: '123+user@users.noreply.github.com' }];

    expect(findNonNoreplyAuthors(commits)).toEqual([]);
  });

  it('GER-07: returns only the sha of commits with any other e-mail', () => {
    const commits = [
      { sha: 'aaaaaaa', email: '123+user@users.noreply.github.com' },
      { sha: 'bbbbbbb', email: 'pessoa@example.com' },
    ];

    expect(findNonNoreplyAuthors(commits)).toEqual(['bbbbbbb']);
  });

  it('GER-07: does not accept a look-alike domain', () => {
    const commits = [{ sha: 'ccccccc', email: 'x@evil-users.noreply.github.com.example.org' }];

    expect(findNonNoreplyAuthors(commits)).toEqual(['ccccccc']);
  });

  it('GER-07: never includes the e-mail in the result', () => {
    const commits = [{ sha: 'ddddddd', email: 'pessoa@example.com' }];

    expect(JSON.stringify(findNonNoreplyAuthors(commits))).not.toMatch(/pessoa/);
  });
});
