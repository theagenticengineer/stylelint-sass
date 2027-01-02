import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/dollar-variable-no-duplicate-flags';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('$a: 1 !default !default\n'); // ['1:16-24 !default']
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
 * refused('$a: 1 !default !default\\n'); // true
 * ```
 */
const refused = (code: string): boolean =>
  compile(sass1, code).ids.includes('duplicate-var-flags') &&
  compile(sass2, code).error !== undefined;

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['!default', '$x: 1 !default !default\n', ['1:16-24 !default']],
    ['!global', '$x: 1\n.a\n  $x: 1 !global !global\n', ['3:17-24 !global']],
    ['a flag past another', '$x: 1 !default !global !default\n', ['1:24-32 !default']],
    ['three flags', '$x: 1 !default !default !default\n', ['1:16-24 !default', '1:25-33 !default']],
    [
      'both flags twice',
      '$x: 1 !global !default !global !default\n',
      ['1:24-31 !global', '1:32-40 !default'],
    ],
    ['flags with no space', '$x: 1!default!default\n', ['1:14-22 !default']],
    ['flags around a comment', '$x: 1 !default /* !global */ !default\n', ['1:30-38 !default']],
    ['flags before a comment', '$x: 1 !default !default // a\n', ['1:16-24 !default']],
    [
      'flags before a semicolon and a comment',
      '$x: 1 !default !default; // a\n',
      ['1:16-24 !default'],
    ],
    ['flags before a semicolon', '$x: 1 !default !default;\n', ['1:16-24 !default']],
    ['flags after a map', '$x: (a: 1,\n  b: 2) !default !default\n', ['2:18-26 !default']],
    ['flags after !important', '$x: 1 !important !default !default\n', ['1:27-35 !default']],
    ['a variable of a module', '@use "m"\nm.$a: 1 !default !default\n', ['2:18-26 !default']],
  ])('reports %s', async (_name, code, expected) => {
    expect(refused(code)).toBe(true);
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['one flag', '$x: 1 !default\n'],
    ['one of each', '$x: 1\n.a\n  $x: 1 !default !global\n'],
    ['a flag in a comment', '$x: 1 !default // !default\n'],
    ['a flag in a string', '$x: "!default !default"\n'],
    ['a flag beside a string', '$x: "!default" !default\n'],
    ['a property', '.a\n  b: 1 !important !important\n'],
    ['a custom property', '.a\n  --b: 1 !default !default\n'],
    ['a custom property with a variable', '$k: b\n.a\n  --#{$k}: 1 !default !default\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('names the flag', async () => {
    const { results } = await stylelint.lint({ code: '$x: 1 !default !default\n', config });
    expect(results[0]!.warnings[0]!.text).toBe(`Unexpected second !default on '$x' (${RULE})`);
  });
});
