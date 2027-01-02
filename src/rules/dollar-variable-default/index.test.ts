import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const scss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;
const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/dollar-variable-default';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns Each report
 */
async function lint(setting: unknown, code: string, syntax: stylelint.CustomSyntax = customSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  expect(results[0]!.invalidOptionWarnings).toEqual([]);
  return results[0]!.warnings;
}

/** A module with a variable, and with a mixin that shows it. */
const LIB = '$a: 7\n$-a: 7\n=show\n  c: $a\n';

/** A file that sets a variable of the root, also from an `@import` in a rule. */
const GLOBAL = '$a: 5 !global\n';

/**
 * Writes `!default` at the end of some lines.
 *
 * @param code - The stylesheet
 * @param lines - The lines, from 1
 * @returns The new stylesheet
 */
const withDefault = (code: string, lines: number[]): string =>
  code
    .split('\n')
    .map((line, index) => (lines.includes(index + 1) ? `${line} !default` : line))
    .join('\n');

describe(RULE, () => {
  // Each row: what the variable stands in, the code, and the reported lines. With `!default` on
  // them, the CSS stays the same.
  it.each<[string, string, number[]]>([
    ['the root', '$a: 1\n.x\n  b: $a\n', [1]],
    ['a rule', '.x\n  $a: 1\n  b: $a\n', [2]],
    ['a mixin', '=m\n  $a: 1\n  b: $a\n.x\n  +m\n  +m\n', [2]],
    ['a function', '@function f($n)\n  $a: $n\n  @return $a\n.x\n  b: f(1) f(2)\n', [2]],
    ['@if at the root', '@if true\n  $a: 1\n  .x\n    b: $a\n', [2]],
    ['both branches', '@if false\n  $a: 1\n@else\n  $a: 2\n  .x\n    b: $a\n', [2, 4]],
    ['a rule in a loop', '@each $i in 1 2\n  .x-#{$i}\n    $a: $i\n    b: $a\n', [3]],
    ['@if in a loop', '.x\n  @each $i in 1 2\n    @if true\n      $a: $i\n      b: $a\n', [4]],
    ['@media', '@media print\n  $a: 1\n  .x\n    b: $a\n', [2]],
    ['a nested property', '.x\n  font:\n    $a: 1px\n    size: $a\n', [3]],
    ['a content block', '=m\n  @content\n.x\n  +m\n    $a: 1\n    b: $a\n', [5]],
    ['the first of two', '$a: 1\n$a: 2\n.x\n  b: $a\n', [1]],
    ['a rule beside another', '.x\n  $a: 1\n  b: $a\n.y\n  $a: 2\n  b: $a\n', [2, 5]],
    ['the root below a rule', '.x\n  $a: 1\n  b: $a\n$a: 2\n.y\n  b: $a\n', [2, 4]],
    ['a rule above the root variable', '.x\n  $a: 1\n  b: $a\n$a: 2 !default\n', [2]],
    ['a loop variable of another loop', '@each $a in 1 2\n  .x\n    b: $a\n$a: 3\n', [4]],
    ['a parameter of another mixin', '=m($a)\n  b: $a\n$a: 3\n.x\n  +m(1)\n', [3]],
    ['a value with !important', '$a: 1 !important\n.x\n  b: $a\n', [1]],
    ['a name with _', '$a_b: 1\n.x\n  b: $a-b\n', [1]],
    ['a module', '@use "lib"\n$a: 1\n.x\n  b: $a\n  +lib.show\n', [2]],
    ['sass:math after as *', '@use "sass:math" as *\n$a: 1\n.x\n  b: $a\n', [2]],
    ['an @import of CSS', '@import "a.css"\n$a: 1\n.x\n  b: $a\n', [2]],
    ['an @import below', '$a: 1\n@import "lib"\n.x\n  b: $a\n', [1]],
    [
      'a content block that runs twice',
      '=m\n  @each $i in 1 2\n    @content\n.x\n  +m\n    $a: 1\n    b: $a\n',
      [6],
    ],
    [
      'the root above a mixin that sets it',
      '$a: 1\n=m\n  $a: 2 !global\n.x\n  b: $a\n  +m\n  c: $a\n',
      [1],
    ],
    [
      'a value with a longer name',
      '@use "lib"\n$a-b: 1 !default\n$a: $a-b lib.$a\n.x\n  b: $a\n',
      [3],
    ],
    ['the root, with a name of sass:math', '$pi: 3\n.x\n  b: $pi\n', [1]],
    ['null before', '$b: null\n$a: $b\n.x\n  b: 1 $a\n', [1, 2]],
  ])('reports a variable in %s', async (_, code, lines) => {
    expect((await lint(true, code)).map(({ line }) => line)).toEqual(lines);
    const repaired = withDefault(code, lines);
    expect(await lint(true, repaired)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const before = compile(sass, code, LIB);
      expect(before.error).toBeUndefined();
      expect(compile(sass, repaired, LIB).css).toBe(before.css);
    }
  });

  // Each row: where the old value comes from, the code, and the line that passes. With `!default`
  // there, the CSS is another one.
  it.each<[string, string, number]>([
    ['the variable above', '$a: 1 !default\n$a: 2\n.x\n  b: $a\n', 2],
    ['the variable above, with an escape', '$\\61 : 1 !default\n$a: 2\n.x\n  b: $a\n', 2],
    ['the root', '$a: 1 !default\n.x\n  $a: 2\n  b: $a\n', 3],
    ['the rule around it', '.x\n  $a: 1 !default\n  .y\n    $a: 2\n    b: $a\n', 4],
    ['the root, for @if', '$a: 1 !default\n@if true\n  $a: 2\n.x\n  b: $a\n', 3],
    ['the root below a mixin', '=m\n  $a: 1\n  b: $a\n$a: 2 !default\n.x\n  +m\n', 2],
    [
      'the root below a function',
      '@function f()\n  $a: 1\n  @return $a\n$a: 2 !default\n.x\n  b: f()\n',
      2,
    ],
    ['the rule around a mixin', '.x\n  =m\n    $a: 1\n    b: $a\n  $a: 2 !default\n  +m\n', 3],
    ['a parameter', '=m($a)\n  $a: 1\n  b: $a\n.x\n  +m(2)\n', 2],
    ['a parameter of a function', '@function f($a)\n  $a: 1\n  @return $a\n.x\n  b: f(2)\n', 2],
    ['a parameter with _', '=m($a_b)\n  $a-b: 1\n  b: $a-b\n.x\n  +m(2)\n', 2],
    ['a parameter, in @if', '=m($a)\n  @if true\n    $a: 1\n  b: $a\n.x\n  +m(2)\n', 3],
    ['a variable of @each', '.x\n  @each $k, $a in (k: 2)\n    $a: 1\n    b: $a\n', 3],
    ['the variable of @for', '.x\n  @for $a from 1 through 2\n    $a: 5\n    b: $a\n', 3],
    ['using', '=m\n  @content(2)\n.x\n  +m using ($a)\n    $a: 1\n    b: $a\n', 5],
    ['the turn before of @each', '.x\n  @each $i in 1 2\n    $a: $i\n    b: $a\n', 3],
    ['the turn before of @for', '.x\n  @for $i from 1 to 3\n    $a: $i\n    b: $a\n', 3],
    [
      'the turn before of @while',
      '$n: 0 !default\n.x\n  @while $n < 2\n    $n: $n + 1 !global\n    $a: $n\n    b: $a\n',
      5,
    ],
    [
      'the turn before, from a line below',
      '.x\n  @each $i in 1 2\n    @if true\n      $a: $i\n      b: $a\n    $a: 9 !default\n',
      4,
    ],
    [
      'a mixin that sets the root',
      '=m\n  $a: 1 !global\n@if false\n  $a: 0 !global\n+m\n$a: 2\n.x\n  b: $a\n',
      6,
    ],
    [
      'a rule that sets the root',
      '$a: 1 !default\n.x\n  $a: 2 !global\n  .y\n    $a: 3\n    b: $a\n',
      5,
    ],
    [
      'the root, set below in a loop',
      '$n: 0 !default\n.x\n  @while $n < 2\n    .y\n      $a: $n\n      b: $a\n    $n: $n + 1 !global\n    @if $n == 1\n      $a: 9 !global\n',
      5,
    ],
    ['as *', '@use "lib" as *\n$a: 2\n.x\n  b: $a\n', 2],
    ['as *, for a rule', '@use "lib" as *\n.x\n  $a: 2\n  b: $a\n', 3],
    ['@import', '@import "lib"\n$a: 2\n.x\n  b: $a\n', 2],
    ['@import, for a rule', '@import "lib"\n.x\n  $a: 2\n  b: $a\n', 3],
    ['@import in the rule', '.x\n  @import "lib"\n  $a: 2\n  b: $a\n', 3],
    ['@import below a mixin', '=m\n  $a: 2\n  b: $a\n@import "lib"\n.x\n  +m\n', 2],
    ['sass:math', '@use "sass:math" as *\n.x\n  $pi: 3\n  b: $pi\n', 3],
    ...['e', 'epsilon', 'max-number', 'min-number', 'max-safe-integer', 'min-safe-integer'].map(
      (name): [string, string, number] => [
        `sass:math, for $${name}`,
        `@use "sass:math" as *\n.x\n  $${name}: 3\n  b: $${name}\n`,
        3,
      ],
    ),
    ['@import in another rule', '.y\n  @import "global"\n.x\n  $a: 2\n  b: $a\n', 4],
    ['@import in a rule of a rule', '.y\n  .z\n    @import "global"\n.x\n  $a: 2\n  b: $a\n', 5],
  ])('passes a variable with a value from %s', async (_, code, line) => {
    expect((await lint(true, code)).map((report) => report.line)).not.toContain(line);
    const repaired = withDefault(code, [line]);
    const file = code.includes('"global"') ? GLOBAL : LIB;
    const results = [sass1, sass2].map((sass) => {
      const before = compile(sass, code, file);
      return [before.error, before.css === compile(sass, repaired, file).css];
    });
    expect(results).toContainEqual([undefined, false]);
  });

  it.each([
    ['!default', '$a: 1 !default\n'],
    ['!default with no space', '$a: 1!default\n'],
    ['!default in a map over lines', '$a: (k: 1,\n  l: 2) !default // c\n'],
    ['!default !global', '$a: 1 !default\n.x\n  $a: 2 !default !global\n'],
    ['!global !default', '$a: 1 !default\n.x\n  $a: 2 !global !default\n'],
    ['!global', '$a: 1 !default\n.x\n  $a: 2 !global\n'],
    ['!global at the root', '$a: 1 !global\n'],
    ['a private name', '$-a: 1\n$_b: 1\n.x\n  $-c: 1\n'],
    ['the private name $_', '$_: 1\n.x\n  $_: 2\n  $__: 1\n'],
    ['the variable of a module', '@use "lib"\nlib.$a: 1\n'],
    ['a value that reads the variable', '$a_b: map-merge((k: 1), $a-b)\n'],
    ['a declaration', '.x\n  a: 1\n  --b: 1\n  #{$c}: 1\n'],
  ])('passes %s', async (_, code) => {
    expect(await lint(true, code)).toEqual([]);
  });

  it('passes each local variable with "local"', async () => {
    const code = '$a: 1\n.x\n  $b: 1\n=m\n  $c: 1\n@if true\n  $d: 1\n';
    expect((await lint(true, code)).map(({ line }) => line)).toEqual([1, 3, 5, 7]);
    for (const ignore of ['local', ['local']]) {
      expect((await lint([true, { ignore }], code)).map(({ line }) => line)).toEqual([1]);
    }
  });

  it('reads a tree of postcss-scss with no report', async () => {
    expect(await lint(true, '$a: 1; .x { $b: 2; c: $b }', scss)).toEqual([]);
  });

  it('names the variable and the place', async () => {
    const [report] = await lint(true, '.x\n  $my_gap: (k: 1,\n    l: 2)\n');
    expect(report).toMatchObject({ line: 2, column: 3, endLine: 2, endColumn: 10 });
    expect(report!.text).toBe(`Expected !default on '$my_gap' (${RULE})`);
    const [escaped] = await lint(true, '$\\61 : 1\n');
    expect(escaped).toMatchObject({ column: 1, endColumn: 5 });
    const [commented] = await lint(true, '$a/* b */: 1\n');
    expect(commented).toMatchObject({ column: 1, endColumn: 3 });
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n$a: 1\n</style>\n<style lang="sass">\n$a: 1\n</style>\n';
    expect((await lint(true, block, html)).map(({ line }) => line)).toEqual([2, 5]);
  });

  it.each([[false], [[true, { ignore: ['global'] }]], [[true, { except: ['local'] }]]])(
    'rejects the option %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: '$a: 1\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
      expect(results[0]!.warnings).toEqual([]);
    },
  );
});
