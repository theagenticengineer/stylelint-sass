import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const scss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;
const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/dollar-variable-first-in-block';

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

/** Another file. */
const LIB = `$a: 7
$b: 7 !default
=show
  c: $a
=set-b($v)
  $b: $v !global
@function get-b()
  @return $b
@function next()
  $b: $b + 1 !global
  @return $b
@function translate()
  @return $b
@function percentage($v)
  @return $b
=apply
  b: 1
`;

/**
 * Moves variables of one line up, in their order, below the variables that start their block.
 *
 * @param code - The stylesheet
 * @param moved - The lines, from 1
 * @param allowed - The other lines that can stand at the top
 * @returns The new stylesheet
 */
function moveUp(code: string, moved: number[], allowed = /^\s*\$/): string {
  const lines = code.split('\n');
  for (const line of moved) {
    const [variable] = lines.splice(line - 1, 1) as [string];
    const indent = variable.search(/\S/);
    let top = line - 1;
    for (let i = line - 2; i >= 0 && lines[i]!.search(/\S/) >= indent; i--) {
      if (lines[i]!.search(/\S/) === indent) top = i;
    }
    while (allowed.test(lines[top]!)) top++;
    lines.splice(top, 0, variable);
  }
  return lines.join('\n');
}

/**
 * Gives the message of an error with no place, which a move changes.
 *
 * @param error - The text of the error
 * @returns Its first line
 */
const firstLine = (error = ''): string => error.split('\n')[0]!;

describe(RULE, () => {
  // Each row: what stands above the variable, the code, and the reported lines. Above it, the CSS
  // stays the same.
  it.each<[string, string, number[]]>([
    ['a declaration', '.x\n  b: 1\n  $a: 1\n  c: $a\n', [3]],
    ['a group', '.x\n  b: 1\n  $a: 1\n  $c: $a\n  c: $c\n', [3, 4]],
    ['a variable and a declaration', '.x\n  $c: 1\n  b: $c\n  $a: $c\n  c: $a\n', [4]],
    ['a nested rule', '.x\n  .y\n    b: 1\n  $a: 1\n  .z\n    c: $a\n', [4]],
    ['@extend', '%p\n  b: 1\n.x\n  @extend %p\n  $a: 1\n  c: $a\n', [5]],
    ['a silent comment', '.x\n  // a\n  $a: 1\n  c: $a\n', [3]],
    ['a loud comment', '.x\n  /* a */\n  $a: 1\n  c: $a\n', [3]],
    ['a rule, at the root', '.y\n  b: 1\n$a: 1\n.x\n  c: $a\n', [3]],
    ['@use', '@use "lib"\n$a: 1\n.x\n  c: $a\n', [2]],
    ['@use, and @forward', '@use "sass:math"\n@forward "lib"\n$a: 1\n.x\n  c: $a\n', [3]],
    ['@import of CSS', '@import "a.css"\n$a: 1\n.x\n  c: $a\n', [2]],
    ['a mixin', '=m\n  b: 1\n$a: 1\n.x\n  +m\n  c: $a\n', [3]],
    ['a mixin that reads it later', '=m\n  b: $a\n$a: 1\n.x\n  +m\n', [3]],
    ['a mixin of the file', '=m\n  b: 1\n.x\n  +m\n  $a: 1\n  c: $a\n', [5]],
    [
      'a mixin with a parameter of its name',
      '=m($a)\n  .y\n    b: $a\n+m(2)\n$a: 1\n.x\n  c: $a\n',
      [5],
    ],
    [
      'a mixin that reads the root variable of its name',
      '$a: 1\n=m\n  b: $a\n.x\n  +m\n  $a: 2\n  c: $a\n',
      [6],
    ],
    ['a mixin of a module', '@use "lib"\n$g: 1\n.x\n  +lib.show\n  $a: $g\n  c: $a\n', [2, 5]],
    ['a mixin of an @import', '@import "lib"\n.x\n  +show\n  $a: 2\n  c: $a\n', [4]],
    ['the variable of a module', '@use "lib"\n.x\n  lib.$a: 2\n  $a: 1\n  c: $a lib.$a\n', [4]],
    ['a mixin, in a mixin', '=m\n  b: 1\n  $a: 1\n  c: $a\n.x\n  +m\n', [3]],
    [
      '@if that returns',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: $x\n  @return 2 $a\n',
      [4],
    ],
    [
      'a function in the block that returns',
      '.x\n  @function f()\n    @return 1\n  $a: 1 + 1\n  c: $a f()\n',
      [4],
    ],
    ['a declaration, in @if', '.x\n  @if true\n    b: 1\n    $a: 1\n    c: $a\n', [4]],
    ['a declaration, in @else', '.x\n  @if false\n    b: 1\n  @else\n    b: 1\n    $a: 1\n', [6]],
    ['a declaration, in a loop', '.x\n  @each $i in 1 2\n    b: 1\n    $a: $i\n    c: $a\n', [4]],
    ['a nested property', '.x\n  font:\n    size: 1px\n    $a: 2\n    weight: $a\n', [4]],
    [
      'a declaration, in @include',
      '=m\n  @content\n.x\n  +m\n    b: 1\n    $a: 2\n    c: $a\n',
      [6],
    ],
    ['a declaration, with !default', '.x\n  b: 1\n  $a: 1 !default\n  c: $a\n', [3]],
    ['a declaration, with !global', '$a: 1\n.x\n  b: 1\n  $a: 2 !global\n  c: $a\n', [4]],
    ['a rule, and sets it again', '$a: 1\n.y\n  b: 1\n$a: 2\n.x\n  c: $a\n', [4]],
    ['a call of CSS', '.x\n  b: calc(1px + 2%) rgb(1, 2, 3) url(a.png)\n$a: 1\n.y\n  c: $a\n', [3]],
    ['a mixin with a content block', '=m\n  @content\n.x\n  +m\n    b: 1\n  $a: 1\n  c: $a\n', [6]],
    ['@charset and a rule', '@charset "utf-8"\n.y\n  b: 1\n$a: 1\n.x\n  c: $a\n', [4]],
    ['a call of Sass', '@use "sass:math"\n.x\n  b: math.div(4, 2)\n  $a: math.div(4, 1)\n', [4]],
    [
      'a call of Sass after a namespace with "_"',
      '@use "sass:math" as m_x\n.x\n  b: m_x.div(4, 2)\n  $a: m_x.div(4, 1)\n',
      [4],
    ],
    ['a function of a module', '@use "lib"\n.x\n  b: lib.get-b()\n  $a: 1\n  c: $a\n', [4]],
    [
      'a mixin with a default that reads its own parameter',
      '$a: 1\n=m($a: 2, $b: $a)\n  b: $b\n.x\n  +m\n  $a: 3 !global\n',
      [6],
    ],
    ['a silent comment that names it', '.x\n  // $a\n  $a: 1\n  c: $a\n', [3]],
    ['a comment in a value that names it', '.x\n  b: 1 /* $a */ 2\n  $a: 1\n  c: $a\n', [3]],
    ['a custom property with a call', '.x\n  --b: f(1)\n$a: 1\n.y\n  c: $a\n', [3]],
    ['a string with a call', '.x\n  b: "f(1)"\n$a: 1\n.y\n  c: $a\n', [3]],
    ['a global function', '@use "sass:math"\n.x\n  b: percentage(0.5)\n$a: 1\n.y\n  c: $a\n', [4]],
    [
      'a function of a module, beside as * of Sass',
      '@use "sass:math" as *\n@use "lib"\n.x\n  b: lib.get-b()\n$a: 1\n.y\n  c: $a\n',
      [5],
    ],
    [
      'a declaration, beside as * of its module',
      '@use "lib" as *\n@use "lib" as l\n.x\n  $c: 1\n  b: $c\n  $a: l.$b\n  c: $a\n',
      [6],
    ],
    ['a mixin of a module with a name of Sass', '@use "lib"\n.x\n  +lib.apply\n  $a: 1\n', [4]],
    ['a mixin that sets one of its name', '=m\n  $a: 5\n  b: $a\n.x\n  +m\n  $a: 1\n', [6]],
    ['@use with as *', '@use "sass:math" as *\n$a: 1\n.x\n  c: $a\n', [2]],
    ['a random number', '@use "sass:math"\n.x\n  b: math.random(1)\n  $a: 1\n', [4]],
    [
      'a declaration, with a function of a module',
      '@use "lib"\n.x\n  b: 1\n  $a: lib.next()\n  c: $a\n',
      [4],
    ],
    ['a variable with a longer name', '$a-b: 1\n.x\n  b: $a-b\n  $a: 1\n  c: $a\n', [4]],
    [
      '@if that returns, with a value in parentheses',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: ($x)\n  @return 2 $a\n.x\n  b: f(null)\n',
      [4],
    ],
    [
      '@if that returns, with a variable of the root that a block sets',
      '$b: 1\n@function f($x)\n  @if $x\n    @return 1\n  $a: $b\n  @return $a\n.x\n  $b: 2 !global\n  b: f(null)\n',
      [5],
    ],
    [
      '@if that returns, with the variables of @each',
      '@function f($x)\n  @each $k, $v in (1: 2)\n    @if $x\n      @return 1\n    $a: $k $v\n    @return $a\n.x\n  b: f(null)\n',
      [5],
    ],
    [
      '@if that returns, with the variable of @for',
      '@function f($x)\n  @for $i from 1 through 1\n    @if $x\n      @return 1\n    $a: $i\n    @return $a\n.x\n  b: f(null)\n',
      [5],
    ],
    [
      'a call with the end of the name of url()',
      '@function x-url($v)\n  @return $v\n.x\n  b: x-url(1) // $a\n  $a: 1\n  c: $a\n',
      [5],
    ],
    [
      '@if that stops, with a plain value',
      '=m($x)\n  @if $x\n    @error "x"\n  $a: 1\n  b: $a\n.x\n  +m(null)\n',
      [4],
    ],
    [
      'a function of CSS that does not read it',
      '@function --f($b)\n  result: 1\n$a: 1\n.x\n  c: $a\n',
      [3],
    ],
  ])('reports a variable below %s', async (_, code, lines) => {
    const reported = (await lint(true, code)).map(({ line }) => line);
    expect(reported.sort((a, b) => a - b)).toEqual(lines);
    const repaired = moveUp(code, lines);
    expect(await lint(true, repaired)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const before = compile(sass, code, LIB);
      expect(before.error).toBeUndefined();
      expect(compile(sass, repaired, LIB).css).toBe(before.css);
    }
  });

  // Each row: the reason, the code, and the line that passes. Above it, the CSS is another one.
  it.each<[string, string, number]>([
    ['a declaration that reads it', '$a: 1\n.x\n  b: $a\n  $a: 2\n', 4],
    ['an interpolation that reads it', '$a: 1\n.x\n  b: "#{$a}"\n  $a: 2\n', 4],
    ['a custom property that reads it', '$a: 1\n.x\n  --b: #{$a}\n  $a: 2\n', 4],
    ['a loud comment that reads it', '$a: 1\n.x\n  /* #{$a} */\n  $a: 2\n', 4],
    ['a selector that reads it', '$a: y\n.x\n  .#{$a}\n    b: 1\n  $a: z\n', 5],
    ['an argument that reads it', '$a: 1\n=m($v)\n  b: $v\n.x\n  +m($a)\n  $a: 2\n', 6],
    ['@if that reads it', '$a: 1\n.x\n  @if $a == 1\n    b: 1\n  $a: 2\n', 5],
    [
      'a function of CSS that reads it',
      '$a: 1px\n@function --f()\n  result: #{$a}\n$a: 2px\n.x\n  b: $a\n',
      4,
    ],
    [
      'a function of CSS in a rule that reads it',
      '$a: 1px\n.x\n  @function --f()\n    result: #{$a}\n  $a: 2px\n  b: $a\n',
      5,
    ],
    [
      'a function of CSS that reads it after //',
      '$a: 1px\n@function --f()\n  result: http://#{$a}\n$a: 2px\n.x\n  b: $a\n',
      4,
    ],
    [
      'a custom property that reads it after //',
      '$a: 1\n.x\n  --b: http://#{$a}\n$a: 2\n.y\n  c: $a\n',
      4,
    ],
    [
      'url-prefix() that reads it after //',
      '$a: 1\n@-moz-document url-prefix(http://q/#{$a})\n  .x\n    b: 1\n$a: 2\n.y\n  c: $a\n',
      5,
    ],
    [
      'domain() that reads it after //',
      '$a: 1\n@-moz-document domain(http://#{$a})\n  .x\n    b: 1\n$a: 2\n.y\n  c: $a\n',
      5,
    ],
    [
      'url() with a vendor prefix that reads it after //',
      '$a: 1\n.x\n  b: -x-url(http://#{$a})\n$a: 2\n.y\n  c: $a\n',
      4,
    ],
    [
      'url() with a vendor prefix in capitals that reads it after //',
      '$a: 1\n.x\n  b: -X-URL(http://#{$a})\n$a: 2\n.y\n  c: $a\n',
      4,
    ],
    [
      'an at-rule with a vendor prefix of url() that reads it after //',
      '$a: 1\n@media (b: -x-url(http://#{$a}))\n  .x\n    b: 1\n$a: 2\n.y\n  c: $a\n',
      5,
    ],
    [
      'an at-rule with url-prefix() that reads it after //',
      '$a: 1\n@box a url-prefix(http://#{$a})\n$a: 2\n.y\n  c: $a\n',
      3,
    ],
    [
      'a name of a function with a hex escape and its space',
      '$a: 1\n@function foo()\n  @return $a\n.x\n  b: \\66 oo()\n$a: 2\n.y\n  c: $a\n',
      6,
    ],
    [
      'a name of a function with a hex escape in capitals',
      '$a: 1\n@function foo()\n  @return $a\n.x\n  b: f\\6F o()\n$a: 2\n.y\n  c: $a\n',
      6,
    ],
    [
      'a name of a mixin with an escape',
      '$a: 1\n=moo\n  b: $a\n.x\n  +\\6doo\n$a: 2\n.y\n  c: $a\n',
      6,
    ],
    [
      'the mixin that mixin-exists() asks for',
      '=m\n  b: 1\n$a: mixin-exists("m")\n.x\n  b: $a\n',
      3,
    ],
    [
      'the mixin that get-mixin() takes',
      '=m\n  b: 1\n$a: inspect(get-mixin("m"))\n.x\n  b: $a\n',
      3,
    ],
    [
      'the function that function-exists() asks for',
      '@function f()\n  @return 1\n$a: function-exists("f")\n.x\n  b: $a\n',
      3,
    ],
    [
      'the module that module-functions() asks for',
      '@use "lib"\n$a: inspect(module-functions("lib"))\n.x\n  b: $a\n',
      2,
    ],
    [
      'the module that module-mixins() asks for',
      '@use "lib"\n$a: inspect(module-mixins("lib"))\n.x\n  b: $a\n',
      2,
    ],
    [
      'an assignment in the module that module-variables() asks for',
      '@use "sass:meta"\n@use "lib"\n.x\n  lib.$b: 3\n  $a: meta.inspect(meta.module-variables("lib"))\n  b: $a\n',
      5,
    ],
    [
      'a mixin in @each that reads it',
      '$a: 1\n=m\n  b: $a\n@each $i in 1\n  .x\n    +m\n  $a: 2\n',
      7,
    ],
    [
      'a mixin in @for that reads it',
      '$a: 1\n=m\n  b: $a\n@for $i from 1 through 1\n  .x\n    +m\n  $a: 2\n',
      7,
    ],
    [
      'a mixin in @while that reads it',
      '$a: 1\n=m\n  b: $a\n$i: 1\n@while $i == 1\n  .x\n    +m\n  $a: 2\n  $i: 2\n',
      8,
    ],
    [
      'a function with a parameter of its name that calls one that reads it',
      '.x\n  $a: 1\n  @function g()\n    @return $a\n  @function f($a)\n    @return g()\n  b: f(5)\n  $a: 2\n',
      8,
    ],
    [
      'a function of its block, defined with an escape',
      '.x\n  $a: 1\n  @function \\66oo()\n    @return $a\n  b: foo()\n  $a: 2\n',
      6,
    ],
    [
      '@else that reads it',
      '$a: 1\n.x\n  @if false\n    b: 1\n  @else if $a == 1\n    b: 2\n  $a: 2\n',
      7,
    ],
    ['a name with _', '$a-b: 1\n.x\n  b: $a_b\n  $a-b: 2\n', 4],
    ['a mixin that reads it', '$a: 1\n=m\n  b: $a\n.x\n  +m\n$a: 2\n', 6],
    ['a mixin in @if that reads it', '$a: 1\n=m\n  b: $a\n@if true\n  .x\n    +m\n  $a: 2\n', 7],
    ['a function that reads it', '$a: 1\n@function f()\n  @return $a\n.x\n  b: f()\n$a: 2\n', 6],
    ['a default that reads it', '$a: 1\n=m($v: $a)\n  b: $v\n.x\n  +m\n$a: 2\n', 6],
    [
      'a mixin that calls a mixin that reads it',
      '$a: 1\n=n\n  b: $a\n=m\n  +n\n.x\n  +m\n$a: 2\n',
      8,
    ],
    ['a mixin of the block that reads it', '$a: 1\n.x\n  =m\n    b: $a\n  +m\n  $a: 2\n', 6],
    ['a name with an escape', '$a: 1\n.x\n  b: $\\61 \n  $a: 2\n', 4],
    [
      'a default that reads it above a parameter of its name',
      '$a: 1\n=m($b: $a, $a: 3)\n  b: $b\n.x\n  +m\n  $a: 2 !global\n',
      6,
    ],
    [
      '@if that returns, for !global',
      '$c: 1\n@function f($x)\n  @if $x\n    @return 1\n  $c: 5 !global\n  @return 2\n.x\n  b: f(true)\n  c: $c\n',
      5,
    ],
    ['a mixin that reads it, for !global', '$a: 1\n=m\n  b: $a\n.x\n  +m\n  $a: 2 !global\n', 6],
    [
      'a loop that sets its value',
      '.x\n  $c: 1\n  @each $i in 1 2\n    $c: $i\n  $a: $c\n  b: $a\n',
      5,
    ],
    ['a mixin that sets its value', '$c: 1\n=m\n  $c: 2 !global\n.x\n  +m\n  $a: $c\n  b: $a\n', 6],
    [
      'a mixin that sets the value of its function',
      '$c: 1\n=m\n  $c: 2 !global\n@function f()\n  @return $c\n.x\n  +m\n  $a: f()\n  b: $a\n',
      8,
    ],
    [
      'a name of a function with an escape',
      '$a: 1\n@function f()\n  @return $a\n.x\n  b: \\66()\n$a: 2\n',
      6,
    ],
    [
      'a default with a function that reads it',
      '$a: 1\n@function f()\n  @return $a\n=m($v: f())\n  b: $v\n.x\n  +m\n$a: 2\n',
      8,
    ],
    ['@if that sets it', '.x\n  $a: 0\n  @if true\n    $a: 1\n  $a: 2\n  c: $a\n', 5],
    ['a mixin that sets it', '$a: 0\n=m\n  $a: 1 !global\n.x\n  +m\n  $a: 2 !global\n  c: $a\n', 6],
    [
      'a mixin that sets it, at the root',
      '$a: 0\n=m\n  $a: 1 !global\n.x\n  +m\n$a: 2\n.y\n  c: $a\n',
      6,
    ],
    [
      'a mixin that sets its old value',
      '$a: null\n=m\n  $a: 5 !global\n.x\n  +m\n  $a: 1 !default\n  b: $a\n',
      6,
    ],
    [
      'a mixin of the block that sets its value',
      '.x\n  $a: 1\n  =m\n    $a: 2\n  +m\n  $c: $a\n  b: $c\n',
      6,
    ],
    [
      '@if that sets the value of its function',
      '$c: 1\n@function f()\n  @return $c\n@if true\n  @if true\n    $c: 2\n  $a: f()\n  .x\n    b: $a\n',
      7,
    ],
    [
      'a mixin that reads what its function sets',
      '$c: 1\n@function f()\n  $c: 2 !global\n  @return 3\n=m\n  b: $c\n.x\n  +m\n  $a: f()\n',
      9,
    ],
    [
      'a mixin that sets what its function sets',
      '$c: 1\n@function f()\n  $c: 2 !global\n  @return 3\n=m\n  $c: 5 !global\n.x\n  +m\n  $a: f()\n  b: $c\n',
      9,
    ],
    [
      '@if that sets what its function sets',
      '$c: 1\n@function f()\n  $c: 2 !global\n  @return 3\n@if true\n  @if true\n    $c: 5\n  $a: f()\n  .x\n    b: $c\n',
      8,
    ],
    ['a variable that stays', '$a: 1\n.x\n  b: $a\n  $a: 2\n  $c: $a\n  c: $c\n', 5],
    [
      'a nested block that sets it',
      '.x\n  .y\n    $a: 1\n    b: $a\n  $a: 2 !default\n  .z\n    b: 1\n',
      0,
    ],
    [
      'its function, which sets what is read',
      '$c: 1\n@function f()\n  $c: 2 !global\n  @return 3\n.x\n  b: $c\n  $a: f()\n',
      7,
    ],
    [
      'a variable that its function sets',
      '$c: 1\n@function f()\n  $c: 2 !global\n  @return 3\n.x\n  b: $c\n  $c: 4 !global\n  $a: f()\n.y\n  b: $c\n',
      8,
    ],
    ['its function, defined there', '@function f()\n  @return 3\n$a: f()\n.x\n  b: $a\n', 3],
    [
      'its function, which calls one defined there',
      '$z: 1\n@function f()\n  @return g()\n@function g()\n  @return 1\n$a: f()\n.x\n  b: $a\n',
      6,
    ],
    ['the module of its value', '@use "lib"\n$a: lib.$a\n.x\n  b: $a\n', 2],
    ['the module of its function', '@use "sass:math"\n$a: math.div(4, 2)\n.x\n  b: $a\n', 2],
    ['a module with as *', '@use "sass:math" as *\n$a: div(4, 2)\n.x\n  b: $a\n', 2],
    ['a variable of a module with as *', '@use "sass:math" as *\n$a: $pi\n.x\n  b: $a\n', 2],
    ['the module of a variable of Sass', '@use "sass:math"\n$a: math.$pi\n.x\n  b: $a\n', 2],
    [
      'the module with "_" of its function',
      '@use "sass:math" as m_x\n$a: m_x.div(4, 2)\n.x\n  b: $a\n',
      2,
    ],
    [
      'the module with "_" of a variable of Sass',
      '@use "sass:math" as m_x\n$a: m_x.$pi\n.x\n  b: $a\n',
      2,
    ],
    ['a module with as * that holds it', '@use "lib" as *\n$a: 2\n.x\n  +show\n', 2],
    ['@import', '@import "lib"\n$a: 2\n.x\n  b: $a\n', 2],
    ['a mixin of an @import', '@import "lib"\n@if true\n  .x\n    +show\n  $a: 2\n', 5],
    [
      'a mixin of an @import that sets its value',
      '@import "lib"\n.x\n  +set-b(1)\n  $a: $b\n  b: $a\n',
      4,
    ],
    ['a function of an @import', '@import "lib"\n@if true\n  .x\n    c: get-b()\n  $b: 2\n', 5],
    [
      'the value of a function of an @import',
      '@import "lib"\n.x\n  $b: 1 !global\n  c: d\n  b: $b\n  $b: 2 !global\n  $a: get-b()\n  c: $a\n',
      7,
    ],
    [
      'a mixin of a module that sets its value',
      '@use "lib"\n.x\n  +lib.set-b(1)\n  $a: lib.$b\n  b: $a\n',
      4,
    ],
    [
      'a call of its function, which counts',
      '@use "lib"\n.x\n  b: lib.next()\n  $a: lib.next()\n  c: $a\n',
      4,
    ],
    [
      'a call of its function in a function of the file',
      '@use "lib"\n@function g()\n  @return lib.next()\n.x\n  b: g()\n  $a: g()\n  c: $a\n',
      6,
    ],
    [
      'a function of a module that sets its value',
      '@use "lib"\n.x\n  b: lib.next()\n  $a: lib.$b\n  c: $a\n',
      4,
    ],
    [
      'the variable of a module that its function sets',
      '@use "lib"\n.x\n  b: lib.$b\n  $a: lib.next()\n  c: $a\n',
      4,
    ],
    [
      'the variable of an @import that its function sets',
      '@import "lib"\n.x\n  b: $b\n  $a: next()\n  c: $a\n',
      4,
    ],
    [
      'an assignment to the variable of its value',
      '@use "lib"\n.x\n  lib.$b: 1\n  $a: lib.$b\n  b: $a\n',
      4,
    ],
    [
      'a function of a module with the name of one of the file',
      '@use "lib"\n@function get-b()\n  @return 1\n.x\n  b: lib.get-b()\n  $a: lib.next()\n',
      6,
    ],
    [
      'a mixin with a mixin of an @import that reads it',
      '@import "lib"\n=m\n  +show\n@if true\n  .x\n    +m\n  $a: 2\n',
      7,
    ],
    [
      'a function of an @import with a name of CSS',
      '@import "lib"\n@if true\n  .x\n    c: translate()\n  $b: 2\n',
      5,
    ],
    [
      'a function of an @import with a name of Sass',
      '@import "lib"\n@if true\n  .x\n    c: percentage(1)\n  $b: 2\n',
      5,
    ],
    [
      'a function of as * with a name of Sass',
      '@use "lib" as *\n.x\n  c: percentage(1)\n  $b: 2 !global\n',
      4,
    ],
    [
      'a function of as * with a name of CSS',
      '@use "lib" as *\n.x\n  c: translate()\n  $b: 2 !global\n',
      4,
    ],
    [
      'a mixin that reads what its function of an @import sets',
      '@import "lib"\n=m\n  b: $b\n.x\n  +m\n  $a: next()\n  c: $a\n',
      6,
    ],
    [
      'a function of an @import that sets what its function reads',
      '@import "lib"\n@function g()\n  @return $b\n.x\n  b: next()\n  $a: g()\n  c: $a\n',
      6,
    ],
    [
      'a function of the module, beside as *',
      '@use "lib" as *\n@use "lib" as l\n.x\n  c: l.get-b()\n  $b: 2 !global\n',
      5,
    ],
    [
      'a mixin that sets a variable of as * that its function reads',
      '@use "lib" as *\n=m\n  $b: 2 !global\n.x\n  +m\n  $a: get-b()\n  c: $a\n',
      6,
    ],
    ['a function of as * that reads it', '@use "lib" as *\n.x\n  c: get-b()\n  $b: 2 !global\n', 4],
    [
      'the variable of a module that it sets through as *',
      '@use "lib" as *\n@use "lib" as l\n.x\n  c: l.$b\n  $b: 2 !global\n',
      5,
    ],
    [
      'a variable of as * that its function reads',
      '@use "lib" as *\n.x\n  c: d\n  @each $i in 1\n    $b: 2 !global\n  $a: get-b()\n  c: $a\n',
      6,
    ],
    [
      'an assignment in the module of its function',
      '@use "lib"\n.x\n  lib.$b: 1\n  $a: lib.get-b()\n  b: $a\n',
      4,
    ],
    [
      '@if that returns before a value that stops',
      '@function f($x)\n  @if not $x\n    @return 1\n  $a: 1px + $x\n  @return $a\n.x\n  b: f(1px) f(false)\n',
      4,
    ],
    [
      '@if that returns before a string that stops',
      '@function f($x)\n  @if not $x\n    @return 1\n  $a: "#{1px + $x}"\n  @return $a\n.x\n  b: f(1px) f(false)\n',
      4,
    ],
    [
      '@if that returns before a list that stops',
      '@function f($x)\n  @if not $x\n    @return 1\n  $a: 1px, (1px + $x)\n  @return $a\n.x\n  b: f(1px) f(false)\n',
      4,
    ],
    [
      '@if that stops before a value that stops',
      '@function f($x)\n  @if not $x\n    @error "no value"\n  $a: 1px * $x\n  @return $a\n.x\n  b: f(false)\n',
      4,
    ],
    [
      '@if that returns before a variable that the file does not set',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: 1px ($b)\n  @return $a\n.x\n  b: f(1)\n',
      4,
    ],
    [
      '@if that returns before a variable that another block sets',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: $b\n  @return $a\n.x\n  $b: 1\n  b: f(1)\n',
      4,
    ],
    [
      '@if that returns before a variable of the root, in a call above that variable',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: $b\n  @return $a\n.x\n  b: f(1)\n$b: 3\n.y\n  b: f(null)\n',
      4,
    ],
    [
      '@if that returns before a variable with the name of another parameter',
      '@function g($b)\n  @return $b\n@function f($x)\n  @if $x\n    @return 1\n  $a: $b\n  @return $a\n.x\n  b: f(1)\n',
      6,
    ],
    [
      '@if that returns before a variable that reads its own name',
      '@function f($x)\n  @if $x\n    @return 1\n  $a: ($a)\n  @return $a\n.x\n  b: f(1)\n',
      4,
    ],
    [
      '@if that stops before a variable of a line below',
      '@if true\n  @error "stop"\n$a: $b\n$b: 1\n.x\n  c: $a\n',
      3,
    ],
    [
      'a mixin that stops before a value that stops',
      '=check($x)\n  @if not $x\n    @error "no value"\n=m($x)\n  +check($x)\n  $a: 1px * $x\n  b: $a\n.x\n  +m(false)\n',
      6,
    ],
  ])('passes a variable below %s', async (reason, code, line) => {
    expect((await lint(true, code)).map((report) => report.line)).not.toContain(line);
    if (line === 0 || reason.startsWith('@if that returns before')) return;
    const repaired = moveUp(code, [line]);
    const results = [sass1, sass2].map((sass) => {
      const before = compile(sass, code, LIB);
      const after = compile(sass, repaired, LIB);
      // Above the check, the message of the author gives way to one of Sass.
      if (reason.includes('stops before'))
        return [undefined, firstLine(before.error) === firstLine(after.error)];
      return [before.error, before.css === after.css];
    });
    expect(results).toContainEqual([undefined, false]);
  });

  // The rule cannot tell what these run, so the variable passes.
  it.each([
    ['meta.apply()', '@use "sass:meta"\n.x\n  +meta.apply($m)\n  $a: 1\n'],
    ['meta.call()', '@use "sass:meta" as m\n.x\n  b: m.call($f)\n  $a: 1\n'],
    ['call()', '.x\n  b: call($f)\n  $a: 1\n'],
    ['variable-exists()', '.x\n  @if variable-exists("a")\n    b: 1\n  $a: 1\n'],
    ['@content', '=m\n  @content\n  $a: $b\n'],
    [
      'meta.apply() in a mixin',
      '@use "sass:meta"\n=m\n  @content\n  +meta.apply($m)\n.x\n  +m\n  $a: 1\n',
    ],
    ['a mixin of a file that loads this one', '+m\n$a: 1\n'],
    ['a mixin of such a file, which sets its value', '.x\n  +m\n  $a: $b\n'],
    ['a function of such a file', '.x\n  b: f(1)\n$a: 1\n'],
    ['its meta.call()', '@use "sass:meta"\n.x\n  b: 1\n  $a: meta.call($f)\n'],
    ['a function of its module', '@use "lib"\n.x\n  b: lib.get-b()\n  $a: lib.get-b()\n'],
    ['meta.load-css()', '@use "sass:meta"\n@use "lib"\n.x\n  +meta.load-css("a")\n  $a: lib.$b\n'],
    ['random()', '@use "sass:math"\n.x\n  b: math.random(9)\n  $a: math.random(9)\n'],
    ['unique-id()', '@use "sass:string"\n.x\n  b: string.unique-id()\n  $a: string.unique-id()\n'],
    [
      'unique-id() in a function',
      '@use "sass:string"\n@function f()\n  @return string.unique-id()\n.x\n  b: f()\n  $a: f()\n',
    ],
  ])('passes a variable below %s', async (_, code) => {
    expect(await lint(true, code)).toEqual([]);
  });

  it('passes the variables that start a block', async () => {
    const code =
      '$a: 1\n$b: (k: 1,\n  l: 2)\n.x\n  $c: 1\n  $-d: 2 // c\n  b: $c\n=m($v)\n  $w: $v\n';
    expect(await lint(true, code)).toEqual([]);
  });

  it.each<[string | string[], string, number[]]>([
    ['comments', '// a\n/* b */\n$a: 1\n', []],
    ['comments', '// a\n.x\n  b: 1\n// c\n$a: 1\n', [5]],
    ['comments', '@use "lib"\n$a: 1\n', [2]],
    ['imports', '@use "lib"\n@forward "lib"\n$a: 1\n', []],
    ['imports', '@import "lib"\n$a: lib.$b\n', []],
    ['imports', '// a\n$a: 1\n', [2]],
    // The second file can set the variable of the first one.
    ['imports', '@use "lib"\n// a\n@use "b"\n$a: lib.$b\n$c: 1\n', [5]],
    ['imports', '@use "lib"\n// a\n@forward "b"\n$a: lib.$b\n', []],
    ['imports', '@use "lib"\n// a\n@use "sass:math"\n@forward "sass:map"\n$a: lib.$b\n', [5]],
    // With `as *`, `$b: 2` sets the variable of the module.
    [
      'imports',
      '@use "lib" as *\n@use "lib" as l\n=m\n  c: $b\n.x\n  +m\n$b: 2\n$a: l.$b\n.y\n  c: $a\n',
      [],
    ],
    ['imports', '@charset "utf-8"\n.x\n  b: 1\n$a: 1\n', [4]],
    [['comments', 'imports'], '// a\n@use "lib"\n$c: 1\n// b\n$a: 1\n.x\n  b: 1\n$b: 1\n', [8]],
  ])('ignores %j', async (ignore, code, lines) => {
    expect((await lint([true, { ignore }], code)).map(({ line }) => line)).toEqual(lines);
  });

  it.each<[string | string[], number[]]>([
    ['root', [5, 8, 11, 14, 17, 20, 23]],
    ['at-rule', [2, 5]],
    ['mixin', [2, 5, 11, 14, 17, 20, 23]],
    ['function', [2, 5, 8, 14, 17, 20, 23]],
    ['if-else', [2, 5, 8, 11, 20, 23]],
    ['loops', [2, 5, 8, 11, 14, 17, 23]],
    [['root', 'at-rule'], [5]],
  ])('leaves out the blocks of %j', async (except, lines) => {
    const code = [
      '@debug 1\n$a: 1\n.x\n  b: 1\n  $b: 1',
      '=m\n  b: 1\n  $b: 1',
      '@function f()\n  @debug 1\n  $b: 1',
      '@if true\n  @debug 1\n  $b: 1',
      '@else\n  @debug 1\n  $b: 1',
      '@each $i in 1\n  @debug 1\n  $b: 1',
      '@media print\n  @debug 1\n  $b: 1\n',
    ].join('\n');
    expect((await lint(true, code)).map(({ line }) => line)).toEqual([2, 5, 8, 11, 14, 17, 20, 23]);
    expect((await lint([true, { except }], code)).map(({ line }) => line)).toEqual(lines);
  });

  it('reads a tree of postcss-scss with no report', async () => {
    const code = '@mixin m { a: 1 } @function f() { @return 1; } .x { b: f(); @include m; $a: 1 }';
    expect(await lint(true, code, scss)).toEqual([]);
  });

  // A person types, so Sass refuses the file.
  it.each([
    '=m\n  +m\n+m\n$a: 1\n',
    '.x\n  b: f($a\n  $a: 1\n',
    '@import\n$a: 1\n',
    '.x\n  +\n',
    '.x\n  b: 1\n  $\\61 : 1\n',
  ])('never throws on %j', async (code) => {
    await expect(lint(true, code)).resolves.toBeDefined();
  });

  // The bodies are read once, also where many calls reach them.
  it.each([
    [
      'mixins that include the one before twice',
      Array.from({ length: 40 }, (_, i) => `=m${i + 1}\n  +m${i}\n  +m${i}\n`).join(''),
      '+m40',
    ],
    [
      'functions that call each other',
      Array.from(
        { length: 30 },
        (_, i) =>
          `@function f${i}()\n  @return ${Array.from({ length: 30 }, (_, j) => `f${j}()`).join(' ')}\n`,
      ).join(''),
      'b: f0()',
    ],
    ['a word of 200,000 letters', '', `b: "${'a'.repeat(200_000)}"`],
    [
      'many calls of a long mixin',
      `=m1\n${'  b: 1\n'.repeat(5000)}`,
      Array.from({ length: 5000 }, () => '+m1').join('\n  '),
    ],
  ])(
    'reads %s in a short time',
    async (_, definitions, call) => {
      const code = `$a: 1\n=m0\n  b: $a\n${definitions}.x\n  ${call}\n  $c: 1\n  c: $c\n`;
      expect(await lint(true, code)).toHaveLength(1);
    },
    5000,
  );

  it('names the variable and the place', async () => {
    const [report] = await lint(true, '.x\n  b: 1\n  $my_gap: (k: 1,\n    l: 2)\n');
    expect(report).toMatchObject({ line: 3, column: 3, endLine: 3, endColumn: 10 });
    expect(report!.text).toBe(`Expected '$my_gap' at the top of its block (${RULE})`);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n.x\n  b: 1\n  $a: 1\n</style>\n';
    expect((await lint(true, block, html)).map(({ line }) => line)).toEqual([4]);
  });

  it.each([[false], [[true, { ignore: ['rules'] }]], [[true, { except: ['rule'] }]]])(
    'rejects the option %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: '.x\n  b: 1\n  $a: 1\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
      expect(results[0]!.warnings).toEqual([]);
    },
  );
});
