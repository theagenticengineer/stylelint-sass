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

const RULE = 'sass/at-root-no-redundant';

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

const TEXT = 'Unexpected @at-root rule';
const flat = (css: string): string => css.replace(/\s+/g, ' ');

describe(RULE, () => {
  // Each row: the code, the place of the report, and the same CSS with no `@at-root`.
  it.each([
    ['a selector at the top', '@at-root .a\n  top: 0\n', '1:1-9', '.a\n  top: 0\n'],
    [
      'a block at the top',
      '@at-root\n  .a\n    top: 0\n  .b\n    top: 1\n',
      '1:1-9',
      '.a\n  top: 0\n.b\n  top: 1\n',
    ],
    [
      'a block with a comment at the top',
      '@at-root\n  /* c */\n  .a\n    top: 0\n',
      '1:1-9',
      '/* c */\n.a\n  top: 0\n',
    ],
    [
      'a query at the top',
      '@at-root (without: all)\n  .a\n    top: 0\n',
      '1:1-9',
      '.a\n  top: 0\n',
    ],
    [
      'a selector in @media',
      '@media print\n  @at-root .a\n    top: 0\n',
      '2:3-11',
      '@media print\n  .a\n    top: 0\n',
    ],
    [
      'a selector in @if and @each',
      '@each $i in a, b\n  @if true\n    @at-root .#{$i}\n      top: 0\n',
      '3:5-13',
      '@each $i in a, b\n  @if true\n    .#{$i}\n      top: 0\n',
    ],
    [
      'a selector in @else, @for and @while',
      '$i: 1\n@if false\n  .a\n    top: 0\n@else\n  @for $j from 1 through 1\n    @while $i < 2\n      $i: $i + 1\n      @at-root .b\n        top: 0\n',
      '9:7-15',
      '$i: 1\n@if false\n  .a\n    top: 0\n@else\n  @for $j from 1 through 1\n    @while $i < 2\n      $i: $i + 1\n      .b\n        top: 0\n',
    ],
    [
      'a keyframe',
      '@keyframes a\n  @at-root from\n    top: 0\n',
      '2:3-11',
      '@keyframes a\n  from\n    top: 0\n',
    ],
    [
      'a keyframe in a rule',
      '.a\n  @keyframes b\n    @at-root from\n      top: 0\n',
      '3:5-13',
      '.a\n  @keyframes b\n    from\n      top: 0\n',
    ],
    [
      'a selector with &',
      '.a\n  @at-root .c &\n    top: 0\n',
      '2:3-11',
      '.a\n  .c &\n    top: 0\n',
    ],
    ['a lone &', '.a\n  @at-root &\n    top: 0\n', '2:3-11', '.a\n  &\n    top: 0\n'],
    ['a suffix', '.a\n  @at-root &-b\n    top: 0\n', '2:3-11', '.a\n  &-b\n    top: 0\n'],
    [
      'a suffix with an interpolation',
      '$i: 1\n.a\n  @at-root &-#{$i}\n    top: 0\n',
      '3:3-11',
      '$i: 1\n.a\n  &-#{$i}\n    top: 0\n',
    ],
    [
      'a list with & in each selector',
      '.a\n  @at-root & .b, :not(&)\n    top: 0\n',
      '2:3-11',
      '.a\n  & .b, :not(&)\n    top: 0\n',
    ],
    [
      'a block of rules with &',
      '.a\n  @at-root // c\n    .c &\n      top: 0\n    // d\n    &-b\n      top: 1\n',
      '2:3-11',
      '.a\n  // c\n  .c &\n    top: 0\n  // d\n  &-b\n    top: 1\n',
    ],
    [
      'a selector with & in @media in a rule',
      '.a\n  @media print\n    @at-root .c &\n      top: 0\n',
      '3:5-13',
      '.a\n  @media print\n    .c &\n      top: 0\n',
    ],
    [
      'a selector with & in a mixin',
      '=m\n  @at-root .c &\n    top: 0\n.a\n  +m\n',
      '2:3-11',
      '=m\n  .c &\n    top: 0\n.a\n  +m\n',
    ],
    [
      'a selector with & in the content of a mixin',
      '=m\n  .b\n    @content\n.a\n  +m\n    @at-root .c &\n      top: 0\n',
      '6:5-13',
      '=m\n  .b\n    @content\n.a\n  +m\n    .c &\n      top: 0\n',
    ],
    [
      'a query for rules with &',
      '.a\n  @at-root (without: rule)\n    &-b\n      top: 0\n',
      '2:3-11',
      '.a\n  &-b\n    top: 0\n',
    ],
    [
      'a query for media with no @media',
      '.a\n  @supports (x: 1)\n    @at-root (without: media)\n      .b\n        top: 0\n',
      '3:5-13',
      '.a\n  @supports (x: 1)\n    .b\n      top: 0\n',
    ],
    [
      'a query for two at-rules with neither',
      '.a\n  @at-root (without: media supports)\n    .b\n      top: 0\n',
      '2:3-11',
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a query that keeps all',
      '.a\n  @media print\n    @at-root (with: all)\n      .b\n        top: 0\n',
      '3:5-13',
      '.a\n  @media print\n    .b\n      top: 0\n',
    ],
    [
      'a query that keeps rules, with no at-rule',
      '.a\n  @at-root (with: rule)\n    .b\n      top: 0\n',
      '2:3-11',
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a query that keeps rules and media',
      '.a\n  @media print\n    @at-root (with: rule media)\n      .b\n        top: 0\n',
      '3:5-13',
      '.a\n  @media print\n    .b\n      top: 0\n',
    ],
    [
      'a query with capitals',
      '.a\n  @at-root (WITHOUT: MEDIA)\n    .b\n      top: 0\n',
      '2:3-11',
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a query that keeps rules in @each, @if, @else, @for and @while',
      '$i: 1\n@each $j in a\n  @if false\n    .a\n      top: 0\n  @else\n    @for $k from 1 through 1\n      @while $i < 2\n        $i: $i + 1\n        .b\n          @at-root (with: rule)\n            .c\n              top: 0\n',
      '11:11-19',
      '$i: 1\n@each $j in a\n  @if false\n    .a\n      top: 0\n  @else\n    @for $k from 1 through 1\n      @while $i < 2\n        $i: $i + 1\n        .b\n          .c\n            top: 0\n',
    ],
    [
      'a query that keeps rules in @if',
      '.a\n  @if true\n    @at-root (with: rule)\n      .b\n        top: 0\n',
      '3:5-13',
      '.a\n  @if true\n    .b\n      top: 0\n',
    ],
    ['CRLF and a mark', '\uFEFF@at-root .a\r\n  top: 0\r\n', '1:1-9', '.a\n  top: 0\n'],
    [
      'a keyframe in a mixin',
      '=m\n  @keyframes a\n    @at-root from\n      top: 0\n.a\n  +m\n',
      '3:5-13',
      '=m\n  @keyframes a\n    from\n      top: 0\n.a\n  +m\n',
    ],
    [
      'a vendor keyframe',
      '.b\n  @-webkit-keyframes a\n    @at-root from\n      top: 0\n',
      '3:5-13',
      '.b\n  @-webkit-keyframes a\n    from\n      top: 0\n',
    ],
    [
      'a query that keeps rules in @at-root',
      '.a\n  @at-root .b\n    left: 0\n    @at-root (with: rule)\n      .c\n        top: 0\n',
      '4:5-13',
      '.a\n  @at-root .b\n    left: 0\n    .c\n      top: 0\n',
    ],
    [
      'a query that keeps all in a mixin',
      '=m\n  @at-root (with: all)\n    .b\n      top: 0\n.a\n  +m\n',
      '2:3-11',
      '=m\n  .b\n    top: 0\n.a\n  +m\n',
    ],
    [
      'a query for rules in an at-rule with an interpolation',
      '$q: media\n@#{$q} print\n  @at-root .a\n    &-b\n      top: 0\n  @at-root & .c\n    top: 1\n',
      '6:3-11',
      '$q: media\n@#{$q} print\n  @at-root .a\n    &-b\n      top: 0\n  & .c\n    top: 1\n',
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
    ['a selector in a rule', '.a\n  @at-root .b\n    top: 0\n', '.a\n  .b\n    top: 0\n'],
    ['#{&}', '.a\n  @at-root b#{&}\n    top: 0\n', '.a\n  b#{&}\n    top: 0\n'],
    [
      'a list with one selector with no &',
      '.a\n  @at-root .c &, .b\n    top: 0\n',
      '.a\n  .c &, .b\n    top: 0\n',
    ],
    ['& in a string', '.a\n  @at-root [b="&"]\n    top: 0\n', '.a\n  [b="&"]\n    top: 0\n'],
    ['& in a comment', '.a\n  @at-root .b /* & */\n    top: 0\n', '.a\n  .b /* & */\n    top: 0\n'],
    [
      '& beside an interpolation with a list',
      '$l: "b, c"\n.a\n  @at-root & #{$l}\n    top: 0\n',
      '$l: "b, c"\n.a\n  & #{$l}\n    top: 0\n',
    ],
    [
      'a block with one rule with no &',
      '.a\n  @at-root\n    &-b\n      top: 0\n    .c\n      top: 0\n',
      '.a\n  &-b\n    top: 0\n  .c\n    top: 0\n',
    ],
    [
      'a block with a comment that Sass writes',
      '.a\n  left: 0\n  @at-root\n    /* c */\n    &-b\n      top: 0\n',
      '.a\n  left: 0\n  /* c */\n  &-b\n    top: 0\n',
    ],
    [
      'a selector in a mixin',
      '=m\n  @at-root .b\n    top: 0\n.a\n  +m\n',
      '=m\n  .b\n    top: 0\n.a\n  +m\n',
    ],
    [
      'a selector in the content of a mixin',
      '=m\n  .a\n    @content\n+m\n  @at-root .b\n    top: 0\n',
      '=m\n  .a\n    @content\n+m\n  .b\n    top: 0\n',
    ],
    [
      'a query for the @media around it',
      '.a\n  @media print\n    @at-root (without: media)\n      &-b\n        top: 0\n',
      '.a\n  @media print\n    &-b\n      top: 0\n',
    ],
    [
      'a query for another at-rule around it',
      '@layer x\n  @at-root (without: layer)\n    .b\n      top: 0\n',
      '@layer x\n  .b\n    top: 0\n',
    ],
    [
      'a query for all in a rule',
      '.a\n  @at-root (without: all)\n    .b\n      top: 0\n',
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a query in capitals for the @media around it',
      '.a\n  @media print\n    @at-root (without: MEDIA)\n      &-b\n        top: 0\n',
      '.a\n  @media print\n    &-b\n      top: 0\n',
    ],
    [
      'a query for the @MEDIA around it',
      '.a\n  @MEDIA print\n    @at-root (without: media)\n      &-b\n        top: 0\n',
      '.a\n  @MEDIA print\n    &-b\n      top: 0\n',
    ],
    [
      'a query that keeps media',
      '.a\n  @at-root (with: media)\n    .b\n      top: 0\n',
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a query that keeps rules in @media',
      '.a\n  @media print\n    @at-root (with: rule)\n      .b\n        top: 0\n',
      '.a\n  @media print\n    .b\n      top: 0\n',
    ],
    [
      'a query for media in a mixin',
      '=m\n  @at-root (without: media)\n    &-b\n      top: 0\n.a\n  @media print\n    +m\n',
      '=m\n  &-b\n    top: 0\n.a\n  @media print\n    +m\n',
    ],
    [
      'a query with an interpolation',
      '$q: rule\n.a\n  @at-root (without: #{$q})\n    .b\n      top: 0\n',
      '$q: rule\n.a\n  .b\n    top: 0\n',
    ],
    [
      'a block with a variable',
      '$x: 0\n@at-root\n  $x: 1\n  .a\n    top: $x\n.b\n  top: $x\n',
      '$x: 0\n$x: 1\n.a\n  top: $x\n.b\n  top: $x\n',
    ],
    [
      'a query for the @media around @keyframes',
      '@media print\n  @keyframes a\n    @at-root (without: media)\n      from\n        top: 0\n',
      '@media print\n  @keyframes a\n    from\n      top: 0\n',
    ],
    [
      'a query in an at-rule with an interpolation',
      '$q: media\n@#{$q} print\n  @at-root (without: media)\n    .b\n      top: 0\n',
      '$q: media\n@#{$q} print\n  .b\n    top: 0\n',
    ],
    [
      'a query for supports in a mixin',
      '=m\n  @at-root (without: supports)\n    .b\n      top: 0\n@supports (x: 1)\n  +m\n',
      '=m\n  .b\n    top: 0\n@supports (x: 1)\n  +m\n',
    ],
    [
      'a query for rules and media in a mixin',
      '=m\n  @at-root (without: rule media)\n    &-b\n      top: 0\n@media print\n  .a\n    +m\n',
      '=m\n  &-b\n    top: 0\n@media print\n  .a\n    +m\n',
    ],
    [
      'a query that keeps rules and media in a mixin',
      '=m\n  @at-root (with: rule media)\n    .b\n      top: 0\n@supports (x: 1)\n  +m\n',
      '=m\n  .b\n    top: 0\n@supports (x: 1)\n  +m\n',
    ],
    [
      'a block with a variable in @if',
      '$x: 0\n@at-root\n  @if true\n    $x: 1\n  .a\n    top: $x\n.b\n  top: $x\n',
      '$x: 0\n@if true\n  $x: 1\n.a\n  top: $x\n.b\n  top: $x\n',
    ],
  ])('accepts %s, where the repair gives other CSS', async (_name, code, repaired) => {
    expect(await lint(true, code)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).error).toBeUndefined();
      expect(flat(compile(sass, repaired).css)).not.toBe(flat(compile(sass, code).css));
    }
  });

  it.each([
    ['a block with a mixin', '@at-root\n  =m\n    top: 0\n  .a\n    +m\n'],
    ['a block with a function', '@at-root\n  @function f()\n    @return 1\n  .a\n    top: f()\n'],
    ['a block with an at-rule', '.a\n  @at-root\n    @media print\n      &-b\n        top: 0\n'],
    ['a block with @import', '@at-root\n  @import "a.css"\n'],
    ['another at-rule', '@media print\n  .a\n    top: 0\n'],
    ['a block with no statement', '@at-root\n  // c\n'],
    [
      'a query that Sass reads from a string',
      '.a\n  @at-root (without: "media")\n    .b\n      top: 0\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual([]);
  });

  it('obeys a disable comment', async () => {
    const code = `// stylelint-disable-next-line ${RULE}\n@at-root .a\n  top: 0\n`;
    expect(await lint(true, code)).toEqual([]);
  });

  it('reads .scss and a style block', async () => {
    const scss =
      '@at-root .a { top: 0 }\n.b { @at-root .c & { top: 0 } @at-root .d { top: 0 } @at-root { &-e { top: 0 } } @at-root .f { & { top: 0 } } }\n';
    expect(await lint(true, scss, postcssScss)).toEqual([
      `1:1-9 ${TEXT}`,
      `2:6-14 ${TEXT}`,
      `2:54-62 ${TEXT}`,
    ]);
    const signs = '.a { @at-root & > > .b { top: 0 } }\n';
    expect(await lint(true, signs, postcssScss)).toEqual([]);
    const variable = '@at-root .a { $b: 1; top: $b }\n';
    expect(await lint(true, variable, postcssScss)).toEqual([`1:1-9 ${TEXT}`]);
    const block = '<p></p>\n<style lang="sass">\n.a\n  @at-root &-b\n    top: 0\n</style>\n';
    expect(await lint(true, block, html)).toEqual([`4:3-11 ${TEXT}`]);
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
