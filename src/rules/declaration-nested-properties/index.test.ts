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

const RULE = 'sass/declaration-nested-properties';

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
  return warnings
    .toSorted((a, b) => a.line - b.line || a.column - b.column)
    .map(({ line, column, endColumn }) => `${line}:${column}-${endColumn}`);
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

const EXCEPT = ['always', { except: ['only-of-namespace'] }];

describe(`${RULE} with "always"`, () => {
  // The cases of stylelint-scss.
  it.each<[string, string, string[]]>([
    ['a property with no hyphen', 'a\n  background: red\n  margin: 0\n', []],
    ['a vendor prefix', 'a\n  -webkit-box-shadow: none\n  -webkit-box-sizing: border-box\n', []],
    ['a group', 'a\n  font:\n    size: 10px\n    weight: 400\n', []],
    [
      'two longhands',
      'a\n  background-color: red\n  background-repeat: no-repeat\n',
      ['2:3-19', '3:3-20'],
    ],
    ['one longhand', 'a\n  background-color: red\n', ['2:3-19']],
    ['a longhand in @media', 'a\n  @media print\n    background-image: none\n', ['3:5-21']],
    [
      'a longhand below a shorthand with children',
      'a\n  background: url(img.png) no-repeat\n    repeat: no-repeat\n' +
        '  background-position: 2px 3px\n',
      ['4:3-22'],
    ],
    [
      'a longhand below a group',
      'a\n  background:\n    repeat: no-repeat\n  background-position: 2px 3px\n',
      ['4:3-22'],
    ],
  ])('reads %s, as stylelint-scss does', async (_name, code, expected) => {
    expect(await places('always', code)).toEqual(expected);
  });

  it('passes longhands around @media, where stylelint-scss reports them', async () => {
    const code =
      'a\n  background-color: red\n  @media print\n    background-image: none\n' +
      '  background-repeat: no-repeat\n';
    expect(await places('always', code)).toEqual(['4:5-21']);
  });

  // One group changes the order of these, or moves a statement. Two groups are divided.
  it.each([
    ['another property', 'a\n  font-size: 1px\n  top: 0\n  font-weight: 700\n'],
    ['the shorthand', 'a\n  font-size: 1px\n  font: b\n  font-weight: 700\n'],
    ['the shorthand with children', 'a\n  font-size: 1px\n  font: b\n    weight: 700\n'],
    ['a mixin', 'a\n  font-size: 1px\n  +b\n  font-weight: 700\n'],
    ['a variable', 'a\n  font-size: 1px\n  $b: 1\n  font-weight: 700\n'],
    ['@if', 'a\n  font-size: 1px\n  @if b\n    top: 0\n  font-weight: 700\n'],
    ['a nested rule', 'a\n  font-size: 1px\n  b\n    top: 0\n  font-weight: 700\n'],
    ['an interpolated name', 'a\n  font-size: 1px\n  font-#{b}: 2\n  font-weight: 700\n'],
    ['an interpolated group', 'a\n  font-size: 1px\n  #{b}:\n    c: 2\n  font-weight: 700\n'],
    ['a divided group', 'a\n  font:\n    size: 1px\n  top: 0\n  font-weight: 700\n'],
    ['a group with a variable', 'a\n  font:\n    $b: 1\n    size: $b\n  font-weight: $b\n'],
  ])('passes a namespace with %s between', async (_name, code) => {
    expect(await places('always', code)).toEqual([]);
  });

  it.each([
    ['a custom property', 'a\n  --font-size: 1px\n'],
    ['an interpolated name', 'a\n  font-#{b}: 1px\n  #{b}-size: 2px\n  font-a#{b}: 3px\n'],
    ['a name with a digit after the hyphen', 'a\n  font-1: 1px\n'],
    ['two hyphens', 'a\n  font--size: 1px\n'],
    ['a variable', 'a\n  $font-size: 1px\n'],
    ['a selector', 'a\n  b-c:hover\n    top: 0\n'],
  ])('passes %s', async (_name, code) => {
    expect(await places('always', code)).toEqual([]);
  });

  // Each row: the reported code, its reports, and the code after the repair of the page.
  it.each<[string, string, string[], string]>([
    [
      'longhands',
      'a\n  top: 0\n  font-size: 1px\n  font-weight: 700\n  left: 0\n',
      ['3:3-12', '4:3-14'],
      'a\n  top: 0\n  font:\n    size: 1px\n    weight: 700\n  left: 0\n',
    ],
    [
      'longhands below the shorthand',
      'a\n  font: 1px b !important\n  font-size: 2px\n',
      ['3:3-12'],
      'a\n  font: 1px b !important\n    size: 2px\n',
    ],
    [
      'the shorthand below longhands',
      'a\n  font-size: 2px\n  font: 1px b\n',
      ['2:3-12'],
      'a\n  font:\n    size: 2px\n  font: 1px b\n',
    ],
    [
      'comments between',
      'a\n  font-size: 1px\n  /* b */\n  // c\n  font-weight: 700\n',
      ['2:3-12', '5:3-14'],
      'a\n  font:\n    size: 1px\n    /* b */\n    // c\n    weight: 700\n',
    ],
    [
      'two groups side by side',
      'a\n  font:\n    size: 1px\n  font:\n    stretch: b\n  font-weight: 700\n',
      ['6:3-14'],
      'a\n  font:\n    size: 1px\n    stretch: b\n    weight: 700\n',
    ],
    [
      'a comment between the name and the colon',
      'a\n  font-size /* b */: 1px\n',
      ['2:3-12'],
      'a\n  font:\n    size /* b */: 1px\n',
    ],
    [
      'a longhand with children',
      'a\n  border-top: 1px\n    color: red\n',
      [],
      'a\n  border-top: 1px\n    color: red\n',
    ],
    [
      'a name in a group',
      'a\n  border:\n    top: 1px\n    top-color: red\n',
      ['4:5-14'],
      'a\n  border:\n    top: 1px\n      color: red\n',
    ],
    [
      'two namespaces',
      'a\n  font-size: 1px\n  margin-top: 2px\n',
      ['2:3-12', '3:3-13'],
      'a\n  font:\n    size: 1px\n  margin:\n    top: 2px\n',
    ],
    [
      'a mixin and a content block',
      '=m\n  font-size: 1px\n  @content\na\n  +m\n    margin-top: 1px\n',
      ['2:3-12', '6:5-15'],
      '=m\n  font:\n    size: 1px\n  @content\na\n  +m\n    margin:\n      top: 1px\n',
    ],
    [
      '@if',
      'a\n  @if true\n    font-size: 1px\n',
      ['3:5-14'],
      'a\n  @if true\n    font:\n      size: 1px\n',
    ],
    [
      '@font-face',
      '@font-face\n  font-family: a\n  src: url(b)\n',
      ['2:3-14'],
      '@font-face\n  font:\n    family: a\n  src: url(b)\n',
    ],
    [
      'a value with a comment under it',
      'a\n  font-size: 1px\n    // b\n',
      ['2:3-12'],
      'a\n  font:\n    size: 1px\n      // b\n',
    ],
    [
      'capitals',
      'a\n  Font-Size: 1px\n  Font-Weight: 700\n',
      ['2:3-12', '3:3-14'],
      'a\n  Font:\n    Size: 1px\n    Weight: 700\n',
    ],
  ])('reports %s, and the repair keeps the CSS', async (_name, code, expected, repaired) => {
    expect(await places('always', code)).toEqual(expected);
    expect(await places('always', repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });
});

describe(`${RULE} with except: ["only-of-namespace"]`, () => {
  // The cases of stylelint-scss.
  it.each<[string, string, string[]]>([
    ['one longhand', 'a\n  background-color: red\n', []],
    [
      'two longhands',
      'a\n  background-color: red\n  background-repeat: no-repeat\n',
      ['2:3-19', '3:3-20'],
    ],
    ['a longhand in @media', 'a\n  color: red\n  @media print\n    background-image: none\n', []],
    ['a group with two children', 'a\n  font:\n    size: 10px\n    weight: 400\n', []],
    ['a group with one child', 'a\n  background:\n    color: red\n', ['2:3-13']],
    ['a shorthand with one child', 'a\n  background: red\n    repeat: no-repeat\n', ['2:3-13']],
    [
      'a longhand below a group with two children',
      'a\n  background:\n    color: red\n    repeat: no-repeat\n  background-position: 2px\n',
      ['5:3-22'],
    ],
  ])('reads %s, as stylelint-scss does', async (_name, code, expected) => {
    expect(await places(EXCEPT, code)).toEqual(expected);
  });

  it.each<[string, string, string[]]>([
    [
      'a longhand beside a group with one child',
      'a\n  background:\n    color: red\n  background-repeat: no-repeat\n',
      ['4:3-20'],
    ],
    [
      'two groups with one child',
      'a\n  background:\n    color: red\n  background:\n    repeat: no-repeat\n',
      [],
    ],
  ])('asks for one group: %s', async (_name, code, expected) => {
    expect(await places(EXCEPT, code)).toEqual(expected);
  });

  it.each<[string, string, string[]]>([
    ['a longhand below the shorthand', 'a\n  font: b\n  font-size: 1px\n', []],
    ['a namespace with a digit', 'a\n  x2-b: 1px\n  x2-c: 1px\n', ['2:3-7', '3:3-7']],
    ['a digit or _ in the name', 'a\n  x-b2: 1px\n  x-c_d: 1px\n', ['2:3-7', '3:3-8']],
    ['@if in a group', 'a\n  font:\n    @if b\n      size: 1px\n', []],
    ['a variable in a group', 'a\n  font:\n    $b: 1px\n', []],
    ['a divided group', 'a\n  font:\n    size: 1px\n  top: 0\n  font-weight: 700\n', []],
    ['a comment in a group', 'a\n  font:\n    // b\n    size: 1px\n', ['2:3-7']],
    ['an interpolated child', 'a\n  font:\n    #{b}: 1px\n', ['2:3-7']],
    ['a group in a group', 'a\n  border:\n    top:\n      width: 1px\n', ['2:3-9', '3:5-8']],
  ])('reads %s', async (_name, code, expected) => {
    expect(await places(EXCEPT, code)).toEqual(expected);
  });

  it('has one end form for a longer name', async () => {
    const code = 'a\n  border-top-width: 1px\n  border-top-color: red\n';
    const repaired = 'a\n  border-top:\n    width: 1px\n    color: red\n';
    expect(await places(EXCEPT, code)).toEqual(['2:3-19', '3:3-19']);
    expect(await places(EXCEPT, repaired)).toEqual([]);
    expect(await places('always', repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });

  it.each([
    [
      'a\n  top: 0\n  font:\n    /* b */\n    size: 1px !important\n',
      'a\n  top: 0\n  /* b */\n  font-size: 1px !important\n',
    ],
    ['a\n  font: 1px b\n    size: 2px\n', 'a\n  font: 1px b\n  font-size: 2px\n'],
    [
      'a\n  border:\n    top:\n      width: 1px\n      color: red\n',
      'a\n  border-top:\n    width: 1px\n    color: red\n',
    ],
  ])('has a repair with the same CSS for %j', async (code, repaired) => {
    const { warnings } = await lint(EXCEPT, code);
    expect(warnings.map(({ text }) => text)).toEqual([
      expect.stringMatching(/^Unexpected nested property "/),
    ]);
    expect(await places(EXCEPT, repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });
});

describe(`${RULE} with "never"`, () => {
  // The cases of stylelint-scss.
  it.each<[string, string, string[]]>([
    ['a plain property', 'a\n  background: red\n  background-color: blue\n', []],
    ['a selector', 'a\n  b:hover\n    top: 0\n  &:not(.c)\n    top: 0\n', []],
    ['a class with an escaped colon', '.test4\\:3\n  top: 0\n', []],
    ['a shorthand with children', 'a\n  background: red\n    repeat: no-repeat\n', ['2:3-13']],
    ['a group', 'a\n  background:\n    color: red\n', ['2:3-13']],
    ['a group in @media', 'a\n  @media print\n    background:\n      color: red\n', ['3:5-15']],
    ['a vendor prefix', 'a\n  -webkit:\n    box-shadow: none\n', ['2:3-10']],
  ])('reads %s, as stylelint-scss does', async (_name, code, expected) => {
    expect(await places('never', code)).toEqual(expected);
  });

  it.each([
    ['a variable of its own', 'a\n  font:\n    $b: 1px\n    size: $b\n'],
    // Outside the group, a mixin writes `size` in place of `font-size`.
    ['a mixin', '=f\n  size: 1px\na\n  font:\n    @include f\n'],
    ['a mixin in @if', 'a\n  font: b\n    size: 1px\n    @if true\n      @include f\n'],
    [
      'a group with a mixin',
      'a\n  border:\n    top:\n      @include f\n    left:\n      @include f\n',
    ],
    ['@content', '=f\n  font:\n    @content\n'],
    ['a comment alone', 'a\n  font: b\n    // c\n'],
    ['a comment alone, and no value', 'a\n  font:\n    // c\n'],
  ])('passes a group with %s', async (_name, code) => {
    expect(await places('never', code)).toEqual([]);
  });

  it('reports a group beside a mixin and in the block of a mixin', async () => {
    const code = '=f\n  size: 1px\na\n  font:\n    weight: 700\n  +f\n    top:\n      left: 0\n';
    expect(await places('never', code)).toEqual(['4:3-7', '7:5-8']);
  });

  // Each row: the reported code, its reports, and the code after the repair of the page.
  it.each<[string, string, string[], string]>([
    [
      'a group with a variable in a group',
      'a\n  border:\n    left: 0\n    top:\n      $b: 1px\n      width: $b\n',
      ['2:3-9'],
      'a\n  border-left: 0\n  border-top:\n    $b: 1px\n    width: $b\n',
    ],
    [
      'a shorthand with children',
      'a\n  font: 1px b !important\n    /* c */\n    size: 2px\n    weight: 700 !important\n  top: 0\n',
      ['2:3-7'],
      'a\n  font: 1px b !important\n  /* c */\n  font-size: 2px\n  font-weight: 700 !important\n' +
        '  top: 0\n',
    ],
    [
      'a group in a group',
      'a\n  border:\n    top:\n      width: 1px\n    left: 2px\n      color: red\n',
      ['2:3-9', '3:5-8', '5:5-9'],
      'a\n  border-top-width: 1px\n  border-left: 2px\n  border-left-color: red\n',
    ],
    [
      'control blocks',
      'a\n  font:\n    @if true\n      $c: 1px\n      size: $c\n    @each $i in b c\n' +
        '      x-#{$i}: 1\n',
      ['2:3-7'],
      'a\n  @if true\n    $c: 1px\n    font-size: $c\n  @each $i in b c\n    font-x-#{$i}: 1\n',
    ],
    [
      'an interpolated name',
      'a\n  #{"fo"}nt:\n    size: 1px\n',
      ['2:3-12'],
      'a\n  #{"fo"}nt-size: 1px\n',
    ],
    [
      'an interpolation with a colon',
      'a\n  #{"a:b"}c /* d */ :\n    #{"e"}: 1px\n',
      ['2:3-12'],
      'a\n  #{"a:b"}c-#{"e"}: 1px\n',
    ],
    [
      'a value that is a pseudo-class after the repair',
      'a\n  font:\n    a:hover\n',
      ['2:3-7'],
      'a\n  font-a: hover\n',
    ],
  ])('reports %s, and the repair keeps the CSS', async (_name, code, expected, repaired) => {
    expect(await places('never', code)).toEqual(expected);
    expect(await places('never', repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });
});

describe(RULE, () => {
  it('gives its messages', async () => {
    const always = await lint('always', 'a\n  font-size: 1px\n');
    const never = await lint('never', 'a\n  font:\n    size: 1px\n');
    expect([...always.warnings, ...never.warnings].map(({ text }) => text)).toEqual([
      `Expected property "font-size" to be in a nested form (${RULE})`,
      `Unexpected nested property "font" (${RULE})`,
    ]);
  });

  it.each<[unknown]>([
    [true],
    ['sometimes'],
    [['always', { except: ['one'] }]],
    [['always', { ignore: ['only-of-namespace'] }]],
  ])('refuses the setting %j', async (setting) => {
    const { invalidOptionWarnings, warnings } = await lint(setting, 'a\n  font-size: 1px\n');
    expect(invalidOptionWarnings).toHaveLength(1);
    expect(warnings).toEqual([]);
  });

  const SCSS = 'a {\n  font: b { size: 1px; }\n  margin: { top: 0; }\n  border-top: 1px;\n}\n';
  it.each<[string, string, stylelint.CustomSyntax, string, string[], string[]]>([
    ['postcss-scss', SCSS, scss, 'a.scss', ['2:3-7', '3:3-9'], ['4:3-13']],
    ['sass-parser', SCSS, parserScss, 'a.scss', ['2:3-7', '3:3-9'], ['4:3-13']],
    [
      'a <style> block',
      '<style lang="sass">\na\n  font:\n    size: 1px\n  border-top: 1px\n</style>\n',
      html,
      'a.vue',
      ['3:3-7'],
      ['5:3-13'],
    ],
    ['CSS', 'a { border-top: 1px }\n', scss, 'a.css', [], []],
    [
      'postcss-scss, one group by another',
      'a { font: { size: 1px } font-weight: 700; @if b { c: { d: 1 } } font:{ e: 2 } }\n',
      scss,
      'a.scss',
      ['1:5-9', '1:51-52', '1:65-69'],
      [],
    ],
    ['a selector of postcss-scss', 'a { b:hover { c: d } }\n', scss, 'a.scss', [], []],
  ])('reads %s', async (_name, code, syntax, file, never, always) => {
    expect(await places('never', code, syntax, file)).toEqual(never);
    expect(await places('always', code, syntax, file)).toEqual(always);
  });
});
