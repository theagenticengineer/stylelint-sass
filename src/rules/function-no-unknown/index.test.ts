import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';
import { RECENT_CSS_FUNCTIONS } from '../../utils/css-functions.js';

const { version } = createRequire(import.meta.url)('stylelint/package.json') as { version: string };
const RULE = 'sass/function-no-unknown';

/**
 * Lints `.sass` source with the rule alone.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @returns The Stylelint result of the source
 */
async function lint(code: string, options: unknown = true) {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: options } },
  });
  return results[0]!;
}

/**
 * Lists the reports as `line:column-endColumn name`.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @returns One line per report
 */
async function reports(code: string, options: unknown = true): Promise<string[]> {
  const { warnings } = await lint(code, options);
  return warnings.map(({ line, column, endColumn, text }) => {
    const name = /^Unexpected unknown function "(.+)" \(/.exec(text)?.[1];
    return `${line}:${column}-${endColumn} ${name}`;
  });
}

describe(RULE, () => {
  it('accepts the recent CSS functions on each supported Stylelint', async () => {
    const code = [...RECENT_CSS_FUNCTIONS].map((name) => `.a\n  top: ${name}(1)\n`).join('');
    expect(await reports(code)).toEqual([]);
  });

  it.runIf(Number(version.split('.')[0]) >= 18)(
    'takes each recent function from the list of the installed Stylelint',
    async () => {
      const { results } = await stylelint.lint({
        code: [...RECENT_CSS_FUNCTIONS].map((name) => `a { top: ${name}(1); }`).join('\n'),
        config: { rules: { 'function-no-unknown': true } },
      });
      expect(results[0]!.warnings).toEqual([]);
    },
  );

  it.each([
    ['a misspelled CSS function', '.a\n  width: clac(1px)\n', ['2:10-14 clac']],
    [
      'a misspelled function of @font-face',
      '@font-face\n  src: tehc(variations)\n',
      ['2:8-12 tehc'],
    ],
    [
      'a call after a url() with parentheses',
      '.a\n  --x: url(a(b)c.png) clac(1px)\n',
      ['2:23-27 clac'],
    ],
    [
      'a call after a url() with parentheses at two depths',
      '.a\n  --x: url(a(b(c))d) clac(1px) url(e) clac(1px)\n',
      ['2:22-26 clac', '2:39-43 clac'],
    ],
    [
      'a call after a url() in a url()',
      '.a\n  --x: url(url(abcdef)) clac(1px)\n',
      ['2:25-29 clac'],
    ],
    [
      'a call in a function with a name that ends with url',
      '.a\n  --x: my-url(foo(1))\n',
      ['2:8-14 my-url', '2:15-18 foo'],
    ],
    ['a call beside an @import of CSS', '@import "a.css"\n.a\n  top: clac(1px)\n', ['3:8-12 clac']],
    ['a call inside a CSS function', '.a\n  width: calc(1px + mni(1px, 2px))\n', ['2:21-24 mni']],
    ['a call inside an unknown call', '.a\n  width: foo(bar(1))\n', ['2:10-13 foo', '2:14-17 bar']],
    ['a Sass function in another case', '.a\n  color: Darken(red, 5%)\n', ['2:10-16 Darken']],
    ['a name as the author wrote it', '.a\n  width: my_gap(1)\n', ['2:10-16 my_gap']],
    ['a Sass variable', '$a: clac(1px)\n', ['1:5-9 clac']],
    ['a map value', '$a: (b: clac(1px))\n', ['1:9-13 clac']],
    ['@return', '@function f()\n  @return clac(1px)\n', ['2:11-15 clac']],
    ['an argument of a mixin', '+m(clac(1px))\n', ['1:4-8 clac']],
    [
      'an argument of a module function',
      '@use "lib"\n.a\n  top: lib.f(clac(1px))\n',
      ['3:14-18 clac'],
    ],
    ['a default of a parameter', '=m($a: clac(1px))\n  top: $a\n', ['1:8-12 clac']],
    ['@if', '@if foo(1)\n  @debug 1\n', ['1:5-8 foo']],
    ['an interpolation', '.a\n  width: calc(#{clac(1px)} + 1px)\n', ['2:17-21 clac']],
    ['a nested property', '.a\n  font:\n    size: clac(1px)\n', ['3:11-15 clac']],
    ['a custom property', '.a\n  --x: clac(1px)\n', ['2:8-12 clac']],
    ['a custom property beside an interpolation', '.a\n  --x: #{$a} clac(1px)\n', ['2:14-18 clac']],
    [
      'sass() in a custom property, which Sass keeps',
      '.a\n  --x: if(sass(true): 1; else: 2)\n',
      ['2:11-15 sass'],
    ],
    ['text that Sass keeps', '.a\n  width: -webkit-calc(clac(1px))\n', ['2:23-27 clac']],
    [
      'a value of the CSS if()',
      '.a\n  top: if(sass($a): clac(1px); else: 1px)\n',
      ['2:21-25 clac'],
    ],
    ['a value on two lines', '$a: (b: 1,\n  c: clac(1px))\n', ['2:6-10 clac']],
    ['a namespace that no @use loads', '.a\n  top: math.div(1px, 2)\n', ['2:8-16 math.div']],
    [
      'a namespace with - for the _ of its @use',
      '@use "lib" as m_t\n.a\n  top: m-t.f(1) m_t.f(1)\n',
      ['3:8-13 m-t.f'],
    ],
    [
      'a name beside sass:math as *',
      '@use "sass:math" as *\n.a\n  top: dvi(1px, 2)\n',
      ['3:8-11 dvi'],
    ],
    ['a name beside a CSS @import', '@import "a.css", url(b)\n.a\n  top: foo(1)\n', ['3:8-11 foo']],
    ['a byte order mark', '\uFEFF$a: clac(1px)\n', ['1:5-9 clac']],
    ['a percentage selector above', '@keyframes k\n  50%\n    top: clac(1px)\n', ['3:10-14 clac']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['CSS functions', '.a\n  width: min(1px, calc(1px + var(--x)))\n  background: url(a.png)\n'],
    ['a CSS function in another case', '.a\n  color: RGB(0 0 0)\n'],
    ['a vendor prefix', '.a\n  background: -webkit-linear-gradient(red, blue)\n'],
    ['a plain CSS function', '.a\n  width: --gap(1)\n'],
    ['global Sass functions', '.a\n  top: map-get($m, a)\n  color: darken(red, 5%) if($a, b, c)\n'],
    ['old names of filters', '.a\n  filter: alpha(opacity=50)\n'],
    ['a function of the file', '@function my-gap($n)\n  @return $n\n.a\n  top: my_gap(1)\n'],
    [
      'a function that a later line defines',
      '.a\n  top: gap(1)\n@function gap($n)\n  @return $n\n',
    ],
    ['a loaded module', '@use "sass:math"\n@use "lib" as l\n.a\n  top: math.div(1px, 2) l.f(1)\n'],
    ['sass:math as *', '@use "sass:math" as *\n.a\n  top: div(1px, 2)\n'],
    [
      'the conditions of if()',
      '.a\n  top: if(sass($a): 1px; media(print) and supports(top: 1px): 3px; else: 2px)\n',
    ],
    ['an interpolated name', '.a\n  top: foo-#{$x}(1)\n  --y: a#{$x}(1) #{$x}(1)\n'],
    [
      'a string and a comment',
      '.a\n  content: "foo(1)" /* bar(1) */ // baz(1)\n  --x: "foo(1)" /* bar(1) */\n',
    ],
    ['the conditions of a CSS @import', '@import "a.css" layer(b) supports(foo(1))\n'],
    ['a function of the file with _', '@function my_gap($n)\n  @return $n\n.a\n  top: my-gap(1)\n'],
    ['a vendor prefix that no list holds', '.a\n  top: -webkit-new(1)\n'],
    ['parentheses inside a url()', '.a\n  --x: url(a(b)/foo(1))\n'],
    ['a recent CSS function in another case', '.a\n  top: TECH(1)\n'],
    ['an interpolation in a comment', '/* #{foo(1)} */\n.a\n  top: 0\n'],
    [
      'parentheses at two depths inside a url()',
      '.a\n  --x: url(a(b(c))d(e)) url(url(a)/f(1)) url(f(1))\n',
    ],
    ['the text of a url() in capitals', '.a\n  --x: URL(a/foo(1))\n'],
    ['the text of a url()', '.a\n  --x: url(a.b/foo(1))\n'],
    ['an old filter', '.a\n  filter: progid:DXImageTransform.Microsoft.gradient(a=1)\n'],
    [
      'a missing interpolation, which another rule reports',
      '@function gap($n)\n  @return $n\n.a\n  --x: gap(1) darken(red, 5%)\n',
    ],
    ['a test of @supports', '@supports (width: new-size(1px))\n  .a\n    top: 0\n'],
    ['a file with `as *` on a module', '@use "lib" as *\n.a\n  top: foo(1)\n'],
    ['a file with @import', '@import "lib"\n.a\n  top: foo(1)\n'],
    ['a file with @import inside a rule', '.a\n  @import "lib"\n  top: foo(1)\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const { results } = await stylelint.lint({
      files: resolve(import.meta.dirname, '../../__tests__/fixtures', file),
      config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('follows ignoreFunctions, with names and patterns', async () => {
    const code = '.a\n  top: foo(1) my-bar(1) lib.f(1) baz(1)\n';
    expect(await reports(code, [true, { ignoreFunctions: ['foo', '/^my-/', /^lib\./] }])).toEqual([
      '2:34-37 baz',
    ]);
  });

  it.each([[[true, { ignoreFunctions: [1] }]], ['always']])('refuses %j', async (options) => {
    expect((await lint('.a\n  top: foo(1)\n', options)).invalidOptionWarnings).toHaveLength(1);
  });

  it('follows a disable comment', async () => {
    expect(await reports(`.a\n  top: foo(1) // stylelint-disable-line ${RULE}\n`)).toEqual([]);
  });

  it('is on in recommended, and the core rule is off', () => {
    expect(recommended.rules).toMatchObject({ [RULE]: true, 'function-no-unknown': null });
  });
});
