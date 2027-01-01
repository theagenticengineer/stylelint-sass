import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/at-mixin-named-arguments';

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

/**
 * Lists the reported arguments.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @returns The text of each argument, and the name in the message of `"always"`
 */
async function reported(setting: unknown, code: string): Promise<string[]> {
  const lines = code.split('\n');
  return (await lint(setting, code)).map(({ line, column, endLine, endColumn, text }) => {
    expect(endLine).toBe(line);
    const argument = lines[line - 1]!.slice(column - 1, endColumn! - 1);
    const name = /argument name "([^"]*)"/.exec(text)![1]!;
    return text.startsWith('Expected') ? `${name}: ${argument}` : argument;
  });
}

/** Two mixins, and a rule that is open for a call. */
const DEFINED = `@use "sass:map"
=m($a, $b: 2, $c: 3)
  p: $a $b $c
  @content
=r($a, $b: 2, $rest...)
  p: $a $b $rest
=o($a: 1)
  @content
=long_name($my_arg)
  p: $my-arg
.x
  `;

describe(RULE, () => {
  // Each row: a call, the arguments that "always" reports with their names, and the ones that
  // "never" reports.
  const CALLS: [string, string[], string[]][] = [
    ['+m(1)', ['$a: 1'], []],
    ['@include m(1)', ['$a: 1'], []],
    ['+m(1, 2)', ['$a: 1', '$b: 2'], []],
    ['+m($a: 1)', [], ['$a: 1']],
    ['@include m($a: 1, $b: 5)', [], ['$a: 1', '$b: 5']],
    ['+m(1, $b: 5)', ['$a: 1'], ['$b: 5']],
    ['+m(1, 5, $c: 6)', ['$a: 1', '$b: 5'], ['$c: 6']],
    // `$c` after a default that the call leaves out needs its name.
    ['+m(1, $c: 5)', ['$a: 1'], []],
    ['+m($a: 1, $c: 5)', [], ['$a: 1']],
    // Another order than the parameters.
    ['+m($b: 5, $a: 1)', [], []],
    ['+m($a: 1, $c: 5, $b: 6)', [], ['$a: 1']],
    // A rest argument can hold the first parameters, or the next ones.
    ['+m((1 5)...)', [], []],
    ['+m(1, (5 6)...)', [], []],
    ['+m(1, (b: 5)...)', [], []],
    // A name in the rest argument replaces the written one.
    ['+m($a: 1, (b: 5)...)', [], []],
    ['+m($a: 1, (a: 5)...)', [], []],
    ['+m($a: 1, ()...)', [], []],
    ['+m($a: 1, $b: 5, ()..., (c: 6)...)', [], []],
    // One bracket alone in `url()`.
    ['+m(url(a[b), 2)', ['$a: url(a[b)', '$b: 2'], []],
    ['+m($a: url( a]{b ), $b: 2)', [], ['$a: url( a]{b )', '$b: 2']],
    ['+m(URL(data:x;[a,b), 2)', ['$a: URL(data:x;[a,b)', '$b: 2'], []],
    ['+m(url(a#{"]" + "("}[b), 2)', ['$a: url(a#{"]" + "("}[b)', '$b: 2'], []],
    ['+m(url(a[b), /* , ( */ 2)', ['$a: url(a[b)', '$b: 2'], []],
    ['+m(url("a]["), 2)', ['$a: url("a][")', '$b: 2'], []],
    ['+m((a: 1)...)', [], []],
    ['+m((1 5)..., (c: 6)...)', [], []],
    // Parameters before `$rest...`.
    ['+r(1)', ['$a: 1'], []],
    ['+r(1, 5)', ['$a: 1', '$b: 5'], []],
    ['+r(1, 5, 6)', [], []],
    ['+r($a: 1, $b: 5)', [], ['$a: 1', '$b: 5']],
    // `_` and `-` are one character for Sass.
    ['+long-name($my_arg: 1)', [], ['$my_arg: 1']],
    ['+long_name($my-arg: 1)', [], ['$my-arg: 1']],
    ['+long_name(1)', ['$my-arg: 1'], []],
    // A content block.
    ['+m(1)\n    q: r', ['$a: 1'], []],
    ['+m($a: 1)\n    q: r', [], ['$a: 1']],
    ['+o\n    q: r', [], []],
    ['+o()\n    q: r', [], []],
    // Values that hold a comma, a colon, a parenthesis or a name.
    ['+m((1, 5))', ['$a: (1, 5)'], []],
    ['+m(rgb(1, 2, 3), 5)', ['$a: rgb(1, 2, 3)', '$b: 5'], []],
    ['+m("a, $b: )", 5)', ['$a: "a, $b: )"', '$b: 5'], []],
    ['+m(map.get((b: 1), b), 5)', ['$a: map.get((b: 1), b)', '$b: 5'], []],
    ['+m($a: [1, 5], $b: "#{1, 2}")', [], ['$a: [1, 5]', '$b: "#{1, 2}"']],
    ['+m(url(a.png), \\,)', ['$a: url(a.png)', '$b: \\,'], []],
    ['+m(if(true, 1, 2), 5)', ['$a: if(true, 1, 2)', '$b: 5'], []],
    ['+m(5 /* , */, /* b */ 6 /* c */)', ['$a: 5', '$b: 6'], []],
    ['+m($a /* : */ : 5)', [], ['$a /* : */ : 5']],
    ['+m( $a :5 , )', [], ['$a :5']],
    ['+m( 1 , 5 , )', ['$a: 1', '$b: 5'], []],
  ];

  it.each(CALLS)('reads %j', async (call, always, never) => {
    const code = `${DEFINED}${call}\n`;
    expect(await reported('always', code)).toEqual(always);
    expect(await reported('never', code)).toEqual(never);
  });

  // `if()` stops in Dart Sass 2 as a deprecated form. `+m((1 5)..., …)` and a comment are valid.
  it.each(CALLS.filter(([call]) => !call.includes('if(')))('reads valid Sass in %j', (call) => {
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, `${DEFINED}${call}\n`).error).toBeUndefined();
    }
  });

  const USING = '=u($a)\n  @content(1)\n.x\n  ';

  it('reads a content block with parameters', async () => {
    const always = `${USING}+u(5) using ($q)\n    p: $q\n`;
    const never = `${USING}@include u($a: 5) using ($q: 1)\n    p: $q\n`;
    expect(await reported('always', always)).toEqual(['$a: 5']);
    expect(await reported('never', never)).toEqual(['$a: 5']);
  });

  it('reads a call over several lines', async () => {
    const code = `${DEFINED}@include m(\n    $a: 1,\n    $b: 5)\n`;
    expect(await reported('never', code)).toEqual(['$a: 1', '$b: 5']);
  });

  it.each([
    ['root', '=m($a)\n  p: $a\n+m(1)\n', ['$a: 1']],
    ['another mixin', '=m($a)\n  p: $a\n=n\n  +m(1)\n', ['$a: 1']],
    ['the mixin itself', '=m($a)\n  +m(1)\n', ['$a: 1']],
    ['@if', '=m($a)\n  p: $a\n@if true\n  +m(1)\n', ['$a: 1']],
    ['a content block', '=m($a)\n  @content\n.x\n  +m(1)\n    +m(2)\n', ['$a: 1', '$a: 2']],
  ])('reads a call in %s', async (_, code, reports) => {
    expect(await reported('always', code)).toEqual(reports);
  });

  // Another definition can answer each of these calls.
  it.each([
    ['another file', '.x\n  +m(1)\n'],
    ['a module of the project', '@use "lib"\n=m($a)\n  p: $a\n.x\n  +lib.m(1)\n'],
    ['two definitions', '=m($a)\n  p: $a\n=m($b)\n  p: $b\n.x\n  +m(1)\n'],
    ['two definitions, with _ and -', '=m-n($a)\n  p: $a\n=m_n($b)\n  p: $b\n.x\n  +m-n(1)\n'],
    ['a nested definition', '.x\n  =m($a)\n    p: $a\n  +m(1)\n'],
    ['a definition below', '=n\n  +m(1)\n=m($a)\n  p: $a\n'],
    ['an @import below the definition', '=m($a)\n  p: $a\n@import "lib"\n.x\n  +m(1)\n'],
    [
      'an @import above and another below the definition',
      '@import "lib"\n=m($a)\n  p: $a\n@import "lib"\n.x\n  +m(1)\n',
    ],
    ['a nested @import', '=m($a)\n  p: $a\n.x\n  @import "lib"\n  +m(1)\n'],
  ])('passes a call of a mixin of %s', async (_, code) => {
    expect(await reported('always', code)).toEqual([]);
    const named = code.replace('m(1)', 'm($a: 1)').replace('m-n(1)', 'm-n($a: 1)');
    expect(named).not.toBe(code);
    expect(await reported('never', named)).toEqual([]);
  });

  it.each([
    ['an @import above the definition', '@import "lib"\n=m($a)\n  p: $a\n.x\n  +m(1)\n'],
    ['a CSS @import', '=m($a)\n  p: $a\n@import "a.css"\n.x\n  +m(1)\n'],
    ['@use "lib" as *', '@use "lib" as *\n=m($a)\n  p: $a\n.x\n  +m(1)\n'],
    ['a function of the name', '@function m($q)\n  @return 1\n=m($a)\n  p: $a\n.x\n  +m(1)\n'],
  ])('reads a call beside %s', async (_, code) => {
    expect(await reported('always', code)).toEqual(['$a: 1']);
  });

  const META = '@use "sass:meta"\n.x\n  ';

  it.each([
    [`${META}+meta.load-css("a", (b: 1))\n`, ['$url: "a"', '$with: (b: 1)'], []],
    [`${META}+meta.load_css($url: "a", $with: (b: 1))\n`, [], ['$url: "a"', '$with: (b: 1)']],
    [`${META}+meta.apply($f)\n`, ['$mixin: $f'], []],
    [`${META}+meta.apply($f, 1)\n`, [], []],
    [`${META}+meta.apply($mixin: $f, $a: 1)\n`, [], ['$mixin: $f']],
    ['@use "sass:meta" as m\n.x\n  +m.load-css("a")\n', ['$url: "a"'], []],
    // Sass keeps `_` and `-` of a namespace apart.
    ['@use "sass:meta" as m_x\n.x\n  +m_x.load-css("a")\n', ['$url: "a"'], []],
    ['@use "sass:meta" as m_x\n.x\n  +m-x.load-css("a")\n', [], []],
    ['@use "sass:meta" as *\n.x\n  +load-css("a")\n', ['$url: "a"'], []],
    ['@use "sass:meta" as *\n@use "lib" as *\n.x\n  +load-css("a")\n', [], []],
    ['@use "meta"\n.x\n  +meta.load-css("a")\n', [], []],
    ['.x\n  +load-css("a")\n', [], []],
    [`${META}+meta.other("a")\n`, [], []],
  ])('reads the mixins of sass:meta in %j', async (code, always, never) => {
    expect(await reported('always', code)).toEqual(always);
    expect(await reported('never', code)).toEqual(never);
  });

  it.each([
    ['+m(1)', 'always', []],
    ['+m($a: 1)', 'never', []],
    ['+m(1, 5)', 'always', ['$a: 1', '$b: 5']],
    ['+m($a: 1, $b: 5)', 'never', ['$a: 1', '$b: 5']],
    ['+m(1, $c: 5)', 'always', ['$a: 1']],
  ])('counts the arguments of %s for "single-argument"', async (call, primary, reports) => {
    const setting = [primary, { ignore: ['single-argument'] }];
    expect(await reported(setting, `${DEFINED}${call}\n`)).toEqual(reports);
  });

  it.each([
    [['m'], ['$my-arg: 1']],
    [['/^m$/'], ['$my-arg: 1']],
    [[/^M$/i], ['$my-arg: 1']],
    [['long-name'], ['$a: 1']],
    [['long_name'], ['$a: 1']],
    [['/^long-/', 'm'], []],
    [[], ['$a: 1', '$my-arg: 1']],
    [
      ['n', 'mm'],
      ['$a: 1', '$my-arg: 1'],
    ],
  ])('ignores the mixins of %j', async (ignoreMixins, reports) => {
    const code = `${DEFINED}+m(1)\n  +long_name(1)\n`;
    expect(await reported(['always', { ignoreMixins }], code)).toEqual(reports);
  });

  it.each(['load-css', 'meta.load-css', 'm.load-css'])('ignores %s by name', async (name) => {
    const code = '@use "sass:meta" as m\n.x\n  +m.load-css("a")\n';
    expect(await reported(['always', { ignoreMixins: [name] }], code)).toEqual([]);
  });

  // Sass takes a space and a comment before the `(`, and no line break.
  it.each([
    ['+my_size (1px)', 'my_size'],
    ['+my_size\t(1px)', 'my_size'],
    ['+my_size/* ( */(1px)', 'my_size'],
    ['+my_size /* +c */ (1px)', 'my_size'],
    ['@include /* a( */ my_size (1px)', 'my_size'],
    ['@include lib.my_size (1px)', undefined],
    ['+m.load-css ("a")', 'm.load-css'],
  ])('names the mixin of %j', async (call, name) => {
    const code = `@use "sass:meta" as m\n@use "lib"\n=my-size($a)\n  p: $a\n.x\n  ${call}\n`;
    const texts = (await lint('always', code)).map(({ text }) => /of "([^"]*)"/.exec(text)![1]);
    expect(texts).toEqual(name ? [name] : []);
    for (const entry of ['my-size', '/^my_/', '/^my-/']) {
      const warnings = await lint(['always', { ignoreMixins: [entry, 'load-css'] }], code);
      expect(warnings).toEqual([]);
    }
  });

  it('leaves the calls of functions to the other rule', async () => {
    const code = '@function m($a)\n  @return $a\n.x\n  p: m(1)\n  q: m($a: 1)\n';
    expect(await reported('always', code)).toEqual([]);
    expect(await reported('never', code)).toEqual([]);
  });

  it('names the argument, the mixin and the place', async () => {
    const [always] = await lint('always', `${DEFINED}@include m(1)\n`);
    expect(always).toMatchObject({ line: 12, column: 14, endLine: 12, endColumn: 15 });
    expect(always!.text).toBe(`Expected the argument name "$a" in the call of "m" (${RULE})`);
    const [never] = await lint('never', `${DEFINED}+m($a: 1)\n`);
    expect(never).toMatchObject({ line: 12, column: 6, endLine: 12, endColumn: 11 });
    expect(never!.text).toBe(`Unexpected argument name "$a" in the call of "m" (${RULE})`);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n=m($a)\n  p: $a\n.x\n  +m(1)\n</style>\n';
    expect(await lint('always', block, html)).toMatchObject([{ line: 5, column: 6, endColumn: 7 }]);
  });

  it.each([
    [true],
    ['sometimes'],
    [['always', { ignore: ['two'] }]],
    [['always', { ignoreMixins: [1] }]],
    [['always', { ignoreMixins: ['/(/'] }]],
    [['always', { ignoreFunctions: ['m'] }]],
  ])('rejects the option %j', async (setting) => {
    const { results } = await stylelint.lint({
      code: 'a\n  b: c\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
