import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/at-mixin-no-risky-nesting-selector';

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

/**
 * Checks that both versions of Dart Sass compile a stylesheet.
 * @param code
 */
const expectValid = (code: string): void => {
  for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
};

const TEXT = 'Unexpected nested parent selector in @mixin rule';
const flat = (css: string): string => css.replace(/\s+/g, ' ');

describe(RULE, () => {
  // Each row: the code, the place of the selector, and the same CSS with the rule at the top of the
  it.each([
    [
      '& at the end',
      '=m\n  .f\n    .b &\n      top: 0\n.x, .y\n  +m\n',
      '3:5-9',
      '=m\n  .b & .f\n    top: 0\n.x, .y\n  +m\n',
    ],
    [
      '@mixin',
      '@mixin m\n  .f\n    .b > &:hover\n      top: 0\n.x\n  @include m\n',
      '3:5-17',
      '=m\n  .b > & .f:hover\n    top: 0\n.x\n  +m\n',
    ],
    [
      'two &',
      '=m\n  .f\n    & + &\n      top: 0\n.x\n  +m\n',
      '3:5-10',
      '=m\n  & .f + & .f\n    top: 0\n.x\n  +m\n',
    ],
    [
      '& in an argument',
      '=m\n  .f\n    .b:not(&)\n      top: 0\n.x, .y\n  +m\n',
      '3:5-14',
      '=m\n  .b:not(& .f)\n    top: 0\n.x, .y\n  +m\n',
    ],
    [
      'one selector of a list',
      '=m\n  .f\n    &-c,\n    .b &,\n    & .d\n      top: 0\n.x\n  +m\n',
      '4:5-9',
      '=m\n  & .f-c, .b & .f, & .f .d\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a list around it',
      '=m\n  .f, .g\n    .b &\n      top: 0\n.x\n  +m\n',
      '3:5-9',
      '=m\n  .b & .f, .b & .g\n    top: 0\n.x\n  +m\n',
    ],
    [
      'two rules around it',
      '=m\n  .f\n    .g\n      .b &\n        top: 0\n.x\n  +m\n',
      '4:7-11',
      '=m\n  .b & .f .g\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a rule with & around it',
      '=m\n  &:hover\n    .b &\n      top: 0\n.x\n  +m\n',
      '3:5-9',
      '=m\n  .b &:hover\n    top: 0\n.x\n  +m\n',
    ],
    [
      '@media between the two',
      '=m\n  .f\n    @media print\n      .b &\n        top: 0\n.x\n  +m\n',
      '4:7-11',
      '=m\n  @media print\n    .b & .f\n      top: 0\n.x\n  +m\n',
    ],
    [
      '@at-root between the two',
      '=m\n  .f\n    @at-root .b &\n      top: 0\n.x\n  +m\n',
      '3:14-18',
      '=m\n  .b & .f\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a rule in @at-root with & around it',
      '=m\n  @at-root .g &\n    .b &\n      top: 0\n.x\n  +m\n',
      '3:5-9',
      '=m\n  .b .g &\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a rule in a rule, with #{&} in @at-root around both',
      '=m\n  @at-root g#{&}\n    .f\n      .b &\n        top: 0\n.x\n  +m\n',
      '4:7-11',
      '=m\n  @at-root g#{&}\n    .b & .f\n      top: 0\n.x\n  +m\n',
    ],
    [
      'a mixin in a rule',
      '.x\n  =m\n    .f\n      .b &\n        top: 0\n  +m\n',
      '4:7-11',
      '.x\n  =m\n    .b & .f\n      top: 0\n  +m\n',
    ],
    [
      'a comment above it',
      '=m\n  .f // c\n    // d\n    .b & // e\n      top: 0\n.x\n  +m\n',
      '4:5-9',
      '=m\n  .b & .f\n    top: 0\n.x\n  +m\n',
    ],
    [
      'CRLF',
      '=m\r\n  .f\r\n    .b &\r\n      top: 0\r\n.x\r\n  +m\r\n',
      '3:5-9',
      '=m\n  .b & .f\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a list in @at-root with one & around it',
      '=m\n  @at-root .g &, .h\n    .b &\n      top: 0\n.x\n  +m\n',
      '3:5-9',
      '=m\n  @at-root .b .g &, .b .h\n    top: 0\n.x\n  +m\n',
    ],
    [
      '& at the start and in an argument',
      '=m\n  .f\n    &-b:not(.b &)\n      top: 0\n.x, .y\n  +m\n',
      '3:5-18',
      '=m\n  & .f-b:not(.b & .f)\n    top: 0\n.x, .y\n  +m\n',
    ],
    [
      '@at-root between the two and a selector with no &',
      '=m\n  .f\n    @at-root .b &, .i\n      top: 0\n.x\n  +m\n',
      '3:14-18',
      '=m\n  @at-root .b & .f, .i\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a loop between the two, with other statements',
      '=m\n  .f\n    @each $i in a, b\n      left: 0\n      .b-#{$i} &\n        top: 0\n      .c\n        top: $i\n    .d\n      top: 1px\n.x\n  +m\n',
      '5:7-17',
      '=m\n  @each $i in a, b\n    .f\n      left: 0\n    .b-#{$i} & .f\n      top: 0\n    .f\n      .c\n        top: $i\n  .f\n    .d\n      top: 1px\n.x\n  +m\n',
    ],
    [
      'a variable of the mixin',
      '=m($a)\n  $b: 1\n  .f\n    .b &\n      top: $a + $b\n    $c: 2\n    left: $c\n.x\n  +m(1)\n',
      '4:5-9',
      '=m($a)\n  $b: 1\n  .b & .f\n    top: $a + $b\n  .f\n    $c: 2\n    left: $c\n.x\n  +m(1)\n',
    ],
    [
      'a variable in the selector around it, which a loop reads',
      '$i: 2\n=m\n  .f-#{$i}\n    @each $j in 1, $i\n      .b &\n        top: $j\n.x\n  +m\n',
      '5:7-11',
      '$i: 2\n=m\n  @each $j in 1, $i\n    .b & .f-#{$i}\n      top: $j\n.x\n  +m\n',
    ],
    [
      'a variable in the selector around it, which ends @for',
      '$i: 2\n=m\n  .f-#{$i}\n    @for $j from 1 through $i\n      .b &\n        top: $j\n.x\n  +m\n',
      '5:7-11',
      '$i: 2\n=m\n  @for $j from 1 through $i\n    .b & .f-#{$i}\n      top: $j\n.x\n  +m\n',
    ],
    [
      'a comment beside it in @at-root',
      '=m\n  .f\n    @at-root\n      // c\n      .b &\n        top: 0\n.x\n  +m\n',
      '5:7-11',
      '=m\n  @at-root\n    // c\n    .b & .f\n      top: 0\n.x\n  +m\n',
    ],
    [
      'a variable of the rule around it, which nothing below reads',
      '=m\n  .f\n    $a: 1\n    left: $a\n    .b &\n      top: 0\n.x\n  +m\n',
      '5:5-9',
      '=m\n  .f\n    $a: 1\n    left: $a\n  .b & .f\n    top: 0\n.x\n  +m\n',
    ],
    [
      'a variable that the @if before its @else sets and reads',
      '=m($d: false)\n  .f\n    $a: 1\n    @if $d\n      $b: 2\n      left: $b\n    @else\n      .b &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
      '8:7-11',
      '=m($d: false)\n  .f\n    $a: 1\n  @if $d\n    .f\n      $b: 2\n      left: $b\n  @else\n    .b & .f\n      top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable that each turn of a loop sets before it reads it',
      '=m\n  .f\n    @each $i in 1, 2\n      $a: $i\n      left: $a\n      $c: $a !default\n      .b &\n        top: 0\n.x\n  +m\n',
      '7:7-11',
      '=m\n  @each $i in 1, 2\n    .f\n      $a: $i\n      left: $a\n      $c: $a !default\n    .b & .f\n      top: 0\n.x\n  +m\n',
    ],
    [
      'a global variable, which the rule around it sets',
      '$a: 0\n=m\n  .f\n    $a: 1 !global\n    .b &\n      top: $a\n.x\n  +m\n',
      '5:5-9',
      '$a: 0\n=m\n  .f\n    $a: 1 !global\n  .b & .f\n    top: $a\n.x\n  +m\n',
    ],
  ])('reports %s', async (_name, code, place, repaired) => {
    expect(await lint(true, code)).toEqual([`${place} ${TEXT}`]);
    expect(await lint(true, repaired)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, code);
      expect(error).toBeUndefined();
      expect(css).not.toBe('');
      expect(flat(compile(sass, repaired).css)).toBe(flat(css));
    }
  });

  it.each([
    [
      '& at the start',
      '=m\n  .f\n    &:hover, &-b, & > .c, &, &[c="&"]:not(.d)\n      top: 0\n.x\n  +m\n',
    ],
    ['a selector with no &', '=m\n  .f\n    .b\n      top: 0\n.x\n  +m\n'],
    [
      'a rule at the top of the mixin',
      '=m\n  .b &\n    top: 0\n  @media print\n    .b &\n      top: 0\n.x\n  +m\n',
    ],
    ['a rule in no mixin', '.f\n  .b &\n    top: 0\n'],
    ['a rule in the content of a mixin', '=m\n  @content\n.f\n  +m\n    .b &\n      top: 0\n'],
    [
      'a rule in the content of another mixin',
      '=n\n  .g\n    @content\n=m\n  .f\n    +n\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a rule in @at-root around it, with no &',
      '=m\n  .f\n    @at-root .g\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    ['#{&}', '=m\n  .f\n    @at-root b#{&}\n      top: 0\n.x\n  +m\n'],
    [
      'two rules in the content of another mixin',
      '=n\n  .g\n    @content\n=m\n  +n\n    .f\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'an interpolation with a list in the outer rule',
      '$l: ".c, .d"\n=m\n  #{$l}\n    .b &\n      top: 0\n.x\n  +m\n',
    ],
    [
      'an interpolation with a list in the rule',
      '$l: ".c, .d"\n=m\n  .f\n    .b & #{$l}, .g &\n      top: 0\n.x\n  +m\n',
    ],
    ['#{&} in the outer rule', '=m\n  .f#{&}\n    .b &\n      top: 0\n.x\n  +m\n'],
    ['& in a string and in a comment', '=m\n  .f\n    .b[c="&"] /* & */\n      top: 0\n.x\n  +m\n'],
    [
      'a keyframe and a nested property',
      '=m\n  @keyframes a\n    50%\n      top: 0\n  .f\n    font:\n      size: 1px\n.x\n  +m\n',
    ],
    [
      'a rule in @at-root around it, with & in a string',
      '=m\n  .f\n    @at-root .g[h="&"] /* & */\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    ['two & in a list around it', '=m\n  ul, ol\n    & &\n      top: 0\n.x\n  +m\n'],
    ['two & with a suffix in a list', '=m\n  .f, .g\n    &:hover &-i\n      top: 0\n.x\n  +m\n'],
    ['two & in an argument in a list', '=m\n  .f, .g\n    :not(& + &)\n      top: 0\n.x\n  +m\n'],
    ['one & beside two & in a list', '=m\n  .f, .g\n    .b &, & + &\n      top: 0\n.x\n  +m\n'],
    [
      'a variable of the rule around it',
      '=m\n  .f\n    $a_b: 1\n    .b &\n      top: $a-b\n.x\n  +m\n',
    ],
    [
      'a variable of the rule around it, in the selector',
      '=m\n  .f\n    $a: 1\n    .b-#{$a} &\n      top: 0\n.x\n  +m\n',
    ],
    [
      'a variable of the rule around it, in a statement below',
      '=m\n  .f\n    $a: 1\n    @media print\n      .b &\n        top: 0\n      left: 0\n    left: $a\n.x\n  +m\n',
    ],
    [
      'a variable of a loop between the two',
      '=m\n  .f\n    @each $i in 1, 2\n      $a: $i\n      .b-#{$a} &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a variable with another spelling',
      '=m\n  .f\n    $a-b: 1\n    .b &\n      top: $a_b\n.x\n  +m\n',
    ],
    ...['@each $i in 1, 2', '@for $i from 1 to 3', '@while $n < 2'].map((loop) => [
      `a variable below it in ${loop}`,
      `$n: 0\n=m\n  .f\n    ${loop}\n      .b &\n        $c: 1 !default\n        top: $c\n      $n: $n + 1 !global\n      $c: 2\n.x\n  +m\n`,
    ]),
    [
      'a variable in @if above it',
      '=m\n  .f\n    $a: 1\n    @if true\n      $a: 2\n    .b &\n      top: $a\n.x\n  +m\n',
    ],
    [
      'a variable in the selector around it, which a loop between the two sets',
      '$i: 0\n=m\n  .f-#{$i}\n    @each $i in 1, 2\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a variable in the selector around it, which @for between the two sets',
      '$i: 0\n=m\n  .f-#{$i}\n    @for $i from 1 to 3\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a variable in the selector around it, which the rule sets',
      '$i: 0\n=m\n  .f-#{$i}\n    .b &\n      $i: 1 !global\n      top: 0\n    left: 0\n.x\n  +m\n',
    ],
    [
      'a variable that the @if before its @else reads',
      '=m($d: false)\n  .t\n    $w: 1px\n    @if $d\n      left: $w\n    @else\n      .d &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable in the condition of the @if before its @else',
      '=m($d: false)\n  .t\n    $w: 1px\n    @if $w == 1px and $d\n      left: 0\n    @else\n      .d &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable in a branch before its @else if',
      '=m($d: false)\n  .t\n    $w: 1px\n    @if $d\n      left: $w\n    @else if not $d\n      .d &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable in an @else if before its @else',
      '=m($d: false)\n  .t\n    $w: 1px\n    @if $d\n      left: 0\n    @else if $w == 2px\n      left: 1px\n    @else\n      .d &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable in the first of three branches',
      '=m($d: false)\n  .t\n    $w: 1px\n    @if $d\n      left: $w\n    @else if $d == 1\n      left: 1px\n    @else\n      .d &\n        top: 0\n.x\n  +m\n.y\n  +m(true)\n',
    ],
    [
      'a variable that keeps its value in a loop',
      '=m\n  .f\n    @each $i in 1, 2\n      $a: $i !default\n      left: $a\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a variable of the turn before in a loop',
      '=m\n  .f\n    @each $i in 1, 2\n      @if $i == 2\n        left: $a\n      $a: $i\n      .b &\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a second rule in the block of @at-root',
      '=m\n  .f\n    @at-root\n      .b &\n        top: 0\n      .c\n        top: 0\n.x\n  +m\n',
    ],
    [
      'a second rule in a loop in @at-root',
      '=m\n  .f\n    @at-root\n      @each $i in 1, 2\n        .b &\n          top: 0\n        .c\n          top: 0\n.x\n  +m\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual([]);
  });

  it('obeys a disable comment', async () => {
    const code = `=m\n  .f\n    // stylelint-disable-next-line ${RULE}\n    .b &\n      top: 0\n`;
    expect(await lint(true, code)).toEqual([]);
  });

  it('reads .scss and a style block', async () => {
    const scss =
      '@mixin m { .f { .b & { top: 0 } @at-root .c & { top: 0 } & .d { top: 0 } font: { size: 1px } } }\n';
    expect(await lint(true, scss, postcssScss)).toEqual([`1:17-21 ${TEXT}`]);
    const globals =
      '$a: 0; @mixin m { .f { $a: 1 !global; .b & { top: $a } } .g { $a: 1; .b & { top: $a } } }\n';
    expect(await lint(true, globals, postcssScss)).toEqual([`1:39-43 ${TEXT}`]);
    for (const [set, read] of [
      ['$a-b', '$a_b'],
      ['$a_b', '$a-b'],
    ]) {
      const names = `@mixin m { .f { ${set}: 1; .b & { top: ${read} } } }\n`;
      expect(await lint(true, names, postcssScss)).toEqual([]);
    }
    const block = '<p></p>\n<style lang="sass">\n=m\n  .f\n    .b &\n      top: 0\n</style>\n';
    expect(await lint(true, block, html)).toEqual([`5:5-9 ${TEXT}`]);
  });

  it('reads an @else with nothing before it, which Dart Sass rejects', async () => {
    const code = '@mixin m { .f { /* a */ @else { .b & { top: 0 } } } }\n';
    expect(await lint(true, code, postcssScss)).toEqual([`1:33-37 ${TEXT}`]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
