import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/at-function-named-arguments';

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

/**
 * Lists the reported arguments.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @returns The text of each argument, and the name in the message of `"always"`
 */
async function reported(setting: unknown, code: string): Promise<string[]> {
  const lines = code.split('\n');
  return (await lint(setting, code)).map(({ line, column, endLine, endColumn, text }) => {
    expect(endLine).toBe(line);
    const argument = lines[line - 1]!.slice(column - 1, endColumn! - 1);
    const name = /argument name "([^"]*)"/.exec(text)![1]!;
    return text.startsWith('Expected') ? `${name}: ${argument}` : argument;
  });
}

/** Two functions of the file. */
const DEFINED = `@function f($a, $b: 2, $c: 3)
  @return $a
@function r($a, $rest...)
  @return $a
`;

describe(RULE, () => {
  // Each row: a value, the arguments that "always" reports with their names, and the ones that
  // "never" reports.
  it.each<[string, string[], string[]]>([
    ['f(1)', ['$a: 1'], []],
    ['f(1, 5)', ['$a: 1', '$b: 5'], []],
    ['f($a: 1, $b: 5)', [], ['$a: 1', '$b: 5']],
    ['f(1, $b: 5)', ['$a: 1'], ['$b: 5']],
    ['f(1, $c: 5)', ['$a: 1'], []],
    ['f($b: 5, $a: 1)', [], []],
    ['f(1, (5 6)...)', [], []],
    // Dart Sass 1 takes a name after a rest argument, and sass-parser changes their order.
    ['f((b: 5)..., $a: 1)', [], []],
    ['f($l /* . */ ... /* c */, $a: 1)', [], []],
    ['f(1, (5 6)..., $c: 7)', [], []],
    ['f(a#{1, 2}b, 3)', ['$a: a#{1, 2}b', '$b: 3'], []],
    ['f($a: 1, (b: 5)...)', [], []],
    ['f($a: 1, (a: 5)...)', [], []],
    ['f($a: 1, ()...)', [], []],
    ['f(url(a[b), 2)', ['$a: url(a[b)', '$b: 2'], []],
    ['f($a: url(a{b), $b: 2)', [], ['$a: url(a{b)', '$b: 2']],
    ['r(1)', ['$a: 1'], []],
    ['r(1, 5)', [], []],
    ['-(f(1))', ['$a: 1'], []],
    ['1px + f($a: 1)', [], ['$a: 1']],
    ['f(f(1))', ['$a: f(1)', '$a: 1'], []],
    ['f($a: f($a: 1))', [], ['$a: f($a: 1)', '$a: 1']],
    ['calc(f(1) * 1px)', ['$a: 1'], []],
    ['rgb(f(1), 2, 3)', ['$a: 1'], []],
    ['url(f(1))', ['$a: 1'], []],
    ['"#{f(1)}"', ['$a: 1'], []],
    ['(k: f(1), f(2): v)', ['$a: 1', '$a: 2'], []],
    ['if(true, f(1), f($a: 2))', ['$a: 1'], ['$a: 2']],
    ['if(sass(true): f(1); else: f($a: 2))', ['$a: 1'], ['$a: 2']],
    ['f(5 /* , */, /* b */ 6)', ['$a: 5', '$b: 6'], []],
    ['f("a, b)", 5)', ['$a: "a, b)"', '$b: 5'], []],
    // A function of CSS and a function of another file take names that the file does not show.
    ['rgb(1, 2, 3) url(a.png) calc(1px + 2px) min(1px, 2px) var(--a, 1)', [], []],
    ['g(1)', [], []],
    ['F(1)', [], []],
    ['"f(1)"', [], []],
    ['alpha(opacity=50)', [], []],
  ])('reads %j', async (value, always, never) => {
    const code = `${DEFINED}.x\n  p: ${value}\n`;
    expect(await reported('always', code)).toEqual(always);
    expect(await reported('never', code)).toEqual(never);
  });

  it.each([
    ['a Sass variable', '$v: f(1)'],
    ['a nested property', '.x\n  font:\n    size: f(1)'],
    ['a property name', '.x\n  #{f(1)}: y'],
    ['a selector', '.x-#{f(1)}\n  p: q'],
    ['a custom property', '.x\n  --p: #{f(1)}'],
    ['@if', '@if f(1) == 1\n  .x\n    p: q'],
    ['@else if', '@if false\n  .x\n    p: q\n@else if f(1)\n  .x\n    p: q'],
    ['@while', '@while f(1) > 2\n  .x\n    p: q'],
    ['@each', '@each $i in f(1)\n  .x\n    p: q'],
    ['@for', '@for $i from f(1) through 2\n  .x\n    p: q'],
    ['@return', '@function g()\n  @return f(1)'],
    ['@debug', '@debug f(1)'],
    ['@media', '@media (min-width: f(1))\n  .x\n    p: q'],
    ['@supports', '@supports (width: f(1))\n  .x\n    p: q'],
    ['@include', '.x\n  +n(f(1))'],
    ['a named argument of @include', '.x\n  @include n($q: f(1))'],
    ['a default of a mixin', '=n($q: f(1))\n  p: $q'],
    ['a configuration of @use', '@use "a" with ($q: f(1))'],
    ['a value over two lines', '$v: (k: 2,\n  l: f(1))'],
  ])('reads %s', async (_, code) => {
    const all = code.startsWith('@use') ? `${code}\n` : `${DEFINED}${code}\n`;
    const expected = code.startsWith('@use') ? [] : ['$a: 1'];
    expect(await reported('always', all)).toEqual(expected);
  });

  it('passes the text of a custom property', async () => {
    expect(await reported('always', `${DEFINED}.x\n  --p: f(1)\n`)).toEqual([]);
  });

  // Each row: the code, and the reports of "always" and of "never".
  it.each<[string, string[], string[]]>([
    ['@use "sass:math"\n$v: math.div(1, 2)', ['$number1: 1', '$number2: 2'], []],
    [
      '@use "sass:math" as m\n$v: m.div($number1: 1, $number2: 2)',
      [],
      ['$number1: 1', '$number2: 2'],
    ],
    ['@use "sass:math" as *\n$v: div(1, 2)', ['$number1: 1', '$number2: 2'], []],
    ['@use "sass:math" as *\n@use "lib" as *\n$v: div(1, 2)', [], []],
    ['@use "sass:math" as *\n@function div($a)\n  @return $a\n$v: div(1)', ['$a: 1'], []],
    ['@use "math"\n$v: math.div(1, 2)', [], []],
    ['@use "sass:math"\n$v: math.max(1, 2)', [], []],
    // Sass takes these values by their names only.
    ['@use "sass:color"\n$v: color.adjust(red, $lightness: 5%)', ['$color: red'], []],
    ['@use "sass:color"\n$v: color.adjust($color: red, $lightness: 5%)', [], ['$color: red']],
    ['@use "sass:color"\n$v: color.change(red, $alpha: 1)', ['$color: red'], []],
    ['@use "sass:color"\n$v: color.scale($color: red, $alpha: 1%)', [], ['$color: red']],
    [
      '@use "sass:color"\n$v: color.mix(red, blue, $method: oklch)',
      ['$color1: red', '$color2: blue'],
      [],
    ],
    ['@use "sass:map"\n$v: map.get($m, a)', ['$map: $m', '$key: a'], []],
    ['@use "sass:map"\n$v: map.get($m, a, b)', [], []],
    ['@use "sass:map"\n$v: map.get($map: $m, $key: a)', [], ['$map: $m', '$key: a']],
    ['@use "sass:string"\n$v: string.slice("a", 1)', ['$string: "a"', '$start-at: 1'], []],
    ['@use "sass:string"\n$v: string.slice("a", $start_at: 1)', ['$string: "a"'], ['$start_at: 1']],
    // `color.hwb()` has two lists of parameters.
    ['@use "sass:color"\n$v: color.hwb(1 2% 3%)', [], []],
    // The old global names.
    ['$v: map-get($m, a)', ['$map: $m', '$key: a'], []],
    ['$v: map_get($m, $key: a)', ['$map: $m'], ['$key: a']],
    ['$v: str-length($string: "a")', [], ['$string: "a"']],
    ['$v: nth($l, 1)', ['$list: $l', '$n: 1'], []],
    ['$v: scale-color($color: red, $alpha: 1%)', [], ['$color: red']],
    ['@import "lib"\n$v: nth($l, 1)', [], []],
    ['@use "lib" as *\n$v: nth($l, 1)', [], []],
    ['@use "lib"\n$v: nth($l, 1)', ['$list: $l', '$n: 1'], []],
    // Dart Sass 2 writes these names to the CSS, where a function takes no names.
    ['$v: darken(red, 5%)', [], []],
    ['$v: darken($color: red, $amount: 5%)', [], []],
    // CSS has these names too.
    ['$v: invert(red) grayscale(red) round(1.5) abs(1) alpha(red) saturate(red)', [], []],
    // After `as *`, Sass runs the function of the module.
    ['@use "sass:math" as *\n$v: round(1.5) abs($number: 1)', ['$number: 1.5'], ['$number: 1']],
    ['@use "sass:math" as *\n$v: clamp(1, 2, $max: 3)', ['$min: 1', '$number: 2'], ['$max: 3']],
    ['@use "sass:color" as *\n$v: invert(50%) scale(red)', ['$color: 50%', '$color: red'], []],
    ['@use "sass:math" as *\n$v: invert(red) max(1, 2)', [], []],
    ['@use "sass:math" as *\n@use "lib" as *\n$v: round(1.5)', [], []],
    ['@use "xxxxxmath"\n$v: xxxxxmath.div(1, 2)', [], []],
    ['@use "sass:math" as my_math\n$v: my_math.floor(1)', ['$number: 1'], []],
    // Sass keeps `_` and `-` of a namespace apart.
    ['@use "sass:math" as my_math\n$v: my-math.floor(1)', [], []],
  ])('reads the functions of Sass in %j', async (code, always, never) => {
    expect(await reported('always', `${code}\n`)).toEqual(always);
    expect(await reported('never', `${code}\n`)).toEqual(never);
  });

  // Another definition can answer each of these calls.
  it.each([
    ['another file', '$v: f(1)\n'],
    ['a module of the project', '@use "lib"\n@function f($a)\n  @return 1\n$v: lib.f(1)\n'],
    ['two definitions', '@function f($a)\n  @return 1\n@function f($b)\n  @return 1\n$v: f(1)\n'],
    ['a nested definition', '.x\n  @function f($a)\n    @return 1\n  p: f(1)\n'],
    ['a definition below', '$v: f(1)\n@function f($a)\n  @return 1\n'],
    ['an @import below', '@function f($a)\n  @return 1\n@import "lib"\n$v: f(1)\n'],
    ['a built-in above', '$v: nth(1)\n@function nth($a)\n  @return 1\n'],
  ])('passes a call of a function of %s', async (_, code) => {
    expect(await reported('always', code)).toEqual([]);
    const named = code.replace(/(: (?:\w+\.)?\w+\()1/, '$1$$a: 1');
    expect(named).toContain('($a: 1)');
    expect(await reported('never', named)).toEqual([]);
  });

  it('reads a function of the file with a name of CSS', async () => {
    const code = '@function scale($n)\n  @return $n\n.x\n  p: scale(2)\n';
    expect(await reported('always', code)).toEqual(['$n: 2']);
  });

  // Sass takes an empty second value in `var()` alone, and then gives it no parameter.
  it('passes a call of var() with an empty value', async () => {
    const code = '@function var($a, $b: 1)\n  @return $a $b\n.x\n  p: ';
    expect(await reported('always', `${code}var(--x, )\n`)).toEqual([]);
    expect(await reported('always', `${code}var(--x, 2)\n`)).toEqual(['$a: --x', '$b: 2']);
  });

  it('takes "single-argument"', async () => {
    const code = `${DEFINED}$v: f(1) f(1, 5) f($a: 1) f($a: 1, $b: 5)\n`;
    const ignore = { ignore: ['single-argument'] };
    expect(await reported(['always', ignore], code)).toEqual(['$a: 1', '$b: 5']);
    expect(await reported(['never', ignore], code)).toEqual(['$a: 1', '$b: 5']);
  });

  it.each([
    [['f'], ['$number1: 1', '$number2: 2']],
    [['/^[fm]/'], []],
    [[/^F$/i], ['$number1: 1', '$number2: 2']],
    [['div'], ['$a: 1']],
    [['m.div'], ['$a: 1']],
    [['math.div'], ['$a: 1']],
    [['math'], ['$a: 1', '$number1: 1', '$number2: 2']],
  ])('ignores the functions of %j', async (ignoreFunctions, reports) => {
    const code = `@use "sass:math" as m\n${DEFINED}$v: f(1) m.div(1, 2)\n`;
    expect(await reported(['always', { ignoreFunctions }], code)).toEqual(reports);
  });

  // Each row: the entries, and the reports for three calls.
  it.each([
    [['math.round'], ['$number: 1']],
    [['math.floor'], ['$number: 1.5']],
    [['round'], ['$number: 1']],
    [['my_lib.floor'], ['$number: 1.5']],
    [['my-lib.floor'], ['$number: 1.5']],
    [['/^my-/'], ['$number: 1.5']],
    [['math.scale'], ['$number: 1.5', '$number: 1']],
  ])('ignores a function of sass:math after "as" with %j', async (ignoreFunctions, reports) => {
    const code =
      '@use "sass:math" as *\n@use "sass:math" as my_lib\n$v: round(1.5) my_lib.floor(1)\n';
    expect(await reported(['always', { ignoreFunctions }], code)).toEqual(reports);
  });

  it('ignores an old global name by its module after "as *"', async () => {
    const code = '@use "sass:list" as *\n$v: nth($l, 1)\n';
    expect(await reported(['always', { ignoreFunctions: ['list.nth'] }], code)).toEqual([]);
  });

  it('keeps the name of a module apart from a function of the file', async () => {
    const code = '@use "sass:math" as *\n@function div($a)\n  @return $a\n$v: div(1)\n';
    expect(await reported(['always', { ignoreFunctions: ['math.div'] }], code)).toEqual(['$a: 1']);
  });

  it('ignores no function with a module of the project as "sass:math"', async () => {
    const code = `@use "xxxxxmath" as m\n${DEFINED}$v: f(1)\n`;
    expect(await reported(['always', { ignoreFunctions: ['math.f'] }], code)).toEqual(['$a: 1']);
  });

  it('leaves the arguments of a mixin to the other rule', async () => {
    const code = '=f($a)\n  p: $a\n.x\n  +f(1)\n  +f($a: 1)\n';
    expect(await reported('always', code)).toEqual([]);
    expect(await reported('never', code)).toEqual([]);
  });

  it('names the argument, the function and the place', async () => {
    const [always] = await lint('always', '@use "sass:math"\n$v: math.floor(1.5)\n');
    expect(always).toMatchObject({ line: 2, column: 16, endLine: 2, endColumn: 19 });
    expect(always!.text).toBe(
      `Expected the argument name "$number" in the call of "math.floor" (${RULE})`,
    );
    const [never] = await lint('never', `${DEFINED}$v: f($a: 1)\n`);
    expect(never).toMatchObject({ line: 5, column: 7, endLine: 5, endColumn: 12 });
    expect(never!.text).toBe(`Unexpected argument name "$a" in the call of "f" (${RULE})`);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n@use "sass:math"\n.x\n  p: math.floor(1.5)\n</style>\n';
    expect(await lint('always', block, html)).toMatchObject([
      { line: 4, column: 17, endColumn: 20 },
    ]);
  });

  it.each([
    [true],
    ['sometimes'],
    [['always', { ignore: ['two'] }]],
    [['always', { ignoreFunctions: [1] }]],
    [['always', { ignoreFunctions: ['/(/'] }]],
    [['always', { ignoreFunctions: ['f()'] }]],
    [['always', { ignoreMixins: ['m'] }]],
  ])('rejects the option %j', async (setting) => {
    const { results } = await stylelint.lint({
      code: 'a\n  b: c\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
