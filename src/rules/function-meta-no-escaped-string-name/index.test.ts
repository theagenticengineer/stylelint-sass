import { describe, it, expect } from 'vitest';
import type { CustomSyntax } from 'postcss';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/function-meta-no-escaped-string-name';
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
 * await reports('$a: mixin-exists("b:c")\n'); // ['1:18-23 "b:c"']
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
 * Counts the warnings `meta-escape` of each version of Dart Sass.
 *
 * @param code - The source
 * @param syntax - The syntax of the source
 * @returns The count on Dart Sass 1 and on Dart Sass 2
 *
 * @example
 * ```ts
 * warnings('$a: mixin-exists("b:c")\n'); // [1, 1]
 * ```
 */
const warnings = (code: string, syntax: 'indented' | 'scss' = 'indented'): number[] =>
  [sass1, sass2].map(
    (sass) =>
      compile(sass, code, undefined, syntax).ids.filter((id) => id === 'meta-escape').length,
  );

/** The loads and the members in front of a call. The call stands on line 13. */
const HEAD = `@use "sass:meta"
@use "sass:list"
@use "lib"
@function card()
  @return 1
@function a\\:b($n: 1)
  @return $n
=a\\:b
  @content
$a\\:b: 2
$card: 1
$s: "a:b"
`;

/**
 * Writes a stylesheet with one value.
 *
 * @param value - The value of a variable on line 13. It starts at column 5
 * @returns The stylesheet
 *
 * @example
 * ```ts
 * at('1px'); // '…$r: 1px\n'
 * ```
 */
const at = (value: string): string => `${HEAD}$r: ${value}\n`;

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['function-exists()', at('meta.function-exists("a:b")'), ['13:26-31 "a:b"']],
    ['variable-exists()', at('meta.variable-exists("a:b")'), ['13:26-31 "a:b"']],
    ['global-variable-exists()', at('meta.global-variable-exists("a:b")'), ['13:33-38 "a:b"']],
    ['mixin-exists()', at('meta.mixin-exists("a:b")'), ['13:23-28 "a:b"']],
    ['get-function()', at('meta.get-function("a\\\\:b")'), ['13:23-30 "a\\\\:b"']],
    ['get-mixin()', at('meta.get-mixin("a\\\\:b")'), ['13:20-27 "a\\\\:b"']],
    ['get-module()', at('meta.get-module("a:b")'), ['13:21-26 "a:b"']],
    ['module-functions()', at('meta.module-functions("a:b")'), ['13:27-32 "a:b"']],
    ['module-mixins()', at('meta.module-mixins("a:b")'), ['13:24-29 "a:b"']],
    ['module-variables()', at('meta.module-variables("a:b")'), ['13:27-32 "a:b"']],
    ['a function of CSS', at('meta.get-function("a:b", $css: true)'), ['13:23-28 "a:b"']],
    ['a module', at('meta.function-exists(a, "a:b")'), ['13:29-34 "a:b"']],
    ['a module by name', at('meta.mixin-exists(a, $module: "a:b")'), ['13:35-40 "a:b"']],
    ['the module of get-function()', at('meta.get-function(a, false, "a:b")'), ['13:33-38 "a:b"']],
    ['the module of get-mixin()', at('meta.get-mixin(a, "a:b")'), ['13:23-28 "a:b"']],
    [
      'the module of global-variable-exists()',
      at('meta.global-variable-exists(a, "a:b")'),
      ['13:36-41 "a:b"'],
    ],
    [
      'a name after the module',
      at('meta.mixin-exists($module: lib, $name: "a:b")'),
      ['13:44-49 "a:b"'],
    ],
    ['a digit at the start', at('meta.function-exists("1a")'), ['13:26-30 "1a"']],
    ['a hyphen and a digit', at('meta.function-exists("-1a")'), ['13:26-31 "-1a"']],
    ['a hyphen alone', at('meta.function-exists("-")'), ['13:26-29 "-"']],
    ['an escaped hyphen alone', at('meta.function-exists(\\-)'), ['13:26-28 \\-']],
    ['an escaped hyphen at the start', at('meta.function-exists(\\-a)'), ['13:26-29 \\-a']],
    ['an escaped second hyphen', at('meta.function-exists(-\\-a)'), ['13:26-30 -\\-a']],
    [
      'a name after the other arguments',
      at('meta.get-function($module: null, $css: true, $name: "a:b")'),
      ['13:57-62 "a:b"'],
    ],
    ['an empty string', at('meta.function-exists("")'), ['13:26-28 ""']],
    ['a space', at("meta.function-exists('a b')"), ["13:26-31 'a b'"]],
    ['a dot', at('meta.function-exists("lib.a")'), ['13:26-33 "lib.a"']],
    ['a dollar sign', at('meta.variable-exists("$card")'), ['13:26-33 "$card"']],
    ['an escape that gives a colon', at('meta.function-exists("a\\3a b")'), ['13:26-34 "a\\3a b"']],
    ['a string in parentheses', at('meta.function-exists(("a:b"))'), ['13:26-33 ("a:b")']],
    ['a call in an interpolation', at('"#{meta.mixin-exists("a:b")}"'), ['13:26-31 "a:b"']],
    ['a call in a map', at('(k: (meta.mixin-exists("a:b")))'), ['13:28-33 "a:b"']],
    ['a call in an argument', at('list.nth(1, 1) meta.mixin-exists("a:b")'), ['13:38-43 "a:b"']],
    ['a call in a condition', `${HEAD}@if meta.mixin-exists("a:b")\n  $c: 1\n`, ['13:23-28 "a:b"']],
    [
      'a call in an include',
      `${HEAD}+meta.apply(meta.get-mixin("a\\\\:b"))\n`,
      ['13:28-35 "a\\\\:b"'],
    ],
    ['an underscore in the function', at('meta.mixin_exists("a:b")'), ['13:23-28 "a:b"']],
    ['the global function', '$r: mixin-exists("a:b")\n', ['1:18-23 "a:b"']],
    ['the global get-module()', '$r: get-module("a:b")\n', ['1:16-21 "a:b"']],
    ['an alias', '@use "sass:meta" as m\n$r: m.mixin-exists("a:b")\n', ['2:20-25 "a:b"']],
    ['`as *`', '@use "sass:meta" as *\n$r: mixin-exists("a:b")\n', ['2:18-23 "a:b"']],
  ])('reports %s', async (_name, code, expected) => {
    expect(warnings(code)).toEqual([1, 1]);
    expect(await reports(code)).toEqual(expected);
  });

  it('reports the name and the module of one call', async () => {
    const code = at('meta.function-exists("a:b", "c:d")');
    expect(await reports(code)).toEqual(['13:26-31 "a:b"', '13:33-38 "c:d"']);
  });

  it.each([
    ['a plain name in quotes', at('meta.function-exists("card")')],
    ['a plain name', at('meta.function-exists(card)')],
    ['an escaped name', at('meta.get-function(a\\:b)')],
    ['an escaped name of a mixin', at('meta.get-mixin(a\\:b)')],
    ['a private name', at('meta.function-exists("_card") meta.function-exists("-card")')],
    ['a name with two hyphens', at('meta.function-exists("--card") meta.function-exists("--")')],
    ['a letter outside ASCII', at('meta.function-exists("é1💡") meta.function-exists("💡")')],
    ['an escape that gives a letter', at('meta.function-exists("c\\61rd")')],
    ['a plain name of a module', at('meta.function-exists("get-a", "lib")')],
    ['a flag in the place of a module', at('meta.get-function("card", false, $module: null)')],
    ['a plain name with a module by name', at('meta.function-exists("get-a", $module: "lib")')],
    ['a string in another function of the module', at('meta.type-of("a:b") meta.inspect("a:b")')],
    ['a string in a function of another module', at('list.length("a:b")')],
    ['a call in a string', at('\'meta.mixin-exists("a:b")\'')],
    ['a call in a comment', `// mixin-exists("a:b")\n/* mixin-exists("a:b") */\n`],
    ['a function of the file', '@function get-module($a)\n  @return $a\n$b: get-module("a:b")\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('accepts a function of a module of the project', async () => {
    const code = '@use "meta"\n$a: meta.get-module("a:b")\n';
    const module = '@function get-module($a)\n  @return $a\n';
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code, module);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a variable', at('meta.function-exists($s)')],
    ['an operator', at('meta.function-exists("a" + ":b")')],
    ['an interpolation in quotes', at('meta.function-exists("a:#{b}")')],
    ['an interpolation', at('meta.function-exists(a#{":"}b)')],
    ['the result of a function', at('meta.function-exists(list.nth("a:b" c, 1))')],
    ['a list of arguments', at('meta.function-exists(("a:b" lib)...)')],
    [
      'a map of arguments',
      at('a\\:b(("n": 1, "c:d": 1)...)').replace('($n: 1)', '($n: 1, $c\\:d: 1)'),
    ],
    ['a map of arguments of a mixin', `=m($c\\:d)\n  e: f\n.a\n  +m(("c\\\\:d": 1)...)\n`],
    [
      'a configuration in a variable',
      '@use "sass:meta"\n$w: ("a:b": 1)\n$m: meta.load("lib", $w)\n',
    ],
  ])('stays silent for %s, a known limit', async (_name, code) => {
    expect(warnings(code)).toEqual([1, 1]);
    expect(await reports(code)).toEqual([]);
  });

  it('reads SCSS', async () => {
    const code = '@use "sass:meta";\n$r: meta.mixin-exists("a:b") meta.mixin-exists("a");\n';
    expect(warnings(code, 'scss')).toEqual([1, 1]);
    expect(await reports(code, sassParserScss)).toEqual(['2:23-28 "a:b"']);
  });

  // Dart Sass is the reference for each character at each place of a name.
  it('agrees with Dart Sass on which names are plain', async () => {
    const parts = ['', 'a', 'Z', '1', '-', '_', ':', 'é', '\u00a0', '\u0080', '\u007f', '\ue000'];
    const names = parts.flatMap((a) => parts.flatMap((b) => ['', 'a', '1'].map((c) => a + b + c)));
    const code = names.map((name) => `$r: mixin-exists("${name}")\n`).join('');
    const wanted = [sass1, sass2].map((sass) =>
      names.filter((name) =>
        compile(sass, `$r: mixin-exists("${name}")\n`).ids.includes('meta-escape'),
      ),
    );
    const { results } = await stylelint.lint({ code, config });
    const reported = results[0]!.warnings.map(({ line }) => names[line - 1]);
    expect(wanted).toEqual([reported, reported]);
    expect(reported.length).toBeGreaterThan(100);
  });

  it('gives a repair that both versions run with no warning', () => {
    for (const sass of [sass1, sass2]) {
      const before = compile(sass, `${HEAD}.a\n  b: meta.call(meta.get-function("a\\\\:b"))\n`);
      const after = compile(sass, `${HEAD}.a\n  b: meta.call(meta.get-function(a\\:b))\n`);
      expect(before.ids).toEqual(['meta-escape']);
      expect(before.css).toContain('b: 1');
      expect(after).toEqual({ css: before.css, ids: [], texts: [] });
    }
  });

  it.each<[string, string, string]>([
    ['a character', 'meta.mixin-exists("sm:gap")', 'sm\\:gap without quotes'],
    ['an escape in the string', 'meta.mixin-exists("sm\\\\:gap")', 'sm\\:gap without quotes'],
    ['a backslash at the end', 'meta.mixin-exists("a\\\\")', 'a\\\\ without quotes'],
    ['a digit', 'meta.mixin-exists("2x")', '\\32 x without quotes'],
    ['a hyphen and a digit', 'meta.mixin-exists("-2x")', '-\\32 x without quotes'],
    ['a space', 'meta.mixin-exists("a b")', 'a\\ b without quotes'],
    ['a line break', 'meta.mixin-exists("a\\a b")', 'a\\a b without quotes'],
    ['a dollar sign', 'meta.variable-exists("$gap")', '"gap"'],
    ['a namespace', 'meta.function-exists("lib.gap")', '"gap" and the namespace "lib"'],
    ['both', 'meta.global-variable-exists("lib.$gap")', '"gap" and the namespace "lib"'],
    [
      'a dollar sign before the namespace',
      'meta.global-variable-exists("$lib.gap")',
      '"gap" and the namespace "lib"',
    ],
    ['a number before a dot', 'meta.mixin-exists("1.gap")', '\\31 \\.gap without quotes'],
    ['a dot in a namespace', 'meta.get-module("a.b")', 'a\\.b without quotes'],
    ['a hexadecimal escape', 'meta.mixin-exists("\\\\32 xl")', '\\32 xl without quotes'],
    [
      'a needless hexadecimal escape',
      'meta.mixin-exists("sm\\\\3a gap")',
      'sm\\:gap without quotes',
    ],
    ['an escape past Unicode', 'meta.mixin-exists("a\\\\ffffff:")', 'a\ufffd\\: without quotes'],
    ['the escape of NUL', 'meta.mixin-exists("a\\\\0:")', 'a\ufffd\\: without quotes'],
    ['an escape of a letter', 'meta.mixin-exists("\\\\67 ap")', '"gap"'],
    ['an escaped hyphen before a letter', 'meta.mixin-exists("\\\\-a")', '"-a"'],
    ['a name that starts so', 'meta.mixin-exists(\\-a)', '"-a"'],
    ['two hyphens', 'meta.mixin-exists(-\\-a)', '"--a"'],
    ['an escaped hyphen before a digit', 'meta.mixin-exists(\\-1)', '-\\31 without quotes'],
    ['an escaped dollar sign', 'meta.mixin-exists("\\\\$a")', '\\$a without quotes'],
    ['an escaped dot', 'meta.mixin-exists("w\\\\.a")', 'w\\.a without quotes'],
    ['a number with a dot', 'meta.mixin-exists("w-1.5")', 'w-1\\.5 without quotes'],
    [
      'a namespace and a character',
      'meta.mixin-exists("lib.sm:gap")',
      'sm\\:gap without quotes and the namespace "lib"',
    ],
    [
      'a variable of a module',
      'meta.variable-exists("lib.gap")',
      '"gap" and the namespace "lib" in \'meta.global-variable-exists()\'',
    ],
    ['a namespace with a dollar sign', 'meta.get-module("$a")', '\\$a without quotes'],
    ['an empty string', 'meta.mixin-exists("")', 'another name'],
    ['the hexadecimal escape of a hyphen', 'meta.mixin-exists("\\\\2d ")', 'another name'],
    ['a hyphen', 'meta.mixin-exists("-")', 'another name'],
    ['a namespace and a hyphen', 'meta.mixin-exists("lib.-")', 'another name'],
    ['an escaped hyphen', 'meta.mixin-exists(\\-)', 'another name'],
  ])('names the repair of %s', async (_name, value, instead) => {
    const { results } = await stylelint.lint({ code: at(value), config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected name that needs an escape in '${value.slice(0, value.indexOf('('))}()'. ` +
        `Use ${instead} instead (${RULE})`,
    ]);
  });

  it.each([
    ['+meta.load-css("m", $with: ("$a": 1))', 'meta.load-css', '"a"'],
    ['$m: meta.load("m", $with: ("b.a": 1))', 'meta.load', 'b\\.a without quotes'],
  ])('names the mixin or the function of a key: %s', async (statement, caller, repair) => {
    const { results } = await stylelint.lint({ code: `@use "sass:meta"\n${statement}\n`, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected name that needs an escape in '${caller}()'. Use ${repair} instead (${RULE})`,
    ]);
  });

  // Each function is found today, and the advised form finds it on both versions with no warning.
  it('names a repair that finds the same member', async () => {
    const parts = [
      '',
      'a',
      '1',
      '-',
      '\\-',
      '\\:',
      '\\ ',
      '\\$',
      '\\.',
      '\\\\',
      '\\32 ',
      '\\a ',
      'é',
    ];
    const names = parts.flatMap((a) =>
      parts.flatMap((b) => ['', 'a', '1', '\\:'].map((c) => a + b + c)),
    );
    const call = (name: string, argument: string) =>
      `@use "sass:meta"\n@function ${name}()\n  @return 1\n.a\n  b: meta.call(meta.get-function(${argument}))\n`;
    const css = '.a {\n  b: 1;\n}';
    const found: string[] = [];
    const withoutRepair: string[] = [];
    for (const name of new Set(names)) {
      for (const argument of [`"${name.replaceAll('\\', '\\\\')}"`, name]) {
        const source = call(name, argument);
        const { results } = await stylelint.lint({ code: source, config });
        const [warning] = results[0]!.warnings;
        if (warning?.rule !== RULE) continue;
        const repair = /Use (.*?)(?: without quotes)? instead/.exec(warning.text)![1]!;
        if (repair === 'another name') {
          withoutRepair.push(argument);
          continue;
        }
        for (const sass of [sass1, sass2]) {
          expect(compile(sass, call(name, repair)), `${argument} to ${repair}`).toEqual({
            css,
            ids: [],
            texts: [],
          });
          if (compile(sass, source).css === css) found.push(source);
        }
      }
    }
    expect(new Set(found).size).toBeGreaterThan(200);
    expect(withoutRepair).toEqual(['"\\\\-"', '\\-']);
  }, 30_000);

  it.each([
    ['load-css("m", $with: ("$card": 2))', 'load-css("m", $with: ("card": 2))'],
    ['load-css("m", $with: ("\\\\32 x": 2))', 'load-css("m", $with: (\\32 x: 2))'],
  ])('has a repair for the key in %s', (before, after) => {
    const module = '$card: 1 !default\n$\\32 x: 1 !default\n.c\n  d: $card $\\32 x\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, `@use "sass:meta"\n+meta.${before}\n`, module).ids).toEqual([
        'meta-escape',
      ]);
      const { css, ids } = compile(sass, `@use "sass:meta"\n+meta.${after}\n`, module);
      expect(css).toMatch(/d: (?:1 2|2 1);/);
      expect(ids).toEqual([]);
    }
  });

  // For a name with no escape, the message names the form that Dart Sass suggests.
  it('agrees with Dart Sass on the escapes of a name', async () => {
    const parts = ['', 'a', '1', '-', '_', ':', ' ', '%', '$', '\u007f', 'é'];
    const names = parts.flatMap((a) => parts.flatMap((b) => ['', 'a', '1'].map((c) => a + b + c)));
    const code = names.map((name) => `$r: mixin-exists("${name}")\n`).join('');
    const { results } = await stylelint.lint({ code, config });
    const repairs = results[0]!.warnings.flatMap(({ line, text }) => {
      const repair = /Use (.*) without quotes instead/.exec(text)?.[1];
      const name = names[line - 1]!;
      return repair && !name.startsWith('$') ? [[name, repair] as const] : [];
    });
    expect(repairs.length).toBeGreaterThan(100);
    for (const sass of [sass1, sass2]) {
      for (const [name, repair] of repairs) {
        const { texts } = compile(sass, `$r: mixin-exists("${name}")\n`);
        const suggestion = /Suggestion: .*?\((.*)\)\)/.exec(texts.join('\n'))![1]!;
        expect(suggestion.replace(/(\\[\da-f]+) $/, '$1')).toBe(repair);
      }
      const { error, ids } = compile(
        sass,
        repairs.map(([, repair]) => `$r: mixin-exists(${repair})\n`).join(''),
      );
      expect({ error, ids: [...new Set(ids)] }).toEqual({
        error: undefined,
        ids: ['global-builtin'],
      });
    }
  });

  it.each([
    ['meta.variable-exists("$card")', 'meta.variable-exists("card")'],
    ['meta.function-exists("lib.get-a")', 'meta.function-exists("get-a", $module: "lib")'],
    ['meta.global-variable-exists("lib.$a")', 'meta.global-variable-exists("a", $module: "lib")'],
    ['meta.function-exists("a:b")', 'meta.function-exists(a\\:b)'],
    ['meta.variable-exists("lib.a")', 'meta.global-variable-exists("a", $module: "lib")'],
  ])('%s finds nothing, and its repair finds the member', async (before, after) => {
    for (const sass of [sass1, sass2]) {
      const value = (call: string) => compile(sass, `${HEAD}.a\n  b: ${call}\n`);
      expect(value(before)).toMatchObject({ css: '.a {\n  b: false;\n}', ids: ['meta-escape'] });
      expect(value(after)).toEqual({ css: '.a {\n  b: true;\n}', ids: [], texts: [] });
    }
    expect(await reports(at(after))).toEqual([]);
  });

  it.each<[string, string, string[]]>([
    [
      'load-css()',
      '@use "sass:meta"\n+meta.load-css("lib", $with: ("a\\\\:b": 2))\n',
      ['2:31-38 "a\\\\:b"'],
    ],
    [
      'load()',
      '@use "sass:meta"\n$m: meta.load("lib", (card: 1, "a\\\\:b": 2))\n',
      ['2:32-39 "a\\\\:b"'],
    ],
  ])('reports a key of the configuration of %s', async (_name, code, expected) => {
    const module = '$a\\:b: 1 !default\n$card: 1 !default\n.c\n  d: $a\\:b\n';
    const repaired = code.replace('"a\\\\:b"', 'a\\:b');
    for (const sass of [sass1, sass2]) {
      const { css, error, ids } = compile(sass, code, module);
      expect({ error, ids }).toEqual({ error: undefined, ids: ['meta-escape'] });
      expect(compile(sass, repaired, module)).toEqual({ css, ids: [], texts: [] });
    }
    expect(await reports(code)).toEqual(expected);
    expect(await reports(repaired)).toEqual([]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: at('1'),
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
