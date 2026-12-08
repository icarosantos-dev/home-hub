import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('public/', () => {
  it('SEG-11: holds no markdown, because everything in public/ is served to the internet', () => {
    const markdownFiles = readdirSync('public', { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.md'),
    );

    expect(markdownFiles).toEqual([]);
  });
});
