import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin from '../index.js';
import customSyntax from '../syntax.js';
import { compile, sass1, sass2 } from './dart-sass.js';

/** What one version of Dart Sass makes of a stylesheet, as the rule pages state it. */
interface Statement {
  /** A part of the CSS. */
  css?: string;
  /** A part of the error. */
  error?: string;
  /** The ids of the warnings. An omitted list stands for no warning. */
  ids?: string[];
}

/** The page of a statement, the stylesheet, and the answers of Dart Sass 1 and Dart Sass 2. */
type Row = [page: string, code: string, one: Statement, two?: Statement];

/**
 * Writes a stylesheet with one value.
 *
 * @param value - The value of a declaration
 * @returns The stylesheet
 *
 * @example
 * ```ts
 * at('$n'); // '$n: 10\n…a\n  b: $n\n'
 * ```
 */
const at = (value: string): string =>
  `$n: 10\n$gap: 8px\n$total: 20px\n$padding: 8px\na\n  b: ${value}\n`;

const TWO_MODULES = "There's already a module with namespace";

// A row with one answer holds for both versions.
const ROWS: Row[] = [
  [
    'selector-no-adjacent-compounds',
    '[class]a\n  top: 0\n',
    { css: '[class] a', ids: ['adjacent-compounds'] },
    { error: 'Adjacent compound selectors must be separated' },
  ],
  ['selector-no-adjacent-compounds', '[class]*\n  top: 0\n', { css: '[class]*' }],
  ['operator-no-newline-before', at('(8px\n    -4px)'), { css: 'b: 8px -4px' }],
  [
    'operator-no-newline-before',
    at('(8px\n    -$gap)'),
    { css: 'b: 0px', ids: ['strict-unary'] },
    { error: 'This operation could either be parsed as' },
  ],
  ['operator-no-newline-after', at('rgb(0 0 0 /\n    50%)'), { css: 'b: rgba(0, 0, 0, 0.5)' }],
  [
    'function-no-missing-interpolation-in-custom-property',
    'a\n  --b: #{darken(red, 10%)}\n',
    { css: '--b: #cc0000', ids: ['global-builtin', 'color-functions'] },
    { css: '--b: darken(red, 10%)' },
  ],
  [
    'declaration-property-value-no-unknown',
    at('min(10px, 5px)/2'),
    { css: 'b: 2.5px', ids: ['slash-div'] },
    { css: 'b: 5px / 2' },
  ],
  [
    'declaration-property-value-no-unknown',
    at('hsl(120, 50, 50)'),
    { css: 'b: hsl(120, 50%, 50%)', ids: ['function-units', 'function-units'] },
    { error: 'Expected 50 to have unit %' },
  ],
  ['operator-no-unspaced', at('$total - $padding'), { css: 'b: 12px' }],
  ['operator-no-unspaced', at('$total-$padding'), { error: 'Undefined variable' }],
  ['operator-no-unspaced', at('10px-$padding'), { css: 'b: 10px- 8px' }],
  [
    'operator-no-unspaced',
    at('$total -$padding'),
    { css: 'b: 12px', ids: ['strict-unary'] },
    { error: 'This operation could either be parsed as' },
  ],
  [
    'operator-no-unspaced',
    `@use "sass:math"\n${at('math.percentage(1/3)')}`,
    { css: 'b: 33.33', ids: ['slash-div'] },
    { error: 'is not a number' },
  ],
  [
    'function-unquote-no-unquoted-strings-inside',
    `@use "sass:string"\n${at('string.unquote(a / b)')}`,
    { css: 'b: a/b' },
    { error: 'is not a string' },
  ],
  [
    'dollar-variable-no-undeclared-global',
    'a\n  $x: 1\n  $x: 2 !default !global\n  b: $x\n',
    { css: 'b: 1' },
  ],
  ['no-global-function-names', at('round(up, $gap, 5px)'), { css: 'b: 10px' }],
  ['no-global-function-names', at('abs(-5px)'), { css: 'b: 5px' }],
  ['no-global-function-names', `@use "sass:math"\n${at('math.abs(-10%)')}`, { css: 'b: 10%' }],
  [
    'no-global-function-names',
    at('abs(-10%)'),
    { css: 'b: 10%', ids: ['abs-percent'] },
    { css: 'b: abs(-10%)' },
  ],
  [
    'no-global-function-names',
    at('max(10px - 1, 1px)'),
    { css: 'b: 9px', ids: ['global-builtin'] },
  ],
  [
    'no-global-function-names',
    at('round(up, 10px - 1, 5px)'),
    { css: 'b: 10px', ids: ['global-builtin'] },
  ],
  [
    'no-global-function-names',
    at('abs(-10%) * 2'),
    { css: 'b: 20%', ids: ['abs-percent'] },
    { error: 'Undefined operation "abs(-10%) * 2"' },
  ],
  ['no-global-function-names', `@use "sass:math"\n${at('math.abs(-10%) * 2')}`, { css: 'b: 20%' }],
  [
    'dollar-variable-no-undeclared-global',
    'a\n  $new: 1 !global\n  b: $new\n',
    { css: 'b: 1', ids: ['new-global'] },
    { error: '!global assignments may not declare new variables' },
  ],
  [
    'at-use-no-unnamespaced',
    '@use "x" as *\n@use "y" as *\nb\n  c: $a\n',
    { error: 'multiple global' },
  ],
  // The module reads its own variable in `get-a()` and in `=put-a`.
  ['at-use-no-unnamespaced', '@use "x" as *\n$a: own\nb\n  c: get-a()\n', { css: 'c: own' }],
  [
    'at-use-no-unnamespaced',
    '@use "x" as *\n@use "x" as y\n$a: own\nb\n  c: y.$a\n',
    { css: 'c: own' },
  ],
  [
    'at-use-no-unnamespaced',
    '@use "sass:math" as *\n$pi: 3\n',
    { error: 'Cannot modify built-in variable' },
  ],
  [
    'at-use-no-unnamespaced',
    '@use "x" as *\n@function get-a()\n  @return own\nb\n  c: get-a()\n',
    { css: 'c: own' },
  ],
  [
    'at-use-no-unnamespaced',
    '@use "x" as *\n@function get-a()\n  @return own\nb\n  +put-a\n',
    { css: 'a: 1' },
  ],
  ['at-use-no-unnamespaced', '@use "x" as *\n=put-a\n  a: own\nb\n  +put-a\n', { css: 'a: own' }],
  ['at-use-no-unnamespaced', '@use "x" as *\n=put-a\n  a: own\nb\n  +put-b\n', { css: 'a: 1' }],
  ['dimension-no-non-numeric-values', at('#{$n}%'), { css: 'b: 10 %' }],
  ['dimension-no-non-numeric-values', `${at('#{$n}%')}  c: d\n`, { error: 'expected newline' }],
  [
    'dimension-no-non-numeric-values',
    at('#{$n}px / 2'),
    { css: 'b: 10px/2' },
    { css: 'b: 10px / 2' },
  ],
  ['selector-no-invalid', 'a:nth-child(2n+)\n  b: c\n', { error: 'Expected a number' }],
  ['selector-no-invalid', 'a::before b\n  b: c\n', { css: 'a::before b' }],
  [
    'no-slash-division',
    at('max($gap, 5px) / 2'),
    { css: 'b: 4px', ids: ['slash-div'] },
    { css: 'b: 8px / 2' },
  ],
  ['no-slash-division', at('not $n / 2'), { css: 'b: false/2' }, { css: 'b: false / 2' }],
  ['at-use-no-unnamespaced', '@forward "x" as *\n', { error: 'Expected identifier' }],
  ['no-duplicate-load-rules', '@use "x"\n@use "x"\n', { error: TWO_MODULES }],
  ['no-duplicate-load-rules', '@use "x" as c\n@use "x" as d\nb\n  c: d.$a\n', { css: 'c: 1' }],
  ['no-duplicate-load-rules', '@forward "x"\n@forward "x"\n', { css: '' }],
  ['no-duplicate-load-rules', '@use "a/x"\n@use "b/x"\n', { error: TWO_MODULES }],
  ['dimension-no-non-numeric-values', at('$n + "px"'), { css: 'b: "10px"' }],
  ['dimension-no-non-numeric-values', at('$n + px'), { css: 'b: 10px' }],
  ['dimension-no-non-numeric-values', at('#{$n}px + 1'), { css: 'b: 10px1' }],
  ['dimension-no-non-numeric-values', at('#{$n}px * 2'), { error: 'Undefined operation' }],
  [
    'dimension-no-non-numeric-values',
    at('($n + px) / 2'),
    { css: 'b: 10px/2' },
    { css: 'b: 10px / 2' },
  ],
  ['at-mixin-pattern', '=--name\n  top: 0\n', { error: 'beginning with --' }],
];

describe('the statements of the rule pages on Dart Sass', () => {
  it.each(ROWS)('%s: %j', (_page, code, one, two = one) => {
    for (const [sass, expected] of [
      [sass1, one],
      [sass2, two],
    ] as const) {
      const { css, error, ids } = compile(sass, code);
      if (expected.error) expect(error).toContain(expected.error);
      else expect(error).toBeUndefined();
      expect(css).toContain(expected.css ?? '');
      expect(ids).toEqual(expected.ids ?? []);
    }
  });

  it('at-if-no-null: the conditions differ for `false` alone', () => {
    const answers = (value: string) =>
      [sass1, sass2].map((sass) => {
        const conditions = ['$x != null', '$x', '$x == null', 'not $x'];
        const blocks = conditions.map((test, i) => `  @if ${test}\n    c${i}: 1\n`);
        const { css } = compile(sass, `$x: ${value}\na\n${blocks.join('')}`);
        return conditions.map((_test, i) => css.includes(`c${i}:`));
      });
    for (const value of ['4px', '0', '""', '()']) {
      expect(answers(value)).toEqual(Array(2).fill([true, true, false, false]));
    }
    expect(answers('null')).toEqual(Array(2).fill([false, false, true, true]));
    expect(answers('false')).toEqual(Array(2).fill([true, false, false, true]));
  });
});

describe('the 16 global functions that Dart Sass 2 writes as text', () => {
  const CALLS = [
    ...['red', 'green', 'blue', 'hue', 'saturation', 'lightness'].map((name) => `${name}(#a1b2c3)`),
    'adjust-hue(#a1b2c3, 10deg)',
    ...['saturate', 'desaturate', 'lighten', 'darken'].map((name) => `${name}(#a1b2c3, 10%)`),
    ...['opacify', 'fade-in', 'transparentize', 'fade-out'].map((name) => `${name}(#a1b2c3, 0.1)`),
    'feature-exists(at-error)',
  ];

  it('counts 16', () => expect(new Set(CALLS).size).toBe(16));

  it.each(CALLS)('%s gets one report, from no-global-function-names', async (call) => {
    const code = `a\n  color: ${call}\n`;
    expect(compile(sass2, code)).toEqual({
      css: `a {\n  color: ${call};\n}`,
      ids: [],
      texts: [],
    });
    expect(compile(sass1, code).ids).not.toEqual([]);
    const names = [
      'sass/no-global-function-names',
      'sass/function-no-unknown',
      'sass/declaration-property-value-no-unknown',
      'sass/function-no-missing-interpolation-in-custom-property',
    ];
    const rules = Object.fromEntries(names.map((name) => [name, true]));
    const config = { customSyntax, plugins: [...plugin], rules };
    for (const text of [code, `a\n  --b: #{${call}}\n`]) {
      const { results } = await stylelint.lint({ code: text, config });
      expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual([names[0]]);
    }
  });
});
