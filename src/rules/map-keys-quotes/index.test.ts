import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/map-keys-quotes';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The place and the text of each report
 */
async function lint(setting: unknown, code: string, syntax: stylelint.CustomSyntax = customSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  const [result] = results;
  expect(result!.invalidOptionWarnings).toEqual([]);
  return result!.warnings.map(({ line, column, endLine, endColumn, text }) => {
    const place = `${line}:${column}-${endLine === line ? '' : `${endLine}:`}${endColumn}`;
    return `${place} ${text.replace(` (${RULE})`, '')}`;
  });
}

const text = (key: string): string => `Expected quotes around the map key "${key}"`;

describe(RULE, () => {
  // Each row: the code, the reports as the place and the key.
  it.each([
    ['two keys', '$m: (Helvetica: 14px, Arial: 25px)\n', ['1:6-15 Helvetica', '1:23-28 Arial']],
    ['one key', '$m: (a: 1)\n', ['1:6-7 a']],
    ['a key beside a quoted one', '$m: ("a": 1, b: 2)\n', ['1:14-15 b']],
    ['a key with an interpolation', '$m: (a-#{$b}: 1)\n', ['1:6-13 a-#{$b}']],
    ['a key that is an interpolation', '$m: (#{$b}: 1)\n', ['1:6-11 #{$b}']],
    ['a key with a hyphen or a low line', '$m: (--a_b: 1)\n', ['1:6-11 --a_b']],
    ['a key with a letter past ASCII', '$m: (\u00e9t\u00e9: 1)\n', ['1:6-9 \u00e9t\u00e9']],
    ['a nested map', '$m: ("a": (b: 1))\n', ['1:12-13 b']],
    ['a value of a list', '$m: ("a": 1 2 (b: 1))\n', ['1:16-17 b']],
    ['a map over lines', '$m: (\n  a: 1,\n  // x\n  b: 2,\n)\n', ['2:3-4 a', '4:3-4 b']],
    ['a comment beside a key', '$m: (/* x */ a /* y */: 1)\n', ['1:14-15 a']],
    ['+', 'a\n  +m((a: 1))\n', ['2:7-8 a']],
    ['@include', 'a\n  @include m($b: (a: 1))\n', ['2:19-20 a']],
    ['a call', 'a\n  b: map.get((a: 1), "a")\n', ['2:15-16 a']],
    ['@return', '@function f()\n  @return (a: 1)\n', ['2:12-13 a']],
    ['@each', '@each $a, $b in (a: 1)\n  c\n    d: e\n', ['1:18-19 a']],
    ['a default', '=m($a: (b: 1))\n  c: d\n', ['1:9-10 b']],
    ['@use', '@use "a" with ($b: (c: 1))\n', ['1:21-22 c']],
    ['a name of a color', '$m: (red: 1, "b": 2)\n', ['1:6-9 red']],
    ['a name of a color with a capital', '$m: (Red: 1)\n', ['1:6-9 Red']],
    ['a number', '$m: (1: 1, 2px: 2)\n', []],
    ['null and booleans', '$m: (null: 1, true: 2, false: 3)\n', []],
    ['a variable', '$m: ($a: 1)\n', []],
    ['a list', '$m: (a b: 1, (c, d): 2)\n', []],
    ['an operation and a call', '$m: (a + b: 1, f(x): 2)\n', []],
    ['an escape', '$m: (a\\.b: 1)\n', []],
    ['another text', '$m: (url(x): 1, !important: 2)\n', []],
    ['a hexadecimal color', '$m: (#fff: 1)\n', []],
    ['a name in a map of colors', '$m: (red: 1, #fff: 2, a: 3)\n', ['1:23-24 a']],
    ['a name beside a variable', '$m: (red: 1, $a: 2)\n', []],
    ['a name beside the old if()', '$m: (red: 1, if($a, b, c): 2)\n', []],
    ['a name beside a call', '$m: (red: 1, rgb(1, 2, 3): 2)\n', []],
    ['a list with no key', '$m: (a, b)\n', []],
    ['@media and @supports', '@media (width: 1px)\n  @supports (a: b)\n    c\n      d: e\n', []],
    ['the names of with', '@use "a" with ($b: c)\n', []],
  ])('reads %s', async (_, code, reports) => {
    const expected = reports.map((report) => {
      const [place, key] = report.split(' ') as [string, string];
      return `${place} ${text(key)}`;
    });
    expect(await lint('always', code)).toEqual(expected);
  });

  // Each row: the map, the key that reads it, and the same value with quotes.
  it.each([
    ['a', 'a', '"a"', 'a'],
    ['a', '"a"', '"a"', '"a"'],
    ['a-#{1 + 1}', 'a-2', '"a-#{1 + 1}"', 'a-2'],
    ['#{"b"}', 'b', '"#{"b"}"', 'b'],
    ['red', 'red', '"red"', '"red"'],
  ])('gives the same value for %s and %s', (key, read, quotedKey, quotedRead) => {
    const code = (name: string, by: string): string =>
      `@use "sass:map"\n$m: (${name}: 1)\n@each $k, $v in $m\n  .b\n    c: #{$k} map.get($m, ${by})\n`;
    for (const sass of [sass1, sass2]) {
      const { css } = compile(sass, code(key, read));
      expect(css).toMatch(/c: \S+ 1;/);
      expect(compile(sass, code(quotedKey, quotedRead)).css).toBe(css);
    }
  });

  it('reads another key for an escape and for a name beside a color', () => {
    const code = (key: string, read: string): string =>
      `@use "sass:map"\n$m: (${key}: 1)\na\n  b: map.get($m, ${read}) c\n`;
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code('a\\.b', 'a\\.b')).css).toContain('b: 1 c');
      expect(compile(sass, code('"a\\.b"', 'a\\.b')).css).toContain('b: c');
      expect(compile(sass, code('red', '#f00')).css).toContain('b: 1 c');
      expect(compile(sass, code('"red"', '#f00')).css).toContain('b: c');
    }
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n$m: (a: 1)\n</style>\n';
    expect(await lint('always', block, html)).toEqual([`2:6-7 ${text('a')}`]);
  });

  it.each([[true], ['never']])('rejects the option %j', async (setting) => {
    const { results } = await stylelint.lint({
      code: 'a\n  b: c\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
