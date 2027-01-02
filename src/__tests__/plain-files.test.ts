import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import plugin from '../index.js';
// Lets the nodes of sass-parser keep their classes in the PostCSS copy of Stylelint.
import '../syntax.js';
import { ruleOption } from './rule-option.js';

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
  // PostCSS reads Sass variables in a `.css` file too, and gives a declaration for each one.
  [
    'Sass variables',
    '$a: "x";\n$b: 1px !default;\n@supports (animation-name: $a) { .c { top: 0 } }\n@media (min-width: $b) { .c { top: 0 } }\n@keyframes $a { from { top: $b } }\n@include d($a, $b);\n@if $a == "x" { .c { top: 0 } }\n@each $g in $a, $b { .c { top: $g } }\n@function i($j: $b) { @return quote($a) + $j }\n.f { $a: y; animation-name: $a; counter-reset: $a 1; --g: $a; content: quote($a); top: $a+$b/2; width: calc(100% - $b); color: red($a) invert($a); &:hover { $b: $b; top: $b } }\n',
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
  [
    'variables in at-rules',
    '$a: "x";\n$b: 1px !default;\n@supports (animation-name: $a) { .c { top: 0 } }\n@supports not ((display: $a) or (top: $b)) { .c { top: 0 } }\n@media #{$a} and (min-width: $b) { .c { top: 0 } }\n@keyframes $a { from { top: $b } #{$b} { top: 0 } }\n@counter-style $a { system: $a }\n@container #{$a} (width > $b) { .c { top: 0 } }\n@layer #{$a} { .c { top: 0 } }\n@font-face { font-family: $a }\n@page :#{$a} { margin: $b }\n@include d($a, $e: $b) using ($f) { .c { top: $f } }\n@at-root .#{$a} { top: 0 }\n@if $a == "x" and $b > 0 { .c { top: 0 } } @else if not $a { .c { top: 0 } }\n@each $g in $a, $b { .c { @extend %#{$g}; } }\n@for $h from $b through 2 { .c { top: $h } }\n@while $b < 1 { $b: $b + 1 !global; }\n@debug $a;\n@warn $a + "y";\n@function i($j: $b, $k...) { $l: $a; @return quote($l) + unquote($j) }\n',
  ],
  [
    'variables in values',
    '$a: "x";\n$b: (c: 1px, "d": $a);\n$_e: $a !default !global;\n.f { $a: y; animation-name: $a; animation: $a 1s; will-change: $a, top; counter-reset: $a 1; --g: $a; --h: #{$a}; content: quote($a) unquote("#{$a}"); top: $a+$b/2; grid-area: $a / $b; width: calc(100% - #{$a} * 2); color: RED($a) red($a) invert($a) i.$a; font: { family: $a } #{$a}-b: $a; &:not(.#{$a}) { top: map-get($b, c) } $k: $k + 1; $l: $l; }\n',
  ],
];

/**
 * Files that stop in the middle of a statement. PostCSS and postcss-scss read them, and give the
 * last at-rule no end.
 */
const CUT: [name: string, code: string][] = [
  ['an at-rule', '.a { top: 0 }\n/* stylelint-disable-line */\n@import'],
  ['a second load', '@import "a";\n/* b */\n@import\n'],
  ['an at-rule of Sass', '@include'],
];

/** The parser of `stylelint-config-recommended-scss`. Its tree has PostCSS nodes alone. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

/** Reads SCSS with the fields of sass-parser on each node. */
const sassParserScss = {
  parse: (css: string | { toString(): string }, options?: object) =>
    scss.parse(css.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

/**
 * Lints a stylesheet with one rule of the plugin. `recommended` or the page of the rule gives the
 * option.
 *
 * @param ruleName - The full name, with `sass/`
 * @param code - The text to lint
 * @param customSyntax - The parser, or `undefined` for PostCSS
 * @returns The invalid options and the parse errors, which both stay empty when the rule ran
 */
async function problems(ruleName: string, code: string, customSyntax?: stylelint.CustomSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: {
      ...(customSyntax ? { customSyntax } : {}),
      plugins: ['./src/index.ts'],
      rules: { [ruleName]: ruleOption(ruleName) },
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
    expect(await problems(rule, code)).toEqual([]);
  });

  it.each([...CSS, ...SCSS])('reads %s of SCSS', async (_name, code) => {
    expect(await problems(rule, code, sassParserScss)).toEqual([]);
  });

  it.each(SCSS)('reads %s of postcss-scss', async (_name, code) => {
    expect(await problems(rule, code, postcssScss)).toEqual([]);
  });

  it.each(CUT)('reads a file that ends with %s', async (_name, code) => {
    expect(await problems(rule, code)).toEqual([]);
    expect(await problems(rule, code, postcssScss)).toEqual([]);
  });
});
