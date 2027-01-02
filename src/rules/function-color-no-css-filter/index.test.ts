import { describe, it, expect } from 'vitest';
import type { CustomSyntax } from 'postcss';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/function-color-no-css-filter';
const CHANNEL = 'sass/function-color-channel';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/** The SCSS syntax of sass-parser. */
const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify,
} as CustomSyntax;

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The source
 * @param syntax - The syntax of the source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('@use "sass:color"\n$a: color.invert(1)\n'); // ['2:5-17 color.invert']
 * ```
 */
async function reports(code: string, syntax: CustomSyntax = customSyntax): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { ...config, customSyntax: syntax } });
  const { warnings, parseErrors, invalidOptionWarnings } = results[0]!;
  expect([...parseErrors, ...invalidOptionWarnings]).toEqual([]);
  return warnings.map(({ line, column, endColumn }) => {
    const marked = code.replace(/^\ufeff/, '').split('\n')[line - 1]!;
    return `${line}:${column}-${endColumn} ${marked.slice(column - 1, endColumn! - 1)}`;
  });
}

const LOADS = '@use "sass:color"\n@use "sass:math"\n';

/**
 * Writes a stylesheet with one filter.
 *
 * @param value - The value on line 5. It starts at column 11
 * @returns The stylesheet, where `$n` is `50%`
 *
 * @example
 * ```ts
 * at('color.invert(1)'); // '…$n: 50%\n.a\n  filter: color.invert(1)\n'
 * ```
 */
const at = (value: string): string => `${LOADS}$n: 50%\n.a\n  filter: ${value}\n`;

/**
 * Applies the advice of a message.
 *
 * @param code - The stylesheet, with one call in the last declaration
 * @param message - The message for the call
 * @returns The repaired stylesheet
 *
 * @example
 * ```ts
 * repair(at('color.invert(1)'), message); // at('invert(1)')
 * ```
 */
function repair(code: string, message: string): string {
  const [, name, form] = /the CSS filter(?: as)? '(\S+?)\((.*?)\)'/.exec(message)!;
  return code.replace(/filter: (?:\w+\.)?[\w-]+\((.*)\)\n/, (_all, args: string) => {
    const amount = args.replace(/^\$color: /, '');
    // The form of a message with one amount leaves the second argument out.
    return `filter: ${name}(${form === '<amount>' ? amount.replace(/, .*100%$/, '') : amount})\n`;
  });
}

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['grayscale()', at('color.grayscale(50%)'), ['5:11-26 color.grayscale']],
    ['invert()', at('color.invert(1)'), ['5:11-23 color.invert']],
    ['a negative number', at('color.invert(-1)'), ['5:11-23 color.invert']],
    ['a number in parentheses', at('color.invert((1))'), ['5:11-23 color.invert']],
    ['a named argument', at('color.invert($color: 1)'), ['5:11-23 color.invert']],
    ['a second argument', at('color.invert(1, 100%)'), ['5:11-23 color.invert']],
    ['a variable', at('color.invert($n)'), ['5:11-23 color.invert']],
    ['an operation', at('color.invert(1 - $n * 2)'), ['5:11-23 color.invert']],
    ['a division', at('color.invert(math.div(1, 2))'), ['5:11-23 color.invert']],
    ['a percentage', at('color.invert(math.percentage(0.5))'), ['5:11-23 color.invert']],
    [
      'two filters',
      at('color.invert(1) color.grayscale(1)'),
      ['5:11-23 color.invert', '5:27-42 color.grayscale'],
    ],
    [
      'a variable with two units',
      `${LOADS}$n: 1\n@if true\n  $n: 50%\n.a\n  filter: color.invert($n)\n`,
      ['7:11-23 color.invert'],
    ],
    [
      'a variable from a variable that a block sets to a color',
      `${LOADS}$n: 50%\n$m: 1\n@if true\n  $m: $n\n.a\n  $n: red\n  filter: color.invert($m)\n`,
      ['9:11-23 color.invert'],
    ],
    [
      'a named number after the weight',
      at('color.invert($weight: 100%, $color: 1)'),
      ['5:11-23 color.invert'],
    ],
    [
      'an alias',
      '@use "sass:color" as my-c\n.a\n  filter: my-c.invert(1)\n',
      ['3:11-22 my-c.invert'],
    ],
    ['`as *`', '@use "sass:color" as *\n.a\n  filter: invert(1)\n', ['3:11-17 invert']],
    ['a variable declaration', `${LOADS}$f: color.invert(1)\n`, ['3:5-17 color.invert']],
    ['a map', `${LOADS}$f: (g: color.invert(1))\n`, ['3:9-21 color.invert']],
    ['an interpolation', `${LOADS}.a\n  --b: #{color.invert(1)}\n`, ['4:10-22 color.invert']],
    [
      'a mixin argument',
      `${LOADS}=m($f)\n  filter: $f\n.a\n  +m($f: color.invert(1))\n`,
      ['6:10-22 color.invert'],
    ],
    [
      'the function of the module beside one of the file',
      `${LOADS}@function invert($c)\n  @return $c\n.a\n  filter: color.invert(1)\n`,
      ['6:11-23 color.invert'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    for (const sass of [sass1, sass2]) {
      const { error, ids } = compile(sass, code);
      expect({ error, ids }).toEqual({
        error: undefined,
        ids: expected.map(() => 'color-module-compat'),
      });
    }
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a color', at('color.invert(red)')],
    ['a hex color with a weight', at('color.invert(#abc, 20%)')],
    ['a color in a variable', `${LOADS}$c: red\n.a\n  color: color.grayscale($c)\n`],
    ['a color after the weight', at('color.invert($weight: 80%, $color: red)')],
    [
      'a color in a list of arguments after the weight',
      `${LOADS}=m($c...)\n  color: color.invert($weight: 80%, $c...)\n.a\n  +m(red)\n`,
    ],
    [
      'a variable with a color in one assignment',
      `${LOADS}$c: 1\n@if true\n  $c: red\n.a\n  color: color.invert($c)\n`,
    ],
    [
      'a color of another file beside a number of the same name',
      '@use "sass:color"\n@use "lib"\n$c: 1\n.a\n  color: color.invert(lib.$c)\n',
    ],
    ['a color of another function', at('color.grayscale(color.mix(red, blue, 50%))')],
    ['the CSS filters', at('invert(1) grayscale(50%) opacity(50%) invert(var(--b))')],
    [
      'a parameter that takes a color',
      `${LOADS}@function f($n)\n  @return color.invert($n)\n.a\n  color: f(red)\n`,
    ],
    [
      'a function of the file after `as *`',
      '@use "sass:color" as *\n@function invert($c)\n  @return $c\n.a\n  filter: invert(1)\n',
    ],
    ['a module of the project', '@use "color"\n.a\n  filter: color.invert(1)\n'],
    ['a string', at('"color.invert(1)"')],
    ['a comment', `${LOADS}// color.invert(1)\n/* color.invert(1) */\n`],
    ['the text of a custom property', `${LOADS}.a\n  --b: color.invert(1)\n`],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code, '$c: red\n@function invert($c)\n  @return $c\n');
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a parameter', `${LOADS}@function f($n)\n  @return color.invert($n)\n.a\n  filter: f(1)\n`],
    [
      'a variable of another file',
      '@use "sass:color"\n@use "lib"\n.a\n  filter: color.invert(lib.$a)\n',
    ],
    ['a calculation', at('color.invert(calc(50% + 1%))')],
    ['the result of a function', at('color.invert(math.min(50%, 1%))')],
    ['a loop', `${LOADS}@each $i in 50%\n  .a\n    filter: color.invert($i)\n`],
    ['a list of arguments', `${LOADS}$l: (50%, 100%)\n.a\n  filter: color.invert($l...)\n`],
    ['if()', at('color.invert(if(sass(true): 1; else: 2))')],
    [
      'a variable that its own value sets',
      `${LOADS}$i: 1\n$i: $i + 1\n.a\n  filter: color.invert($i)\n`,
    ],
    ['an operation with two units', at('color.invert(1in + 1cm)')],
  ])('stays silent for a number in %s, a known limit', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).ids).toEqual(['color-module-compat']);
    }
    expect(await reports(code)).toEqual([]);
  });

  const MATH = '@use "sass:math"\n$n: 50%\n';

  /** A function of the project for each filter. */
  const OWN = ['grayscale', 'invert', 'opacity', 'alpha']
    .map((name) => `@function ${name}($a...)\n  @return own\n`)
    .join('');

  // The advised form, applied to each call, writes the filter that Dart Sass 1 writes.
  it.each([
    ['a namespace', `@use "sass:color"\n${MATH}`, 'color.', 'color.'],
    ['an alias', `@use "sass:color" as c\n${MATH}`, 'c.', 'c.'],
    ['`as *`', `@use "sass:color" as *\n${MATH}`, '', ''],
    ['`as *` and a namespace', `@use "sass:color" as *\n@use "sass:color" as c\n${MATH}`, 'c.', ''],
    ['functions of the file', `@use "sass:color"\n${MATH}${OWN}`, 'color.', 'color.'],
    [
      'functions of the file and `as *`',
      `@use "sass:color" as *\n@use "sass:color" as c\n${MATH}${OWN}`,
      'c.',
      '',
    ],
    [
      'functions of a module with `as *`',
      `@use "sass:color"\n@use "lib" as *\n${MATH}`,
      'color.',
      'color.',
    ],
    ['functions of an import', `@use "sass:color"\n${MATH}@import "lib"\n`, 'color.', 'color.'],
  ])('names a repair that keeps the CSS, with %s', async (_name, head, prefix, other) => {
    const amounts = [
      '50%',
      '1',
      '-1',
      '(1)',
      '$n',
      '$color: 50%',
      '$color: $n',
      '1 - 0.5',
      '$n * 2',
      'math.div(1, 2)',
    ];
    const calls = [
      ...['grayscale', 'invert', 'opacity'].flatMap((name) => amounts.map((a) => `${name}(${a})`)),
      'invert(50%, 100%)',
      'invert(50%, $weight: 100%)',
      ...['opacity=20', 'opacity=$n', 'opacity = 20', '$color: opacity=20', 'a=1, b=2'].map(
        (a) => `alpha(${a})`,
      ),
    ];
    for (const call of calls) {
      // The other calls of the module keep their value.
      const code =
        `${head}\n.a\n  filter: ${prefix}${call}\n` +
        `  opacity: ${other}channel(rgba(red, 0.5), "alpha")\n` +
        `  color: ${other}mix(red, blue, 25%)\n`;
      const rules = { [RULE]: true, [CHANNEL]: true };
      const before = await stylelint.lint({ code, config: { ...config, rules } });
      const { warnings } = before.results[0]!;
      expect(warnings, call).toHaveLength(1);
      const repaired = repair(code, warnings[0]!.text);
      const { css, ids } = compile(sass1, code, OWN);
      const load = head.includes('@import') ? ['import'] : [];
      expect(ids).toEqual([...load, 'color-module-compat']);
      for (const sass of [sass1, sass2]) {
        const after = compile(sass, repaired, OWN);
        expect({ css: after.css, ids: after.ids }, repaired).toEqual({ css, ids: load });
      }
      const rest = Object.entries(recommended.rules).filter(
        ([name]) =>
          !/^sass\/(?:at-use-no-unnamespaced|no-(?:color-literals|duplicate-load-rules|import))$/.test(
            name,
          ),
      );
      const after = await stylelint.lint({
        code: repaired,
        config: { ...config, rules: Object.fromEntries(rest) },
      });
      expect(after.results[0]!.warnings, repaired).toEqual([]);
    }
  });

  it.each([
    [
      '@use "sass:color"\n$a: color.invert(1)\n',
      "Unexpected 'color.invert()' with a number. Use the CSS filter 'invert(<amount>)' instead",
    ],
    [
      '@use "sass:color" as *\n$a: invert(1)\n',
      "Unexpected 'invert()' with a number. Write the CSS filter as '#{\"invert\"}(<amount>)' instead",
    ],
    [
      '@use "sass:color"\n@function invert($a)\n  @return $a\n$a: color.invert(1)\n',
      "Unexpected 'color.invert()' with a number. " +
        'Write the CSS filter as \'#{"invert"}(<amount>)\' instead',
    ],
    [
      '@use "sass:color"\n@function gap($a)\n  @return $a\n$a: color.invert(1)\n',
      "Unexpected 'color.invert()' with a number. Use the CSS filter 'invert(<amount>)' instead",
    ],
  ])('names the repair for %j', async (code, message) => {
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([`${message} (${RULE})`]);
  });

  it('is on in recommended', () => {
    expect(recommended.rules).toHaveProperty([RULE], true);
  });

  it('reads SCSS after a byte order mark', async () => {
    const code = '\ufeff@use "sass:color"; .a { filter: color.invert(1); }\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code, undefined, 'scss').ids).toEqual(['color-module-compat']);
    }
    expect(await reports(code, sassParserScss)).toEqual(['1:33-45 color.invert']);
  });

  it('gives no report on a call with no argument, where Dart Sass stops', async () => {
    const code = at('color.invert()');
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeDefined();
    expect(await reports(code)).toEqual([]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: at('color.invert(1)'),
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
