import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/load-no-private-configuration';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('@use "m" with ($-p: 1)\n'); // ['1:16-19 $-p']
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
 * refused('@use "m" with ($-p: 1)\\n'); // true
 * ```
 */
const refused = (code: string): boolean =>
  compile(sass1, code).ids.includes('with-private') && compile(sass2, code).error !== undefined;

describe(RULE, () => {
  const meta = '@use "sass:meta"\n';

  it.each<[string, string, string[]]>([
    ['@use', '@use "m" with ($-p: 2)\n', ['1:16-19 $-p']],
    ['@forward', '@forward "m" with ($-p: 2 !default)\n', ['1:20-23 $-p']],
    ['a space after the name', '@use "m" with ($-p : 2)\n', ['1:16-19 $-p']],
    ['a comment after the name', '@use "m" with ($-p/* c */: 2)\n', ['1:16-19 $-p']],
    ['an underscore', '@use "m" with ($_p: 2)\n', ['1:16-19 $_p']],
    ['a variable after a public one', '@use "m" with ($a: 1, $-p: 2)\n', ['1:23-26 $-p']],
    [
      'lines and comments',
      '@use "m" with ( // $-a\n  $a: "$-b",\n  /* c */ $-p: 2)\n',
      ['3:11-14 $-p'],
    ],
    ['load-css()', `${meta}+meta.load-css("m", $with: ("-p": 2))\n`, ['2:29-33 "-p"']],
    ['load-css() with a word', `${meta}+meta.load-css("m", $with: (-p: 2))\n`, ['2:29-31 -p']],
    ['load-css() by position', `${meta}+meta.load-css("m", (_p: 2))\n`, ['2:22-24 _p']],
    [
      'load-css() with the URL last',
      `${meta}+meta.load-css($with: (-p: 2), $url: "m")\n`,
      ['2:24-26 -p'],
    ],
    ['load-css() in more parentheses', `${meta}+meta.load-css("m", (((-p): 2)))\n`, ['2:24-26 -p']],
    [
      'load-css() of an alias',
      '@use "sass:meta" as t\n+t.load-css("m", (-p: 2))\n',
      ['2:19-21 -p'],
    ],
    ['load-css() of `as *`', '@use "sass:meta" as *\n+load-css("m", (-p: 2))\n', ['2:17-19 -p']],
    ['the global load()', '$b: load("m", (-p: 2))\n', ['1:16-18 -p']],
    ['the function load()', `${meta}$b: meta.load("m", (-p: 2))\n`, ['2:21-23 -p']],
  ])('reports %s', async (_name, code, expected) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a public variable', '@use "m" with ($a: 2)\n'],
    ['a hyphen in a value', '@forward "m" with ($a: -2)\n'],
    ['a load with no configuration', '@use "m"\n'],
    ['an empty map', `${meta}+meta.load-css("m", ())\n`],
    ['a public key', `${meta}+meta.load-css("m", $with: (a: (-p: 2)))\n`],
    ['a map in another call', '@use "sass:map"\n$b: map.merge((a: 1), (-p: 2))\n'],
    [
      'an argument of meta.apply()',
      `${meta}=b($a)\n  c: inherit\n.a\n  +meta.apply(meta.get-mixin("b"), (-p: 2))\n`,
    ],
    ['a mixin of the file', '=load-css($a, $b)\n  c: inherit\n.a\n  +load-css("m", (-p: 2))\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('accepts the mixin load-css() of a project', async () => {
    const code = '@use "m"\n+m.load-css("a", (-p: 2))\n';
    const module = '=load-css($a, $b)\n  c\n    d: $a\n';
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code, module);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a variable', `$w: (-p: 2)\n+meta.load-css("m", $w)\n`],
    ['a computed key', `+meta.load-css("m", (#{"-p"}: 2))\n`],
  ])('stays silent for %s, a known limit', async (_name, code) => {
    expect(refused(meta + code)).toBe(true);
    expect(await reports(meta + code)).toEqual([]);
  });

  it('names the variable', async () => {
    const { results } = await stylelint.lint({ code: '@use "m" with ($_p: 2)\n', config });
    expect(results[0]!.warnings[0]!.text).toBe(
      `Unexpected configuration of the private variable '$_p' (${RULE})`,
    );
  });
});
