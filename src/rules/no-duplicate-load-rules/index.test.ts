import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/no-duplicate-load-rules': true },
};

async function lint(code: string) {
  const result = await stylelint.lint({ code, config });
  return result.results[0]!;
}

describe('sass/no-duplicate-load-rules', () => {
  // BAD cases — should report

  it('rejects duplicate @use of the same module', async () => {
    const result = await lint('@use "variables"\n@use "mixins"\n@use "variables"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects duplicate @forward of the same module', async () => {
    const result = await lint('@forward "colors"\n@forward "typography"\n@forward "colors"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects same module with different aliases', async () => {
    const result = await lint('@use "colors" as c\n@use "colors" as clr');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects duplicate built-in module load', async () => {
    const result = await lint('@use "sass:math"\n@use "sass:color"\n@use "sass:math"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects duplicate @import of the same file', async () => {
    const result = await lint(
      '@import "legacy/helpers"\n@import "legacy/grid"\n@import "legacy/helpers"',
    );
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects same module with and without file extension', async () => {
    const result = await lint('@use "variables"\n@use "variables.sass"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  it('rejects bare @use and @use with with() of the same module', async () => {
    const result = await lint('@use "config"\n@use "config" with ($primary: #036)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-load-rules');
  });

  // GOOD cases — should NOT report

  it('accepts different modules loaded once each', async () => {
    const result = await lint(
      '@use "sass:math"\n@use "sass:color"\n@use "variables"\n@use "mixins"',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts @use and @forward of the same module', async () => {
    const result = await lint('@use "colors" as c\n@forward "colors"');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts same filename in different directories', async () => {
    const result = await lint('@use "base/reset"\n@use "utils/reset"');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts multiple distinct @use statements', async () => {
    const code = [
      '@use "sass:math"',
      '@use "variables" as vars',
      '@use "mixins" as mx',
      '@use "config"',
    ].join('\n');
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts @use with with() configuration', async () => {
    const result = await lint('@use "config" with ($primary: #036, $border-radius: 4px)');
    expect(result.warnings).toHaveLength(0);
  });
});

describe('sass/no-duplicate-load-rules, each URL', () => {
  /**
   * Lints a text and lists its reports.
   *
   * @param code - A stylesheet of the indented syntax
   * @returns The reports, as `line:column-endColumn url`
   */
  async function reports(code: string) {
    const { warnings, parseErrors } = await lint(code);
    expect(parseErrors).toEqual([]);
    return warnings.map((w) => `${w.line}:${w.column}-${w.endColumn} ${/'(.+)'/.exec(w.text)![1]}`);
  }

  it.each([
    ['a later URL of a list', '@import "a", "b"\n@import "b"\n', ['2:10-11 b']],
    ['a URL twice in one list', '@import "a", "b", "a"\n', ['1:20-21 a']],
    ['each URL of a list', '@import a, b\n@import b, a.sass\n', ['2:9-10 b', '2:12-18 a.sass']],
    ['a comment with quotes', '@use /* "b" */ "a"\n@use "a" as c\n', ['2:7-8 a']],
    ['a CSS file', '@import "a.css"\n@import "b", "a.css"\n', ['2:14-21 a.css']],
    [
      'a CSS file with url()',
      '@import "a.css"\n@import url(a.css)\n@import url( \'a.css\' )\n',
      ['2:9-19 a.css', '3:9-23 a.css'],
    ],
    [
      'a CSS file with one query',
      '@import "a.css" print\n@import "a.css"  print\n',
      ['2:9-23 a.css'],
    ],
    [
      'a CSS file with no query after one',
      '@import "a.css" print\n@import "a.css"\n',
      ['2:9-16 a.css'],
    ],
    [
      'a CSS file with one query of a list',
      '@import "a.css" screen, print\n@import "a.css" tv, PRINT\n@import "a.css" tv,print\n',
      ['3:9-25 a.css'],
    ],
    ['a CSS file with URL()', '@import URL(a.css)\n@import "a.css"\n', ['2:9-16 a.css']],
    [
      'the third load of a CSS file',
      '@import "a.css" tv\n@import "a.css" print\n@import "a.css" tv\n',
      ['3:9-19 a.css'],
    ],
    [
      'a query with other spaces',
      '@import "a.css" (width:1px)\n@import "a.css" (width: 1px)\n',
      ['2:9-29 a.css'],
    ],
    [
      'a CSS file after a query on two lines',
      '@import "a.css" supports(top:\n  0)\n@import "a.css"\n',
      ['3:9-16 a.css'],
    ],
    [
      'a CSS file with a // comment',
      '@import "a.css" // keep last\n@import "a.css" // x, y\n',
      ['2:9-16 a.css'],
    ],
    [
      'a CSS file with a /* */ comment',
      '@import "a.css" /* x */ tv /* y */\n@import "a.css" tv\n',
      ['2:9-19 a.css'],
    ],
    [
      'a query before a comment',
      '@import "a.css" tv\n@import "a.css" tv // a, b\n',
      ['2:9-19 a.css'],
    ],
    [
      'a CSS file with no space before the query',
      '@import "a.css"tv\n@import "a.css" tv\n',
      ['2:9-19 a.css'],
    ],
    [
      'a url() with no space before the query',
      '@import url(a.css)tv\n@import url(a.css) tv\n',
      ['2:9-22 a.css'],
    ],
    [
      'a computed url()',
      '@import url(#{f($b, c, 1)}/x.css)\n@import url(#{f($b, c, 1)}/x.css)\n',
      ['2:9-34 #{f($b, c, 1)}/x.css'],
    ],
    ['a url() with a string', '@import url("a.css") tv\n@import "a.css" tv\n', ['2:9-19 a.css']],
    [
      'a url() with a scheme',
      '@import url(http://a/b.css)\n@import url(http://a/b.css)\n',
      ['2:9-28 http://a/b.css'],
    ],
    [
      'a query after a media feature',
      '@import "a.css" (width: 1px), tv\n@import "a.css" tv\n',
      ['2:9-19 a.css'],
    ],
    [
      'a query before a computed one',
      '@import "a.css" tv, #{$q}\n@import "a.css" tv\n',
      ['2:9-19 a.css'],
    ],
    [
      'one query of two',
      '@import "a.css" tv\n@import "a.css" print\n@import "a.css" print\n',
      ['3:9-22 a.css'],
    ],
    ['a URL with an escape', '@use "a\\62"\n@use "ab" as c\n', ['2:7-9 ab']],
    [
      'a CSS file with URL() and a string',
      '@import "a.css"\n@import URL("a.css")\n',
      ['2:9-21 a.css'],
    ],
    [
      'one layer with other spaces',
      '@import "a.css" layer(b)  tv\n@import "a.css" layer( b ) tv\n',
      ['2:9-30 a.css'],
    ],
    [
      'a CSS file with an escape',
      '@import "a\\62.css"\n@import "a\\62.css"\n',
      ['2:9-19 a\\62.css'],
    ],
    ['a .css file of @use', '@use "a"\n@use "a.css" as b\n', ['2:7-12 a.css']],
    ['a .scss file', '@use "a"\n@use "a.scss" as b\n', ['2:7-13 a.scss']],
    [
      'a CSS file in one layer',
      '@import "a.css" layer(b) tv, print\n@import "a.css" layer(b) tv, print\n',
      ['2:9-35 a.css'],
    ],
    [
      'a URL that Sass computes',
      '@import "#{$a}.css"\n@import "#{$a}.css"\n',
      ['2:9-20 #{$a}.css'],
    ],
    [
      'a URL at the end of a line after a byte order mark',
      '\ufeff@import "a"\n@import "b", "a"\n',
      ['2:15-16 a'],
    ],
    ['a URL twice in the line of a byte order mark', '\ufeff@import "a", "a"\n', ['1:15-16 a']],
    ['a file after a byte order mark', '\ufeff@use "a"\n@use "a" as b\n', ['2:7-8 a']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a CSS file with two queries', '@import "a.css" screen\n@import "a.css" print\n'],
    ['a CSS file with a query and none', '@import "a.css"\n@import "a.css" print\n'],
    [
      'a CSS file in a layer and none',
      '@import "a.css" layer(b) tv, print\n@import "a.css" print\n',
    ],
    [
      'a CSS file with two computed queries',
      '@import "a.css" #{f(1, 2)}\n@import "a.css" #{f(3, 2)}\n',
    ],
    [
      'a CSS file with supports() and none',
      '@import "a.css" supports(top: 0) tv, print\n@import "a.css" print\n',
    ],
    [
      'a CSS file in a LAYER and none',
      '@import "a.css" LAYER(b) tv, print\n@import "a.css" print\n',
    ],
    ['a query on two lines', '@import "a.css" supports(top:\n  0)\n@import "b.css"\n'],
    ['a computed layer and none', '@import "a.css" #{$layer} tv, print\n@import "a.css" print\n'],
    [
      'two queries with one comment',
      '@import "a.css" print // one, two\n@import "a.css" tv // three, two\n',
    ],
    [
      'two files with one computed part',
      '@import url(#{f($b, c, 1)}/x.css)\n@import url(#{f($b, c, 1)}/y.css)\n',
    ],
    [
      'two media features with one part',
      '@import "a.css" (width: f(1, 2))\n@import "a.css" (width: f(3, 2))\n',
    ],
    ['a Sass file beside url()', '@import "a"\n@import url(a)\n'],
    ['two URLs with an escaped quote', '@use "a\\"b" as c\n@use "a\\"c" as d\n'],
    ['a CSS file beside a Sass file', '@import "a"\n@import "a.css"\n'],
    ['a string of the configuration', '@use "a" with ($x: "b")\n@use "b"\n'],
    ['@import beside @use', '@use "a"\n@import "a"\n'],
    [
      'meta.load-css() twice',
      '@use "sass:meta"\n.a\n  +meta.load-css("a")\n.b\n  +meta.load-css("a")\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });
});

describe('sass/no-duplicate-load-rules, on plain CSS', () => {
  /**
   * Lints a text with the parser of PostCSS and lists its reports.
   *
   * @param code - A stylesheet of CSS
   * @returns The reports, as `line:column-endColumn url`
   */
  async function reports(code: string) {
    const rules = { 'sass/no-duplicate-load-rules': true };
    const { results } = await stylelint.lint({
      code,
      config: { plugins: ['./src/index.ts'], rules },
    });
    return results[0]!.warnings.map(
      (w) => `${w.line}:${w.column}-${w.endColumn} ${/'(.+)'/.exec(w.text)![1]}`,
    );
  }

  it.each([
    ['a file twice', '@import "a.css";\n@import "a.css";\n', ['2:9-16 a.css']],
    [
      'a file twice after a byte order mark',
      '\ufeff@import "a.css";\n@import "a.css";\n',
      ['2:9-16 a.css'],
    ],
    ['url() after a string', "@import 'a.css';\n@import url(a.css);\n", ['2:9-19 a.css']],
    ['URL() in capitals', '@import "a.css";\n@import URL(a.css);\n', ['2:9-19 a.css']],
    ['a string in url()', '@import url( "a.css" );\n@import "a.css";\n', ['2:9-16 a.css']],
    [
      'a query beside a comment',
      '@import "a.css" tv, print /* a */;\n@import "a.css" print /* b, tv */;\n',
      ['2:9-22 a.css'],
    ],
    [
      'parentheses in the string of url()',
      '@import url("a?b=(c)");\n@import url( \'a?b=(c)\' );\n',
      ['2:9-25 a?b=(c)'],
    ],
    ['a comment before the URL', '@import "a.css";\n@import/* b */"a.css"', ['2:15-22 a.css']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['two media', '@import "a.css" tv;\n@import "a.css" print;\n'],
    ['two files', '@import "a.css";\n@import url(b.css);\n'],
    ['two files with parentheses', '@import url("a?(b)c");\n@import url("a?(b)d");\n'],
    ['an `@import` with no URL', '@import;\n@import;\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });
});
