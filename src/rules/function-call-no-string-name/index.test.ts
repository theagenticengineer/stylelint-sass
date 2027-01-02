import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/function-call-no-string-name';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('$a: call("b", 1)\n'); // ['1:10-13 "b"']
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
 * refused('$a: call("b", 1)\\n'); // true
 * ```
 */
const refused = (code: string): boolean =>
  compile(sass1, code).ids.includes('call-string') && compile(sass2, code).error !== undefined;

/**
 * Writes a stylesheet with one call of `meta.call()`.
 *
 * @param args - The arguments
 * @returns The stylesheet. The call stands on line 6, and the arguments start at column 16
 *
 * @example
 * ```ts
 * call('"b"'); // '…$r: meta.call("b")\n'
 * ```
 */
const call = (args: string): string =>
  `@use "sass:meta"\n@use "sass:string"\n$s: "lab"\n$f: meta.get-function("lab", $css: true)\n$t: "a" !default\n$r: meta.call(${args})\n`;

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['a string in quotes', call('"lab", 1% 2 3'), ['6:15-20 "lab"']],
    ['a word', call('lab, 1% 2 3'), ['6:15-18 lab']],
    ['a string with an interpolation', call('"l#{a}b", 1% 2 3'), ['6:15-23 "l#{a}b"']],
    ['an interpolation', call('#{lab}, 1% 2 3'), ['6:15-21 #{lab}']],
    ['a string in parentheses', call('("lab"), 1% 2 3'), ['6:15-22 ("lab")']],
    ['a sum with a string', call('"la" + b, 1% 2 3'), ['6:15-23 "la" + b']],
    ['a sum with a string on the left', call('"b" + 1, 1'), ['6:15-22 "b" + 1']],
    ['a sum with a string on the right', call('1 + "b", 1'), ['6:15-22 1 + "b"']],
    ['a difference with a string', call('"b" - a, 1'), ['6:15-22 "b" - a']],
    ['a slash with a string', call('b / a, 1'), ['6:15-20 b / a']],
    ['a string before `or`', call('"lab" or $f, 1% 2 3'), ['6:15-26 "lab" or $f']],
    ['a string after `and`', call('$f and "lab", 1% 2 3'), ['6:15-27 $f and "lab"']],
    ['a variable with a string', call('$s, 1% 2 3'), ['6:15-17 $s']],
    ['a variable with !default', call('$t, 1'), ['6:15-17 $t']],
    ['a named argument', call('$function: "lab", $channels: 1% 2 3'), ['6:26-31 "lab"']],
    ['the global function', '$r: call("lab", 1% 2 3)\n', ['1:10-15 "lab"']],
    ['an alias', '@use "sass:meta" as m\n$r: m.call(lab, 1% 2 3)\n', ['2:12-15 lab']],
    ['`as *`', '@use "sass:meta" as *\n$r: call(lab, 1% 2 3)\n', ['2:10-13 lab']],
    ['a call in an argument', '$r: 1px + (call(b, 1) 2)\n', ['1:17-18 b']],
  ])('reports %s', async (_name, code, expected) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a function', call('$f, 1% 2 3')],
    ['meta.get-function()', call('meta.get-function("lab", $css: true), 1% 2 3')],
    ['a function before `or`', call('$f or "lab", 1% 2 3')],
    ['a function after `and`', call('"lab" and $f, 1% 2 3')],
    ['a function in parentheses', call('($f), 1% 2 3')],
    ['a string in another argument', call('$f, #{"1% 2 3"}')],
    ['a function of the file', '@function call($a)\n  @return $a\n$b: call("c")\n'],
    ['a string in another function', '@use "sass:string"\n$a: string.quote("b")\n'],
    [
      'a parameter with the name of a string',
      '@use "sass:meta"\n$f: "a"\n@function b($f)\n  @return meta.call($f, 1)\n',
    ],
    [
      'a variable that also holds a function',
      '@use "sass:meta"\n$f: "a"\n$f: meta.get-function("lab", $css: true)\n$b: meta.call($f, 1% 2 3)\n',
    ],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['the result of a function', call('string.unquote("lab"), 1% 2 3')],
    ['a list of arguments', call('("lab" (1% 2 3))...')],
  ])('stays silent for %s, a known limit', async (_name, code) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a parameter', '@function b($k)\n  @return meta.call($k, 1% 2 3)\n$c: b("lab")\n'],
    ['a loop variable', '@each $k in "lab"\n  $c: meta.call($k, 1% 2 3)\n'],
    ['a variable of another file', '@import "m"\n$c: meta.call($k, 1% 2 3)\n'],
    ['a value of another variable', '$s: "lab"\n$k: $s\n$c: meta.call($k, 1% 2 3)\n'],
  ])('stays silent for %s, a known limit', async (_name, body) => {
    const code = `@use "sass:meta"\n${body}`;
    const module = '$k: "lab"\n';
    expect(compile(sass1, code, module).ids).toContain('call-string');
    expect(compile(sass2, code, module).error).toContain('is not a function reference');
    expect(await reports(code)).toEqual([]);
  });

  it.each(['"a" == "a"', '"a" < 1', '"a" % 2', 'not "a"'])(
    'leaves %s to Sass, whose result is no string',
    async (args) => {
      for (const sass of [sass1, sass2]) expect(compile(sass, call(args)).error).toBeDefined();
      expect(await reports(call(args))).toEqual([]);
    },
  );

  it('reads a variable of a module as another variable', async () => {
    const code = '@use "m"\n@use "sass:meta"\n$a: "b"\n$c: meta.call(m.$a, 1)\n';
    expect(await reports(code)).toEqual([]);
  });

  it('names the call and the replacement', async () => {
    const { results } = await stylelint.lint({ code: '$a: call("b", 1)\n', config });
    expect(results[0]!.warnings[0]!.text).toBe(
      `Unexpected string as the function of 'call()'. Use 'meta.get-function()' instead (${RULE})`,
    );
  });
});
