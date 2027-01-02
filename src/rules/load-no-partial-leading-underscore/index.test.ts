import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/load-no-partial-leading-underscore';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn place url`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  return results[0]!.warnings.map(({ line, column, endColumn, text }) => {
    const [, url, place] = /^Unexpected leading underscore of "(.+)" in (.+) \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${place} ${url}`;
  });
}

describe(RULE, () => {
  it.each([
    ['@use', '@use "_a"\n', ['1:7-8 @use _a']],
    ['a path', '@use "a/_b"\n', ['1:9-10 @use a/_b']],
    ['a parent path', '@use "../_b" as c\n', ['1:10-11 @use ../_b']],
    ['an extension', '@use "_a.sass"\n', ['1:7-8 @use _a.sass']],
    ['a .css file of @use', '@use "_a.css"\n', ['1:7-8 @use _a.css']],
    ['a configuration', '@use "_a" with ($b: "c, _d")\n', ['1:7-8 @use _a']],
    ['@forward', '@forward "a/_b" as c-* hide $d\n', ['1:13-14 @forward a/_b']],
    ['each URL of @import', '@import "_a", b/_c\n', ['1:10-11 @import _a', '1:17-18 @import b/_c']],
    [
      'meta.load-css()',
      '@use "sass:meta"\n+meta.load-css("a/_b")\n',
      ['2:19-20 meta.load-css() a/_b'],
    ],
    ['a subpath of pkg:', '@use "pkg:lib/_a"\n', ['1:15-16 @use pkg:lib/_a']],
    ['a file of a scoped package', '@use "pkg:@s/lib/_a"\n', ['1:18-19 @use pkg:@s/lib/_a']],
    ['a byte order mark', '\uFEFF@use "_a"\n', ['1:7-8 @use _a']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a name with no underscore', '@use "a"\n@forward "b/c_d"\n'],
    ['the file `_`', '@use "dir/_" as a-b\n@use "dir/_.sass" as c\n'],
    ['two underscores', '@use "__a"\n'],
    ['a folder with an underscore', '@use "_a/b"\n'],
    ['an underscore in the alias', '@use "a" as _b\n'],
    ['sass: modules', '@use "sass:math"\n'],
    ['another scheme', '@use "https://a.b/_c" as c\n@use "app:_a" as d\n'],
    ['CSS imports', '@import "_a.css", url(_b), "_c" screen\n'],
    ['a mixin of the project', '+load-css("_a")\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  // Known limit: the URL alone does not tell a folder from a file.
  it('reports a folder whose name starts with an underscore, and follows a disable comment', async () => {
    expect(await reports('@use "_shared"\n')).toEqual(['1:7-8 @use _shared']);
    expect(await reports(`@use "_shared" // stylelint-disable-line ${RULE}\n`)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('follows a disable comment', async () => {
    expect(await reports(`@use "_a" // stylelint-disable-line ${RULE}\n`)).toEqual([]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '@use "_a"\n',
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
