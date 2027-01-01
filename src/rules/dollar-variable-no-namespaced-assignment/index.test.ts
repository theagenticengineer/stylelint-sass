import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/dollar-variable-no-namespaced-assignment';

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
 * Lints a stylesheet with the recommended rules and the three rules for the policy of variables.
 *
 * @param code - The stylesheet
 * @returns The text of each report on a statement that a repair writes
 */
async function lintAll(code: string) {
  const policy = {
    'sass/dollar-variable-default': true,
    'sass/dollar-variable-first-in-block': true,
    [RULE]: true,
  };
  const { results } = await stylelint.lint({
    code,
    config: {
      customSyntax,
      plugins: ['./src/index.ts'],
      rules: { ...recommended.rules, ...policy },
    },
  });
  return results[0]!.warnings.map(({ text }) => text);
}

/** A module that sets its own variable. */
const LIB = `$a: 1 !default
$b: 2
=set-a($v)
  $a: $v !global
=default-a($v)
  $a: $v !default !global
@function set-a($v)
  $a: $v !global
  @return $v
=show
  c: $a
`;

describe(RULE, () => {
  // Each row: a place, the code with the assignment, its line, and the code with the mixin or the
  // function of the module.
  it.each<[string, string, number, string]>([
    [
      'the root',
      '@use "lib"\nlib.$a: 3\n.x\n  +lib.show\n',
      2,
      '@use "lib"\n+lib.set-a(3)\n.x\n  +lib.show\n',
    ],
    [
      'a rule, with an alias',
      '@use "lib" as l\n.x\n  l.$a: 3\n  +l.show\n',
      3,
      '@use "lib" as l\n.x\n  +l.set-a(3)\n  +l.show\n',
    ],
    [
      'a rule, with !default',
      '@use "lib"\n.x\n  lib.$a: 3 !default\n  +lib.show\n',
      3,
      '@use "lib"\n.x\n  +lib.default-a(3)\n  +lib.show\n',
    ],
    [
      'a mixin',
      '@use "lib"\n=m($v)\n  lib.$a: $v\n.x\n  +m(4)\n  +lib.show\n',
      3,
      '@use "lib"\n=m($v)\n  +lib.set-a($v)\n.x\n  +m(4)\n  +lib.show\n',
    ],
    [
      'a function',
      '@use "lib"\n@function f($v)\n  lib.$a: $v\n  @return $v\n.x\n  width: f(4)\n.y\n  +lib.show\n',
      3,
      '@use "lib"\n@function f($v)\n  @if lib.set-a($v)\n    // c\n  @return $v\n.x\n  width: f(4)\n.y\n  +lib.show\n',
    ],
    [
      'a function, twice',
      '@use "lib"\n@function f($v)\n  lib.$a: 9\n  @return $v + lib.$a\n.x\n  width: f(4) f(5)\n.y\n  +lib.show\n',
      3,
      '@use "lib"\n@function f($v)\n  @if lib.set-a(8)\n    // c\n  @if lib.set-a(9)\n    // c\n  @return $v + lib.$a\n.x\n  width: f(4) f(5)\n.y\n  +lib.show\n',
    ],
    [
      'a function in a loop, with null',
      '@use "lib"\n@function f($v)\n  @each $i in 1 null\n    lib.$a: $i\n  @return $v\n.x\n  width: f(4)\n.y\n  +lib.show\n',
      4,
      '@use "lib"\n@function f($v)\n  @each $i in 1 null\n    @if lib.set-a($i)\n      // c\n  @return $v\n.x\n  width: f(4)\n.y\n  +lib.show\n',
    ],
    [
      'a rule, with a list',
      '@use "lib"\n.x\n  lib.$a: b, c\n  +lib.show\n',
      3,
      '@use "lib"\n.x\n  +lib.set-a((b, c))\n  +lib.show\n',
    ],
    [
      'a rule, below a declaration that reads it',
      '@use "lib"\n.x\n  width: lib.$a\n  lib.$a: 3\n  height: lib.$a\n',
      4,
      '@use "lib"\n.x\n  width: lib.$a\n  @if lib.set-a(3)\n    // c\n  height: lib.$a\n',
    ],
  ])('reports an assignment in %s', async (_, code, line, repaired) => {
    expect((await lint(true, code)).map((report) => report.line)).toEqual([line]);
    expect(await lintAll(repaired)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const before = compile(sass, code, LIB);
      expect(before.error).toBeUndefined();
      expect(compile(sass, repaired, LIB).css).toBe(before.css);
    }
  });

  it.each([
    ['a variable of the file', '$a: 1\n.x\n  $b: 2\n'],
    ['with ( )', '@use "lib" with ($a: 3)\n.x\n  +lib.show\n'],
    ['a value with the variable of a module', '@use "lib"\n$a: lib.$a\n.x\n  b: lib.$b\n'],
    ['a declaration', '.x\n  #{"a.$b"}: 1\n  --a: lib.$a\n'],
  ])('passes %s', async (_, code) => {
    expect(await lint(true, code)).toEqual([]);
  });

  it('names the variable and the place', async () => {
    const [report] = await lint(true, '@use "my_lib"\n.x\n  my_lib.$a_b : 1\n');
    expect(report).toMatchObject({ line: 3, column: 3, endLine: 3, endColumn: 14 });
    expect(report!.text).toBe(`Unexpected assignment to 'my_lib.$a_b' of a module (${RULE})`);
  });

  it('reads a style block', async () => {
    const block = '<style lang="sass">\n@use "lib"\nlib.$a: 1\n</style>\n';
    expect((await lint(true, block, html)).map(({ line }) => line)).toEqual([3]);
  });

  it('rejects the option false', async () => {
    const { results } = await stylelint.lint({
      code: 'lib.$a: 1\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: false } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
