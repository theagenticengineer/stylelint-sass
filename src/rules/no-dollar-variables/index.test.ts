import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import { scss as sassParserScss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const scss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;
const parserScss = {
  parse: (code: string) => sassParserScss.parse(code),
  stringify: customSyntax.stringify,
} as unknown as stylelint.CustomSyntax;
const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/no-dollar-variables';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @param codeFilename - The name of the file
 * @returns The result of Stylelint
 */
async function lint(
  setting: unknown,
  code: string,
  syntax: stylelint.CustomSyntax = customSyntax,
  codeFilename?: string,
) {
  const { results } = await stylelint.lint({
    code,
    codeFilename,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  return results[0]!;
}

/**
 * Gives the place of each report: its line, its first column and the column after it.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @param codeFilename - The name of the file
 * @returns The places, in source order
 */
async function places(
  setting: unknown,
  code: string,
  syntax?: stylelint.CustomSyntax,
  codeFilename?: string,
): Promise<string[]> {
  const { warnings, invalidOptionWarnings } = await lint(setting, code, syntax, codeFilename);
  expect(invalidOptionWarnings).toEqual([]);
  return warnings.map(({ line, column, endColumn }) => `${line}:${column}-${endColumn}`);
}

/**
 * Compiles two stylesheets, and expects the same CSS on both versions of Dart Sass.
 *
 * @param code - The reported code
 * @param repaired - The code after the repair of the page
 */
function expectSameCss(code: string, repaired: string): void {
  for (const sass of [sass1, sass2]) {
    const before = compile(sass, code);
    expect(before.error).toBeUndefined();
    expect(compile(sass, repaired)).toMatchObject({ css: before.css });
  }
}

describe(RULE, () => {
  // The cases of stylelint-scss.
  it.each<[string, string, string[]]>([
    ['no variable', '.foo\n  color: red\n', []],
    ['a custom property', '.foo\n  --color: red\n  color: var(--color)\n', []],
    ['one at the root', '$a: 1\n', ['1:1-3']],
    ['two at the root', '$a: 1\n$b: 2\n', ['1:1-3', '2:1-3']],
    ['one in a rule', '.foo\n  $a: 1\n', ['2:3-5']],
    ['one in a placeholder', '%foo\n  $a: 1\n', ['2:3-5']],
    ['one in a mixin', '@mixin foo\n  $a: 1\n', ['2:3-5']],
    ['one in a nested rule', '.foo\n  .bar\n    $a: 1\n', ['3:5-7']],
  ])('reads %s, as stylelint-scss does', async (_name, code, expected) => {
    expect(await places(true, code)).toEqual(expected);
  });

  it.each<[string, string, string[]]>([
    ['a mixin with =', '=foo\n  $a: 1\n', ['2:3-5']],
    ['a function', '@function f($n)\n  $a: $n\n  @return $a\n', ['2:3-5']],
    ['a function of CSS', '@function --f()\n  $a: 1\n  result: 2\n', ['2:3-5']],
    ['a control block', '@if true\n  $a: 1\n@else\n  $a: 2\n', ['2:3-5', '4:3-5']],
    ['a content block', '.x\n  +m\n    $a: 1\n', ['3:5-7']],
    ['a nested property', '.x\n  font:\n    $a: 1px\n    size: $a\n', ['3:5-7']],
    [
      'each assignment',
      '$a: 1\n$a: 2 !default\n.x\n  $a: 3 !global\n',
      ['1:1-3', '2:1-3', '4:3-5'],
    ],
    ['a name with _', '$my_gap : 1px\n', ['1:1-8']],
    ['a name outside ASCII', '$größe: 1px\n', ['1:1-7']],
    ['a name with an escape', '$a\\:b: 1px\n', ['1:1-6']],
    ['a map', '$a: ("$b": 1, c: 2)\n', ['1:1-3']],
    ['a parameter', '=m($a: 1, $b: 2)\n  top: $a\n.x\n  +m($a: 2)\n', []],
    [
      'the variable of a loop',
      '@each $a in 1 2\n  @for $b from 1 to 2\n    .x\n      top: $a\n',
      [],
    ],
    ['using', '.x\n  +m using ($a)\n    top: $a\n', []],
    ['the setting of a module', '@use "config" with ($gap: 2px)\n', []],
    ['an assignment to a module', '@use "config"\nconfig.$gap: 3px\n', []],
    ['a $ in text', '.x\n  --a: $b: 1\n  content: "$a: 1"\n  // $a: 1\n', []],
  ])('reads %s', async (_name, code, expected) => {
    expect(await places(true, code)).toEqual(expected);
  });

  it('names the variable', async () => {
    const { warnings } = await lint(true, '.x\n  $my_gap: 1px\n');
    expect(warnings.map(({ text }) => text)).toEqual([
      "Unexpected Sass variable '$my_gap' (sass/no-dollar-variables)",
    ]);
  });

  const BLOCKS =
    '$a: 1\n@function my-f($n)\n  $b: 1\n  @if $n\n    $c: 1\n  @else\n    $d: 1\n  @return $n\n' +
    '=my-m\n  $e: 1\n  .x\n    $f: 1\n.y\n  $g: 1\n  @media print\n    $h: 1\n';

  // Each row: the options, and the line of each variable that they still report.
  it.each<[string, object, number[]]>([
    ['no option', {}, [1, 3, 5, 7, 10, 12, 14, 16]],
    ['empty lists', { ignoreInside: [], ignoreInsideAtRules: [] }, [1, 3, 5, 7, 10, 12, 14, 16]],
    ['at-rule', { ignoreInside: ['at-rule'] }, [1, 14]],
    ['if-else', { ignoreInside: ['if-else'] }, [1, 3, 10, 12, 14, 16]],
    ['a function', { ignoreInsideAtRules: ['function'] }, [1, 10, 12, 14, 16]],
    ['a mixin', { ignoreInsideAtRules: ['mixin'] }, [1, 3, 5, 7, 14, 16]],
    ['a string', { ignoreInsideAtRules: 'if' }, [1, 3, 7, 10, 12, 14, 16]],
    ['a pattern', { ignoreInsideAtRules: ['/^m/'] }, [1, 3, 5, 7, 14]],
    ['a regular expression', { ignoreInsideAtRules: [/^else$/] }, [1, 3, 5, 10, 12, 14, 16]],
    [
      'both options',
      { ignoreInside: ['if-else'], ignoreInsideAtRules: ['media'] },
      [1, 3, 10, 12, 14],
    ],
  ])('takes %s', async (_name, options, lines) => {
    const found = await places([true, options], BLOCKS);
    expect(found.map((place) => Number(place.split(':')[0]))).toEqual(lines);
  });

  it('reads the whole name of an at-rule for if-else', async () => {
    expect(await places([true, { ignoreInside: ['if-else'] }], '@iffy\n  $a: 1px\n')).toEqual([
      '2:3-5',
    ]);
  });

  it.each([
    ['@MEDIA print\n  .x\n    $a: 1\n', 'media'],
    ['.x\n  +m\n    $a: 1\n', 'include'],
    ['.x\n  @include m\n    $a: 1\n', 'include'],
  ])('reads the name of the at-rule in %j', async (code, name) => {
    expect(await places([true, { ignoreInsideAtRules: [name] }], code)).toEqual([]);
    expect(await places([true, { ignoreInsideAtRules: ['mixin'] }], code)).toHaveLength(1);
  });

  it.each<[unknown]>([
    ['always'],
    [[true, { ignoreInside: ['rule'] }]],
    [[true, { ignoreInsideAtRules: ['@mixin'] }]],
    [[true, { ignoreInsideAtRules: [''] }]],
    [[true, { ignoreInsideAtRules: ['/(/'] }]],
    [[true, { ignoreInsideAtRules: [1] }]],
    [[true, { ignoreAtRules: ['mixin'] }]],
  ])('refuses the setting %j', async (setting) => {
    const { invalidOptionWarnings, warnings } = await lint(setting, '$a: 1\n');
    expect(invalidOptionWarnings).toHaveLength(1);
    expect(warnings).toEqual([]);
  });

  // Each row: the reported code, and the code after the repair of the page.
  it.each([
    ['.x\n  $gap: 4px\n  margin: $gap\n', '.x\n  margin: 4px\n'],
    [
      '.x\n  $w: 10px + 2px\n  $v: 10px - 2px\n  top: $w * 2\n  left: calc(100% - $v)\n',
      '.x\n  top: (10px + 2px) * 2\n  left: calc(100% - (10px - 2px))\n',
    ],
    [
      '.x\n  $a: -2px\n  $b: 16px\n  $c: b, c\n  top: -$a\n  left: $b/2\n  d: list-fn($c, e)\n',
      '.x\n  top: -(-2px)\n  left: (16px)/2\n  d: list-fn((b, c), e)\n',
    ],
    [
      '.x\n  $a: 16/9\n  $b: 12px/1.5 c, d\n  $c: 2px\n  top: $a\n  font: $b\n  left: 1px - $c\n',
      '.x\n  top: (16/9)\n  font: (12px/1.5 c, d)\n  left: 1px - (2px)\n',
    ],
    [
      '$n: 4px\n.x\n  $a: var(--b)\n  $b: -$n\n  top: calc(1px + $a)\n  left: max(1px, $b)\n' +
        '  right: $n\n',
      '@function n()\n  @return 4px\n@function b()\n  @return -(n())\n' +
        '.x\n  top: calc(1px + var(--b))\n  left: max(1px, b())\n  right: n()\n',
    ],
    [
      '=box($wide)\n  $gap: 4px\n  @if $wide\n    $gap: 8px\n  top: $gap\n' +
        '.x\n  +box(true)\n.y\n  +box(false)\n',
      '@function gap($wide)\n  @if $wide\n    @return 8px\n  @return 4px\n' +
        '=box($wide)\n  top: gap($wide)\n.x\n  +box(true)\n.y\n  +box(false)\n',
    ],
    [
      '@use "sass:selector"\n.x\n  $root: &\n  &:hover\n    #{$root}__y\n      top: 0\n' +
        '  @at-root #{selector.append($root, ".z")}\n    top: 0\n',
      '@use "sass:selector"\n.x\n  &:hover\n    .x__y\n      top: 0\n' +
        '  @at-root #{selector.append(".x", ".z")}\n    top: 0\n',
    ],
    [
      '=box\n  $root: &\n  &:hover\n    #{$root}__y\n      top: 0\n.x\n  +box\n.z\n  +box\n',
      '=box($root)\n  &:hover\n    #{$root}__y\n      top: 0\n.x\n  +box(".x")\n.z\n  +box(".z")\n',
    ],
    [
      '$brand: #036\n.x\n  color: $brand\n.y\n  fill: $brand\n',
      '@function brand()\n  @return #036\n.x\n  color: brand()\n.y\n  fill: brand()\n',
    ],
    ['$r: 16/9\n.x\n  a: $r\n', '@function r()\n  @return 16/9\n.x\n  a: r()\n'],
    [
      '=box($n)\n  $half: $n * 0.5\n  margin: $half\n  top: $half\n.x\n  +box(4px)\n',
      '@function half($n)\n  @return $n * 0.5\n=box($n)\n  margin: half($n)\n  top: half($n)\n' +
        '.x\n  +box(4px)\n',
    ],
    [
      '$i: 1\n@while $i <= 3\n  .x-#{$i}\n    top: $i\n  $i: $i + 1\n',
      '@for $i from 1 through 3\n  .x-#{$i}\n    top: $i\n',
    ],
    [
      '=box($n)\n  $i: 1\n  @while $i < $n\n    .x-#{$i}\n      top: $i\n    $i: $i + 1\n+box(3)\n+box(0)\n',
      '=box($n)\n  @if $n > 1\n    @for $i from 1 to $n\n      .x-#{$i}\n        top: $i\n+box(3)\n+box(0)\n',
    ],
  ])('has a repair with the same CSS for %j', async (code, repaired) => {
    expect(await places(true, code)).not.toEqual([]);
    expect(await places(true, repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });

  it.each<[string, string, stylelint.CustomSyntax, string, string[]]>([
    ['postcss-scss', '$a: 1;\n.x { $b : 2; top: $b }\n', scss, 'a.scss', ['1:1-3', '2:6-8']],
    ['sass-parser', '$a: 1;\n.x { $b : 2; top: $b }\n', parserScss, 'a.scss', ['1:1-3', '2:6-8']],
    ['a <style> block', '<style lang="sass">\n.x\n  $b: 2\n</style>\n', html, 'a.vue', ['3:3-5']],
    ['CSS', '.x { $b: 2 }\n', scss, 'a.css', []],
  ])('reads %s', async (_name, code, syntax, file, expected) => {
    expect(await places(true, code, syntax, file)).toEqual(expected);
  });
});
