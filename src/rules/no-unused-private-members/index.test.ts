import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

const RULE = 'sass/no-unused-private-members';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The start, the end and the member of each report
 */
async function lint(code: string, syntax: stylelint.CustomSyntax = customSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: true } },
  });
  return results[0]!.warnings.map(({ line, column, endLine, endColumn, text }) => {
    const member = /^Unexpected unused private member "(.+)" \(sass\/[\w-]+\)$/.exec(text)?.[1];
    return `${line}:${column}-${endLine}:${endColumn} ${member ?? text}`;
  });
}

/** One private member of each kind. */
const VARIABLE = '$-v: 1px\n';
const FUNCTION = '@function -f($n: 1px)\n  @return $n\n';
const MIXIN = '=-m\n  top: 1px\n';
const PLACEHOLDER = '%-p\n  top: 1px\n';

describe(RULE, () => {
  it.each([
    ['a variable', VARIABLE, '1:1-1:4 $-v'],
    ['a variable with an underscore', '$_v_w: 1px\n', '1:1-1:6 $_v_w'],
    ['a variable with a default', '$-v: 1px !default\n', '1:1-1:4 $-v'],
    ['a variable outside ASCII', '$-é: 1px\n', '1:1-1:4 $-é'],
    ['a variable of two hyphens', '$--v: 1px\n', '1:1-1:5 $--v'],
    ['a variable of a rule', '.a\n  $-v: 1px\n  top: 0\n', '2:3-2:6 $-v'],
    ['a variable of a mixin', '=m\n  $-v: 1px\n  top: 0\n', '2:3-2:6 $-v'],
    ['a global variable of a mixin', '=m\n  $-v: 1px !global\n  top: 0\n', '2:3-2:6 $-v'],
    ['a function', FUNCTION, '1:11-1:13 -f'],
    ['a function with an underscore', '@function _f()\n  @return 1\n', '1:11-1:13 _f'],
    ['a mixin', MIXIN, '1:2-1:4 -m'],
    ['a mixin with @mixin', '@mixin _m($a)\n  top: $a\n', '1:8-1:10 _m'],
    ['a mixin after = and a space', '= -m\n  top: 0\n', '1:3-1:5 -m'],
    ['a mixin after spaces', '@mixin   -m\n  top: 0\n', '1:10-1:12 -m'],
    ['a mixin of a rule', '.a\n  =-m\n    top: 0\n  left: 0\n', '2:4-2:6 -m'],
    ['a placeholder', PLACEHOLDER, '1:1-1:4 %-p'],
    ['a placeholder in a selector', '.a %_p:hover\n  top: 0\n', '1:4-1:7 %_p'],
    ['a placeholder of a list', '.a,\n%-p\n  top: 0\n', '2:1-2:4 %-p'],
    ['a nested placeholder', '.a\n  top: 0\n  %-p\n    top: 0\n', '3:3-3:6 %-p'],
    ['a placeholder after @at-root', '.a\n  @at-root %-p\n    top: 0\n', '2:12-2:15 %-p'],
  ])('reports %s', async (_name, code, report) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await lint(code)).toEqual([report]);
  });

  it('reports one place for each member, in source order', async () => {
    const code = `${PLACEHOLDER}${VARIABLE}$_v: 2px\n${MIXIN}%-p:hover\n  top: 0\n${FUNCTION}`;
    expect(await lint(code)).toEqual(['1:1-1:4 %-p', '3:1-3:4 $-v', '5:2-5:4 -m', '9:11-9:13 -f']);
  });

  describe('accepts a variable that a file reads', () => {
    it.each([
      ['in a value', '.a\n  top: $-v\n'],
      ['with the other spelling', '.a\n  top: $_v\n'],
      ['before its definition in the source', '=m\n  top: $-v\n'],
      ['with an escape', '.a\n  top: $-\\76\n'],
      ['with an escaped hyphen', '.a\n  top: $\\2d v\n'],
      ['with an escaped underscore', '.a\n  top: $\\5F v\n'],
      ['with a hyphen of six digits', '.a\n  top: $\\00002dv\n'],
      ['with a hyphen of four digits', '.a\n  top: $\\002d v\n'],
      ['with a backslash before the hyphen', '.a\n  top: $\\-v\n'],
      ['with an escape of six digits', '.a\n  top: $-\\000076\n'],
      ['in an operation', '.a\n  top: 2px+$-v\n'],
      ['in another variable', '$b: $-v\n'],
      ['in another private variable that a value reads', '$-b: $-v\n.a\n  top: $-b\n'],
      ['in an interpolated selector', '.a-#{$-v}\n  top: 0\n'],
      ['in an interpolated property', '.a\n  top-#{$-v}: 0\n'],
      ['in an interpolated string', '.a\n  content: "a #{$-v}"\n'],
      ['in a URL', '.a\n  background: url(http://a.b/#{$-v})\n'],
      ['in a URL with no scheme', '.a\n  background: url(//a.b/#{$-v})\n'],
      ['in a custom property', '.a\n  --b: #{$-v}\n'],
      ['in a URL of a custom property', '.a\n  --b: https://#{$-v}/a.png\n'],
      ['in a URL of a result', '@function --g()\n  result: http://#{$-v}\n'],
      [
        'in the header of @-moz-document',
        '@-moz-document url-prefix(http://#{$-v})\n  .a\n    top: 0\n',
      ],
      ['in a comment of CSS', '/* a #{$-v} */\n'],
      ['in a comment of CSS in a rule', '.a\n  top: 0\n  /* a\n     b #{$-v} */\n'],
      ['in a map', '$m: (a: ($-v: 1, b: $-v))\n'],
      ['in an argument', '=m($a)\n  top: $a\n.a\n  +m($-v)\n'],
      ['in a named argument', '=m($a)\n  top: $a\n.a\n  +m($a: $-v)\n'],
      ['in a default of a mixin', '=m($a: $-v)\n  top: $a\n'],
      ['in a default of a function', '@function f($a: $-v)\n  @return $a\n'],
      ['in @return', '@function f()\n  @return $-v\n'],
      ['in @if', '.a\n  @if $-v == 1px\n    top: 0\n'],
      ['in @else if', '.a\n  @if false\n    top: 0\n  @else if $-v == 1px\n    top: 1px\n'],
      ['in an empty @else if', '.a\n  @if false\n  @else if $-v == 1px\n'],
      ['in @each', '.a\n  @each $a in $-v\n    top: $a\n'],
      ['in @while', '.a\n  @while $-v == 2px\n    top: 0\n'],
      ['in @debug', '@debug $-v\n'],
      ['in @media', '@media (min-width: $-v)\n  .a\n    top: 0\n'],
      [
        'in @media with an interpolation',
        '@media screen and (min-width: #{$-v})\n  .a\n    top: 0\n',
      ],
      ['in @supports', '@supports (top: $-v)\n  .a\n    top: 0\n'],
      ['in the name of a keyframe', '@keyframes a-#{$-v}\n  to\n    top: 0\n'],
      ['in @at-root', '.a\n  @at-root .b-#{$-v}\n    top: 0\n'],
      ['in @extend', '.a-1px\n  top: 0\n.b\n  @extend .a-#{$-v}\n'],
      ['in a block of @if alone', '.a\n  @if true\n    top: $-v\n  @else\n    left: 0\n'],
      ['in a nested property', '.a\n  margin:\n    top: $-v\n'],
      ['in the value of a parent property', '.a\n  margin: $-v\n    top: 0\n'],
      ['in an @import of CSS', '@import url("a.css") screen and (min-width: #{$-v})\n'],
      ['in the configuration of a module', '@use "x" with ($a: $-v)\n'],
      ['through its name', '@use "sass:meta"\n.a\n  top: meta.variable-exists("-v")\n'],
    ])('%s', async (_name, use) => {
      const code = VARIABLE + use;
      for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
      expect(await lint(code)).toEqual([]);
    });
  });

  describe('accepts a function that a file calls', () => {
    it.each([
      ['in a value', '.a\n  top: -f(2px)\n'],
      ['with the other spelling', '.a\n  top: _f(2px)\n'],
      ['with an escaped hyphen', '.a\n  top: \\2d f(2px)\n'],
      ['after an operator', '.a\n  top: 1px+-f(2px)\n'],
      ['after a parenthesis', '.a\n  top: (1px)-f(2px)\n'],
      ['in calc()', '.a\n  top: calc(1px + -f())\n'],
      ['in an interpolation', '.a-#{-f()}\n  top: 0\n'],
      ['in an argument of itself', '.a\n  top: -f(-f(2px))\n'],
      ['in a URL', '.a\n  background: url(//a.b/#{-f()})\n'],
      ['after its name in quotes', '.a\n  top: meta.call(meta.get-function("-f"))\n'],
      ['after its name in single quotes', ".a\n  top: meta.call(meta.get-function('_f'))\n"],
      ['after its name with no quotes', '.a\n  top: meta.call(meta.get-function(-f))\n'],
      ['after its name as an argument', '.a\n  top: meta.call(meta.get-function($name: "-f"))\n'],
      ['after its name in a variable', '$n: "-f"\n.a\n  top: meta.call(meta.get-function($n))\n'],
      ['after its name in a list', '@each $n in "-f", "g"\n  @debug meta.function-exists($n)\n'],
      ['after a computed name', '$k: f\n.a\n  top: meta.call(meta.get-function("-#{$k}"))\n'],
      [
        'after a name that an operator joins',
        '$k: f\n.a\n  top: meta.call(meta.get_function("-" + $k))\n',
      ],
    ])('%s', async (_name, use) => {
      const code = `@use "sass:meta"\n${FUNCTION}${use}`;
      for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
      expect(await lint(code)).toEqual([]);
    });

    it.each([
      ['a computed string', '$k: f\n.a\n  top: call("-#{$k}")\n'],
      ['a bare name', '.a\n  top: call(-f)\n'],
      ['a bare name in a parameter', '@function g($g)\n  @return call($g)\n.a\n  top: g(-f)\n'],
      [
        'a parameter of the name of a function value',
        '@use "sass:meta"\n$g: meta.get-function("abs")\n@function g($g)\n  @return meta.call($g)\n.a\n  top: g(-f)\n',
      ],
      ['a computed string in a variable', '$k: f\n$g: "-#{$k}"\n.a\n  top: call($function: $g)\n'],
      [
        'a computed string in a content block',
        '$k: f\n=m\n  @content("-#{$k}")\n$g: get-function("abs")\n.a\n  +m using ($g)\n    top: call($g)\n',
      ],
      [
        'a computed string in a content block with no space',
        '$k: f\n=m\n  @content("-#{$k}")\n$g: get-function("abs")\n.a\n  +m()using($g)\n    top: call($g)\n',
      ],
      [
        'a parameter of a mixin',
        '$g: get-function("abs")\n=m($g)\n  top: call($g)\n.a\n  +m(-f)\n',
      ],
      [
        'a computed string in a list',
        '$k: f\n$my-g: get-function("abs")\n@each $my_g in "-#{$k}"\n  .a\n    top: call($my-g)\n',
      ],
      ['a second value', '$k: f\n$g: get-function("abs")\n$g: "-#{$k}"\n.a\n  top: call($g)\n'],
    ])('through %s in call() of Dart Sass 1', async (_name, use) => {
      // A module rule stands above each other statement.
      const code = use.startsWith('@use')
        ? use.replace('\n', `\n${FUNCTION}`)
        : `${FUNCTION}${use}`;
      expect(compile(sass1, code).css).toContain('top: 1px');
      expect(await lint(code)).toEqual([]);
    });
  });

  it.each([
    ['+-m', '.a\n  +-m\n'],
    ['@include with the other spelling', '.a\n  @include _m\n'],
    ['@include and two spaces', '.a\n  @include  -m\n'],
    ['an include at the root', '=n\n  +-m\n'],
    ['its name', '.a\n  +meta.apply(meta.get-mixin("-m"))\n'],
    ['a computed name', '$k: m\n.a\n  +meta.apply(meta.get-mixin("-#{$k}"))\n'],
  ])('accepts a mixin that a file uses through %s', async (_name, use) => {
    const code = `@use "sass:meta"\n${MIXIN}${use}`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await lint(code)).toEqual([]);
  });

  it.each([
    ['@extend', '.a\n  @extend %-p\n'],
    ['an optional @extend', '.a\n  @extend %-p !optional\n'],
    ['a list in @extend', '.b\n  top: 0\n.a\n  @extend .b, %-p\n'],
    ['an escape in @extend', '.a\n  @extend %-\\70\n'],
    ['a computed name', '$k: p\n.a\n  @extend %-#{$k}\n'],
    ['a computed selector', '$k: "%-p"\n.a\n  @extend #{$k}\n'],
    ['an escaped hyphen', '.a\n  @extend %\\2d p\n'],
  ])('accepts a placeholder that a file uses through %s', async (_name, use) => {
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, PLACEHOLDER + use).error).toBeUndefined();
    }
    expect(await lint(PLACEHOLDER + use)).toEqual([]);
  });

  it.each([
    ['&-c', '%-p\n  top: 0\n  &-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    ['&__c', '%-p\n  top: 0\n  &__c\n    left: 0\n.a\n  @extend %-p__c\n'],
    ['&c', '%-p\n  top: 0\n  &c\n    left: 0\n.a\n  @extend %-pc\n'],
    ['two levels of &', '%-p\n  &-c\n    &-d\n      left: 0\n.a\n  @extend %-p-c-d\n'],
    ['a list of &', '%-p\n  &-c, &-d\n    left: 0\n.a\n  @extend %-p-d\n'],
    ['& and an escape', '%-p\n  &\\:c\n    left: 0\n.a\n  @extend %-p\\:c\n'],
    ['& and a letter outside ASCII', '%-p\n  &é\n    left: 0\n.a\n  @extend %-pé\n'],
    ['& and an interpolation', '$k: c\n%-p\n  &#{$k}\n    left: 0\n.a\n  @extend %-pc\n'],
    ['#{&}', '%-p\n  @at-root #{&}-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    ['#{ & }', '%-p\n  @at-root #{ & }-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    [
      'a second interpolation that holds &',
      '$k: ""\n%-p\n  @at-root .b#{$k} #{& + "-c"}\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    [
      '& in a string of an addition',
      '%-p\n  @at-root #{"#{&}" + "-c"}\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    [
      '& after an interpolation in a string',
      '$k: ""\n%-p\n  @at-root #{"#{$k}" + & + "-c"}\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    [
      '& in a string of selector.append()',
      '@use "sass:selector"\n%-p\n  @at-root #{selector.append("#{&}", "-c")}\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    ['& before a comment', '%-p\n  &/* b */-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    [
      '& between comments',
      '%-p\n  .b/* b */, &/* b */-c/* b */\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    ['& before two comments', '%-p\n  &/* b *//**/-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    ['& in a variable', '%-p\n  $s: &\n  @at-root #{$s}-c\n    left: 0\n.a\n  @extend %-p-c\n'],
    ['& in an addition', '%-p\n  @at-root #{& + "-c"}\n    left: 0\n.a\n  @extend %-p-c\n'],
    [
      '& in selector.append()',
      '@use "sass:selector"\n%-p\n  @at-root #{selector.append(&, "-c")}\n    left: 0\n.a\n  @extend %-p-c\n',
    ],
    [
      '& in an argument',
      '=m($s)\n  @at-root #{$s}-c\n    left: 0\n%-p\n  +m(&)\n.a\n  @extend %-p-c\n',
    ],
    ['& in a mixin', '=m\n  &-c\n    left: 0\n%-p\n  +m\n.a\n  @extend %-p-c\n'],
    [
      '& beside a rule of the same name',
      '%-p\n  &-c\n    left: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
    ],
  ])('accepts a placeholder that a file extends with %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).css).toContain('left: 0');
      const without = code.replace(/^%-p$/m, '.b');
      expect(compile(sass, without).css).not.toBe(compile(sass, code).css);
    }
    expect(await lint(code)).toEqual([]);
  });

  it('reports a placeholder beside #{&} with no suffix in SCSS', async () => {
    const code = '%-p { @at-root #{ & } .b { top: 0 } }\n%-p-c { top: 0 }\n.a { @extend %-p-c; }\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code, undefined, 'scss').error).toBeUndefined();
    }
    expect(await lint(code, postcssScss)).toEqual(['1:1-1:4 %-p']);
  });

  it('accepts a placeholder inside :not(), which a deletion would leave empty', async () => {
    const code = '.b:not(%-p)\n  top: 0\n.c:is(.d, %-q)\n  top: 0\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('.b {');
    expect(await lint(code)).toEqual([]);
    expect(await lint('.b:not(.c) %-p\n  top: 0\n')).toEqual(['1:12-1:15 %-p']);
  });

  it('accepts a placeholder that a part of its own rule extends', async () => {
    const code = '%-p, .b\n  .c\n    @extend %-p\n  top: 0\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('.b .c');
    expect(await lint(code)).toEqual([]);
  });

  it.each([
    ['a comment of Sass', `${VARIABLE}// #{$-v} -f() %-p\n.a\n  top: 0 // $-v\n`, '$-v'],
    ['a comment of CSS with no interpolation', `${VARIABLE}/* $-v */\n.a\n  top: 0\n`, '$-v'],
    ['its own new value', `${VARIABLE}$-v: $-v + 1px\n`, '$-v'],
    ['a longer name', `${VARIABLE}$-v-w: 1px\n.a\n  top: $-v-w\n`, '$-v'],
    ['a shorter name', '$-v-w: 1px\n$-v: 1px\n.a\n  top: $-v\n', '$-v-w'],
    ['a name with no hyphen', `${VARIABLE}$v: 1px\n.a\n  top: $v\n`, '$-v'],
    ['a variable of another kind', `${FUNCTION}$-f: 1px\n.a\n  top: $-f\n`, '-f'],
    ['a call of itself', '@function -f($n)\n  @return if(sass($n): -f($n - 1); else: 1)\n', '-f'],
    ['an include of itself', '=-m($n)\n  @if $n > 0\n    +-m($n - 1)\n', '-m'],
    ['a call of a longer name', `${FUNCTION}.a\n  top: a-f(1px)\n`, '-f'],
    ['a call of a name after a digit', `${FUNCTION}.a\n  top: 1-f (1px)\n`, '-f'],
    ['a name with no call', `${FUNCTION}.a\n  top: -f\n`, '-f'],
    ['a selector that starts with +', `${MIXIN}.a\n  + -m\n    top: 0\n`, '-m'],
    ['a mixin of another name', `${MIXIN}=-m-n\n  top: 0\n.a\n  +-m-n\n`, '-m'],
    ['a function of the name of a mixin', `${MIXIN}.a\n  top: -m(1px)\n`, '-m'],
    [
      'a nested &-c and an @extend of another name',
      `${PLACEHOLDER}  &-c\n    top: 0\n%-q-c\n  top: 0\n.a\n  @extend %-q-c\n`,
      '%-p',
    ],
    ['a nested &-c that nothing extends', `${PLACEHOLDER}  &-c\n    top: 0\n`, '%-p'],
    [
      'a nested #{&} with no suffix',
      '%-p\n  @at-root #{ & } .b\n    top: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      'a nested & with no suffix',
      '%-p\n  &:hover\n    top: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      'a suffix in a comment',
      '%-p\n  &:hover, // &-c\n  .b /* &-c */\n    top: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      'a suffix in a comment below the selector',
      '%-p\n  &:hover\n    top: 0\n    // a\n      &-c\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      'a computed suffix in a comment',
      '%-p\n  .b/* #{& + "-c"} */\n    top: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    // Sass writes a space for a comment after an interpolation.
    [
      '#{&} before a comment',
      '%-p\n  #{&}/* b */-c\n    left: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      '#{&} before two comments',
      '%-p\n  #{&}/* b *//**/-c\n    left: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    [
      'a nested & with no suffix before a comment',
      '%-p\n  &/* b */:hover\n    top: 0\n%-p-c\n  top: 0\n.a\n  @extend %-p-c\n',
      '%-p',
    ],
    ['a longer placeholder', `${PLACEHOLDER}%-p-q\n  top: 0\n.a\n  @extend %-p-q\n`, '%-p'],
    ['a comment of Sass after code', `${VARIABLE}.a\n  top: 0 // #{$-v}\n`, '$-v'],
    ['a deeper line of a comment', `${VARIABLE}// a\n   #{$-v}\n.a\n  top: 0\n`, '$-v'],
    ['a variable of a nested property', '.a\n  font:\n    $-v: 1px\n    size: 2px\n', '$-v'],
    ['an empty @if before it', '.a\n  @if false\n  @else\n    $-v: 1px\n    top: 0\n', '$-v'],
    [
      'a function of CSS that ends in call',
      `$k: f\n${FUNCTION}.a\n  top: écall("-#{$k}") a\\get-function("-#{$k}")\n`,
      '-f',
    ],
    ['a longer string', `${VARIABLE}.a\n  content: "-v b"\n`, '$-v'],
    ['a call of a longer name outside ASCII', `${FUNCTION}.a\n  top: é-f(1px)\n`, '-f'],
    ['a call of a longer name with an escape', `${FUNCTION}.a\n  top: a\\-f(1px)\n`, '-f'],
    ['a class', `${PLACEHOLDER}.-p\n  top: 0\n.a\n  @extend .-p\n`, '%-p'],
    ['the other spelling of a placeholder', `${PLACEHOLDER}.a\n  @extend %_p !optional\n`, '%-p'],
    ['an @import of CSS', `${VARIABLE}@import "a.css"\n@import url(a)\n`, '$-v'],
    ['a module', `@use "x" as *\n${VARIABLE}`, '$-v'],
    ['@forward', `@forward "x"\n${VARIABLE}`, '$-v'],
  ])('reports a member beside %s', async (_name, code, member) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    const reports = await lint(code);
    expect(reports.map((report) => report.split(' ')[1])).toEqual([member]);
  });

  describe('keeps each silence narrow', () => {
    const all = `@use "sass:meta"\n$k: f\n${VARIABLE}${FUNCTION}${MIXIN}${PLACEHOLDER}`;
    it.each([
      ['a computed name of a function', '$a: meta.get-function("-#{$k}")\n', ['$-v', '-m', '%-p']],
      ['a computed name of a mixin', '$a: meta.get-mixin("-#{$k}")\n', ['$-v', '-f', '%-p']],
      ['a computed name of a variable', '$a: meta.variable-exists($k)\n', ['-f', '-m', '%-p']],
      ['a call() of an unknown variable', '.a\n  top: call($x)\n', ['$-v', '-m', '%-p']],
      ['a computed @extend', '.a\n  @extend .b-#{$k} !optional\n', ['$-v', '-f', '-m']],
      ['a computed name of a global', '$a: meta.global-variable-exists($k)\n', ['-f', '-m', '%-p']],
    ])('%s', async (_name, use, members) => {
      const reports = await lint(all + use);
      expect(reports.map((report) => report.split(' ')[1])).toEqual(members);
    });
  });

  it.each([
    'meta.function-exists("g")',
    "meta.function-exists('g')",
    'meta.function-exists( "g" )',
    'meta.function-exists(g)',
    'meta.function-exists($name: "g")',
    'meta.call(meta.get-function("g"), 1px)',
    'my-get-function($k)',
  ])('reports a member beside the name of another one: %s', async (call) => {
    const reports = await lint(`${FUNCTION}.a\n  top: ${call}\n`);
    expect(reports).toEqual(['1:11-1:13 -f']);
  });

  it.each([
    'meta.call($my-g, 1px)',
    'meta.call($function: $my-g)',
    'call($my_g)',
    'call(get-function("g"))',
    'call(get_function("g"))',
  ])('reports a member beside a function value: %s', async (call) => {
    for (const load of ['meta.get-function("g")', 'get-function(g)']) {
      const code = `$my_g: ${load}\n${FUNCTION}.a\n  +m($my-g)\n  top: ${call}\n`;
      expect(await lint(code)).toEqual(['2:11-2:13 -f']);
    }
  });

  it('accepts a function beside a call() of a variable that the file does not define', async () => {
    expect(await lint(`@use "x" as *\n${FUNCTION}.a\n  top: call($g)\n`)).toEqual([]);
  });

  it.each(['@import "x"\n', '.a\n  @import "x"\n', '@import "a.css", "x"\n'])(
    'is silent in a file that shares its members: %s',
    async (load) => {
      const code = `${VARIABLE}${FUNCTION}${MIXIN}${PLACEHOLDER}${load}`;
      const compiled = compile(sass1, code, '.b\n  @extend %-p\n  left: $-v -f()\n  +-m\n');
      expect(compiled.error).toBeUndefined();
      expect(await lint(code)).toEqual([]);
    },
  );

  it('reports a member that no other module reaches', () => {
    const module = `${VARIABLE}${FUNCTION}${MIXIN}${PLACEHOLDER}`;
    for (const sass of [sass1, sass2]) {
      for (const use of ['top: $-v', '+-m', '@extend %-p']) {
        expect(compile(sass, `@use "x" as *\n.a\n  ${use}\n`, module).error).toBeDefined();
      }
      const call = compile(sass, '@use "x" as *\n.a\n  top: -f()\n', module);
      expect(call.css).toContain('top: -f()');
    }
  });

  it('accepts a function of CSS and a name that Sass computes', async () => {
    const css = '@function --f(--a)\n  result: 1px\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, css).css).toContain('@function --f');
    expect(await lint(css)).toEqual([]);
    const placeholder = '$k: p\n%-#{$k}\n  top: 0\n%-a-#{$k}-b\n  top: 0\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, placeholder).error).toBeUndefined();
    expect(await lint(placeholder)).toEqual([]);
  });

  it.each(['$_', '$__', '$-_'])('accepts %s, which drops the result of a call', async (name) => {
    const code = `@function log($m)\n  @warn $m\n  @return null\n=m\n  ${name}: log("a")\n.a\n  +m\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).texts).toEqual(['a']);
    expect(await lint(code)).toEqual([]);
    expect(await lint(code.replace(`${name}:`, `${name}a:`))).toEqual([
      `5:3-5:${name.length + 4} ${name}a`,
    ]);
  });

  it('reads a name with an escape', async () => {
    expect(await lint('$-vw: 1px\n.a\n  top: $-\\76 w\n')).toEqual([]);
    expect(await lint('$-a\\:b: 1px\n.a\n  top: $-a\\3a b\n')).toEqual([]);
    expect(await lint('$-a\\:b: 1px\n.a\n  top: $-a\n')).toEqual(['1:1-1:7 $-a\\:b']);
  });

  it('accepts the text of a placeholder in an attribute', async () => {
    expect(await lint('.a[b="%-p"]\n  top: 0\n')).toEqual([]);
  });

  it('accepts a public member', async () => {
    const code = '$v-w: 1px\n@function f-g()\n  @return 1\n=m_n\n  top: 0\n%p-q\n  top: 0\n';
    expect(await lint(code)).toEqual([]);
  });

  it('reads each variable of an @if chain in its own clause', async () => {
    const code =
      '.a\n  @if 1 == 1\n    $-v: 1px\n  @else if 1 == 2\n    top: 0\n  @else\n    left: 0\n';
    expect(await lint(code)).toEqual(['3:5-3:8 $-v']);
  });

  it('reads an .scss file with postcss-scss', async () => {
    const unused =
      '$-v: 1px;\n@function -f() { @return 1; }\n@mixin _m { top: 0; }\n%-p { top: 0; }\n';
    expect(await lint(unused, postcssScss)).toEqual([
      '1:1-1:4 $-v',
      '2:11-2:13 -f',
      '3:8-3:10 _m',
      '4:1-4:4 %-p',
    ]);
    const used = '.a { @extend %-p; @include -m; @if $-v { top: -f(); } }\n';
    expect(await lint(unused + used, postcssScss)).toEqual([]);
    expect(await lint(`@import "x";\n${unused}`, postcssScss)).toEqual([]);
  });

  it('reads each style block as a file of its own', async () => {
    const block = (sass: string) => `<style lang="sass">\n${sass}</style>\n`;
    const syntax = postcssHtml({ sass: customSyntax });
    const used = `${VARIABLE}.a\n  top: $-v\n`;
    expect(await lint(block(used), syntax)).toEqual([]);
    expect(await lint(block(used) + block(VARIABLE), syntax)).toEqual(['7:1-7:4 $-v']);
  });

  it('is on in recommended', () => {
    expect(recommended.rules).toHaveProperty([RULE], true);
  });

  it('honours a disable comment and an option that is off', async () => {
    expect(await lint(`// stylelint-disable-next-line ${RULE}\n${VARIABLE}`)).toEqual([]);
    const { results } = await stylelint.lint({
      code: VARIABLE,
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: null } },
    });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('reads each escape once', async () => {
    const start = Date.now();
    for (const escape of ['\\4e2d', '\\00a0', '\\aaaaaa', '\\2d', '\\a ', '\\-']) {
      const name = `-${escape.repeat(40)}`;
      const code = `.a\n  content: "${name}!" "${name}"\n  top: ${name} $${name}\n`;
      expect(await lint(`$${name}: 1px\n${code}`)).toEqual([]);
    }
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('reads a long file in a short time', async () => {
    const rules = Array.from({ length: 3000 }, (_, i) => `$-v${i}: 1px\n.a${i}\n  top: $-v${i}\n`);
    const long = `.a\n  top: ${'-'.repeat(20000)} ${'$-a'.repeat(5000)}\n`;
    const start = Date.now();
    expect(await lint(rules.join('') + long)).toEqual([]);
    expect(Date.now() - start).toBeLessThan(4000);
  });
});
