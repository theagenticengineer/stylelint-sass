import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import plugin from '../../index.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/dollar-variable-no-undeclared-global';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('.a\n  $b: 1 !global\n'); // ['2:3-5 $b']
 * ```
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  const { warnings, parseErrors, invalidOptionWarnings } = results[0]!;
  expect([...parseErrors, ...invalidOptionWarnings]).toEqual([]);
  return warnings.map(({ line, column, endColumn }) => {
    const marked = code.split('\n')[line - 1]!.slice(column - 1, endColumn! - 1);
    return `${line}:${column}-${endColumn} ${marked}`;
  });
}

/**
 * Tells what each version of Dart Sass makes of a stylesheet.
 *
 * @param code - The `.sass` source
 * @returns `true` when Dart Sass 1 gives the deprecation and Dart Sass 2 stops
 *
 * @example
 * ```ts
 * refused('.a\\n  $b: 1 !global\\n'); // true
 * ```
 */
const refused = (code: string): boolean =>
  compile(sass1, code).ids.includes('new-global') && compile(sass2, code).error !== undefined;

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['a write in a rule', '.a\n  $x: 1 !global\n', ['2:3-5 $x']],
    ['a write with !default', '.a\n  $x: 1 !default !global\n', ['2:3-5 $x']],
    ['a write at the root', '$x: 1 !global\n', ['1:1-3 $x']],
    ['a write in @if at the root', '@if true\n  $x: 1 !global\n', ['2:3-5 $x']],
    ['a variable that @if holds', '@if true\n  $x: 1\n.a\n  $x: 2 !global\n', ['4:3-5 $x']],
    ['a declaration after the write', '.a\n  $x: 1 !global\n$x: 0\n', ['2:3-5 $x']],
    [
      'a declaration after the include',
      '=c\n  @content\n+c\n  $x: 1 !global\n$x: 2\n',
      ['4:3-5 $x'],
    ],
    ['a second write', '.a\n  $x: 1 !global\n.b\n  $x: 2 !global\n', ['2:3-5 $x', '4:3-5 $x']],
    ['a name in another case', '$X: 0\n.a\n  $x: 1 !global\n', ['3:3-5 $x']],
    ['a local variable of the name', '.a\n  $x: 0\n  $x: 1 !global\n', ['3:3-5 $x']],
    ['a module with a namespace', '@use "m"\n.a\n  $a: 1 !global\n', ['3:3-5 $a']],
    ['a module with an alias', '@use "m" as n\n.a\n  $a: 1 !global\n', ['3:3-5 $a']],
    ['a forwarded module', '@forward "m"\n.a\n  $a: 1 !global\n', ['3:3-5 $a']],
    ['a module of Sass', '@use "sass:map" as *\n.a\n  $a: 1 !global\n', ['3:3-5 $a']],
    ['an import in a rule', '.a\n  @import "m"\n  $a: 2 !global\n', ['3:3-5 $a']],
    ['an import of CSS', '@import "a.css"\n.a\n  $a: 2 !global\n', ['3:3-5 $a']],
    [
      'a second write after one at the root',
      '$x: 1 !global\n.a\n  $x: 2 !global\n',
      ['1:1-3 $x', '3:3-5 $x'],
    ],
    ['an import after the write', '.a\n  $a: 2 !global\n@import "m"\n', ['2:3-5 $a']],
  ])('reports %s', async (_name, code, expected) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a mixin', '=m\n  $x: 1 !global\n+m\n'],
    ['a function', '@function f()\n  $x: 1 !global\n  @return 1\n$b: f()\n'],
  ])('reports a write in %s', async (_name, code) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual(['2:3-5 $x']);
  });

  it.each([
    ['a declaration before the write', '$x: 0\n.a\n  $x: 1 !global\n'],
    ['a declaration with null', '$x: null\n.a\n  $x: 1 !global\n'],
    ['a declaration with !default', '$x: 0 !default\n.a\n  $x: 1 !global\n'],
    ['a name with an underscore', '$x_y: 0\n.a\n  $x-y: 1 !global\n'],
    ['a write between two declarations', '$x: 0\n.a\n  $x: 1 !global\n$x: 2\n'],
    ['a second declaration at the root', '$x: 0\n$x: 1 !global\n'],
    ['a mixin before the declaration', '=m\n  $x: 1 !global\n$x: 2\n+m\n'],
    ['a mixin in a rule', '.a\n  =m\n    $x: 1 !global\n$x: 2\n'],
    ['a function before the declaration', '@function f()\n  $x: 1 !global\n  @return 1\n$x: 2\n'],
    ['a module with no namespace', '@use "m" as *\n.a\n  $a: 2 !global\n'],
    ['a module that a mixin writes', '@use "m" as *\n=b\n  $a: 2 !global\n+b\n'],
    ['a variable with no flag', '.a\n  $x: 1\n  $x: 2\n'],
    ['a variable of a module', '@use "m"\n.a\n  m.$a: 2\n'],
    ['a flag in a comment', '.a\n  $x: 1 // !global\n'],
    ['a flag in a string', '.a\n  $x: "!global"\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('accepts a write between two loads', async () => {
    const code = '@use "m" as *\n.a\n  $a: 2 !global\n@import "n"\n';
    expect(compile(sass2, code)).toMatchObject({ ids: ['import'] });
    expect(compile(sass2, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it('accepts a write after an @import', async () => {
    const code = '@import "m"\n.a\n  $a: 2 !global\n';
    expect(compile(sass2, code)).toEqual({
      css: '',
      ids: ['import'],
      texts: [expect.any(String)],
    });
    expect(await reports(code)).toEqual([]);
  });

  describe('the declaration that the page advises', () => {
    const partial = '=dark\n  $x: dark !global\n';
    const main = '$x: red\n@import "m"\na\n  b: $x\n';

    it.each([
      ['keeps the value of the importing file with !default', '$x: null !default\n', 'b: red'],
      ['loses the value without it', '$x: null\n', ''],
    ])('%s', async (_name, declaration, css) => {
      for (const sass of [sass1, sass2]) {
        const compiled = compile(sass, main, declaration + partial);
        expect(compiled.error).toBeUndefined();
        expect(compiled.css).toBe(css && `a {\n  ${css};\n}`);
      }
    });

    it('gets no report of recommended', async () => {
      const { results } = await stylelint.lint({
        code: `$theme: null !default\n\n=dark\n  $theme: dark !global\n`,
        config: { ...recommended, plugins: [plugin], customSyntax },
      });
      expect(results[0]!.warnings).toEqual([]);
    });
  });

  it.each([
    ['$x: 1 !global\n', '$x: 1\n'],
    ['$x: 1 !default !global\n', '$x: 1 !default\n'],
  ])('asks to remove the flag of a write at the root: %j', async (code, repaired) => {
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected !global on '$x' at the root of the file. Remove '!global' (${RULE})`,
    ]);
    const { css } = compile(sass1, `${code}a\n  b: $x\n`);
    expect(compile(sass2, `${repaired}a\n  b: $x\n`)).toEqual({ css, ids: [], texts: [] });
  });

  it('asks for a declaration below a guard, where $x with no flag belongs to the block', async () => {
    const guard = (body: string) =>
      `@use "sass:meta"\n@if not meta.global-variable-exists("x")\n  ${body}\na\n  b: $x\n`;
    const { results } = await stylelint.lint({ code: guard('$x: 1 !global'), config });
    expect(results[0]!.warnings[0]!.text).toContain("Declare '$x' at the root");
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, guard('$x: 1')).error).toContain('Undefined variable');
      expect(compile(sass, '$x: 1 !default\na\n  b: $x\n')).toEqual({
        css: 'a {\n  b: 1;\n}',
        ids: [],
        texts: [],
      });
    }
  });

  it.each([
    ['no variable', ''],
    ['null', '$x: null\n'],
    ['a value', '$x: red\n'],
  ])('keeps the CSS of a partial in a rule, with %s in the file that loads it', (_name, before) => {
    const load = `${before}a\n  @import "m"\nb\n  c: $x\n`;
    const repaired = `$x: null !default\n${load}`;
    const partial = '$x: blue !global\nd\n  e: $x\n';
    const expected = 'a d {\n  e: blue;\n}\n\nb {\n  c: blue;\n}';
    expect(compile(sass1, load, partial).css).toBe(expected);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, repaired, partial)).toMatchObject({ css: expected, ids: ['import'] });
    }
  });

  it('keeps the CSS of a guard in a partial that a rule loads', () => {
    const load = 'a\n  @import "m"\nb\n  c: $x\n';
    const partial = (condition: string) =>
      `@use "sass:meta"\n@if ${condition}\n  $x: blue !global\nd\n  e: $x\n`;
    const { css } = compile(sass1, load, partial('not meta.global-variable-exists("x")'));
    expect(css).toContain('e: blue');
    for (const sass of [sass1, sass2]) {
      const repaired = compile(sass, `$x: null !default\n${load}`, partial('$x == null'));
      expect(repaired).toMatchObject({ css, ids: ['import'] });
    }
  });

  it('names the variable', async () => {
    const { results } = await stylelint.lint({ code: '.a\n  $x_y: 1 !global\n', config });
    expect(results[0]!.warnings[0]!.text).toBe(
      `Unexpected !global on '$x-y'. Declare '$x-y' at the root of the file first (${RULE})`,
    );
  });
});
