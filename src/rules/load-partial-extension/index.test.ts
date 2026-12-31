import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

const RULE = 'sass/load-partial-extension';

/**
 * Lists the reports as `line:column-endColumn message`.
 *
 * @param code - The `.sass` source
 * @param option - `never` or `always`
 * @returns One line per report
 */
async function reports(code: string, option = 'never'): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: option } },
  });
  return results[0]!.warnings.map(
    ({ line, column, endColumn, text }) =>
      `${line}:${column}-${endColumn} ${text.replace(` (${RULE})`, '')}`,
  );
}

describe(`${RULE}: never`, () => {
  it.each([
    ['.sass', '@use "a.sass"\n', ['1:8-13 Unexpected extension ".sass" in @use']],
    [
      '.scss',
      '@forward "a/_b.scss" show $c\n',
      ['1:15-20 Unexpected extension ".scss" in @forward'],
    ],
    ['a name with a dot', '@use "a.b.sass"\n', ['1:10-15 Unexpected extension ".sass" in @use']],
    [
      'an alias and a configuration',
      '@use "a.sass" as b with ($c: "d.sass")\n',
      ['1:8-13 Unexpected extension ".sass" in @use'],
    ],
    [
      'each URL of @import',
      '@import "a.sass", b.scss\n',
      [
        '1:11-16 Unexpected extension ".sass" in @import',
        '1:20-25 Unexpected extension ".scss" in @import',
      ],
    ],
    [
      'meta.load-css()',
      '@use "sass:meta"\n+meta.load-css("a.sass")\n',
      ['2:18-23 Unexpected extension ".sass" in meta.load-css()'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['no extension', '@use "a"\n@forward "b/_c"\n@use "d.e"\n'],
    ['.css', '@use "a.css"\n@import "b.css"\n'],
    ['a name that would end with .css', '@use "a.css.sass"\n'],
    ['sass: modules', '@use "sass:math"\n'],
    ['another scheme', '@use "https://a.b/c.sass"\n@use "app:a.sass" as d\n'],
    [
      'pkg:, where the package can need it',
      '@use "pkg:lib/dist/lib.sass"\n@forward "pkg:@s/lib/a.scss"\n',
    ],
    ['a longer word after the dot', '@use "a.sassy" as b\n'],
    ['two Sass extensions', '@use "a.sass.sass" as b\n@use "a.scss.sass" as c\n'],
    ['a name that is an extension', '@use "dir/.sass" as b\n@import ".scss"\n'],
    ['CSS imports', '@import url(a.sass), "https://a.b/c.sass", "d.sass" screen\n'],
    ['the text of a configuration', '@use "a" with ($b: "c.sass")\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  // Known limit: the URL alone does not tell that a.scss stands beside a.sass.
  it('follows a disable comment on the URL of one of two files', async () => {
    expect(await reports(`@use "a.sass" // stylelint-disable-line ${RULE}\n`)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const { results } = await stylelint.lint({
      files: resolve(import.meta.dirname, '../../__tests__/fixtures', file),
      config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: 'never' } },
    });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('is the setting of recommended', () => {
    expect(recommended.rules).toMatchObject({ [RULE]: 'never' });
  });
});

describe(`${RULE}: always`, () => {
  it('reports each URL with no extension', async () => {
    const code = '@use "a"\n@forward "b/_c"\n@import "d.e", "f.sass"\n';
    expect(await reports(code, 'always')).toEqual([
      '1:7-8 Expected an extension in @use',
      '2:11-15 Expected an extension in @forward',
      '3:10-13 Expected an extension in @import',
    ]);
  });

  // `ui` can be a folder, and `ui/index.sass` is its file.
  it('reports a folder, and accepts its index file', async () => {
    expect(await reports('@use "ui"\n', 'always')).toEqual(['1:7-9 Expected an extension in @use']);
    expect(await reports('@use "ui/index.sass"\n', 'always')).toEqual([]);
  });

  it('reports a longer word after the dot', async () => {
    expect(await reports('@use "a.sassy" as b\n', 'always')).toHaveLength(1);
  });

  it('accepts an extension, a sass: module and a package', async () => {
    const code =
      '@use "a.sass"\n@use "b.css"\n@use "c.scss"\n@use "sass:math"\n@use "pkg:lib"\n@use "pkg:lib/a"\n';
    expect(await reports(code, 'always')).toEqual([]);
  });
});

it('refuses another option', async () => {
  const { results } = await stylelint.lint({
    code: '@use "a.sass"\n',
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
  });
  expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  expect(results[0]!.warnings).toEqual([]);
});
