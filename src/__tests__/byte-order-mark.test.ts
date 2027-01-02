/**
 * The places of the reports in a file with a byte order mark. sass-parser counts the mark as a
 * character of the first line, and an editor shows no such character.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Rule } from 'postcss';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin from '../index.js';
import recommended from '../recommended.js';
import customSyntax from '../syntax.js';
import { nodeText } from '../utils/source.js';
import { compile, sass1, sass2 } from './dart-sass.js';

const pagesDir = resolve(import.meta.dirname, '../../docs/rules');

/** Each example of the rule pages, in the indented syntax. */
const EXAMPLES = readdirSync(pagesDir).flatMap((page) =>
  [...readFileSync(resolve(pagesDir, page), 'utf8').matchAll(/^```sass\n(.*?)^```/gms)].map(
    ([, code]) => code!,
  ),
);

/** Each rule of the plugin, with its option in `recommended`, or turned on. */
const RULES = Object.fromEntries(
  plugin.map(({ ruleName }) => [
    ruleName,
    recommended.rules[ruleName as keyof typeof recommended.rules] ?? true,
  ]),
);

/**
 * Lints a file with each rule of the plugin, and with the core rules of `recommended`.
 *
 * @param code - The text of the file
 * @param rules - The rules to add
 * @returns The place and the text of each problem
 */
async function lint(code: string, rules: stylelint.Config['rules'] = {}): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    codeFilename: 'a.sass',
    config: {
      customSyntax,
      plugins: ['./src/index.ts'],
      rules: { ...recommended.rules, ...RULES, ...rules },
    },
  });
  return results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

describe('a file with a byte order mark', () => {
  it.each(EXAMPLES)('gets the reports of a file without it: %s', async (code) => {
    expect(await lint(`\uFEFF${code}`)).toEqual(await lint(code));
  });

  it.each([
    ['a whole statement', '@debug "a"\n', /^1:1-.*sass\/no-debug/],
    ['a value', '$a: 1px+2px\n', /^1:8-1:9 .*operator-no-unspaced/],
    ['a comment', '//\n', /^1:1-.*comment-no-empty/],
    ['a syntax error', '$a: (1\n', /^1:7-.*CssSyntaxError/],
    [
      'a file with a percentage selector',
      '@debug "a"\n@keyframes a\n  50%\n    top: 0\n',
      /^1:1-.*sass\/no-debug/,
    ],
    [
      'a line with a disable comment for another rule',
      '@debug "a" // stylelint-disable-line color-no-invalid-hex\n',
      /^1:1-.*sass\/no-debug/,
    ],
  ])('gives the place of %s on the first line', async (_name, code, place) => {
    for (const text of [code, code.replaceAll('\n', '\r\n')]) {
      const reports = await lint(text);
      expect(reports).toContainEqual(expect.stringMatching(place));
      expect(await lint(`\uFEFF${text}`)).toEqual(reports);
    }
  });

  it.each(['', '// a\n'])('obeys a disable comment (%j before it)', async (before) => {
    const code = `${before}@debug "a" // stylelint-disable-line sass/no-debug\n`;
    expect(await lint(`\uFEFF${code}`)).toEqual([]);
  });

  it('gives an editor the edits of a file without it', async () => {
    const code = '// a\n.a\n  top: 0px\n.b\n  margin: 0px\n';
    const edits = async (text: string) => {
      const config = { customSyntax, rules: { 'length-zero-no-unit': true } };
      const { results } = await stylelint.lint({ code: text, computeEditInfo: true, config });
      return results[0]!.warnings.map(({ fix }) => fix);
    };
    expect(await edits(code)).toEqual([
      { text: '', range: [16, 18] },
      { text: '', range: [33, 35] },
    ]);
    expect(await edits(`\uFEFF${code}`)).toEqual(await edits(code));
  });

  // Dart Sass takes one mark out, and reads a second one as a part of the code.
  it.each([
    ['\uFEFF\uFEFF', '1:3'],
    ['\uFFFE', '1:2'],
    ['\uFEFF\uFFFE', '1:3'],
  ])('gets a syntax error for %j before an at-rule, as in Sass', async (marks, place) => {
    const code = `${marks}@debug "a"\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeDefined();
    expect(await lint(code)).toEqual([expect.stringMatching(`^${place}-.*CssSyntaxError`)]);
  });

  it('reads a selector after a second mark, as Sass does', async () => {
    const code = '\uFEFF\uFEFF.a\n  top: 1px\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('\uFEFF.a');
    expect(nodeText(customSyntax.parse(code).first as Rule)).toBe('\uFEFF.a\n  top: 1px');
  });

  it.each([
    ['a statement', '@debug "a"\n$a: 1px+1px\n'],
    ['a percentage selector', '@debug "a"\n@keyframes a\n  50%\n    top: 1px+1px\n'],
    [
      'a disable comment',
      '@debug "a"\n@debug "b" // stylelint-disable-line sass/no-debug\n$a: 1px+1px\n',
    ],
    [
      'a comment before code',
      '@debug "a"\n/* stylelint-disable sass/no-debug */\n@debug "b"\n$a: 1px+1px\n',
    ],
    [
      'two disable comments',
      '@debug "a"//stylelint-disable-line\n//\n//stylelint-disable\n$a: 1px+1px\n',
    ],
  ])('keeps the places of a style block that starts with a mark: %s', async (_name, block) => {
    const config = {
      customSyntax: postcssHtml({ sass: customSyntax }),
      plugins: ['./src/index.ts'],
      rules: { 'sass/no-debug': true, 'sass/operator-no-unspaced': true },
    };
    const places = async (text: string) => {
      const code = `<style lang="sass">\n${text}</style>\n`;
      const { results } = await stylelint.lint({ code, codeFilename: 'a.vue', config });
      return results[0]!.warnings.map(({ line, column }) => `${line}:${column}`);
    };
    const expected = (await places(block)).map((place) => (place === '2:1' ? '2:2' : place));
    expect(await places(`\uFEFF${block}`)).toEqual(expected);
  });

  it('keeps each comment of a style block that starts with a mark', () => {
    const comments = (source: string) => {
      const found: unknown[] = [];
      const root = customSyntax.parse(source, { document: source } as object);
      root.walkComments(
        ({ text, source: place }) => void found.push([text, place!.start, place!.end]),
      );
      return found;
    };
    const block =
      '.a\n  top: 1px /*stylelint-disable-line*/\n/*stylelint-disable*/\n//stylelint-enable\n//b';
    expect(comments(block)).toHaveLength(4);
    expect(comments(`\uFEFF${block}`)).toEqual(comments(block));
  });

  it('keeps its mark in the input, as in PostCSS', () => {
    const { input, start } = customSyntax.parse('\uFEFF$a: 1\n').first!.source!;
    expect(input.hasBOM).toBe(true);
    expect(input.css).toBe('$a: 1\n');
    expect(start).toEqual({ line: 1, column: 1, offset: 0 });
    expect(customSyntax.parse('$a: 1\n').source!.input.hasBOM).toBe(false);
  });
});
