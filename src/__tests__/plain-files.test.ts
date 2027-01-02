import { describe, it, expect } from 'vitest';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import plugin from '../index.js';
import recommended from '../recommended.js';
// Lets the nodes of sass-parser keep their classes in the PostCSS copy of Stylelint.
import '../syntax.js';

/**
 * A run can hold `.css` and `.scss` files beside `.sass` files, and one rule that throws stops the
 * whole run. PostCSS parses a `.css` file, so its tree has none of the fields of sass-parser.
 */

/** Stylesheets that are valid in CSS and in SCSS. */
const CSS: [name: string, code: string][] = [
  ['an empty file', ''],
  ['a rule', '.a, .b > .c:not(.d):hover::before { color: red; color: blue }'],
  [
    'imports',
    '@charset "utf-8";\n@import "a.css";\n@import url(a.css) screen, print;\n@import url("a.css") layer(b) supports(display: grid);\n',
  ],
  [
    'values',
    '.a { font: 12px/1.5 serif; width: calc(100%/3 - var(--b, 1px)) !important; background: url(a.png) }',
  ],
  ['custom properties', ':root { --a: {b: c}; --d:; --e: 1+1 }'],
  ['nesting', '.a { & .b { top: 0 } &:hover { top: 0 } @media print { top: 0 } margin: 0 }'],
  [
    'at-rules',
    '@layer a, b;\n@media (min-width: 1px) and (color) { .a { top: 0 } }\n@supports not (display: grid) { .a { grid-area: 1 / 2 } }\n@container b (width > 1px) { .a { top: 0 } }\n',
  ],
  [
    'descriptors',
    '@font-face { font-family: a; src: url(a) format("woff2") }\n@keyframes a { from { top: 0 } to { top: 1px } }\n@property --a { syntax: "*"; inherits: false }',
  ],
  [
    'comments',
    '/* a */\n.a { /* b */ top: 0; /* stylelint-disable-line */ }\n/* stylelint-disable */\n',
  ],
];

/** Stylesheets of SCSS alone. */
const SCSS: [name: string, code: string][] = [
  [
    'loads',
    '@use "sass:math" as m;\n@use "a" with ($b: 1);\n@forward "c";\n@import "d", "e.css";\n',
  ],
  [
    'mixins and functions',
    '@mixin a($b: 1px + 2px) { @content; %c { width: $b/2 } }\n@function d($e...) { @return quote("f") + $e }\n.g { @include a(3px) { @extend %c; @extend .h; } }\n',
  ],
  [
    'control flow',
    '$a: null !default;\n@if $a == null { b { top: 0 } } @else if $a { b { top: 1px } } @else { b { top: 2px } }\n@each $c, $d in (e: 1, f: 2) { .#{$c} { top: #{$d}px } }\n@for $i from 1 through 2 { @debug $i; }\n@while $a { $a: false !global; }\n',
  ],
  [
    'nested properties',
    '// a\n.b { font: { family: c; size: $d } &-e { --f: #{$g}; margin: -$h } & { top: 0 } }\n',
  ],
];

/**
 * Lints a stylesheet with one rule of the plugin. `recommended` gives the option, and `true` turns
 * on a rule that it leaves out.
 *
 * @param ruleName - The full name, with `sass/`
 * @param code - The text to lint
 * @param isScss - `true` to read it with the SCSS parser of sass-parser
 * @returns The invalid options and the parse errors, which both stay empty when the rule ran
 */
async function problems(ruleName: string, code: string, isScss: boolean) {
  const customSyntax = {
    parse: (css: string | { toString(): string }, options?: object) =>
      scss.parse(css.toString(), options),
    stringify: scss.stringify.bind(scss),
  } as stylelint.CustomSyntax;
  const { results } = await stylelint.lint({
    code,
    config: {
      ...(isScss ? { customSyntax } : {}),
      plugins: ['./src/index.ts'],
      rules: { [ruleName]: recommended.rules[ruleName as keyof typeof recommended.rules] ?? true },
    },
  });
  const { invalidOptionWarnings, parseErrors, warnings } = results[0]!;
  return [
    ...invalidOptionWarnings,
    ...parseErrors,
    ...warnings.filter(({ rule }) => rule === 'CssSyntaxError'),
  ];
}

describe.each(plugin.map(({ ruleName }) => ruleName))('%s on a file of another syntax', (rule) => {
  it.each(CSS)('reads %s of plain CSS', async (_name, code) => {
    expect(await problems(rule, code, false)).toEqual([]);
  });

  it.each([...CSS, ...SCSS])('reads %s of SCSS', async (_name, code) => {
    expect(await problems(rule, code, true)).toEqual([]);
  });
});
