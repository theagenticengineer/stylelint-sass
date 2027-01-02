import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/function-calculation-no-interpolation';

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

const USE = '@use "sass:math"\n@use "sass:string"\n';
const VARS = '$a: 10px\n$n: 3\n$w: var(--w)\n$q: "4px"\n';
const inRule = (value: string): string => `${USE}${VARS}.x\n  width: ${value}\n`;

/**
 * Compiles a stylesheet, and computes each calculation that the CSS keeps.
 *
 * @param sass - The version of Dart Sass
 * @param code - The stylesheet
 * @returns The CSS, or the error
 */
const computed = (sass: typeof sass1 | typeof sass2, code: string): string => {
  const { css, error } = compile(sass, code);
  return error ?? sass.compileString(css).css;
};

const text = (name: string, value: string): string =>
  `Unexpected interpolation in "${name}()". Write "${value}"`;
const store = (name: string, value: string): string =>
  `Unexpected interpolation in "${name}()". Store "${value}" in a variable`;

describe(RULE, () => {
  // Each row: the value, its reports, and the value that the page gives.
  it.each([
    ['calc(#{$a} + 1px)', ['8:15-20 ' + text('calc', '$a')], 'calc($a + 1px)'],
    ['calc(1% + #{ $a })', ['8:20-27 ' + text('calc', '$a')], 'calc(1% + $a)'],
    ['calc(1% + #{($a)})', ['8:20-27 ' + text('calc', '$a')], 'calc(1% + $a)'],
    ['calc(1% + #{1px})', ['8:20-26 ' + text('calc', '1px')], 'calc(1% + 1px)'],
    [
      'calc((#{$a} - 1%) * #{$n})',
      ['8:16-21 ' + text('calc', '$a'), '8:30-35 ' + text('calc', '$n')],
      'calc(($a - 1%) * $n)',
    ],
    ['calc(1% / #{$n})', ['8:20-25 ' + text('calc', '$n')], 'calc(1% / $n)'],
    [
      'calc(1% - #{math.div($a, 2)})',
      ['8:20-38 ' + text('calc', 'math.div($a, 2)')],
      'calc(1% - math.div($a, 2))',
    ],
    [
      'calc(1% - #{$a / 2})',
      ['8:20-29 ' + text('calc', 'math.div($a, 2)')],
      'calc(1% - math.div($a, 2))',
    ],
    [
      'calc(1% - #{($a + 2px) / 2})',
      ['8:20-37 ' + text('calc', 'math.div($a + 2px, 2)')],
      'calc(1% - math.div($a + 2px, 2))',
    ],
    ['calc(1% - #{$a + 1px})', ['8:20-31 ' + store('calc', '$a + 1px')], 'calc(1% - 11px)'],
    ['calc(1% - #{-$a})', ['8:20-26 ' + store('calc', '-$a')], 'calc(1% - -10px)'],
    [
      'calc(1% - #{if($n == 3, $a, 1px)})',
      ['8:20-43 ' + text('calc', 'if($n == 3, $a, 1px)')],
      'calc(1% - if($n == 3, $a, 1px))',
    ],
    [
      'calc(1% - #{if(sass($n == 3): $a; else: 1px)})',
      ['8:20-55 ' + store('calc', 'if(sass($n == 3): $a; else: 1px)')],
      'calc(1% - 10px)',
    ],
    ['calc(1% - #{$w})', ['8:20-25 ' + text('calc', '$w')], 'calc(1% - $w)'],
    ['CALC(#{$a} + 1px)', ['8:15-20 ' + text('CALC', '$a')], 'CALC($a + 1px)'],
    ['min(#{$a}, 1%)', ['8:14-19 ' + text('min', '$a')], 'min($a, 1%)'],
    ['max(1%, #{$a})', ['8:18-23 ' + text('max', '$a')], 'max(1%, $a)'],
    ['clamp(1%, #{$a}, 2%)', ['8:20-25 ' + text('clamp', '$a')], 'clamp(1%, $a, 2%)'],
    ['calc-size(auto, #{$a})', ['8:26-31 ' + text('calc-size', '$a')], 'calc-size(auto, $a)'],
    ['round(up, #{$a}, 3px)', ['8:20-25 ' + text('round', '$a')], 'round(up, $a, 3px)'],
    ['round(down, #{$a}, 3px)', ['8:22-27 ' + text('round', '$a')], 'round(down, $a, 3px)'],
    ['round(to-zero, #{$a}, 3px)', ['8:25-30 ' + text('round', '$a')], 'round(to-zero, $a, 3px)'],
    ...['acos', 'asin', 'atan', 'cos', 'exp', 'log', 'sign', 'sin', 'sqrt', 'tan'].map(
      (name): [string, string[], string] => [
        `${name}(#{$n})`,
        [`8:${11 + name.length}-${16 + name.length} ${text(name, '$n')}`],
        `${name}($n)`,
      ],
    ),
    ['atan2(#{$a}, 1px)', ['8:16-21 ' + text('atan2', '$a')], 'atan2($a, 1px)'],
    ['hypot(#{$a}, 1px)', ['8:16-21 ' + text('hypot', '$a')], 'hypot($a, 1px)'],
    ['mod(#{$a}, 3px)', ['8:14-19 ' + text('mod', '$a')], 'mod($a, 3px)'],
    ['rem(#{$a}, 3px)', ['8:14-19 ' + text('rem', '$a')], 'rem($a, 3px)'],
    ['pow(#{$n}, 2)', ['8:14-19 ' + text('pow', '$n')], 'pow($n, 2)'],
    [
      'calc(1% - min(#{$a}, 1%) / 2)',
      ['8:24-29 ' + text('min', '$a')],
      'calc(1% - min($a, 1%) / 2)',
    ],
    [
      'calc((min(#{$a}, 1%)) / #{$n})',
      ['8:34-39 ' + text('calc', '$n'), '8:20-25 ' + text('min', '$a')],
      'calc((min($a, 1%)) / $n)',
    ],
    [
      'translate(calc(#{$a} - 50%), 0)',
      ['8:25-30 ' + text('calc', '$a')],
      'translate(calc($a - 50%), 0)',
    ],
    ['"#{calc(#{$a} + 1px)}"', ['8:18-23 ' + text('calc', '$a')], '"#{calc($a + 1px)}"'],
    ['calc(1px + /* x */ #{$a})', ['8:29-34 ' + text('calc', '$a')], 'calc(1px + /* x */ $a)'],
  ])('reports %s', async (value, reports, repaired) => {
    expect(await lint(true, inRule(value))).toEqual(reports);
    expect(await lint(true, inRule(repaired))).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const css = computed(sass, inRule(value));
      expect(css).toContain('width:');
      if (!value.startsWith('"')) expect(computed(sass, inRule(repaired))).toBe(css);
    }
  });

  // Each row: a value where the interpolation stays.
  it.each([
    ['a unit', 'calc(1% + #{$n}px)'],
    ['a sign', 'calc(1% + -#{$a})'],
    ['two interpolations that touch', 'calc(1% + #{$n}#{"px"})'],
    ['a custom property', 'calc(1% + var(--#{"gap"}))'],
    ['an operator', 'calc(1% #{"+"} $a)'],
    ['a string in quotes', 'calc(1% + #{"1px"})'],
    ['a variable with a string in quotes', 'calc(1% + #{$q})'],
    ['a list', 'max(#{1%, 2%})'],
    ['a color', 'calc(1% + #{red})'],
    ['null', 'max(#{null}, 1%)'],
    ['a division after a division', 'calc(1% / #{$a / 2})'],
    ['a calculation in a division', 'calc(#{$a} + 1px) / 1.5'],
    ['a calculation that divides', '1px / calc(#{$a} + 1px)'],
    ['a calculation inside a calculation that divides', 'calc(min(#{$a}, 1%)) / 1.5'],
    ['a calculation that Sass compares', '$a + 1px == calc(#{$a} + 1px)'],
    ['a calculation on the left of a comparison', 'calc(#{$a} + 1px) != 11px'],
    ['a prefixed function', '-webkit-calc(#{$a} + 1px)'],
    ['round() with no strategy', 'round(#{$n})'],
    ['round() to the nearest step', 'round(nearest, #{$a}, 3px)'],
    ['abs()', 'abs(#{$a})'],
    ['another function', 'translate(#{$a}, 0)'],
  ])('passes %s', async (_, value) => {
    expect(await lint(true, inRule(value))).toEqual([]);
    for (const sass of [sass1, sass2]) expect(compile(sass, inRule(value)).error).toBeUndefined();
  });

  it('divides a calculation in Dart Sass 1, so it stays', () => {
    const font = (value: string): string => `${VARS}$f: ${value}/1.5\n.x\n  font: $f serif\n`;
    expect(compile(sass1, font('calc(#{$a} + 1px)')).css).toContain('calc(10px + 1px)/1.5');
    expect(compile(sass1, font('calc($a + 1px)')).css).toContain('font: 7.3333333333px serif');
  });

  it('gives the same CSS when both sides of a comparison change', () => {
    const code = (set: string, read: string): string =>
      `${VARS}$m: calc(-1 * ${set})\n.x\n  @if $m == calc(-1 * ${read})\n    top: 0\n`;
    for (const sass of [sass1, sass2]) {
      const { css } = compile(sass, code('#{$a}', '#{$a}'));
      expect(css).toContain('top: 0');
      expect(compile(sass, code('$a', '$a')).css).toBe(css);
      expect(compile(sass, code('$a', '#{$a}')).css).not.toContain('top: 0');
    }
  });

  it('rounds a negative half in another way than CSS, so round() stays', () => {
    for (const sass of [sass1, sass2]) {
      expect(computed(sass, 'a\n  width: round(-2.5)\n')).toContain('-3');
    }
  });

  // A browser clamps and rounds a calculation, and it drops a plain number outside the range of the
  // property. Each row: the calculation, the value of CSS, and the form of the page.
  it.each([
    ['calc(#{$r} - 1px)', '$r: 0px', '0px', 'max(0px, $r - 1px)'],
    ['calc(#{$r} - 1px)', '$r: 0.5px', '0px', 'max(0px, $r - 1px)'],
    ['calc(#{$r} - 1px)', '$r: 4px', '3px', 'max(0px, $r - 1px)'],
    ['calc(#{$r} - 1px)', '$r: var(--r)', 'max(0px, var(--r) - 1px)', 'max(0px, $r - 1px)'],
    ['calc(#{$r} / 2)', '$r: 5', '3', 'math.floor(calc($r / 2) + 0.5)'],
    ['calc(#{$r} / 2)', '$r: -5', '-2', 'math.floor(calc($r / 2) + 0.5)'],
    ['calc(#{$r} / 2)', '$r: 4', '2', 'math.floor(calc($r / 2) + 0.5)'],
    ['calc(#{$r} / 2)', '$r: 4.8', '2', 'math.floor(calc($r / 2) + 0.5)'],
    ['calc(#{$r} / 2)', '$r: -3', '-1', 'math.floor(calc($r / 2) + 0.5)'],
  ])('holds the range of %s with %s', async (value, set, used, repaired) => {
    const code = (written: string): string => `${USE}${set}\n.x\n  width: ${written}\n`;
    expect(await lint(true, code(value))).toHaveLength(1);
    expect(await lint(true, code(repaired))).toEqual([]);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code(repaired)).css).toContain(`width: ${used};`);
    }
  });

  // Each row: the code and its reports.
  it.each([
    ['a parameter', '=m($a)\n  top: calc(#{$a} + 1px)\n', ['2:13-18 ' + text('calc', '$a')]],
    ['@include', 'a\n  @include m(calc(#{$a} + 1px))\n', ['2:19-24 ' + text('calc', '$a')]],
    ['+', 'a\n  +m(calc(#{$a} + 1px))\n', ['2:11-16 ' + text('calc', '$a')]],
    [
      '@return',
      '@function f($a)\n  @return calc(#{$a} + 1px)\n',
      ['2:16-21 ' + text('calc', '$a')],
    ],
    ['@if', '@if calc(#{$a} + 1px) > 2\n  a\n    b: c\n', ['1:10-15 ' + text('calc', '$a')]],
    [
      '@media',
      '@media (min-width: calc(#{$a} + 1px))\n  a\n    b: c\n',
      ['1:25-30 ' + text('calc', '$a')],
    ],
    [
      'a default, apart from an operation',
      '=m($a, $b: calc(#{$a} + #{$a + 1px}))\n  top: $b\n',
      ['1:17-22 ' + text('calc', '$a')],
    ],
    ['the default of a function', '@function f($a, $b: calc(#{$a * 2}))\n  @return $b\n', []],
    ['@while', '@while calc(#{$a * 2}) > 1\n  a\n    b: c\n', []],
    [
      'the condition after @else, apart from an operation',
      '@if $a\n  a\n    b: c\n@else if calc(#{$a * 2} + #{$a}) > 1\n  a\n    b: c\n',
      ['4:27-32 ' + text('calc', '$a')],
    ],
    ['@supports', '@supports (width: calc(#{$a} + 1px))\n  a\n    b: c\n', []],
    ['a custom property', 'a\n  --b: calc(#{$a} + 1px)\n', []],
    ['a function of the file', '@function min($a)\n  @return $a\na\n  top: min(#{$a})\n', []],
    ['a function of a module', '@use "sass:math"\na\n  top: math.max(#{$a}, 1px)\n', []],
    [
      'a file with members of another file',
      '@import "math"\na\n  top: sin(#{$a}) calc(#{$a} + 1px)\n',
      ['3:24-29 ' + text('calc', '$a')],
    ],
    ['a variable with a list', '$a: 1px 2px\na\n  top: calc(#{$a})\n', []],
    ['a variable with a string in parentheses', '$a: ("b")\na\n  top: calc(#{$a} + 1px)\n', []],
    [
      'a list with a slash',
      '@use "sass:list" as l\na\n  top: calc(1px + #{l.slash(1px, 2)})\n',
      [],
    ],
    ['a string in a variable with _', '$my_a: "1px"\na\n  top: calc(#{$my-a} + 1px)\n', []],
    ['a string in a variable with -', '$my-a: "1px"\na\n  top: calc(#{$my_a} + 1px)\n', []],
    [
      'a list with a slash, and an alias with _',
      '@use "sass:list" as my_list\na\n  top: calc(1px + #{my_list.slash(1px, 2)})\n',
      [],
    ],
    [
      'another function of sass:list',
      '@use "sass:list"\na\n  top: calc(1px + #{list.nth($l, 1)})\n',
      ['3:19-37 ' + text('calc', 'list.nth($l, 1)')],
    ],
    [
      'a division in parentheses after a division',
      'a\n  top: calc(1% / (#{$a / 2}))\n',
      ['2:19-28 ' + text('calc', 'math.div($a, 2)')],
    ],
    [
      'another call named slash',
      '@use "b"\na\n  top: calc(1px + #{b.slash(1px, 2)} + #{slash(1)})\n',
      ['3:19-37 ' + text('calc', 'b.slash(1px, 2)'), '3:40-51 ' + text('calc', 'slash(1)')],
    ],
    [
      'spaces in the interpolation',
      'a\n  top: calc(1px + #{f(1,   2)})\n',
      ['2:19-31 ' + text('calc', 'f(1, 2)')],
    ],
    ['a variable with null', '$a: null\na\n  top: calc(#{$a} 1px)\n', []],
    ['a variable with a boolean', '$a: true\na\n  top: calc(#{$a})\n', []],
    ['a variable with a map', '$a: (b: 1)\na\n  top: calc(#{$a})\n', []],
    ['a variable with a color', '$a: red\na\n  top: calc(#{$a})\n', []],
    [
      'a variable of a module',
      '$a: "1px"\na\n  top: calc(#{b.$a} + 1px)\n',
      ['3:13-20 ' + text('calc', 'b.$a')],
    ],
  ])('reads %s', async (_, code, reports) => {
    expect(await lint(true, code)).toEqual(reports);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\na\n  top: calc(#{$a} + 1px)\n</style>\n';
    expect(await lint(true, block, html)).toEqual(['3:13-18 ' + text('calc', '$a')]);
  });

  it.each([['always'], [false]])('rejects the option %j', async (setting) => {
    const { results } = await stylelint.lint({
      code: 'a\n  b: c\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
