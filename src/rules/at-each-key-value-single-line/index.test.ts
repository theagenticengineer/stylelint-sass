import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/at-each-key-value-single-line';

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

/**
 * Checks that both versions of Dart Sass compile a stylesheet.
 * @param code
 */
const expectValid = (code: string): void => {
  for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
};

const TEXT = 'Use @each $key, $value in $map syntax instead of $value: map.get($map, $key)';
const flat = (css: string): string => css.replace(/\s+/g, ' ');

describe(RULE, () => {
  // Each row: the code, the place of the header, and the same CSS with the value in the header.
  it.each([
    [
      'a value in a rule',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n    left: 0\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      'a value in the loop',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  $v: map.get($m, $k)\n  .#{$k}\n    top: $v\n    left: 0\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      'a key with another use',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  $v: map.get($m, $k)\n  .#{$k}\n    top: map.get($m, $k)\n    left: $k $v\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: map.get($m, $k)\n    left: $k $v\n',
    ],
    [
      'comments',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m) // c\n  .#{$k}\n    $v: map.get($m, $k) // d\n    top: $v\n    left: 0\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      '!default and parentheses',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in (map.keys(($m)))\n  .#{$k}\n    $v: (map.get($m, $k)) !default\n    top: $v\n    left: 0\n',
      '3:1-29',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      'named arguments',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($map: $m)\n  .#{$k}\n    $v: map.get($key: $k, $map: $m)\n    top: $v\n    left: 0\n',
      '3:1-31',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      '- and _ in a name',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $a_k in map.keys($m)\n  .#{$a_k}\n    $v: map.get($m, $a-k)\n    top: $v\n    left: 0\n',
      '3:1-27',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      'a value in @if and in the content of a mixin',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($x)\n  @content\n@each $k in map.keys($m)\n  .#{$k}\n    @if $k != b\n      +n($k)\n        $v: map.get($m, $k)\n        top: $v\n',
      '5:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($x)\n  @content\n@each $k, $v in $m\n  .#{$k}\n    @if $k != b\n      +n($k)\n        top: $v\n',
    ],
    [
      'a loop in a rule and in a mixin',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($o)\n  .x\n    @each $k in map.keys($o)\n      $v: map.get($o, $k)\n      #{$k}: $v\n+n($m)\n',
      '5:5-29',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($o)\n  .x\n    @each $k, $v in $o\n      #{$k}: $v\n+n($m)\n',
    ],
    [
      'two loops with the same names',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n    left: 0\n.z\n  $v: 2\n  top: $v\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n.z\n  $v: 2\n  top: $v\n',
    ],
    [
      'a value in a nested loop',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  @each $j in 1, 2\n    .#{$k}-#{$j}\n      $v: map.get($m, $k)\n      top: $v\n',
      '3:1-25',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  @each $j in 1, 2\n    .#{$k}-#{$j}\n      top: $v\n',
    ],
    [
      'an alias',
      '@use "sass:map" as q\n$m: (a: 1)\n@each $k in q.keys($m)\n  .#{$k}\n    $v: q.get($m, $k)\n    top: $v\n',
      '3:1-23',
      '$m: (a: 1)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'as *',
      '@use "sass:map" as *\n$m: (a: 1)\n@each $k in keys($m)\n  .#{$k}\n    $v: get($m, $k)\n    top: $v\n',
      '3:1-21',
      '$m: (a: 1)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'the old global names',
      '$m: (a: 1)\n@each $k in map-keys($m)\n  .#{$k}\n    $v: map_get($m, $k)\n    top: $v\n',
      '2:1-25',
      '$m: (a: 1)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'the old and the new names',
      '@use "sass:map"\n$m: (a: 1)\n@each $k in map-keys($m)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
      '3:1-25',
      '$m: (a: 1)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a map of another module',
      '@use "sass:map"\n@use "c" with ($a: (d: 1))\n@each $k in map.keys(c.$a)\n  .#{$k}\n    $v: map.get(c.$a, $k)\n    top: $v\n',
      '3:1-27',
      '@use "c" with ($a: (d: 1))\n@each $k, $v in c.$a\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a map in a map',
      '@use "sass:map"\n$m: (a: (b: 1))\n@each $k in map.keys(map.get($m, "a"))\n  .#{$k}\n    $v: map.get(map.get($m, "a"), $k)\n    top: $v\n',
      '3:1-39',
      '@use "sass:map"\n$m: (a: (b: 1))\n@each $k, $v in map.get($m, "a")\n  .#{$k}\n    top: $v\n',
    ],
    [
      'CRLF',
      '@use "sass:map"\r\n$m: (a: 1)\r\n@each $k in map.keys($m)\r\n  .#{$k}\r\n    $v: map.get($m, $k)\r\n    top: $v\r\n',
      '3:1-25',
      '$m: (a: 1)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
  ])('reports %s', async (_name, code, place, repaired) => {
    expect(await lint(true, code)).toEqual([`${place} ${TEXT}`]);
    expect(await lint(true, repaired)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, code);
      expect(error).toBeUndefined();
      expect(css).not.toBe('');
      expect(flat(compile(sass, repaired).css)).toBe(flat(css));
    }
  });

  it.each([
    [
      'a variable around the loop',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$v: 9\n@each $k in map.keys($m)\n  $v: map.get($m, $k)\n  .#{$k}\n    top: $v\n.z\n  top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$v: 9\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n.z\n  top: $v\n',
    ],
    [
      'a parameter of the mixin',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($v)\n  @each $k in map.keys($m)\n    $v: map.get($m, $k)\n  top: $v\n.z\n  +n(1)\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n($v)\n  @each $k, $v in $m\n    $w: 0\n  top: $v\n.z\n  +n(1)\n',
    ],
    [
      'a parameter of a content block',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n\n  @content(9)\n.z\n  +n using ($v)\n    @each $k in map.keys($m)\n      $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n\n  @content(9)\n.z\n  +n using ($v)\n    @each $k, $v in $m\n      $w: 0\n    top: $v\n',
    ],
    [
      'a variable of a loop around it',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $v in 8, 9\n  .z\n    @each $k in map.keys($m)\n      $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $v in 8, 9\n  .z\n    @each $k, $v in $m\n      $w: 0\n    top: $v\n',
    ],
    [
      'a variable of @for around it',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@for $v from 8 through 9\n  .z\n    @each $k in map.keys($m)\n      $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@for $v from 8 through 9\n  .z\n    @each $k, $v in $m\n      $w: 0\n    top: $v\n',
    ],
    [
      'a second value in the same variable',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: 7\n    left: $v\n    $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    left: $v\n    top: $v\n',
    ],
    [
      'a map that the loop changes',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  $m: map.merge($m, (c: 7))\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  $m: map.merge($m, (c: 7))\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a key that the loop changes',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  $k: a\n  .b\n    $v: map.get($m, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  $k: a\n  .b\n    top: $v\n',
    ],
    [
      'a key of a nested loop',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  @each $k in a, b\n    .#{$k}\n      $v: map.get($m, $k)\n      top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  @each $k in a, b\n    .#{$k}\n      top: $v\n',
    ],
    [
      'a value with the name of the key',
      '@use "sass:map"\n$m: (a: c, b: d)\n@each $k in map.keys($m)\n  .#{$k}\n    $k: map.get($m, $k)\n    top: $k\n',
      '@use "sass:map"\n$m: (a: c, b: d)\n@each $k, $k in $m\n  .#{$k}\n    top: $k\n',
    ],
    [
      'a map that the loop changes, in map.merge()',
      '@use "sass:map"\n$m: (a: 1)\n$n: (b: 2)\n@each $k in map.keys(map.merge($m, $n))\n  $n: (b: 7)\n  $v: map.get(map.merge($m, $n), $k)\n  .#{$k}\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1)\n$n: (b: 2)\n@each $k, $v in map.merge($m, $n)\n  $n: (b: 7)\n  .#{$k}\n    top: $v\n',
    ],
    [
      'another map',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$n: (a: 5, b: 6, c: 7)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($n, $k)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$n: (a: 5, b: 6, c: 7)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'another key',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, a)\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a value in a value',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $k) a\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a path of keys',
      '@use "sass:map"\n$m: (a: (a: 1))\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $k, $k)\n    top: $v\n',
      '$m: (a: 2)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a list of two maps',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m), 1\n  $v: map.get($m, a)\n  .b\n    top: $v\n',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .b\n    top: $v\n',
    ],
    [
      '!default in the loop, which keeps the first value',
      '@use "sass:map"\n$m: (a: 1, b: 2)\n@each $k in map.keys($m)\n  $v: map.get($m, $k) !default\n  .#{$k}\n    top: $v\n',
      '$m: (a: 1, b: 2)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n',
    ],
  ])('accepts %s, where the repair gives other CSS', async (_name, code, repaired) => {
    expect(await lint(true, code)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).error).toBeUndefined();
      expect(flat(compile(sass, repaired).css)).not.toBe(flat(compile(sass, code).css));
    }
  });

  it.each([
    [
      'the value in the header',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $v in $m\n  .#{$k}\n    top: $v\n    left: 0\n',
    ],
    [
      'a key with no value',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    top: 0\n    left: $k\n',
    ],
    [
      'map.get() in a declaration',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.keys($m)\n  .#{$k}\n    top: map.get($m, $k)\n',
    ],
    [
      'a list',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in a, b\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'map.values()',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k in map.values($m)\n  $v: map.get($m, $k)\n  .a\n    top: $v\n',
    ],
    [
      'a function of the project',
      '@function map-keys($m)\n  @return a, b\n$m: (a: 1)\n@each $k in map-keys($m)\n  $v: map-get($m, $k)\n  .#{$k}\n    top: $v\n',
    ],
    [
      'a function call in the map',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$i: 0\n@function f()\n  $i: $i + 1 !global\n  @return $m\n@each $k in map.keys(f())\n  .#{$k}\n    $v: map.get(f(), $k)\n    top: $v\n',
    ],
    [
      'a map that a mixin changes',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n\n  $m: (a: 7) !global\n@each $k in map.keys($m)\n  +n\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'a parameter with the name of the value',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n=n\n  @content(5)\n@each $k in map.keys($m)\n  .#{$k}\n    +n using ($v)\n      left: $v\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'arguments in a list',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$l: ($m,)\n@each $k in map.keys($l...)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'a key and a second name',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@each $k, $i in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'a variable as another key',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n$j: a\n@each $k in map.keys($m)\n  .#{$k}\n    $v: map.get($m, $j)\n    top: $v\n',
    ],
    [
      'keys in a list',
      '@use "sass:map"\n$m: (a b: 1)\n@each $k in map.keys($m)\n  .a\n    $v: map.get($m, $k...)\n    top: $v\n',
    ],
    [
      'a function whose name ends as map-keys',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@function top-keys($m)\n  @return a, b\n@each $k in top-keys($m)\n  .#{$k}\n    $v: map.get($m, $k)\n    top: $v\n',
    ],
    [
      'a function call inside the map',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@function f()\n  @return (d: 4)\n@each $k in map.keys(map.merge($m, f()))\n  .#{$k}\n    $v: map.get(map.merge($m, f()), $k)\n    top: $v\n',
    ],
    [
      'a key of another module',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@use "c"\n@each $a in map.keys($m)\n  .#{$a}\n    $v: map.get($m, c.$a)\n    top: $v\n',
    ],
    [
      'a variable of another module',
      '@use "sass:map"\n$m: (a: 1, b: null, c: 3)\n@use "c"\n@each $k in map.keys($m)\n  .#{$k}\n    c.$a: map.get($m, $k)\n    top: c.$a\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual([]);
  });

  it('accepts a function of another module with the name map-keys', async () => {
    const code =
      '@use "d"\n$m: (a: 1)\n@each $k in d.map-keys($m)\n  .#{$k}\n    $v: map-get($m, $k)\n    top: $v\n';
    expect(await lint(true, code)).toEqual([]);
  });

  it('obeys a disable comment', async () => {
    const code = `@use "sass:map"\n// stylelint-disable-next-line ${RULE}\n@each $k in map.keys($m)\n  $v: map.get($m, $k)\n`;
    expect(await lint(true, code)).toEqual([]);
  });

  it('reads one report for two values', async () => {
    const code =
      '@use "sass:map"\n@each $k in map.keys($m)\n  $v: map.get($m, $k)\n  $w: map.get($m, $k)\n';
    expect(await lint(true, code)).toEqual([`2:1-25 ${TEXT}`]);
  });

  it('leaves .scss of postcss-scss, and reads a style block', async () => {
    const scss = '@each $k in map-keys($m) { $v: map-get($m, $k); }\n';
    expect(await lint(true, scss, postcssScss)).toEqual([]);
    const block =
      '<p></p>\n<style lang="sass">\n@each $k in map-keys($m)\n  $v: map-get($m, $k)\n</style>\n';
    expect(await lint(true, block, html)).toEqual([`3:1-25 ${TEXT}`]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
