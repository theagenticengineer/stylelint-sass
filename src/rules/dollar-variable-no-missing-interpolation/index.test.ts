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
