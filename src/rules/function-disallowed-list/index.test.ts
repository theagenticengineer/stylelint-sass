import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/function-disallowed-list';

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

const text = (name: string): string => `Unexpected function "${name}"`;

describe(RULE, () => {
  // Each row: the code and the places of `my-fn`.
  it.each([
    ['a declaration', 'a\n  b: my-fn(1)\n', ['2:6-11']],
    ['a part of a value', 'a\n  b: 1px calc(my-fn(1) + 1px)\n', ['2:15-20']],
    ['two calls', 'a\n  b: my-fn(my-fn(1))\n', ['2:6-11', '2:12-17']],
    ['a Sass variable', '$a: my-fn(1)\n', ['1:5-10']],
    ['@if', '@if my-fn(1)\n  a\n    b: c\n', ['1:5-10']],
    ['@else if', '@if $a\n  a\n    b: c\n@else if my-fn(1)\n  a\n    b: c\n', ['4:10-15']],
    ['@return', '@function f()\n  @return my-fn(1)\n', ['2:11-16']],
    ['@each', '@each $a in my-fn(1)\n  a\n    b: c\n', ['1:13-18']],
    ['@for', '@for $i from 1 to my-fn(1)\n  a\n    b: c\n', ['1:19-24']],
    ['@while', '@while my-fn(1)\n  a\n    b: c\n', ['1:8-13']],
    ['@include', 'a\n  @include m(my-fn(1))\n', ['2:14-19']],
    ['+', 'a\n  +m($a: my-fn(1))\n', ['2:10-15']],
    ['a default of @mixin', '=m($a: my-fn(1))\n  b: $a\n', ['1:8-13']],
    ['@media', '@media (min-width: my-fn(1))\n  a\n    b: c\n', ['1:20-25']],
    ['@supports', '@supports (width: my-fn(1))\n  a\n    b: c\n', ['1:19-24']],
    ['@debug', '@debug my-fn(1)\n', ['1:8-13']],
    ['a selector', '.a-#{my-fn(1)}\n  b: c\n', ['1:6-11']],
    ['a property', 'a\n  #{my-fn(1)}: c\n', ['2:5-10']],
    ['an interpolation in a string', 'a\n  b: "#{my-fn(1)}"\n', ['2:9-14']],
    ['a call in url(), which Sass runs', 'a\n  b: url(my-fn(1))\n', ['2:10-15']],
    ['an interpolation in url()', 'a\n  b: url(#{my-fn(1)})\n', ['2:12-17']],
    ['a custom property', 'a\n  --b: my-fn(1)\n', ['2:8-13']],
    ['a prefixed function', 'a\n  b: -webkit-calc(my-fn(1))\n', ['2:19-24']],
    ['a value over two lines', 'a\n  b: f(1,\n    my-fn(1))\n', ['3:5-10']],
    ['the name of @include', 'a\n  @include my-fn(1)\n', []],
    ['the name of +', 'a\n  +my-fn(1)\n', []],
    ['the name of @function', '@function my-fn($a)\n  @return 1\n', []],
    ['the name of @mixin', '@mixin my-fn($a)\n  b: c\n', []],
    ['a string', 'a\n  b: "my-fn(1)"\n', []],
    ['a comment', '// my-fn(1)\na\n  b: c /* my-fn(1) */\n', []],
    ['a longer name', 'a\n  b: my-fn-b(1)\n', []],
    ['a name with no call', 'a\n  b: my-fn\n', []],
  ])('reads %s', async (_, code, places) => {
    expect(await lint(['my-fn'], code)).toEqual(places.map((at) => `${at} ${text('my-fn')}`));
  });

  const MATH = '@use "sass:math" as m\na\n  b: m.div(4, 2)\n';
  const ALL = '@use "sass:math" as *\na\n  b: div(4, 2)\n';
  // Each row: the list, the code, and the written names with their places.
  it.each([
    ['div', MATH, ['3:6-11 m.div']],
    ['m.div', MATH, ['3:6-11 m.div']],
    ['math.div', MATH, ['3:6-11 m.div']],
    ['math.div', ALL, ['3:6-9 div']],
    ['div', ALL, ['3:6-9 div']],
    ['math.div', 'a\n  b: div(4, 2)\n', []],
    ['math.div', '@use "math"\na\n  b: math.div(4, 2)\n', ['3:6-14 math.div']],
    ['math.div', '@use "lib" as m\na\n  b: m.div(4, 2)\n', []],
    ['math.div', '@use "lib1/math" as m\na\n  b: m.div(4, 2)\n', []],
    ['f', '@use "lib"\na\n  b: lib.f(4)\n', ['3:6-11 lib.f']],
    ['my-fn', 'a\n  b: my_fn(1)\n', ['2:6-11 my_fn']],
    ['my_fn', 'a\n  b: my_fn(1)\n', ['2:6-11 my_fn']],
    ['my_fn', 'a\n  b: my-fn(1)\n', ['2:6-11 my-fn']],
    ['my_lib.fn', '@use "my-lib"\na\n  b: my-lib.fn(4)\n', ['3:6-15 my-lib.fn']],
    ['/^my-/', 'a\n  b: my_fn(1)\n', ['2:6-11 my_fn']],
    ['/^my_/', 'a\n  b: my_fn(1) my-fn(1)\n', ['2:6-11 my_fn']],
    [
      'math.div',
      '@use "sass:math" as my_math\na\n  b: my_math.div(4, 2)\n',
      ['3:6-17 my_math.div'],
    ],
    ['math.is-unitless', '@use "sass:math" as *\na\n  b: is_unitless(4)\n', ['3:6-17 is_unitless']],
    ['/^my-/', 'a\n  b: my-a(1) your-a(1)\n', ['2:6-10 my-a']],
    ['/^MY-/i', 'a\n  b: my-a(1)\n', ['2:6-10 my-a']],
    [[/^my-/, 'f'], 'a\n  b: my-a(1) f(1)\n', ['2:6-10 my-a', '2:14-15 f']],
    [['my-a', '/^my-/'], 'a\n  b: my-a(1)\n', ['2:6-10 my-a']],
    ['-my-fn', 'a\n  b: -my-fn(1)\n', ['2:6-12 -my-fn']],
    ['toFixed', 'a\n  b: toFixed(1)\n', ['2:6-13 toFixed']],
    ['darken', 'a\n  b: darken(red, 1%)\n', ['2:6-12 darken']],
    // The core rule reads the functions of CSS.
    ['/./', 'a\n  b: calc(1px) rgb(1, 2, 3) -webkit-calc(1px) -moz-element(a) --f(1)\n', []],
    ['/./', 'a\n  b: -ms-f(1) -o-f(1) -khtml-f(1) -apple-f(1) -MOZ-f(1)\n', []],
    ['first-valid', 'a\n  b: first-valid(1)\n', []],
    ['FIRST-VALID', 'a\n  b: FIRST-VALID(1)\n', []],
    // The global `random()` has no form in CSS with one argument.
    ['random', 'a\n  b: random(10) random()\n', ['2:6-12 random', '2:17-23 random']],
    ['random', 'a\n  b: random(--a, 1, 2)\n', []],
    ['random', 'a\n  b: random(1px, 5px)\n', []],
    // `...` can give it two values or more.
    ['random', 'a\n  b: random((1 2 3)...)\n', []],
    ['random', 'a\n  --b: random(10)\n', []],
    ['random', '@if random(1) > 0\n  a\n    b: c\n', ['1:5-11 random']],
    // `scale()` is a function of CSS, of `sass:color`, and of this file.
    ['scale', 'a\n  b: scale(2)\n', []],
    ['scale', '@use "sass:color"\na\n  b: color.scale(red)\n', ['3:6-17 color.scale']],
    ['scale', '@function scale($a)\n  @return 1\na\n  b: scale(2)\n', ['4:6-11 scale']],
    ['scale', '@function scale($a)\n  @return 1\na\n  --b: scale(2)\n', []],
    [
      'drop-shadow',
      '@function drop_shadow($a)\n  @return 1\na\n  b: drop-shadow(2)\n',
      ['4:6-17 drop-shadow'],
    ],
    ['math.div', '@use "sass:math" as *\na\n  --b: div(4, 2)\n', []],
    ['math.div', '@use "sass:math" as *\n@function div($a)\n  @return 1\na\n  b: div(4)\n', []],
  ])('matches %s in %j', async (list, code, reports) => {
    expect(await lint(list, code)).toEqual(
      reports.map((report) => {
        const [place, name] = report.split(' ') as [string, string];
        return `${place} ${text(name)}`;
      }),
    );
  });

  // Dart Sass runs the function of the module for each of these names after `as *`.
  it.each([
    ...'alpha change grayscale hwb invert opacity scale'.split(' ').map((name) => ['color', name]),
    ...'abs acos asin atan atan2 clamp cos hypot log max min pow random round sin sqrt tan'
      .split(' ')
      .map((name) => ['math', name]),
  ])('finds a function of sass:%s after as *: %s', async (module, name) => {
    const code = `@use "sass:${module}" as *\na\n  b: ${name}(1)\n`;
    const report = [`3:6-${6 + name!.length} ${text(name!)}`];
    for (const entry of [name, `${module}.${name}`])
      expect(await lint(entry, code)).toEqual(report);
    expect(await lint(name, code.replace('sass:', ''))).toEqual(name === 'random' ? report : []);
    expect(await lint(name, code.replace('b:', '--b:'))).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { error } = compile(sass, code.replace('(1)', '($x-y: 1)'));
      expect(error).toMatch(
        /^(?:Missing argument|No (?:parameter|argument)|At least|\$|\(\) isn't)/,
      );
    }
  });

  it('reads the interpolation of a loud comment, which Sass runs', async () => {
    const code = '/* my-fn(1) #{my-fn(1)} */\na\n  b: c // #{my-fn(1)}\n';
    expect(await lint('my-fn', code)).toEqual([`1:15-20 ${text('my-fn')}`]);
  });

  it('takes an empty list', async () => {
    expect(await lint([[]], 'a\n  b: my-fn(1)\n')).toEqual([]);
  });

  it('takes a list with a second option', async () => {
    const warning = [['my-fn'], { severity: 'warning' }];
    expect(await lint(warning, 'a\n  b: my-fn(1)\n')).toEqual([`2:6-11 ${text('my-fn')}`]);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\na\n  top: my-fn(1)\n</style>\n';
    expect(await lint('my-fn', block, html)).toEqual([`3:8-13 ${text('my-fn')}`]);
  });

  it.each([[true], [1], ['/(/'], [['a', 1]], [''], ['/'], ['//'], ['f()'], ['f g'], [['f', '/a']]])(
    'rejects the option %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: 'a\n  b: c\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    },
  );
});
