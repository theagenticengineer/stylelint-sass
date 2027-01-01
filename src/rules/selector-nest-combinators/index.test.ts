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

const RULE = 'sass/selector-nest-combinators';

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

const nest = (place: string, selector: string): string =>
  `${place} Expected "${selector}" to be in a nested rule`;
const text = (css: string): string => css.replace(/\s+/g, ' ');

describe(RULE, () => {
  // Each row: the code, the reports, and the same CSS in the nested form.
  it.each([
    ['a descendant', '.a .b\n  top: 0\n', [nest('1:4-6', '.b')], '.a\n  .b\n    top: 0\n'],
    ['a child', '.a > .b\n  top: 0\n', [nest('1:6-8', '> .b')], '.a\n  > .b\n    top: 0\n'],
    [
      'signs with no space',
      'a+b~c\n  top: 0\n',
      [nest('1:3-4', '+ b'), nest('1:5-6', '~ c')],
      'a\n  + b\n    ~ c\n      top: 0\n',
    ],
    [
      'a type with a namespace',
      '.a svg|b\n  top: 0\n',
      [nest('1:4-9', 'svg|b')],
      '.a\n  svg|b\n    top: 0\n',
    ],
    ['a second class', '.a.b\n  top: 0\n', [nest('1:3-5', '&.b')], '.a\n  &.b\n    top: 0\n'],
    [
      'a pseudo-class',
      'a:not(.b .c)\n  top: 0\n',
      [nest('1:2-13', '&:not(.b .c)')],
      'a\n  &:not(.b .c)\n    top: 0\n',
    ],
    [
      'a pseudo-element',
      '.a::before\n  top: 0\n',
      [nest('1:3-11', '&::before')],
      '.a\n  &::before\n    top: 0\n',
    ],
    [
      'an attribute',
      'a[b="c, d"]\n  top: 0\n',
      [nest('1:2-12', '&[b="c, d"]')],
      'a\n  &[b="c, d"]\n    top: 0\n',
    ],
    [
      'an id and a placeholder',
      '*#a%b .c\n  top: 0\n.d\n  @extend %b\n',
      [nest('1:2-4', '&#a'), nest('1:4-6', '&%b'), nest('1:7-9', '.c')],
      '*\n  &#a\n    &%b\n      .c\n        top: 0\n.d\n  @extend %b\n',
    ],
    [
      'a part after &',
      '.a\n  &:hover .b\n    top: 0\n',
      [nest('2:11-13', '.b')],
      '.a\n  &:hover\n    .b\n      top: 0\n',
    ],
    [
      'a part after a second &',
      '.a\n  .b &.c\n    top: 0\n',
      [nest('2:7-9', '&.c')],
      '.a\n  .b &\n    &.c\n      top: 0\n',
    ],
    [
      'a part after a suffix',
      '.a\n  &-b:hover\n    top: 0\n',
      [nest('2:6-12', '&:hover')],
      '.a\n  &-b\n    &:hover\n      top: 0\n',
    ],
    [
      'a part after a sign and a class',
      '.a\n  > .b .c\n    top: 0\n',
      [nest('2:8-10', '.c')],
      '.a\n  > .b\n    .c\n      top: 0\n',
    ],
    [
      'a name with an interpolation',
      '$i: 1\n.a-#{$i} .b\n  top: 0\n',
      [nest('2:10-12', '.b')],
      '$i: 1\n.a-#{$i}\n  .b\n    top: 0\n',
    ],
    [
      'a list with one first part',
      'a:hover, a:focus,\na .b\n  top: 0\n',
      [nest('1:2-8', '&:hover'), nest('1:11-17', '&:focus'), nest('2:3-5', '.b')],
      'a\n  &:hover, &:focus,\n  .b\n    top: 0\n',
    ],
    [
      'a list with two equal parts',
      '.a > .b .c, .a>.b.d\n  top: 0\n',
      [
        nest('1:6-8', '> .b'),
        nest('1:9-11', '.c'),
        nest('1:16-18', '> .b'),
        nest('1:18-20', '&.d'),
      ],
      '.a\n  > .b\n    .c, &.d\n      top: 0\n',
    ],
    [
      'a list where a selector ends',
      '.a.b, .a.b .c\n  top: 0\n',
      [nest('1:3-5', '&.b'), nest('1:9-11', '&.b')],
      '.a\n  &.b, &.b .c\n    top: 0\n',
    ],
    [
      '@media between two rules',
      '.a\n  @media print\n    .b .c\n      top: 0\n',
      [nest('3:8-10', '.c')],
      '.a\n  @media print\n    .b\n      .c\n        top: 0\n',
    ],
    [
      '@at-root',
      '.a\n  @at-root .b .c\n    top: 0\n',
      [nest('2:15-17', '.c')],
      '.a\n  @at-root .b\n    .c\n      top: 0\n',
    ],
    [
      'the content of a mixin',
      '=m\n  @content\n+m\n  .a .b\n    top: 0\n',
      [nest('4:6-8', '.b')],
      '=m\n  @content\n+m\n  .a\n    .b\n      top: 0\n',
    ],
    [
      'a comment between the parts',
      '.a /* .x */ .b // .c .d\n  top: 0\n',
      [nest('1:13-15', '.b')],
      '.a\n  .b\n    top: 0\n',
    ],
    [
      'a file with CRLF and a mark',
      '\uFEFF.a .b\r\n  top: 0\r\n',
      [nest('1:4-6', '.b')],
      '.a\n  .b\n    top: 0\n',
    ],
  ])('reports %s, with "always"', async (_name, code, expected, nested) => {
    expect(await lint('always', code)).toEqual(expected);
    expect(await lint('always', nested)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, code);
      expect(error).toBeUndefined();
      expect(text(compile(sass, nested).css)).toBe(text(css));
    }
  });

  it.each([
    ['one part', '.a, b, #c, ::d, [e="f g"], :nth-child(2n + 1), *, svg|a\n  top: 0\n'],
    ['a pair in an argument', ':is(.a .b, c:hover)\n  top: 0\n'],
    ['one part after &', '.a\n  & .b\n    top: 0\n  &:hover\n    top: 0\n  & > .c\n    top: 0\n'],
    ['a part after a sign', '.a\n  > .b\n    top: 0\n'],
    ['parts before &', '.a\n  .b.c > &\n    top: 0\n'],
    ['parts before & in an argument', '.a\n  .b:not(&)\n    top: 0\n'],
    ['a list with other first parts', '.a .b, .c .d\n  top: 0\n'],
    ['a list with a gap', '.a,, .b\n  top: 0\n'],
    ['a list with one short selector', '.a, .a .b\n  top: 0\n'],
    ['a list with other signs', '.a\n  > .b .c, + .b .c\n    top: 0\n'],
    ['a list where one part stands before &', '.a\n  .b .c, .b .d &\n    top: 0\n'],
    ['an interpolation with a list', '$l: ".a, .b"\n#{$l} .c, .d #{$l}\n  top: 0\n'],
    ['an interpolation with a list beside a pair', '$l: ".a, .b"\n.c.d #{$l}\n  top: 0\n'],
    ['#{&}', '.a\n  @at-root b#{&} .c\n    top: 0\n'],
    ['a keyframe', '@keyframes a\n  from, 50%\n    top: 0\n'],
    [
      'a percentage in the content of a mixin',
      '=k\n  @keyframes a\n    @content\n+k\n  50%\n    top: 0\n',
    ],
    ['a nested property', '.a\n  font:\n    size: 1px\n'],
  ])('accepts %s, with "always"', async (_name, code) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await lint('always', code)).toEqual([]);
  });

  it('accepts a list whose nested form gives other CSS', () => {
    const list = '$l: ".a, .b"\n#{$l}';
    for (const sass of [sass1, sass2]) {
      expect(text(compile(sass, `${list} .c\n  top: 0\n`).css)).toMatch(/^\.a, \.b \.c /);
      expect(text(compile(sass, `${list}\n  .c\n    top: 0\n`).css)).toMatch(/^\.a \.c, \.b \.c /);
    }
  });

  it.each([
    ['a nested rule', '.a\n  .b\n    top: 0\n', ['2:3-5']],
    ['a nested list', '.a\n  > .b,\n  &:hover // .c\n    top: 0\n', ['2:3-3:10']],
    ['a suffix in a suffix', '.a\n  &-b\n    &-c\n      top: 0\n', ['2:3-6', '3:5-8']],
    ['a rule in @media in a rule', '.a\n  @media print\n    .b\n      top: 0\n', ['3:5-7']],
    ['a rule in @each in a rule', '.a\n  @each $i in b, c\n    .#{$i}\n      top: 0\n', ['3:5-11']],
    ['a nested rule in a mixin', '=m\n  .a\n    .b\n      top: 0\n', ['3:5-7']],
    [
      '& at the start in a mixin',
      '=m\n  .a, .b\n    &:hover, & + .c, &-d\n      top: 0\n.p\n  +m\n',
      ['3:5-25'],
    ],
    ['a part before &', '.a, .b\n  .c &, .c > &:hover\n    top: 0\n', ['2:3-21']],
    ['two & in one rule', '.a\n  & + &, .b:not(&), &:not(&-c)\n    top: 0\n', ['2:3-31']],
    [
      'a part before & in a mixin, below @at-root',
      '=m\n  @at-root .a\n    .b &\n      top: 0\n.p\n  +m\n',
      ['3:5-9'],
    ],
    ['a sign before the outer selector', '.a\n  > .b\n    .c\n      top: 0\n', ['2:3-7', '3:5-7']],
    ['an interpolation in a name', '$i: 1\n.a-#{$i}\n  .b-#{$i}\n    top: 0\n', ['3:3-11']],
  ])('reports %s, with "never"', async (_name, code, places) => {
    expectValid(code);
    expect(await lint('never', code)).toEqual(
      places.map((place) => `${place} Unexpected nested selector`),
    );
  });

  it.each([
    ['a selector with combinators', '.a .b > c:hover, .d\n  top: 0\n'],
    ['a rule in @media', '@media print\n  .a .b\n    top: 0\n'],
    ['a rule in a mixin and in its content', '=m\n  .a\n    @content\n+m\n  .b\n    top: 0\n'],
    [
      'the content of a mixin in a rule',
      '=m\n  @media print\n    @content\n.a\n  +m\n    .b\n      top: 0\n',
    ],
    [
      '@at-root',
      '.a\n  @at-root .b\n    top: 0\n  @at-root\n    @media print\n      .c\n        top: 0\n',
    ],
    ['a keyframe', '@keyframes a\n  from\n    top: 0\n'],
    ['a keyframe in a rule', '.a\n  @keyframes b\n    from\n      top: 0\n'],
    ['a keyframe with a prefix', '.a\n  @-webkit-keyframes b\n    from\n      top: 0\n'],
    [
      'a keyframe in a control at-rule',
      '.a\n  @keyframes b\n    @each $i in 10, 20\n      @if $i > 0\n        #{$i * 1%}, 90%\n          top: 0\n        from\n          top: 0\n',
    ],
    [
      'a keyframe in the content of a mixin',
      '=m\n  @content\n.a\n  @keyframes b\n    +m\n      from\n        top: 0\n',
    ],
    ['a keyframe in capitals', '.a\n  @KEYFRAMES b\n    from\n      top: 0\n'],
    ['a nested property', '.a\n  font:\n    size: 1px\n'],
  ])('accepts %s, with "never"', async (_name, code) => {
    expectValid(code);
    expect(await lint('never', code)).toEqual([]);
  });

  // Each row: the code, and the form of one rule, which gives other CSS.
  it.each([
    [
      'an interpolation with a list',
      '$l: ".x, .y"\n.a\n  #{$l}\n    top: 0\n',
      '$l: ".x, .y"\n.a #{$l}\n  top: 0\n',
    ],
    [
      'an interpolation with & in its value',
      '$s: "&::before"\n.a\n  #{$s}\n    top: 0\n',
      '$s: "&::before"\n.a #{$s}\n  top: 0\n',
    ],
    [
      'a rule in an interpolation with a list',
      '$l: ".x, .y"\n#{$l}\n  &-b\n    top: 0\n',
      '$l: ".x, .y"\n#{$l}-b\n  top: 0\n',
    ],
    [
      'a rule two levels below such an interpolation',
      '$l: ".x, .y"\n#{$l}\n  @media print\n    &-b &\n      &:hover\n        top: 0\n',
      '$l: ".x, .y"\n@media print\n  #{$l}-b #{$l}:hover\n    top: 0\n',
    ],
    [
      'a part before & in a mixin',
      '=m\n  .a\n    .dark &\n      top: 0\n.p\n  +m\n',
      '=m\n  .dark .a\n    top: 0\n.p\n  +m\n',
    ],
    [
      'a part before & two levels deep in a mixin',
      '=m\n  .a\n    &:hover\n      .dark &\n        top: 0\n.p\n  +m\n',
      '=m\n  .dark .a:hover\n    top: 0\n.p\n  +m\n',
    ],
    [
      'a part before & in one place of a list in a mixin',
      '=m\n  &-a, .b\n    .dark &\n      top: 0\n.p\n  +m\n',
      '=m\n  .dark &-a, .dark .b\n    top: 0\n.p\n  +m\n',
    ],
    [
      'a part before & in an argument in a mixin',
      '=m\n  .a\n    &:not(.dark &)\n      top: 0\n.p\n  +m\n',
      '=m\n  .a:not(.dark .a)\n    top: 0\n.p\n  +m\n',
    ],
    [
      'two & in a mixin',
      '=m\n  .a\n    & + &\n      top: 0\n.p\n  +m\n',
      '=m\n  .a + .a\n    top: 0\n.p\n  +m\n',
    ],
    [
      'a part before & in the content of a mixin',
      '=m\n  @content\n.p\n  +m\n    .a\n      .dark &\n        top: 0\n',
      '=m\n  @content\n.p\n  +m\n    .dark .a\n      top: 0\n',
    ],
    ['two & in a list', '.a, .b\n  & + &\n    top: 0\n', '.a + .a, .b + .b\n  top: 0\n'],
    [
      'an interpolated & in a list',
      '.a, .b\n  &-x#{&}\n    top: 0\n',
      '.a-x.a, .b-x.b\n  top: 0\n',
    ],
    [
      'a variable that holds &',
      '.a\n  $r: &\n  .b\n    top: inspect($r)\n',
      '$r: &\n.a .b\n  top: inspect($r)\n',
    ],
    [
      'a copy of a variable that holds &',
      '.a\n  $r_r: "#{&}" // c\n  $s: $r-r\n  .b\n    top: inspect($s)\n',
      '$r_r: "#{&}"\n$s: $r-r\n.a .b\n  top: inspect($s)\n',
    ],
    [
      'a rule in an @if that reads &',
      '.a\n  @if & != null\n    .b\n      top: 0\n',
      '@if & != null\n  .a .b\n    top: 0\n',
    ],
    [
      'a rule in an @else of an @if that reads &',
      '.a\n  @if & == null\n    left: 0\n  @else if true\n    right: 0\n  @else\n    .b\n      top: 0\n',
      '@if & == null\n  .a\n    left: 0\n@else\n  .a .b\n    top: 1px\n',
    ],
    [
      'a rule above an @else that reads &',
      '$i: 1\n.a\n  @if $i == 2\n    .b\n      top: 0\n  @else if $i == 3\n    left: 0\n  @else if &\n    right: 0\n',
      '$i: 1\n@if $i == 2\n  .a .b\n    top: 0\n@else if &\n  .a\n    right: 0\n',
    ],
    [
      'a rule in an @each over &',
      '.a\n  @each $s in &\n    .b\n      top: inspect($s)\n',
      '@each $s in &\n  .a .b\n    top: inspect($s)\n',
    ],
    [
      'a rule in an at-rule that reads a variable with &',
      '.a\n  $r: &\n  @media print\n    @if $r\n      .b\n        top: 0\n',
      '$r: &\n@media print\n  @if $r\n    .a .b\n      top: 0\n',
    ],
    [
      'a variable that holds & from an @if',
      '.a\n  $r: 0\n  @if true\n    $r: &\n  .b\n    top: inspect($r)\n',
      '$r: 0\n@if true\n  $r: &\n.a .b\n  top: inspect($r)\n',
    ],
    [
      'a variable that holds & from an @if at the root',
      '$r: 0\n.a\n  @if true\n    $r: & !global\n  .b\n    top: inspect($r)\n',
      '$r: 0\n@if true\n  $r: & !global\n.a .b\n  top: inspect($r)\n',
    ],
    [
      'a variable that holds & from an inner rule',
      '.a\n  $r: 0\n  .c\n    $r: &\n  .b\n    top: inspect($r)\n',
      '$r: 0\n.a .b\n  top: inspect($r)\n',
    ],
    [
      'a part before & in the content of a mixin with a rule, below @at-root',
      '=m\n  .p\n    @content\n.a\n  @at-root\n    +m\n      .b\n        .d &\n          top: 0\n',
      '=m\n  .p\n    @content\n.a\n  @at-root\n    +m\n      .d .b\n        top: 0\n',
    ],
    [
      'a part before & in a rule that stays nested',
      '.a, .b\n  & + &, .c\n    .d &\n      top: 0\n',
      '.a, .b\n  .d & + &, .d .c\n    top: 0\n',
    ],
    [
      '& in an argument in a list',
      '.a, .b\n  .c:not(&)\n    top: 0\n',
      '.c:not(.a), .c:not(.b)\n  top: 0\n',
    ],
    [
      '& at the start and in an argument below a list',
      '.a, .b\n  .c\n    &:not(&-x)\n      top: 0\n',
      '.a .c:not(.a .c-x), .b .c:not(.b .c-x)\n  top: 0\n',
    ],
  ])('accepts %s, with "never"', async (_name, code, single) => {
    const line = code.slice(0, code.indexOf('top:')).split('\n').length - 1;
    const places = await lint('never', code);
    expect(places.filter((place) => place.startsWith(`${line}:`))).toEqual([]);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).error).toBeUndefined();
      expect(text(compile(sass, single).css)).not.toBe(text(compile(sass, code).css));
    }
  });

  // Each row: the code, the place of the inner rule, and its full selector.
  it.each([
    [
      'a part before &',
      '.a, .b\n  .c > &-d\n    top: 0\n',
      '2:3-11',
      '.c > .a-d, .c > .b-d\n  top: 0\n',
    ],
    [
      'a part before & in an at-rule',
      '.a, .e\n  @media print\n    .dark &\n      top: 0\n',
      '3:5-12',
      '@media print\n  .dark .a, .dark .e\n    top: 0\n',
    ],
    [
      'a rule in an @if with & in a string and in a comment',
      '.a\n  @if "&" != "b" /* & */\n    .b\n      top: 0\n',
      '3:5-7',
      '@if "&" != "b" /* & */\n  .a .b\n    top: 0\n',
    ],
    [
      'a variable with the name of one that holds & in a mixin and in another rule',
      '=m\n  $r: &\n  top: inspect($r)\n.c\n  $r: &\n  top: inspect($r)\n.a\n  $r: 1px\n  .b\n    top: $r\n',
      '9:3-5',
      '=m\n  $r: &\n  top: inspect($r)\n.c\n  $r: &\n  top: inspect($r)\n$r: 1px\n.a .b\n  top: $r\n',
    ],
    [
      'a variable beside one that holds &',
      '.a\n  $r: &\n  $s: "&"\n  .b\n    top: $s\n',
      '4:3-5',
      '.a\n  $r: &\n$s: "&"\n.a .b\n  top: $s\n',
    ],
    [
      'a variable with a string with an escaped quote',
      '.a\n  $s: "&\\""\n  .b\n    top: $s\n',
      '3:3-5',
      '$s: "&\\""\n.a .b\n  top: $s\n',
    ],
    [
      'a variable with a string with an escaped single quote',
      ".a\n  $s: '&\\''\n  .b\n    top: $s\n",
      '3:3-5',
      "$s: '&\\''\n.a .b\n  top: $s\n",
    ],
    [
      'a variable with a string with a hash',
      '.a\n  $s: "#&"\n  .b\n    top: $s\n',
      '3:3-5',
      '$s: "#&"\n.a .b\n  top: $s\n',
    ],
    [
      'a variable with a string with a hash and single quotes',
      ".a\n  $s: '#&'\n  .b\n    top: $s\n",
      '3:3-5',
      "$s: '#&'\n.a .b\n  top: $s\n",
    ],
    [
      'a variable with a comment',
      '.a\n  $s: 1px /* & */\n  .b\n    top: $s\n',
      '3:3-5',
      '$s: 1px\n.a .b\n  top: $s\n',
    ],
    [
      'a variable whose name starts as one that holds &',
      '.a\n  $ré: &\n  $rê: 1px\n  .b\n    top: $rê\n',
      '4:3-5',
      '$rê: 1px\n.a .b\n  top: $rê\n',
    ],
    [
      'a rule in an interpolated rule, below @at-root',
      '$l: ".x, .y"\n#{$l}\n  @at-root .b\n    .c\n      top: 0\n',
      '4:5-7',
      '$l: ".x, .y"\n#{$l}\n  @at-root .b .c\n    top: 0\n',
    ],
    [
      'a rule below @at-root with &',
      '$l: ".x, .y"\n#{$l}\n  @at-root .b &\n    .c:not(&)\n      top: 0\n',
      '4:5-14',
      '$l: ".x, .y"\n#{$l}\n  @at-root .c:not(.b &)\n    top: 0\n',
    ],
    ['two &', '.a\n  & + &\n    top: 0\n', '2:3-8', '.a + .a\n  top: 0\n'],
    ['& in an argument', '.a\n  &:not(&-b)\n    top: 0\n', '2:3-13', '.a:not(.a-b)\n  top: 0\n'],
    [
      'a rule in a mixin',
      '=m\n  .a\n    &:hover, .b\n      top: 0\n.p, .q\n  +m\n',
      '3:5-16',
      '=m\n  .a:hover, .a .b\n    top: 0\n.p, .q\n  +m\n',
    ],
    [
      'a part before & that the outer rule has',
      '=m\n  &:hover\n    .b &, & + &, .c:not(&)\n      top: 0\n.p, .q\n  +m\n',
      '3:5-27',
      '=m\n  .b &:hover, &:hover + &:hover, .c:not(&:hover)\n    top: 0\n.p, .q\n  +m\n',
    ],
    [
      'a part before & of @at-root',
      '=m\n  @at-root .b &, .c\n    .d &\n      top: 0\n.p\n  +m\n',
      '3:5-9',
      '=m\n  @at-root .d .b &, .d .c\n    top: 0\n.p\n  +m\n',
    ],
  ])(
    'reports %s, which has a full selector with the same CSS',
    async (_name, code, place, single) => {
      expect(await lint('never', code)).toEqual([`${place} Unexpected nested selector`]);
      expect(await lint('never', single)).toEqual([]);
      for (const sass of [sass1, sass2]) {
        const { css, error } = compile(sass, code);
        expect(error).toBeUndefined();
        expect(text(compile(sass, single).css)).toBe(text(css));
      }
    },
  );

  it('reports a rule in each branch of an @if with & in its blocks', async () => {
    const code = '.a\n  @if true\n    &:hover\n      top: 0\n  @else\n    &:focus\n      top: 0\n';
    expectValid(code);
    expect(await lint('never', code)).toEqual(
      ['3:5-12', '6:5-12'].map((place) => `${place} Unexpected nested selector`),
    );
  });

  it('reads an @else with nothing before it, which Dart Sass rejects', async () => {
    const code = '.a { @else { .b { top: 0 } } }';
    expect(await lint('never', code, postcssScss)).toEqual(['1:14-16 Unexpected nested selector']);
  });

  it('reports a part before & three levels deep, which has a full selector', async () => {
    const code = '.a\n  .b\n    .c\n      .dark &\n        top: 0\n';
    expect(await lint('never', code)).toEqual(
      ['2:3-5', '3:5-7', '4:7-14'].map((place) => `${place} Unexpected nested selector`),
    );
    for (const sass of [sass1, sass2]) {
      expect(text(compile(sass, code).css)).toBe(
        text(compile(sass, '.dark .a .b .c\n  top: 0\n').css),
      );
    }
  });

  // Each row: the at-rule between the two rules, which moves out whole.
  it.each([
    '@media print',
    '@supports (top: 0)',
    '@container (width > 1px)',
    '@layer b',
    '@if $i == 1',
    '@each $j in x, y',
    '@for $j from 1 through 2',
    '@while $i < 3',
  ])('reports a rule in %s, which gives the same CSS below it', async (rule) => {
    const next = rule.startsWith('@while') ? '$i: $i + 1\n' : '';
    const name = /\$j/.test(rule) ? '.b-#{$j}' : '.b';
    const code = `$i: 1\n.a\n  left: 0\n  ${rule}\n    ${name}\n      top: $i\n    &:hover\n      top: 1px\n${next && `    ${next}`}  right: 0\n`;
    const single = `$i: 1\n.a\n  left: 0\n${rule}\n  .a ${name}\n    top: $i\n  .a:hover\n    top: 1px\n${next && `  ${next}`}.a\n  right: 0\n`;
    expect(await lint('never', code)).toHaveLength(2);
    expect(await lint('never', single)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, code);
      expect(error).toBeUndefined();
      expect(text(compile(sass, single).css)).toBe(text(css));
    }
  });

  it('gives the nested form to a message of the user', async () => {
    const message = (selector: string) => `nest ${selector}`;
    expect(await lint(['always', { message }], '.a:hover\n  top: 0\n')).toEqual([
      '1:3-9 nest &:hover',
    ]);
  });

  it.each([true, 'sometimes'])('refuses the option %j', async (option) => {
    const { results } = await stylelint.lint({
      code: '.a .b\n  top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: option } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });

  it('accepts two signs and an empty selector, which Dart Sass rejects', async () => {
    expect(await lint('always', '.a > > .b { top: 0 }', postcssScss)).toEqual([]);
    expect(await lint('always', '{ top: 0 }', postcssScss)).toEqual([]);
  });

  it('accepts a rule in an @else of an @if that reads &, in SCSS', async () => {
    const code = '.a { @if & == null { top: 0 } @else if true { top: 0 } @else { .b { top: 0 } } }';
    expect(await lint('never', code, postcssScss)).toEqual([]);
  });

  it('reads .scss and a style block', async () => {
    const code = '.a\n.b { top: 0; > .c {} font: { size: 1px } font:{size: 1px} }';
    expect(await lint('always', code, postcssScss)).toEqual([nest('2:1-3', '.b')]);
    expect(await lint('never', code, postcssScss)).toEqual(['2:14-18 Unexpected nested selector']);
    const block = '<p></p>\n<style lang="sass">\n.a .b\n  top: 0\n</style>\n';
    expect(await lint('always', block, html)).toEqual([nest('3:4-6', '.b')]);
  });

  it('reads long lists in linear time', async () => {
    const code = `${Array.from({ length: 150000 }, (_, i) => `.a${i % 2}`).join(',')} {}\n`;
    const start = performance.now();
    expect(await lint('always', code, postcssScss)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(4000);
  });
});
