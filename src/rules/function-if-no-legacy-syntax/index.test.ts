import { describe, it, expect } from 'vitest';
import type { CustomSyntax, Root } from 'postcss';
import { scss, type FunctionExpression, type VariableDeclaration } from 'sass-parser';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/function-if-no-legacy-syntax';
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
 * await reports('$a: if(true, 1, 2)\n'); // ['1:5-7 if']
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

/** Two variables of a condition, on lines 1 and 2. */
const HEAD = '$a: true\n$b: false\n';

/**
 * Writes a stylesheet with one value.
 *
 * @param value - The value of a variable on line 3. It starts at column 5
 * @returns The stylesheet
 *
 * @example
 * ```ts
 * at('if($a, 1px, 2px)'); // '…$r: if($a, 1px, 2px)\n'
 * ```
 */
const at = (value: string): string => `${HEAD}$r: ${value}\n`;

/** A function of the project with the name `if`. */
const OWN_IF = '@function if($a, $b, $c)\n  @return own\n';

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['a call', at('if($a, 1px, 2px)'), ['3:5-7 if']],
    ['named arguments', at('if($condition: $a, $if-true: 1px, $if-false: 2px)'), ['3:5-7 if']],
    ['a named argument at the end', at('if($a, 1px, $if-false: 2px)'), ['3:5-7 if']],
    ['a list of arguments', at('if(($a, 1px, 2px)...)'), ['3:5-7 if']],
    ['a condition with not', at('if(not $a, 1px, 2px)'), ['3:5-7 if']],
    ['a condition with and', at('if($a and $b, 1px, 2px)'), ['3:5-7 if']],
    ['a condition with or', at('if($a or $b, 1px, 2px)'), ['3:5-7 if']],
    ['the value null', at('if($a, 1px, null)'), ['3:5-7 if']],
    ['a list and a map', at('if($a, (1px, 2px), (k: v))'), ['3:5-7 if']],
    ['a comment', at('if($a /* a, b */, 1px, 2px)'), ['3:5-7 if']],
    ['a call on two lines', at('if(\n    $a, 1px, 2px)'), ['3:5-7 if']],
    ['a call in a call', at('if($a, if($b, 1px, 2px), 3px)'), ['3:5-7 if', '3:12-14 if']],
    ['a call in the new syntax', at('if(sass($a): if($b, 1px, 2px); else: 3px)'), ['3:18-20 if']],
    [
      'a call in the condition of the new syntax',
      at('if(sass(if($a, true, false)): 1px; else: 3px)'),
      ['3:13-15 if'],
    ],
    ['a call in an interpolation', at('"a#{if($a, 1px, 2px)}"'), ['3:9-11 if']],
    ['a call in a map', at('(k: if($a, 1px, 2px))'), ['3:9-11 if']],
    ['a call in calc()', at('calc(1px + if($a, 1px, 2px))'), ['3:16-18 if']],
    ['a call beside an operator', at('1px*if($a, 2, 3)'), ['3:9-11 if']],
    ['an escape in the name', at('i\\66($a, 1px, 2px)'), ['3:5-9 i\\66']],
    ['an escape with zeros', at('i\\0066($a, 1px, 2px)'), ['3:5-11 i\\0066']],
    ['an escape with a space', at('i\\66 ($a, 1px, 2px)'), ['3:5-10 i\\66 ']],
    ['an escape with a tab', at('i\\66\t($a, 1px, 2px)'), ['3:5-10 i\\66\t']],
    ['an escape with a space in the name', at('\\69 f($a, 1px, 2px)'), ['3:5-10 \\69 f']],
    ['two escapes with no space', at('\\69\\66($a, 1px, 2px)'), ['3:5-11 \\69\\66']],
    ['escapes with zeros', at('\\000069f($a, 1px, 2px)'), ['3:5-13 \\000069f']],
    ['an escape of the letter', at('\\if($a, 1px, 2px)'), ['3:5-8 \\if']],
    ['two escapes with a space', at('\\69 \\66 ($a, 1px, 2px)'), ['3:5-13 \\69 \\66 ']],
    ['a declaration', `${HEAD}.c\n  top: if($a, 1px, 2px)\n`, ['4:8-10 if']],
    ['a custom property', `${HEAD}.c\n  --d: #{if($a, 1px, 2px)}\n`, ['4:10-12 if']],
    ['a selector', `${HEAD}.c-#{if($a, d, e)}\n  top: 0\n`, ['3:6-8 if']],
    ['@return', `@function f($a)\n  @return if($a, 1px, 2px)\n$r: f(true)\n`, ['2:11-13 if']],
    ['@if', `${HEAD}@if if($a, true, false)\n  $r: 1 !global\n`, ['3:5-7 if']],
    ['an argument of a mixin', `=m($n)\n  top: $n\n.c\n  +m(if(true, 1px, 2px))\n`, ['4:6-8 if']],
    ['a media query', `@media (width: if(true, 1px, 2px))\n  a\n    top: 0\n`, ['1:16-18 if']],
    // Sass runs its own `if()` in a file that defines another one.
    ['a file with a function if', `${OWN_IF}$r: if(true, 1px, 2px)\n`, ['3:5-7 if']],
  ])('reports %s', async (_name, code, expected) => {
    for (const sass of [sass1, sass2]) {
      const { error, ids } = compile(sass, code.replace('$r: 1 !global', 'd\n    top: 0'));
      expect(error).toBeUndefined();
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids)).toEqual(new Set(['if-function']));
    }
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['the syntax of CSS', at('if(sass($a): 1px; else: 2px)')],
    ['the syntax of CSS with no else', at('if(sass($a): 1px)')],
    ['two conditions of Sass', at('if(sass($a): 1px; sass($b): 2px; else: 3px)')],
    ['the syntax of CSS on two lines', at('if(sass($a): 1px;\n    else: 2px)')],
    ['media()', '.c\n  top: if(media(print): 1px; else: 2px)\n'],
    ['supports()', '.c\n  top: if(supports(display: grid): 1px; else: 2px)\n'],
    ['style()', '.c\n  top: if(style(--d: 1): 1px; else: 2px)\n'],
    ['else alone', '.c\n  top: if(else: 2px)\n'],
    ['a string', at('"if($a, 1px, 2px)"')],
    ['a comment', `${HEAD}// if($a, 1px, 2px)\n/* if($a, 1px, 2px) */\n`],
    ['the text of a custom property', '.c\n  --d: if(true, 1px, 2px)\n'],
    ['a function if of a module', '@use "lib"\n$r: lib.if(true, 1px, 2px)\n'],
    ['another function', at('if-else($a, 1px, 2px)')],
    ['a name with a hyphen', at('-if($a, 1px, 2px)')],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code, OWN_IF);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('reports the call in a file that loads a function if with `as *`', async () => {
    const code = '@use "lib" as *\n.c\n  top: if(true, 1px, 2px)\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code, OWN_IF)).toMatchObject({
        css: '.c {\n  top: 1px;\n}',
        ids: ['if-function'],
      });
    }
    expect(await reports(code)).toEqual(['3:8-10 if']);
  });

  it('stays silent for a call through meta.call(), which gives no warning', async () => {
    const code = `@use "sass:meta"\n$r: meta.call(meta.get-function("if"), true, 1px, 2px)\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).texts).toEqual([]);
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['if($v, 1px, 2px)', 'if(sass($v): 1px; else: 2px)'],
    ['if(not $v, 1px, 2px)', 'if(sass(not $v): 1px; else: 2px)'],
    ['if($v == 1 or $v, 1px, 2px)', 'if(sass($v == 1 or $v): 1px; else: 2px)'],
    ['if($v, 1px, null)', 'if(sass($v): 1px)'],
    ['if($v, a=b, c)', 'if(sass($v): string.unquote("a=b"); else: c)'],
    ['if($v, math.div(6px, 2), 1px)', 'if(sass($v): math.div(6px, 2); else: 1px)'],
    ['if($v, (1px, 2px), (k: v))', 'if(sass($v): (1px, 2px); else: (k: v))'],
    ['if($if-false: 1px, $condition: $v, $if-true: 2px)', 'if(sass($v): 2px; else: 1px)'],
    [
      'if($v, 1px, if($v == null, 2px, 3px))',
      'if(sass($v): 1px; sass($v == null): 2px; else: 3px)',
    ],
    // The branch that Sass does not choose stays unread in both forms.
    ['if($v, 1px, 1px + 1s)', 'if(sass($v): 1px; else: 1px + 1s)'],
  ])('%s and its repair give the same value', async (before, after) => {
    const rules = { ...recommended.rules, [RULE]: true };
    for (const v of ['true', 'false', 'null', '0', '()', '""']) {
      const code = (value: string) =>
        `@use "sass:math"\n@use "sass:meta"\n@use "sass:string"\n\n$v: ${v}\n\n` +
        `.c\n  d: meta.inspect(${value})\n\n.e\n  d: ${/k: v/.test(value) ? 'none' : value}\n`;
      for (const sass of [sass1, sass2]) {
        const [one, two] = [compile(sass, code(before)), compile(sass, code(after))];
        expect(two).toMatchObject({ css: one.css, ids: [] });
        expect(!two.error).toBe(!one.error);
      }
      const { results } = await stylelint.lint({ code: code(after), config: { ...config, rules } });
      expect(results[0]!.warnings).toEqual([]);
    }
  });

  it.each([
    'calc(1px + X)',
    'min(1px, X)',
    'max(1px, X)',
    'clamp(1px, X, 9px)',
    'abs(X)',
    'sign(X)',
    'mod(X, 3vw)',
    'rem(X, 3vw)',
    'hypot(X, 3vw)',
    'atan2(X, 3vw)',
    'calc-size(auto, X)',
  ])('is repaired with a variable in %s, which takes no new syntax', (place) => {
    const value = (sass: typeof sass1 | typeof sass2, text: string) =>
      compile(sass, `$g: if(sass(true): 1vw; else: 2px)\n.c\n  top: ${place.replace('X', text)}\n`);
    for (const sass of [sass1, sass2]) {
      expect(value(sass, 'if(sass(true): 1vw; else: 2px)').error).toContain('in a calculation');
      expect(value(sass, '$g')).toEqual({
        css: value(sass, 'if(true, 1vw, 2px)').css,
        ids: [],
        texts: [],
      });
    }
  });

  it.each([
    ['a line break', '\n'],
    ['a form feed', '\f'],
  ])('reads an escape that ends with %s, in SCSS', async (_name, space) => {
    const code = `.c { top: i\\66${space}(true, 1px, 2px); }\n`;
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code, undefined, 'scss').ids).toEqual(['if-function']);
    }
    const { results } = await stylelint.lint({
      code,
      config: { ...config, customSyntax: sassParserScss },
    });
    expect(results[0]!.warnings).toMatchObject([{ line: 1, column: 11, rule: RULE }]);
  });

  it.each([
    ['200 escapes', `"${'\\5FAE'.repeat(200)}"`],
    ['200000 letters', 'a'.repeat(200_000)],
    ['a map of 30 escapes', `(font: "${'\\5FAE\\8F6F'.repeat(15)}", b: c)`],
  ])('reads a value after %s in a short time', async (_name, before) => {
    const start = performance.now();
    expect(await reports(at(`${before} if($a, 1px, 2px)`))).toHaveLength(1);
    // The old pattern needed hours for the escapes, and 47 seconds for the letters.
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('gives no report on IF(), where Dart Sass stops', async () => {
    const code = at('IF($a, 1px, 2px)');
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeDefined();
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual(['CssSyntaxError']);
  });

  // sass-parser 0.4.36 and older versions give the new syntax as a call with no source.
  it.each<[string, (call: FunctionExpression) => void]>([
    ['with no source', (call) => (call.arguments.source = undefined)],
    ['of another kind', (call) => Object.defineProperty(call, 'sassType', { value: 'other' })],
  ])('gives no report on a call %s', async (_name, change) => {
    const syntax = {
      ...(customSyntax as object),
      parse: (code: string, options) => {
        const root = customSyntax.parse!(code, options) as Root;
        change((root.first as object as VariableDeclaration).expression as FunctionExpression);
        return root;
      },
    } as CustomSyntax;
    expect(await reports('$r: if(true, 1px, 2px)\n')).toHaveLength(1);
    expect(await reports('$r: if(true, 1px, 2px)\n', syntax)).toEqual([]);
  });

  it('links to its page', async () => {
    const { ruleMetadata } = await stylelint.lint({ code: at('1'), config });
    expect(ruleMetadata[RULE]?.url).toMatch(/\/docs\/rules\/function-if-no-legacy-syntax\.md$/);
  });

  it('is on in recommended', () => {
    expect(recommended.rules).toHaveProperty([RULE], true);
  });

  it('reads SCSS', async () => {
    const code = '\ufeff.c { top: if(true, 1px, 2px); d: if(sass(true): 1px; else: 2px); }\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code, undefined, 'scss').ids).toEqual(['if-function']);
    }
    const { results } = await stylelint.lint({
      code,
      config: { ...config, customSyntax: sassParserScss },
    });
    expect(results[0]!.warnings).toMatchObject([{ line: 1, column: 11, endColumn: 13 }]);
  });

  it('stays silent for a call in the text of another function of a condition, a known limit', async () => {
    const code = '.c\n  d: if(e(if(true, 1px, 2px)): 1px; else: 2px)\n';
    for (const sass of [sass1, sass2]) {
      const { css, ids } = compile(sass, code);
      expect({ css, ids }).toEqual({
        css: '.c {\n  d: if(e(if(true, 1px, 2px)): 1px; else: 2px);\n}',
        ids: ['if-function'],
      });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('names the new syntax', async () => {
    const { results } = await stylelint.lint({ code: at('if($a, 1, 2)'), config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      "Unexpected legacy syntax of 'if()'. " +
        `Use 'if(sass(<condition>): <value>; else: <value>)' instead (${RULE})`,
    ]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: at('if($a, 1, 2)'),
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
