/**
 * The rules in the `<style>` blocks of a `.vue` or `.html` file. postcss-html gives each node its
 * place in the whole file, and the input of a block holds the text of the block.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import postcssHtml from 'postcss-html';
import { sass } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin from '../index.js';
import customSyntax from '../syntax.js';
import { ruleOption } from './rule-option.js';

/** The SCSS parser that Stylelint users have, taken from the tree of stylelint-scss. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

const pagesDir = resolve(import.meta.dirname, '../../docs/rules');

/** Each example of the rule pages, in the indented syntax. */
const EXAMPLES = readdirSync(pagesDir).flatMap((page) =>
  [...readFileSync(resolve(pagesDir, page), 'utf8').matchAll(/^```sass\n(.*?)^```/gms)].map(
    ([, code]) => code!,
  ),
);

/** Each rule of the plugin, with its option in `recommended`, or turned on. */
const RULES = Object.fromEntries(plugin.map(({ ruleName }) => [ruleName, ruleOption(ruleName)]));

/** The part of a file before its block. It is longer than most blocks. */
const TEMPLATE = `<template>\n  <p title="é">${'text '.repeat(100)}</p>\n</template>\n\n`;

/**
 * Lints a file with each rule of the plugin.
 *
 * @param code - The text of the file
 * @param codeFilename - The name of the file
 * @param syntax - The parser
 * @returns The place and the text of each problem
 */
async function lint(code: string, codeFilename: string, syntax?: stylelint.CustomSyntax) {
  const { results } = await stylelint.lint({
    code,
    codeFilename,
    config: {
      ...(syntax ? { customSyntax: syntax } : {}),
      plugins: ['./src/index.ts'],
      rules: RULES,
    },
  });
  return results[0]!.warnings.map(({ line, column, endLine, endColumn, text }) => ({
    line,
    column,
    endLine,
    endColumn,
    text,
  }));
}

/** A language of a block: its name, the extension of its files, and the parser of a file. */
const LANGUAGES: [
  name: string,
  lang: string,
  extension: string,
  syntax: stylelint.CustomSyntax | undefined,
][] = [
  ['CSS', '', 'css', undefined],
  ['SCSS', 'scss', 'scss', postcssScss],
  ['indented Sass', 'sass', 'sass', customSyntax],
];

describe.each(LANGUAGES)('a <style> block of %s', (_name, lang, extension, syntax) => {
  const html = postcssHtml(syntax ? { [lang]: syntax } : {}) as unknown as stylelint.CustomSyntax;

  it.each(EXAMPLES)('gets the reports of a file: %s', async (example) => {
    let code: string;
    try {
      code = `${(lang === 'sass' ? example : sass.parse(example).toString()).trimEnd()}\n`;
    } catch {
      return;
    }
    const own = await lint(code, `a.${extension}`, syntax);
    if (own.some(({ text }) => text.includes('CssSyntaxError'))) return;
    for (const before of ['', TEMPLATE]) {
      const lines = before.split('\n').length;
      const open = `${before}<style${lang && ` lang="${lang}"`}>\n`;
      expect(await lint(`${open}${code}</style>\n`, 'a.vue', html)).toEqual(
        own.map((problem) => ({
          ...problem,
          line: problem.line + lines,
          endLine: problem.endLine! + lines,
        })),
      );
    }
  });
});

describe('a file with style blocks', () => {
  const html = postcssHtml({ sass: customSyntax, scss: postcssScss }) as stylelint.CustomSyntax;
  /**
   * Lints a file with style blocks.
   *
   * @param code - The text of the file
   * @returns The place and the rule of each problem
   */
  const places = async (code: string): Promise<string[]> =>
    (await lint(code, 'a.vue', html)).map(
      ({ line, column, endColumn, text }) =>
        `${line}:${column}-${endColumn} ${/\((.+)\)$/.exec(text)![1]}`,
    );

  it('reads each block by its own text', async () => {
    const code =
      '<style>\n.a > .b { top: 0 }\n</style>\n<style lang="scss">\n@debug "a";\n</style>\n' +
      '<p>b</p><style lang="sass">\n.a > .b\n  top: 1px+2px\n</style>\n';
    expect(await places(code)).toEqual([
      '5:1-12 sass/no-debug',
      '9:11-12 sass/operator-no-unspaced',
    ]);
  });

  it('reads a block that starts on the line of its tag', async () => {
    expect(await places('<p>é</p>\n<style lang="sass">@debug "a"</style>\n')).toEqual([
      '2:20-31 sass/no-debug',
    ]);
  });

  it('accepts a style attribute, and a block with no code', async () => {
    const code =
      '<p style="top: 0; margin: 1px 2px">a</p>\n<style></style>\n<style lang="sass">\n</style>\n';
    expect(await places(code)).toEqual([]);
  });

  it.each([
    ['two strings of an @import', '@import "a.css", "b", "a.css"\n'],
    ['the condition of @supports', '@supports (width: round(5.5px))\n  .a\n    top: 0\n'],
  ])('reads %s by the text of the block', async (_name, code) => {
    const own = await lint(code, 'a.sass', customSyntax);
    const block = await lint(`${TEMPLATE}<style lang="sass">\n${code}</style>\n`, 'a.vue', html);
    expect(block.map(({ column, endColumn, text }) => [column, endColumn, text])).toEqual(
      own.map(({ column, endColumn, text }) => [column, endColumn, text]),
    );
  });
});

describe('a disable comment in a block of indented Sass', () => {
  const html = postcssHtml({ sass: customSyntax }) as unknown as stylelint.CustomSyntax;
  /**
   * Lints a file, and reports each disable comment that has no effect or no description.
   *
   * @param code - The text of the file
   * @param codeFilename - The name of the file
   * @param syntax - The parser
   * @returns The line, the columns and the text of each problem
   */
  const problems = async (
    code: string,
    codeFilename: string,
    syntax: stylelint.CustomSyntax,
  ): Promise<[line: number, column: number, endColumn: number | undefined, text: string][]> => {
    const { results } = await stylelint.lint({
      code,
      codeFilename,
      config: {
        customSyntax: syntax,
        plugins: ['./src/index.ts'],
        // The rules about the form of a comment report the disable comments of these tests.
        rules: Object.fromEntries(Object.entries(RULES).filter(([name]) => !/comment/.test(name))),
        reportNeedlessDisables: true,
        reportDescriptionlessDisables: true,
      },
    });
    return results[0]!.warnings.map(({ line, column, endColumn, text }) => [
      line,
      column,
      endColumn,
      text,
    ]);
  };

  it.each([
    ['after code', '@debug "a" // stylelint-disable-line sass/no-debug -- why\n', []],
    ['after code, in a block comment', '@debug "a" /* stylelint-disable-line -- why */\n', []],
    [
      'below a line of text',
      '// The vendor needs it.\n// stylelint-disable-next-line sass/no-debug -- why\n@debug "a"\n',
      [],
    ],
    [
      'above its description',
      '// stylelint-disable-next-line sass/no-debug --\n// The vendor needs it.\n@debug "a"\n',
      [],
    ],
    [
      'of two lines',
      '/* stylelint-disable-next-line\n   sass/no-debug -- why */\n@debug "a"\n',
      [],
    ],
    [
      'for a range',
      '// The vendor needs it\n// stylelint-disable sass/no-debug -- why\n@debug "a"\n' +
        '// stylelint-enable sass/no-debug\n$Bad: 1px\n',
      ['5 sass/dollar-variable-pattern'],
    ],
    [
      'after the header of a rule',
      '.a // stylelint-disable sass/no-debug -- why\n  @debug "a"\n' +
        '  top: 0 // stylelint-enable sass/no-debug\n@debug "b"\n',
      ['4 sass/no-debug'],
    ],
    [
      'after the header of an @else',
      '@if $a == 1 // stylelint-disable-line sass/no-debug -- why\n  @debug "a"\n' +
        '@else if $a == null // stylelint-disable-line sass/at-if-no-null -- why\n  @debug "b"\n',
      ['1 Needless', '2 sass/no-debug', '4 sass/no-debug'],
    ],
    [
      'with no effect and no description',
      '.a\n  top: 1px // stylelint-disable-line sass/no-debug\n',
      ['2 Needless', '2 missing a description'],
    ],
    [
      'with no start',
      '.a\n  // why\n  // stylelint-enable sass/no-debug\n  top: 1px\n',
      ['3 CssSyntaxError'],
    ],
  ])('works %s', async (_name, code, expected) => {
    const own = await problems(code, 'a.sass', customSyntax);
    const names = own.map(
      ([line, , , text]) =>
        `${line} ${/Needless|missing a description|[\w/-]+(?=\)$)/.exec(text)?.[0] ?? text}`,
    );
    expect(names.toSorted()).toEqual(expected);

    const block = `<style lang="sass">\n${code}</style>\n`;
    const before = TEMPLATE.split('\n').length;
    const second = before + block.split('\n').length - 1;
    const moved = [before, second].flatMap((lines) =>
      own.map(([line, ...rest]) => [line + lines, ...rest]),
    );
    const isError = names.some((name) => name.includes('CssSyntaxError'));
    const found = await problems(`${TEMPLATE}${block}${block}`, 'a.vue', html);
    const byPlace = (list: unknown[][]) => list.map((entry) => entry.join(' ')).toSorted();
    // Stylelint stops at the first command with an error.
    expect(byPlace(found)).toEqual(byPlace(isError ? moved.slice(0, 1) : moved));
  });
});
