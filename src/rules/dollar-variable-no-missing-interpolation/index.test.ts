import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { scss } from 'sass-parser';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/dollar-variable-no-missing-interpolation';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn variable | place`.
 *
 * @param code - The text of the file
 * @param syntax - The parser
 * @returns One line per report
 */
async function reports(code: string, syntax = customSyntax): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { ...config, customSyntax: syntax } });
  return results[0]!.warnings.map(({ line, column, endColumn, text }) => {
    const [, name, place] =
      /^Expected variable (.+) to be interpolated when using it with (.+) \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${name} | ${place}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a custom property', '$a: 1px\n.a\n  --x: $a\n', ['3:8-10 $a | --x']],
    ['a variable of another file', '.a\n  --x: $a\n', ['2:8-10 $a | --x']],
    ['a namespaced variable', '@use "lib"\n.a\n  --x: lib.$a\n', ['3:8-14 lib.$a | --x']],
    [
      'a path with a trailing slash',
      '@use "ui/" as my-ui\n.a\n  --x: my-ui.$a\n',
      ['3:8-16 my-ui.$a | --x'],
    ],
    [
      'a namespace with a letter outside ASCII, a digit and a `_`',
      '@use "b" as é_2\n.a\n  --x: é_2.$a\n',
      ['3:8-14 é_2.$a | --x'],
    ],
    [
      'a variable before an interpolation',
      '.a\n  --x: $a#{$b}d $c-#{$b} $#{$b} $-#{$b}\n@layer $a#{$b}\n',
      ['2:8-10 $a | --x', '2:17-19 $c | --x', '3:8-10 $a | @layer'],
    ],
    [
      'a variable after an interpolation',
      '.a\n  --x: #{$b}$a\n@layer #{$b}$a#{$b}\n',
      ['2:13-15 $a | --x', '3:13-15 $a | @layer'],
    ],
    ['an unknown namespace', '.a\n  --x: lib.$a\n', ['2:12-14 $a | --x']],
    ['each variable', '.a\n  --x: $a #{$b} $c\n', ['2:8-10 $a | --x', '2:17-19 $c | --x']],
    ['two joined variables', '.a\n  --x: $a-$b\n', ['2:8-10 $a | --x', '2:11-13 $b | --x']],
    ['a variable in calc()', '.a\n  --x: calc(100% - $a)\n', ['2:20-22 $a | --x']],
    ['a variable in url()', '.a\n  --x: url($a)\n', ['2:12-14 $a | --x']],
    ['a variable in a path of url()', '.a\n  --x: url(/img/$a.png)\n', ['2:17-19 $a | --x']],
    ['an interpolated name', '.a\n  --y-#{$n}: $a\n', ['2:14-16 $a | --y-#{$n}']],
    ['a private variable', '.a\n  --x: $-a_b\n', ['2:8-13 $-a_b | --x']],
    ['an `!important` value', '.a\n  --x: $a !important\n', ['2:8-10 $a | --x']],
    ['@keyframes', '@keyframes $a\n  to\n    top: 0\n', ['1:12-14 $a | @keyframes']],
    [
      'a part of a @keyframes name',
      '@-webkit-keyframes in-$a\n  to\n    top: 0\n',
      ['1:23-25 $a | @-webkit-keyframes'],
    ],
    ['a byte order mark', '\uFEFF@keyframes $a\n  to\n    top: 0\n', ['1:12-14 $a | @keyframes']],
    ['@counter-style', '@counter-style $a\n  suffix: "x"\n', ['1:16-18 $a | @counter-style']],
    [
      'a string in animation-name',
      '$a: "x"\n.a\n  animation-name: $a\n',
      ['3:19-21 $a | animation-name'],
    ],
    [
      'a string in animation',
      '$a: "x"\n.a\n  animation: 1s $a, $a 2s\n',
      ['3:17-19 $a | animation', '3:21-23 $a | animation'],
    ],
    [
      'a string in a nested property',
      '$a: "x"\n.a\n  animation:\n    name: $a\n',
      ['4:11-13 $a | animation-name'],
    ],
    [
      'a string behind a vendor prefix',
      '$a: "x"\n.a\n  -webkit-animation-name: $a\n',
      ['3:27-29 $a | animation-name'],
    ],
    [
      'a string in counter-reset',
      '$a: "x"\n.a\n  counter-reset: $a 1\n',
      ['3:18-20 $a | counter-reset'],
    ],
    [
      'a string in counter-increment and counter-set',
      '$a: "x"\n.a\n  counter-increment: $a\n  counter-set: $a 2\n',
      ['3:22-24 $a | counter-increment', '4:16-18 $a | counter-set'],
    ],
    [
      'a string in parentheses',
      '$a: "x"\n.a\n  animation-name: ($a)\n',
      ['3:20-22 $a | animation-name'],
    ],
    [
      'a string of a !global assignment',
      '=m($i)\n  $a: "x-#{$i}" !global\n  animation-name: $a\n',
      ['3:19-21 $a | animation-name'],
    ],
    ['a string in will-change', '$a: "x"\n.a\n  will-change: $a\n', ['3:16-18 $a | will-change']],
    [
      'a string in @supports',
      '$a: "x"\n@supports (display: $a)\n  .a\n    top: 0\n',
      ['2:21-23 $a | @supports'],
    ],
    [
      'a custom property in @supports',
      '@supports (top: 0) and (--x: $a)\n  .a\n    top: 0\n',
      ['1:30-32 $a | @supports'],
    ],
    [
      'a block in a custom property of @supports',
      '@supports (--x: {$a}) and selector($b)\n  .a\n    top: 0\n',
      ['1:18-20 $a | @supports', '1:36-38 $b | @supports'],
    ],
    [
      'a part of a @keyframes name after an interpolation on two lines',
      '@keyframes #{"a" +\n  "b"}-$c\n  to\n    top: 0\n',
      ['2:8-10 $c | @keyframes'],
    ],
    [
      'selector() in @supports',
      '@supports selector($a)\n  .a\n    top: 0\n',
      ['1:20-22 $a | @supports'],
    ],
    [
      'font-tech() and font-format() in @supports',
      '@supports font-tech($a) or font-format($b)\n  .a\n    top: 0\n',
      ['1:21-23 $a | @supports', '1:40-42 $b | @supports'],
    ],
    [
      'a pseudo-class inside selector()',
      '@supports selector(:is($a, .b):not(:has($c)))\n  .a\n    top: 0\n',
      ['1:24-26 $a | @supports', '1:41-43 $c | @supports'],
    ],
    [
      'a function in a custom property of @supports',
      '@supports (--x: calc($a + 1px))\n  .a\n    top: 0\n',
      ['1:22-24 $a | @supports'],
    ],
    [
      'a string in parentheses in @supports',
      '$a: "x"\n@supports ((display: ($a)) and (top: 0))\n  .a\n    top: 0\n',
      ['2:23-25 $a | @supports'],
    ],
    [
      'a string after a call in @supports',
      '$a: "x"\n@supports (animation-name: f(b), $a)\n  .a\n    top: 0\n',
      ['2:34-36 $a | @supports'],
    ],
    [
      'a string behind a vendor prefix in @supports',
      '$a: "x"\n@supports (-webkit-animation-name: $a)\n  .a\n    top: 0\n',
      ['2:36-38 $a | @supports'],
    ],
    [
      'a variable after the = of a URL query',
      '.a\n  --x: url(https://x.y/?q=$a&$b)\n',
      ['2:27-29 $a | --x', '2:30-32 $b | --x'],
    ],
    ['a variable before = in a path', '.a\n  --x: url(/$a=1)\n', ['2:13-15 $a | --x']],
    [
      'a variable after an interpolated string with a comment mark',
      '.a\n  --x: "#{"//"}" $c\n',
      ['2:18-20 $c | --x'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    [
      'an interpolated variable',
      '$a: "x"\n.a\n  --x: #{$a}\n  animation-name: #{$a}\n@keyframes #{$a}\n  to\n    top: 0\n',
    ],
    ['nested interpolation', '.a\n  --x: a#{f("}", $a)}b\n'],
    ['a string', '.a\n  --x: "$a"\n@keyframes "$a"\n  to\n    top: 0\n'],
    ['a comment', '.a\n  --x: 1px /* $a */\n@keyframes a // $a\n  to\n    top: 0\n'],
    ['an escaped $', '.a\n  --x: \\$a\n'],
    ['$ inside a word of a url()', '.a\n  --x: url(a$b.png)\n'],
    ['$ with no name', '.a\n  --x: $ $1\n'],
    ['a word in animation-name', '$a: x\n.a\n  animation-name: $a\n'],
    [
      'a word of a !global assignment in the block',
      '$i: 0\n=m($to)\n  $i: $i + 1 !global\n  $a: x-#{$i} !global\n  animation-name: $a\n',
    ],
    [
      'a word of a !global assignment in @each',
      '$a: none\n@each $i in 1\n  .a\n    $a: x-#{$i} !global\n    animation-name: $a\n',
    ],
    [
      'a !global string beside a word of the block',
      '.a\n  $a: x\n  $a: "x" !global\n  animation-name: $a\n',
    ],
    ['a string that Sass unquotes', '$a: "x"\n.a\n  animation-name: unquote($a)\n'],
    ['a parameter in animation-name', '=m($a)\n  animation-name: $a\n'],
    [
      'a variable of a module beside a string with its name',
      '@use "lib"\n$a: "x"\n.a\n  animation-name: lib.$a\n@supports (display: lib.$a)\n  .a\n    top: 0\n',
    ],
    ['a variable of a module in animation-name', '@use "lib"\n.a\n  animation-name: lib.$a\n'],
    ['a string in list-style-type, which takes one', '$a: "- "\n.a\n  list-style-type: $a\n'],
    [
      'a string in @supports for a property that takes one',
      '$a: "x"\n@supports (content: $a)\n  .a\n    top: 0\n',
    ],
    ['a string for it in capitals', '$a: "x"\n@supports (CONTENT: $a)\n  .a\n    top: 0\n'],
    [
      'a value in @supports',
      '$a: grid\n@supports (display: $a) and (not (top: $b))\n  .a\n    top: 0\n',
    ],
    [
      'a string in @supports for a prefixed property that takes one',
      '$a: "x"\n@supports (-webkit-font-feature-settings: $a) or (-ms-filter: $a)\n  .a\n    top: 0\n',
    ],
    [
      'an argument in @supports',
      '$a: "x"\n@supports (display: unquote($a)) or (display: (unquote($a)))\n  .a\n    top: 0\n',
    ],
    ['a parameter name of a URL query', '.a\n  --x: url(https://x.y/?$filter=1&$top=2)\n'],
    ['@media, which Sass evaluates', '@media (min-width: $a)\n  .a\n    top: 0\n'],
    ['a property that Sass evaluates', '$a: "x"\n.a\n  content: $a\n  #{--x}: $a\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('follows a disable comment', async () => {
    expect(await reports(`.a\n  --x: $a /* stylelint-disable-line ${RULE} */\n`)).toEqual([]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  --x: $a\n',
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

/** Reads SCSS with the nodes of sass-parser. */
const sassParserScss = {
  parse: (css: string | { toString(): string }, options?: object) =>
    scss.parse(css.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

describe(`${RULE} in SCSS`, () => {
  /** The variable is a string, so each report names a place where the CSS needs its text. */
  const SCSS: [name: string, header: string, expected: string[], css: string][] = [
    ['@keyframes', '@keyframes\n$a { to { top: 0 } }', ['3:1-3 $a | @keyframes'], '$a'],
    [
      '@keyframes with a vendor prefix',
      '@-webkit-keyframes\n  $a { to { top: 0 } }',
      ['3:3-5 $a | @-webkit-keyframes'],
      '$a',
    ],
    [
      '@counter-style',
      '@counter-style\n$a { system: cyclic }',
      ['3:1-3 $a | @counter-style'],
      '$a',
    ],
    [
      '@keyframes after a comment',
      '@keyframes // $b {\n$a { to { top: 0 } }',
      ['3:1-3 $a | @keyframes'],
      '$a',
    ],
    [
      '@supports with a selector',
      '@supports\nselector($a) { b { top: 0 } }',
      ['3:10-12 $a | @supports'],
      '$a',
    ],
    [
      '@supports with a block in a custom property',
      '@supports (--x: {a: $a})\nand selector($a) { b { top: 0 } }',
      ['2:21-23 $a | @supports', '3:14-16 $a | @supports'],
      '$a',
    ],
    [
      '@supports with a custom property',
      '@supports (top: 0)\nand (--x: $a) { b { top: 0 } }',
      ['3:11-13 $a | @supports'],
      '$a',
    ],
    [
      '@supports with an at-rule in a custom property',
      '@supports (--x: {\n  @apply y;\n}) and (--y: $a) { b { top: 0 } }',
      ['4:14-16 $a | @supports'],
      '$a',
    ],
    ['an interpolated name', '@keyframes\n#{$a} { to { top: 0 } }', [], '@keyframes x'],
    ['a value in @keyframes', '@keyframes b { to { content: $a } }', [], 'content: "x"'],
    ['a value in @counter-style', '@counter-style b { suffix: $a }', [], 'suffix: "x"'],
    ['a variable in @keyframes', '@keyframes b { $c: 1px; to { top: $c } }', [], 'top: 1px'],
    ['a value in @supports', '@supports (top: 0) { b { top: selector($a) } }', [], 'selector("x")'],
    [
      'a custom property in @keyframes',
      '@keyframes b { to { --x: $a } }',
      ['2:26-28 $a | --x'],
      '--x: $a',
    ],
  ];

  it.each(SCSS)('agrees with Dart Sass on %s', (_name, statement, _expected, css) => {
    for (const sass of [sass1, sass2]) {
      const compiled = compile(sass, `$a: "x";\n${statement}\n`, undefined, 'scss');
      expect(compiled).toMatchObject({ texts: [], css: expect.stringContaining(css) });
    }
  });

  it.each(SCSS)('reads %s', async (_name, statement, expected) => {
    const code = `$a: "x";\n${statement}\n`;
    expect(await reports(code, postcssScss)).toEqual(expected);
    expect(await reports(code, sassParserScss)).toEqual(expected);
  });
});

describe(`${RULE} in a function of CSS`, () => {
  /** Two variables, and a mixin with a content block. */
  const HEAD = { sass: '$g: 2px\n=m\n  @content\n', scss: '$g: 2px;\n@mixin m { @content; }\n' };

  /**
   * Compiles a source with both versions of Dart Sass.
   *
   * @param code - The stylesheet
   * @param syntax - The syntax of the source
   * @returns The CSS on one line, which is the same on both versions
   */
  const css = (code: string, syntax: 'indented' | 'scss'): string => {
    const [first, second] = [sass1, sass2].map((sass) => compile(sass, code, undefined, syntax));
    expect(first).toEqual({ css: first!.css, ids: [], texts: [] });
    expect(second).toEqual(first);
    return first!.css.replace(/\s+/g, ' ');
  };

  // The place, the source in both syntaxes after the head, the text in the CSS, and the report.
  it.each([
    [
      'result',
      '@function --f()\n  result: $g\n',
      '@function --f() { result: $g; }',
      '$g',
      'result',
    ],
    [
      'calc()',
      '@function --f()\n  result: calc($g * 2)\n',
      '@function --f() { result: calc($g * 2); }',
      'calc($g * 2)',
      'result',
    ],
    [
      'a function with its at-rule in capitals',
      '@FUNCTION --f()\n  result: $g\n',
      '@FUNCTION --f() { result: $g; }',
      'result: $g',
      'result',
    ],
    [
      'result in capitals',
      '@function --f()\n  RESULT: $g\n',
      '@function --f() { RESULT: $g; }',
      'RESULT: $g',
      'RESULT',
    ],
    [
      '@media',
      '@function --f()\n  @media print\n    result: $g\n',
      '@function --f() { @media print { result: $g; } }',
      'result: $g',
      'result',
    ],
    [
      '@supports',
      '@function --f()\n  @supports (top: 0)\n    result: $g\n',
      '@function --f() { @supports (top: 0) { result: $g; } }',
      'result: $g',
      'result',
    ],
    [
      '@if',
      '@function --f()\n  @if true\n    result: $g\n',
      '@function --f() { @if true { result: $g; } }',
      'result: $g',
      'result',
    ],
    [
      'the content block of an include',
      '@function --f()\n  +m\n    result: $g\n',
      '@function --f() { @include m { result: $g; } }',
      'result: $g',
      'result',
    ],
    [
      'a rule around the function',
      '.a\n  @function --f()\n    result: $g\n',
      '.a { @function --f() { result: $g; } }',
      'result: $g',
      'result',
    ],
    [
      'an interpolated name',
      '@function --f-#{$g}()\n  result: $g\n',
      '@function --f-#{$g}() { result: $g; }',
      '--f-2px() { result: $g',
      'result',
    ],
    [
      'a default of a parameter',
      '@function --f(--a <length>: $g)\n  result: 1px\n',
      '@function --f(--a <length>: $g) { result: 1px; }',
      '--a <length>: $g',
      '@function',
    ],
    [
      'a default on a second line',
      '@function --f(--a: 1px,\n  --b: $g)\n  result: 1px\n',
      '@function --f(--a: 1px,\n  --b: $g) { result: 1px; }',
      '--b: $g',
      '@function',
    ],
    [
      'a type of the result',
      '@function --f() returns type($g)\n  result: 1px\n',
      '@function --f() returns type($g) { result: 1px; }',
      'returns type($g)',
      '@function',
    ],
  ])('reports a variable in %s', async (_name, sass, scssCode, text, place) => {
    const indented = HEAD.sass + sass;
    const braces = HEAD.scss + scssCode;
    expect(css(indented, 'indented')).toContain(text);
    expect(css(braces, 'scss')).toContain(text);
    const expected = [expect.stringMatching(/^\d+:\d+-\d+ \$g \| /)];
    expect(await reports(indented)).toEqual(expected);
    for (const syntax of [postcssScss, sassParserScss]) {
      expect(await reports(braces, syntax)).toEqual(expected);
    }
    expect((await reports(indented))[0]).toContain(` | ${place}`);
  });

  it('names the place of the variable', async () => {
    const code = '@function --f(--a: $g)\n  result: calc($g + lib.$h)\n';
    expect(await reports(code)).toEqual([
      '2:16-18 $g | result',
      '2:25-27 $h | result',
      '1:20-22 $g | @function',
    ]);
  });

  it.each([
    [
      'an interpolated variable',
      '@function --f(--a: #{$g})\n  result: calc(#{$g} * 2)\n',
      '--a: 2px) { result: calc(2px * 2)',
    ],
    ['another property', '@function --f()\n  color: $g\n', 'color: 2px'],
    ['a property that ends with result', '@function --f()\n  my-result: $g\n', 'my-result: 2px'],
    ['a property that starts with result', '@function --f()\n  result-b: $g\n', 'result-b: 2px'],
    [
      'result as a nested property',
      '@function --f()\n  font:\n    result: $g\n',
      'font-result: 2px',
    ],
    [
      'result in @if in a nested property',
      '@function --f()\n  font:\n    @if true\n      result: $g\n',
      'font-result: 2px',
    ],
    ['a local variable', '@function --f()\n  $l: $g\n  result: #{$l}\n', 'result: 2px'],
    ['a query of @media', '@function --f()\n  @media (min-width: $g)\n    result: 1px\n', ': 2px)'],
    ['an interpolated property', '@function --f()\n  #{"result"}: $g\n', 'result: 2px'],
    ['a string', '@function --f()\n  result: "$g"\n', 'result: "$g"'],
    ['result in a rule', '.a\n  result: $g\n', 'result: 2px'],
    ['result in a mixin', '=n\n  result: $g\n@function --f()\n  +n\n', 'result: 2px'],
    ['result in another at-rule', '@-x-function --f()\n  result: $g\n', 'result: 2px'],
    [
      'a function of Sass with hyphens',
      '@function __f($a: $g)\n  @return $a\n.a\n  top: __f()\n',
      'top: 2px',
    ],
  ])('accepts %s', async (_name, code, text) => {
    expect(css(HEAD.sass + code, 'indented')).toContain(text);
    expect(await reports(HEAD.sass + code)).toEqual([]);
  });

  it('accepts result as a nested property in SCSS', async () => {
    const code = `${HEAD.scss}@function --f() { font: { result: $g; } }\n`;
    expect(css(code, 'scss')).toContain('font-result: 2px');
    expect(await reports(code, postcssScss)).toEqual([]);
    expect(await reports(code, sassParserScss)).toEqual([]);
  });

  it('accepts a function of Sass in SCSS', async () => {
    const code = `${HEAD.scss}@function f($a: $g) { @return $a; }\n.a { result: f(); }\n`;
    expect(css(code, 'scss')).toContain('result: 2px');
    expect(await reports(code, postcssScss)).toEqual([]);
    expect(await reports(code, sassParserScss)).toEqual([]);
  });
});

describe(`${RULE} after an at-rule that Sass writes as text`, () => {
  /** Each at-rule without its `@`, and whether a block follows. */
  const TEXT: [header: string, hasBlock: boolean][] = [
    ['layer $a', true],
    ['layer b, $a', false],
    ['container $a (width > 1px)', true],
    ['container b (width > $a)', true],
    ['container style(--b: $a)', true],
    ['property --$a', true],
    ['page $a', true],
    ['page :$a', true],
    ['font-palette-values $a', true],
    ['font-feature-values $a', true],
    ['position-try $a', true],
    ['view-transition $a', true],
    ['color-profile $a', true],
    ['scope ($a) to (.b)', true],
    ['starting-style $a', true],
    ['namespace $a "b"', false],
    ['namespace b url($a)', false],
    ['custom-media --b $a', false],
    ['custom-selector :--b $a c', false],
    ['document url-prefix($a)', true],
    ['when media($a)', true],
    ['b-c $a', true],
    ['apply $a', false],
    ['#{"layer"} $a', true],
    ['#{"media"} (width > $a)', true],
    ['MEDIA (width > $a)', true],
    ['SUPPORTS (top: $a)', true],
    ['import "b.css" layer($a)', false],
    ['import url(b.css) LAYER($a)', false],
    ['import url(b.css) b-c(d($a))', false],
    ['import url(b.css) b-supports($a)', false],
    ['import url(b.css) é($a)', false],
    ['import url(b.css) supports(--b: $a)', false],
    ['import url(b.css) SUPPORTS(--b: $a)', false],
    ['import url(b.css) supports(selector($a))', false],
    ['import url(b.css) supports((top: 0) and (--b: $a))', false],
    ['import url(b.css) supports(font-tech($a))', false],
    ['import url(b.css) layer((width > $a))', false],
  ];

  /**
   * Writes a stylesheet with one at-rule, in both syntaxes.
   *
   * @param header - The at-rule, without its `@`
   * @param hasBlock - Whether a block follows
   * @param value - The value of `$a`
   * @returns The two sources. The at-rule stands on line 2
   */
  const sheets = (header: string, hasBlock: boolean, value = 'x') => ({
    indented: `$a: ${value}\n@${header}${hasBlock ? '\n  top: 0' : ''}\n`,
    scss: `$a: ${value};\n@${header}${hasBlock ? ' { top: 0 }' : ';'}\n`,
  });

  it.each(TEXT)('reports the variable of @%s', async (header, hasBlock) => {
    const { indented, scss: text } = sheets(header, hasBlock);
    for (const sass of [sass1, sass2]) {
      for (const [code, syntax] of [
        [indented, 'indented'],
        [text, 'scss'],
      ] as const) {
        const { css, texts } = compile(sass, code, undefined, syntax);
        expect(css).toContain('$a');
        expect(texts).toEqual([]);
      }
    }
    const column = header.indexOf('$a') + 2;
    const name = header.startsWith('#') ? header.split(' ')[0]! : /^[\w-]+/.exec(header)![0];
    const expected = [`2:${column}-${column + 2} $a | @${name}`];
    expect(await reports(indented)).toEqual(expected);
    expect(await reports(text, sassParserScss)).toEqual(expected);
    expect(await reports(text, postcssScss)).toEqual(expected);
  });

  // The advised form, applied to each header, writes the value of the variable.
  it.each(TEXT)('writes the value in the repair of @%s', async (header, hasBlock) => {
    for (const [value, result] of [
      ['4px', '4px'],
      ['"x"', 'x'],
      ['(b, c)', 'b, c'],
    ] as const) {
      const { indented } = sheets(header.replace('$a', '#{$a}'), hasBlock, value);
      expect(await reports(indented)).toEqual([]);
      for (const sass of [sass1, sass2]) {
        const { css, error, texts } = compile(sass, indented);
        expect({ error, texts }).toEqual({ error: undefined, texts: [] });
        const plain = header.replace('$a', result).replace(/#\{"(.*?)"\}/, '$1');
        expect(css).toContain(`@${plain}`);
      }
    }
  });

  it('reads @-moz-document, which stops Dart Sass 1 and is text in Dart Sass 2', async () => {
    const code = (value: string) => `$a: "b"\n@-moz-document url(${value})\n  .c\n    top: 0\n`;
    expect(compile(sass1, code('$a')).error).toBeDefined();
    expect(compile(sass2, code('$a')).css).toContain('url($a)');
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code('#{$a}')).css).toContain('@-moz-document url(b)');
    }
    const text = '$a: "b";\n@-moz-document url($a) { .c { top: 0 } }\n';
    expect(await reports(text, postcssScss)).toEqual(['2:20-22 $a | @-moz-document']);
  });

  it.each([
    ['@media', '@media (min-width: $a) and (width > ($a + 1px))\n  .b\n    top: 0\n'],
    ['@import', '@import url($a)\n@import url(b.css) supports(top: $a) (min-width: $a)\n'],
    ['a function in the query of an @import', '@import url(b.css) (width > calc($a + 1px))\n'],
    [
      'AND() and SUPPORTS() of an @import',
      '@import url(b.css) AND(width > $a)\n@import url(b.css) SUPPORTS(top: $a)\n',
    ],
    ['and() in the query of an @import', '@import url(b.css) screen and(width > $a)\n'],
    [
      'a function in a condition of an @import',
      '@import url(b.css) supports(top: calc($a + 1px))\n@import url(c($a))\n',
    ],
    [
      'layer() in a condition, and selector() in url(), of an @import',
      '@import url(b.css) supports(top: layer($a))\n@import url(selector($a))\n',
    ],
    ['a layer beside a query', '@import url(b.css) layer(b) (min-width: $a)\n'],
    ['an interpolation', '@layer #{$a}\n@container (width > #{$a + 1px})\n  .b\n    top: 0\n'],
    ['the block of an at-rule', '@layer b\n  .c\n    top: $a\n@page\n  margin: $a\n'],
    ['a string', '@b "$a"\n'],
    ['an attribute selector', '@scope ([href$=a])\n  .b\n    top: 0\n'],
    [
      'the at-rules of Sass',
      '@use "sass:math" as m\n@function f($b: $a)\n  @return $b\n=g($b: $a)\n  @content($b)\n' +
        '.b\n  @include g($a) using ($c)\n    top: f($c)\n@if $a\n  .b\n    top: 0\n' +
        '@else if $a > 1px\n  .b\n    top: 1px\n@each $i in $a\n  .b\n    top: $i\n' +
        '@for $i from 1 through 2\n  .b\n    top: $i\n@while not $a\n  .b\n    top: 0\n',
    ],
  ])('accepts %s', async (_name, code) => {
    const sheet = code.startsWith('@use') ? code.replace('\n', '\n$a: 4px\n') : `$a: 4px\n${code}`;
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, sheet);
      expect(error).toBeUndefined();
      expect(css.replace('"$a"', '')).not.toMatch(/\$[a-z]/);
    }
    expect(await reports(sheet)).toEqual([]);
  });

  it('reports a quoted string right after supports(', async () => {
    const code =
      '$a: "grid"\n@import url(b.css) supports(display: $a)\n@supports(display: $a)\n  .b\n    top: 0\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).css.match(/display: "grid"/g)).toHaveLength(2);
    }
    expect(await reports(code)).toEqual(['2:38-40 $a | @import', '3:20-22 $a | @supports']);
  });

  it('accepts a quoted string in a function whose name ends in supports', async () => {
    const code = '$a: "grid"\n@supports (display: b-supports($a))\n  .b\n    top: 0\n';
    for (const sass of [sass1, sass2])
      expect(compile(sass, code).css).toContain('b-supports("grid")');
    expect(await reports(code)).toEqual([]);
  });

  it('reads a variable before a dot as a variable, also beside a module of its name', async () => {
    const code = '@use "b" as base\n$base: x\n$name: y\n@layer $base.$name, base.$a\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).css).toContain('@layer $base.$name, base.$a;');
    }
    expect(await reports(code)).toEqual([
      '4:8-13 $base | @layer',
      '4:14-19 $name | @layer',
      '4:21-28 base.$a | @layer',
    ]);
  });

  describe('a value with strings, in the repairs of the page', () => {
    const PAGE = readFileSync(
      resolve(import.meta.dirname, '../../../docs/rules', `${RULE.slice(5)}.md`),
      'utf8',
    );
    /** The value and the repair of each row: the last code of its two cells. */
    const ROWS = PAGE.split('| Value ')[1]!
      .split('\n\n')[0]!
      .split('\n')
      .slice(2)
      .map((row) => row.split('|').map((cell) => /`([^`]*)`\s*$/.exec(cell)?.[1] ?? ''))
      .map(([, value, repair]) => [value!, repair!] as const);

    /**
     * Writes a value in a property, and a text in a custom property.
     *
     * @param value - The value of the property
     * @param raw - The text of the custom property
     * @param variables - The variables of the file, each on its line
     * @returns The two values in the CSS of each version of Dart Sass
     */
    const written = (value: string, raw: string, variables: string): string[][] =>
      [sass1, sass2].map((sass) => {
        const code = `@use "sass:meta"\n${variables}\n.b\n  font: ${value}\n  --f: ${raw}\n`;
        const { css, texts } = compile(sass, code);
        expect(texts).toEqual([]);
        return ['font', '--f'].map((name) => new RegExp(`^  ${name}: (.*);$`, 'm').exec(css)![1]!);
      });

    it('has four rows', () => {
      expect(ROWS.map(([value]) => value)).toEqual([
        '"a.org"',
        '"\\f101"',
        '"Open Sans", Arial',
        'bold 1rem $fonts',
      ]);
    });

    it.each(ROWS)('writes %s as a property does: %s', (value, repair) => {
      const name = /\$\w+/.exec(repair)![0];
      const variables = value.includes('$') ? `${name}: "Open Sans", Arial` : `${name}: ${value}`;
      for (const [property, raw] of written(value, repair, variables)) expect(raw).toBe(property);
    });

    it.each([
      [`'a"b'`, '"#{$a}"', false],
      [`'a"b'`, '#{meta.inspect($a)}', true],
      ['"Open Sans", Arial', '"#{$a}"', false],
      ['"Open Sans" Arial "b, c"', '#{meta.inspect($a)}', true],
      // The values that `meta.inspect()` writes in another way.
      ['bold 1rem ("Open Sans", Arial)', '#{meta.inspect($a)}', false],
      ['"Open Sans", ("Lato", Arial)', '#{meta.inspect($a)}', false],
      ['"Open Sans", null', '#{meta.inspect($a)}', false],
      ['("Open Sans",)', '#{meta.inspect($a)}', false],
    ])('with %s and %s, gives the text of a property: %s', (value, repair, isSame) => {
      for (const [property, raw] of written('$a', repair, `$a: ${value}`)) {
        expect(raw === property).toBe(isSame);
      }
    });

    it('writes null, parentheses and a comma with meta.inspect()', () => {
      const raw = (value: string) => written('1px', '#{meta.inspect($a)}', `$a: ${value}`);
      expect(raw('null').map(([, text]) => text)).toEqual(['null', 'null']);
      expect(raw('b ("c", d)').map(([, text]) => text)).toEqual(['b ("c", d)', 'b ("c", d)']);
      expect(raw('("b",)').map(([, text]) => text)).toEqual(['("b",)', '("b",)']);
    });

    it('writes one backslash of two inside #{}, and both with meta.inspect()', () => {
      const [quotes, inspect] = ['"#{$a}"', '#{meta.inspect($a)}'].map((repair) =>
        written('$a', repair, '$a: "\\\\f101"').map(([, text]) => text),
      );
      expect(quotes).toEqual(['"\\f101"', '"\\f101"']);
      expect(inspect).toEqual(['"\\\\f101"', '"\\\\f101"']);
    });
  });

  it('accepts a comment, where Sass writes nothing', async () => {
    expect(await reports('@layer a // $a\n@layer b /* $a */\n')).toEqual([]);
  });

  it('accepts each at-rule of Sass that postcss-scss reads as one name', async () => {
    const code =
      '@function f($a) { @return$a; }\n@mixin m($a) { @content($a); @debug $a; }\n' +
      '@if $a { b { top: 0 } } @elseif $b { b { top: 0 } } @else if $c { b { top: 0 } }\n';
    expect(await reports(code, postcssScss)).toEqual([]);
  });

  it('accepts the messages and the loads of Sass', async () => {
    const code =
      '@use "b" with ($c: $a)\n@forward "b" with ($c: $a)\n@debug $a\n@warn $a\n@error $a\n';
    expect(await reports(code)).toEqual([]);
  });

  it.each(['@extend .b-$a;', '@at-root .b-$a { top: 0 }'])(
    'leaves %s to Dart Sass, which stops there',
    async (statement) => {
      const code = `$a: x;\n.b { ${statement} }\n`;
      for (const sass of [sass1, sass2]) {
        expect(compile(sass, code, undefined, 'scss').error).toBeDefined();
      }
      expect(await reports(code, postcssScss)).toEqual([]);
    },
  );

  it.each([
    ['(width > ($a + 1px))', '(width > #{$a + 1px})', '(width > 9px)'],
    ['(width > math.div($a, 2))', '(width > #{math.div($a, 2)})', '(width > 4px)'],
    ['(width > -$a)', '(width > #{-$a})', '(width > -8px)'],
    ['style(--b: $name)', 'style(--b: "#{$name}")', 'style(--b: "x y")'],
  ])('is repaired around the whole expression in @container %s', async (before, after, css) => {
    const code = (query: string) =>
      `@use "sass:math"\n$a: 8px\n$name: "x y"\n@container ${query}\n  .b\n    top: 0\n`;
    expect(await reports(code(before))).toHaveLength(1);
    expect(await reports(code(after))).toEqual([]);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code(after))).toMatchObject({
        css: expect.stringContaining(`@container ${css} {`),
        texts: [],
      });
    }
  });

  // `@Include` is text for Sass, and its repair is the name in small letters.
  it('leaves an at-rule of Sass in capital letters to at-rule-no-unknown', async () => {
    expect(await reports('@Include b($a)\n@IF $a\n  .b\n    top: 0\n')).toEqual([]);
  });

  it.each([
    ['a custom property', (word: string) => `.b\n  --c: ${word} $a\n`],
    ['@supports', (word: string) => `@supports (--c: ${word} $a)\n  .b\n    top: 0\n`],
    ['@layer', (word: string) => `@layer ${word}, $a\n`],
  ])('reads a long word in %s in a short time', async (_name, code) => {
    for (const word of ['b'.repeat(200_000), '\\5FAE'.repeat(200), '-'.repeat(200_000)]) {
      const start = performance.now();
      expect(await reports(code(word))).toHaveLength(1);
      expect(performance.now() - start).toBeLessThan(5000);
    }
  });
});
