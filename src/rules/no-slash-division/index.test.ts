import { describe, expect, it } from 'vitest';
import stylelint from 'stylelint';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/no-slash-division';

/**
 * Lints a text with the rule alone.
 *
 * @param code - A stylesheet of the indented syntax
 * @param primary - The primary option
 * @returns The result of Stylelint
 */
async function lint(code: string, primary: unknown = true) {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: primary } },
  });
  return results[0]!;
}

/**
 * Lists the reports of a text.
 *
 * @param code - A stylesheet of the indented syntax
 * @returns The place of each report, as `line:column-endColumn`
 */
async function reports(code: string) {
  const { warnings, parseErrors } = await lint(code);
  expect(parseErrors).toEqual([]);
  return warnings.map(
    ({ line, column, endLine, endColumn }) =>
      `${line}:${column}-${endLine === line ? '' : `${endLine}:`}${endColumn}`,
  );
}

/**
 * Counts the `slash-div` warnings that Dart Sass 1 gives for a text.
 *
 * @param code - A stylesheet that compiles
 * @returns The number of warnings
 */
function sassWarnings(code: string): number {
  const { error, ids } = compile(sass1, code);
  expect(error).toBeUndefined();
  return ids.filter((id) => id === 'slash-div').length;
}

/**
 * Reads the value that both versions of Dart Sass write, with no warning.
 *
 * @param declaration - A declaration of the texts below
 * @returns The value, with no spaces around its slash
 */
function valueOf(declaration: string): string {
  const values = [sass1, sass2].map((sass) => {
    const { css, error, ids } = compile(sass, `${START}.a\n  ${declaration}\n`);
    expect([error, ids]).toEqual([undefined, []]);
    return /: (.*);/.exec(css)![1]!.replace(' / ', '/');
  });
  expect(values[0]).toBe(values[1]);
  return values[0]!;
}

/** The variables of the texts below. */
const START = '@use "sass:math"\n$a: 7px\n$b: 2\n';

describe('sass/no-slash-division', () => {
  it('names the operator and the replacements', async () => {
    const { warnings } = await lint('.a\n  width: $a / 2\n');
    expect(warnings).toMatchObject([
      {
        rule: RULE,
        severity: 'error',
        text:
          'Unexpected division with "/". Use "math.div()" to divide, or "#{$a}/#{$b}" to separate ' +
          `two values (${RULE})`,
      },
    ]);
  });

  it.each([
    ['a variable', '.a\n  width: $a / 2\n', ['5:13-14']],
    ['no spaces', '.a\n  width: $a/2\n', ['5:12-13']],
    ['a variable as the divisor', '.a\n  width: 14px/$b\n', ['5:14-15']],
    ['numbers in parentheses', '.a\n  width: (7px / 2)\n', ['5:15-16']],
    ['a sum', '.a\n  width: 1px + 7px/2\n', ['5:19-20']],
    ['a variable of a module', '.a\n  line-height: math.$pi/2\n', ['5:24-25']],
    ['a module function', '.a\n  width: math.max(1px, 7px)/2\n', ['5:28-29']],
    ['a function of the file', '@function f()\n  @return 1px\n.a\n  width: f()/2\n', ['7:13-14']],
    ['max() of variables', '.a\n  width: max($a, 3px)/2\n', ['5:22-23']],
    ['min() of one unit', '.a\n  width: min(5em, 9em) / 2\n', ['5:24-25']],
    ['min() of units that convert', '.a\n  width: min(5cm, 9px) / 2\n', ['5:24-25']],
    ['max() of a sum and max()', '.a\n  width: max(($a + 1px), max(2px, -$a))/2\n', ['5:40-41']],
    ['a sign in max()', '.a\n  width: max(1px, -$a/2)\n', ['5:22-23']],
    ['a sign in max() in calc()', '.a\n  width: calc(max(-($a)/2, 1px))\n', ['5:24-25']],
    ['max() with a sign', '.a\n  width: max((1px + -$a), $b)/2\n', ['5:30-31']],
    ['max() with a remainder', '.a\n  width: max($a % 4px, $a/2)\n', ['5:26-27']],
    ['max() with a list of arguments', '.a\n  width: max((1px 2px)...)/2\n', ['5:27-28']],
    ['round()', '.a\n  width: round($a)/2\n', ['5:19-20']],
    ['a named argument of abs()', '.a\n  width: abs($number: $a/2)\n', ['5:25-26']],
    ['a Sass variable', '$c: 1px/2\n', ['4:8-9']],
    ['a map', '$c: (d: 1px/2)\n', ['4:12-13']],
    ['a default', '=m($c: 1px/2)\n  top: $c\na\n  +m\n', ['4:11-12']],
    ['an argument of a mixin', '=m($c)\n  top: $c\na\n  +m(1px/2)\n', ['7:9-10']],
    ['a return', '@function f()\n  @return 1px/2\n$c: f()\n', ['5:14-15']],
    ['a condition', '@if 1px/2 == $a\n  $c: 1 !global\n', ['4:8-9']],
    ['a message', '@debug $a/2\n', ['4:10-11']],
    ['a selector', '.a-#{4/$b}\n  top: 0\n', ['4:7-8']],
    ['a property name', '.a\n  b-#{4/$b}: 0\n', ['5:8-9']],
    ['a custom property', '.a\n  --b: #{$a/2}\n', ['5:12-13']],
    ['a media query', '@media (min-width: $a/2)\n  .a\n    top: 0\n', ['4:22-23']],
    ['a CSS function', '.a\n  transform: translate($a/2, 0)\n', ['5:26-27']],
    ['the fallback of var()', '.a\n  width: var(--b, $a/2)\n', ['5:21-22']],
    ['an alpha channel of a variable', '.a\n  color: rgb(0 0 0 / $b)\n', ['5:20-21']],
    ['an interpolation in calc()', '.a\n  width: calc(1px + #{$a/2})\n', ['5:25-26']],
    ['a Sass function in calc()', '.a\n  width: calc(math.max($a/2, 1px))\n', ['5:26-27']],
    ['a CSS function in calc()', '.a\n  width: calc(var(--b, 1px + $a/2))\n', ['5:32-33']],
    ['the if() function', '.a\n  width: if(sass(true): $a; else: 2px)/2\n', ['5:39-40']],
    ['a slash of max() in capitals', '.a\n  width: MAX($a, 3px)/2\n', ['5:22-23']],
    ['a number beside a variable of text', '$c: auto\n.a\n  width: $a/2 $c\n', ['6:12-13']],
    ['a value on two lines', '.a\n  width: (1px +\n    $a / 2)\n', ['6:8-9']],
  ])('rejects the division of %s, as Dart Sass does', async (_name, code, places) => {
    expect(await reports(START + code)).toEqual(places);
    expect(sassWarnings(START + code)).toBeGreaterThan(0);
  });

  // sass-parser gives no place to the deprecated `if()`, so the report covers the statement.
  it('rejects a division beside the deprecated if() function', async () => {
    const code = '$a: true\n.a\n  width: if($a, 1px, 2px)/2\n';
    expect(await reports(code)).toEqual(['3:3-29']);
    expect(sassWarnings(code)).toBe(1);
  });

  it.each([
    ['the slash of font', '.a\n  font: 12px/1.5 serif\n'],
    ['grid-area', '.a\n  grid-area: 1 / 2 / 3 / 4\n'],
    ['aspect-ratio', '.a\n  aspect-ratio: 16 / 9\n'],
    ['a division in calc()', '.a\n  width: calc($a / 2)\n'],
    ['a division in parentheses in calc()', '.a\n  width: calc(1px * (4 / $b))\n'],
    ['a division in max()', '.a\n  width: max($a / 2, 1px)\n'],
    ['a division beside a call with a sign', '.a\n  width: max(math.abs(-$a), $a/2)\n'],
    ['a division beside max() with a sign', '.a\n  width: max(max(-$a, 1px), $a/2)\n'],
    ['a slash in a CSS function with an interpolated name', '.a\n  grid-area: a-#{$b}(1/2)\n'],
    ['a division in CALC()', '.a\n  width: CALC($a / 2)\n'],
    ['the slash of an interpolation in calc()', '.a\n  width: calc(1px + #{7px/2})\n'],
    ['an alpha channel', '.a\n  color: rgb(0 0 0 / 50%)\n'],
    ['the alpha channel of a variable', '$c: rgb(0 0 0 / 50%)\n'],
    ['interpolations', '.a\n  font: #{$a}/#{$b} serif\n'],
    ['names', '.a\n  grid-row: auto / span 2\n'],
    ['a slash of calc()', '.a\n  font: calc(1px + 1vw)/1.5 serif\n'],
    ['a slash of max() with a percentage', '.a\n  font: max($a, 1%)/1.5 serif\n'],
    ['a slash of max() with two units', '.a\n  font: max(1px, 1vw)/1.5 serif\n'],
    ['a slash of max() with a sum of two units', '.a\n  font: max(1px, 1px + 1vw)/1.5 serif\n'],
    ['a slash of max() with var()', '.a\n  font: max($a, var(--b))/1.5 serif\n'],
    ['a slash of max() with an interpolation', '.a\n  font: max(#{$a}, 1px)/1.5 serif\n'],
    ['a slash of max() with a sum and another unit', '.a\n  font: max(1vw + 1px, 1px)/2 a\n'],
    ['math.div()', '.a\n  width: math.div($a, 2)\n'],
    ['a ratio in @media', '@media (aspect-ratio: 16/9)\n  .a\n    top: 0\n'],
    ['the text of a custom property', '.a\n  --b: $a / 2\n'],
    ['a string, a URL and a comment', '.a\n  content: "$a/2" // $a/2\n  src: url(a/b)\n'],
  ])('accepts %s, as Dart Sass does', async (_name, code) => {
    expect(await reports(START + code)).toEqual([]);
    expect(sassWarnings(START + code)).toBe(0);
  });

  it('follows each form of the message, on both versions of Dart Sass', () => {
    expect(valueOf('width: math.div($a, 2)')).toBe('3.5px');
    expect(valueOf('width: math.div(-$a, 2)')).toBe('-3.5px');
    expect(valueOf('width: calc(math.div(-$a, 2) + 1px)')).toBe('-2.5px');
    expect(valueOf('font: #{$a}/#{$b} serif')).toBe('7px/2 serif');
    expect(valueOf('width: calc($a / 2)')).toBe('3.5px');
    expect(valueOf('color: rgb(0, 0, 0, math.div($b, 4))')).toBe('rgba(0, 0, 0, 0.5)');
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, `${START}.a\n  width: calc(-$a / 2)\n`).error).toBeDefined();
    }
  });

  it.each([
    ['$a / 2', '3.5px', '7px / 2'],
    ['($a / 2) + 1px', '4.5px', '7px / 21px'],
    ['rgb(0 0 0 / $c)', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.5)'],
    ['rgb(0 0 0 / #{$c})', 'rgba(0, 0, 0, 0.5)', '$channels: 0.5 is not a number.'],
  ])('knows what both versions of Dart Sass make of %s', (value, first, second) => {
    const code = `${START}$c: 0.5\n.a\n  top: ${value}\n`;
    const [one, two] = [sass1, sass2].map((sass) => compile(sass, code));
    expect(one!.css).toContain(`top: ${first};`);
    expect(two!.error ?? two!.css).toContain(second);
    expect(two!.ids).toEqual([]);
  });

  /** Two units that Sass converts. A number with no unit goes with each unit. */
  const PAIRS = [
    ...['cm', 'mm', 'q', 'in', 'pt', 'pc'].map((unit) => ['px', unit]),
    ...['grad', 'rad', 'turn'].map((unit) => ['deg', unit]),
    ...['s ms', 'Hz kHz', 'dpi dpcm', 'dpi dppx'].map((pair) => pair.split(' ')),
    ['px', ''],
  ];

  it.each(PAIRS)('knows that Sass compares %s with %s', async (one, other) => {
    const code = `.a\n  top: max(1${one}, 2${other})/2\n`;
    expect(await reports(code)).toHaveLength(1);
    expect(sassWarnings(code)).toBe(1);
  });

  it.each(['px Q', 'px IN', 's MS', 'dpi x', 'rem REM', 'px rem'])(
    'knows that Sass does not compare %s',
    async (pair) => {
      const [one, other] = pair.split(' ');
      const code = `.a\n  font: max(1${one}, 2${other})/2 serif\n`;
      expect(await reports(code)).toEqual([]);
      expect(sassWarnings(code)).toBe(0);
    },
  );

  it.each([
    'auto',
    '"a"',
    '(b)',
    'center right 1rem',
    '1px, 2px',
    'var(--b)',
    'clamp(1rem, 2vw, 3rem)',
    'clamp(1rem, 1rem + 2vw, 3rem)',
    'min(100%, 40rem)',
    'calc(1rem + (100vw - 20rem) / (80 - 20))',
    'calc(var(--b) * 2)',
    'calc(#{$a} * 2)',
    'calc(1px * (var(--b)))',
    'max(1px, calc(1px + 1%))',
    'calc(1rem + 1vw / (2 * 3))',
    'calc(1rem + 1vw / (2 + 3))',
    'calc(1rem + 1vw / (2.5 * 3))',
    'calc(1rem + 1vw / (4 / 2))',
  ])('accepts a slash beside a variable of the file that holds %s', async (value) => {
    for (const slash of ['$c/1.5 serif', '$c / $a', '$a/$c']) {
      const code = `${START}$c: ${value}\n.a\n  font: ${slash}\n`;
      expect(await reports(code)).toEqual([]);
      expect(sassWarnings(code)).toBe(0);
    }
  });

  it.each([
    'calc(1px * 2)',
    'max(1rem, 2rem)',
    'max(1px, 2cm)',
    'calc(1rem / 1rem * 1vw)',
    'calc(1px * pi)',
    'calc(2 * 1vw)',
    'calc(sign(1vw) * 1rem)',
    'max(sign(1vw), 2)',
    'max(-$a, 3px)',
    'min($a, 9px)',
    'math.max(1px, 3px)',
    '9px',
  ])('rejects a slash beside a variable of the file that holds %s', async (value) => {
    const code = `${START}$c: ${value}\n.a\n  width: $c/2\n`;
    expect(await reports(code)).toEqual(['6:12-13']);
    expect(sassWarnings(code)).toBe(1);
  });

  it('rejects a slash beside a product of two units, which Sass divides', async () => {
    const code = '$c: 1rem * 2vw\n.a\n  width: $c/1vw\n';
    expect(await reports(code)).toEqual(['3:12-13']);
    expect(compile(sass1, code).css).toContain('width: 2rem;');
    expect(sassWarnings(code)).toBe(1);
  });

  it.each(['rgb(0, 0, 0, $a)', 'rgb(0 0 0 / calc($a))', 'oklch(50% 0.1 20 / calc($a))'])(
    'accepts the alpha channel of %s, which both versions of Dart Sass read',
    async (color) => {
      const code = `$a: 0.5\n.a\n  color: ${color}\n`;
      expect(await reports(code)).toEqual([]);
      for (const sass of [sass1, sass2]) {
        const { css, error, texts } = compile(sass, code);
        expect({ error, texts }).toEqual({ error: undefined, texts: [] });
        expect(css).toMatch(/[,/] 0\.5\);/);
      }
    },
  );

  it('rejects a slash beside a variable when the file does not know its value', async () => {
    expect(await reports('$c: auto !default\n.a\n  top: $c/2\n')).toEqual(['3:10-11']);
    expect(await reports('$c: auto\n=m($c)\n  top: $c/2\n')).toEqual(['3:10-11']);
    expect(await reports('@use "b"\n$c: auto\n.a\n  top: b.$c/2\n')).toEqual(['4:12-13']);
    expect(await reports('.a\n  top: $c/2\n')).toEqual(['2:10-11']);
    const two = '$c: auto\n@if $d\n  $c: 1px\n.a\n  top: $c/2\n';
    expect(await reports(two)).toEqual(['5:10-11']);
  });

  // A file that loads this one can define `pow()`. CSS refuses a sign before a variable.
  it('reads a function with a name of CSS as Sass for an argument that CSS refuses', async () => {
    expect(await reports('.a\n  top: pow(-$b/2, 2)\n  top: pow(-$b, 2)/2\n')).toEqual([
      '2:15-16',
      '3:19-20',
    ]);
  });

  it('stays off with null', async () => {
    expect((await lint('$a: 1/2\n', null)).warnings).toEqual([]);
  });

  it('rejects an invalid option', async () => {
    const { invalidOptionWarnings, warnings } = await lint('$a: 1/2\n', 'always');
    expect(invalidOptionWarnings).toHaveLength(1);
    expect(warnings).toEqual([]);
  });
});
