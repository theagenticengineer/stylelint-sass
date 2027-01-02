import { describe, it, expect } from 'vitest';
import type { CustomSyntax } from 'postcss';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/function-no-list-slash';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/** The SCSS syntax of sass-parser. */
const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify,
} as CustomSyntax;

/**
 * Lists the reports as `line:column-endColumn text`.
 *
 * @param code - The source
 * @param syntax - The syntax of the source
 * @returns One line per report, with the text of the source that it marks
 *
 * @example
 * ```ts
 * await reports('@use "sass:list"\n$a: list.slash(1, 2)\n'); // ['2:5-15 list.slash']
 * ```
 */
async function reports(code: string, syntax: CustomSyntax = customSyntax): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { ...config, customSyntax: syntax } });
  const { warnings, parseErrors, invalidOptionWarnings } = results[0]!;
  expect([...parseErrors, ...invalidOptionWarnings]).toEqual([]);
  return warnings.map(({ line, column, endColumn }) => {
    const marked = code.split('\n')[line - 1]!.slice(column - 1, endColumn! - 1);
    return `${line}:${column}-${endColumn} ${marked}`;
  });
}

/**
 * Writes a stylesheet with one value.
 *
 * @param value - The value of a variable on line 4. It starts at column 5
 * @returns The stylesheet
 *
 * @example
 * ```ts
 * at('list.slash(1, 2)'); // '…$r: list.slash(1, 2)\n'
 * ```
 */
const at = (value: string): string => `@use "sass:list"\n@use "sass:meta"\n$a: 4px\n$r: ${value}\n`;

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['a call', at('list.slash(1px, 2px)'), ['4:5-15 list.slash']],
    ['a call with three elements', at('list.slash(1, 2, 3)'), ['4:5-15 list.slash']],
    ['a call with a list of arguments', at('list.slash((1, 2)...)'), ['4:5-15 list.slash']],
    ['a call in an interpolation', at('"#{list.slash($a, 2)}"'), ['4:8-18 list.slash']],
    ['a call in a map', at('(k: list.slash($a, 2))'), ['4:9-19 list.slash']],
    [
      'a call in another call',
      at('list.nth($list: list.slash(1, 2), $n: 1)'),
      ['4:21-31 list.slash'],
    ],
    [
      'a call in a call of itself',
      at('list.slash(list.slash(1, 2), 3)'),
      ['4:5-15 list.slash', '4:16-26 list.slash'],
    ],
    [
      'a call in a declaration',
      '@use "sass:list"\n.a\n  grid-area: list.slash(1, 3)\n',
      ['3:14-24 list.slash'],
    ],
    [
      'a call in a custom property',
      '@use "sass:list"\n.a\n  --b: #{list.slash(1, 3)}\n',
      ['3:10-20 list.slash'],
    ],
    ['an alias', '@use "sass:list" as l\n$r: l.slash(1, 2)\n', ['2:5-12 l.slash']],
    ['`as *`', '@use "sass:list" as *\n$r: slash(1, 2)\n', ['2:5-10 slash']],
  ])('reports %s', async (_name, code, expected) => {
    const [one, two] = [compile(sass1, code), compile(sass2, code)];
    expect(one).toEqual({ css: one.css, ids: [], texts: [] });
    expect({ error: two.error, ids: two.ids }).toEqual({
      error: undefined,
      ids: expected.map(() => 'list-slash'),
    });
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a slash between two numbers', '.a\n  grid-area: 1 / 3\n'],
    ['a slash between two interpolations', '$a: 1\n.a\n  grid-area: #{$a} / #{$a}\n'],
    ['the separator of another function', at('list.append(1px, 2px, $separator: slash)')],
    ['another function of the module', at('list.length(1 2)')],
    ['a function of CSS', '$r: slash(1, 2)\n'],
    ['the text of a custom property', '@use "sass:list"\n.a\n  --b: list.slash(1, 2)\n'],
    ['a call in a string', at('"list.slash(1, 2)"')],
    ['a call in a comment', `${at('1')}// list.slash(1, 2)\n/* list.slash(1, 2) */\n`],
    [
      'a function of the file',
      '@use "sass:list" as *\n@function slash($a, $b)\n  @return $a\n$r: slash(1, 2)\n',
    ],
    ['a function of a module of the project', '@use "lib"\n$r: lib.slash(1, 2)\n'],
    ['a module of the project with the name list', '@use "list"\n$r: list.slash(1, 2)\n'],
  ])('accepts %s', async (_name, code) => {
    const module = '@function slash($a, $b)\n  @return $a\n';
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code, module);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a namespace', '@use "lib"\n$r: lib.slash(1, 2)\n'],
    ['`as *`', '@use "lib" as *\n$r: slash(1, 2)\n'],
  ])('stays silent for a module that forwards sass:list, with %s', async (_name, code) => {
    expect(compile(sass2, code, '@forward "sass:list"\n').ids).toEqual(['list-slash']);
    expect(await reports(code)).toEqual([]);
  });

  it('stays silent for a call through meta.call(), a known limit', async () => {
    const code = at('meta.call(meta.get-function("slash", $module: "list"), 1, 2)');
    expect(compile(sass2, code).ids).toEqual(['list-slash']);
    expect(await reports(code)).toEqual([]);
  });

  it('reads SCSS', async () => {
    const code = '@use "sass:list";\n.a { grid-area: list.slash(1, 3); }\n';
    expect(compile(sass1, code, undefined, 'scss').ids).toEqual([]);
    expect(compile(sass2, code, undefined, 'scss').ids).toEqual(['list-slash']);
    expect(await reports(code, sassParserScss)).toEqual(['2:17-27 list.slash']);
  });

  it('is opt-in, because Dart Sass 1 divides at the slash of the repair', () => {
    expect(Object.keys(recommended.rules)).not.toContain(RULE);
    const value = (sass: typeof sass1 | typeof sass2, text: string) =>
      compile(sass, `@use "sass:list"\n$a: 4px\n.a\n  b: ${text}\n`);
    const call = value(sass1, 'list.slash($a, 2)').css;
    expect(call).toContain('b: 4px / 2;');
    expect(value(sass2, '$a / 2')).toEqual({ css: call, ids: [], texts: [] });
    expect(value(sass1, '$a / 2')).toMatchObject({
      css: '.a {\n  b: 2px;\n}',
      ids: ['slash-div'],
    });
  });

  it.each([
    ['a single value', '4'],
    ['a list with spaces', 'span 3'],
    ['a list with commas', '(serif, monospace)'],
    ['a list with a slash', 'list.join((), (1, 2), $separator: slash)'],
    ['a list in square brackets', '[full 1px]'],
  ])('has repairs that make the same list on both versions for %s', (_name, first) => {
    const value = (sass: typeof sass1 | typeof sass2, call: string) =>
      compile(
        sass,
        `@use "sass:list"\n@use "sass:meta"\n$a: ${first}\n$l: $a, 2\n$r: ${call}\n` +
          '.a\n  b: $r\n  c: meta.inspect($r)\n',
      );
    const repairs = [
      ['list.slash($a, 2)', 'list.join((), ($a, 2), $separator: slash)'],
      ['list.slash($a, 2, 3)', 'list.join((), ($a, 2, 3), $separator: slash)'],
      ['list.slash($l...)', 'list.join((), $l, $separator: slash)'],
    ];
    for (const [call, repair] of repairs) {
      const { css } = value(sass1, call!);
      expect(css).toContain(' / 2');
      for (const sass of [sass1, sass2]) {
        expect(value(sass, repair!)).toEqual({ css, ids: [], texts: [] });
      }
    }
    // Two interpolations write the same CSS. Dart Sass 1 leaves out the spaces beside the slash.
    const css = (sass: typeof sass1 | typeof sass2, text: string) => {
      const result = compile(sass, `@use "sass:list"\n$a: ${first}\n.a\n  b: ${text}\n`);
      return { ...result, css: result.css.replaceAll(' / ', '/') };
    };
    const written = css(sass1, 'list.slash($a, 2)');
    expect(css(sass1, '#{$a} / #{2}')).toEqual(written);
    expect(css(sass2, '#{$a} / #{2}')).toEqual(written);
    // A slash between the values makes the same list on Dart Sass 2 alone.
    const slash = value(sass2, '$a / 2');
    expect(slash).toEqual({ css: value(sass2, 'list.slash($a, 2)').css, ids: [], texts: [] });
  });

  it('needs parentheses around the slash inside a list with spaces', () => {
    const second = (item: string) =>
      compile(sass2, `@use "sass:list"\n$a: 4px\n.a\n  b: list.nth(700 ${item} serif, 2)\n`).css;
    expect(second('($a / 2)')).toBe(second('list.slash($a, 2)'));
    expect(second('$a / 2')).toBe('.a {\n  b: 2 serif;\n}');
  });

  it.each([
    ['list.slash', at('list.slash(1, 2)')],
    ['l.slash', '@use "sass:list" as l\n$r: l.slash(1, 2)\n'],
  ])('names the call %s() and the replacement', async (name, code) => {
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected '${name}()'. Use a slash-separated list instead (${RULE})`,
    ]);
  });

  it('marks the call after a byte order mark', async () => {
    const line = '$r: slash(1, 2)';
    const code = `\ufeff@use "sass:list" as *; ${line}\n`;
    const { results } = await stylelint.lint({
      code,
      config: { ...config, customSyntax: sassParserScss },
    });
    const { column, endColumn } = results[0]!.warnings[0]!;
    // The columns of Stylelint leave the mark out.
    expect(code.slice(1).slice(column - 1, endColumn! - 1)).toBe('slash');
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: at('list.slash(1, 2)'),
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
