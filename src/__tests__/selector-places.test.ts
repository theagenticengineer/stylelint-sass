/**
 * The place of a report in a selector with a line break, a comment or more than one space in a row.
 * A core rule counts characters in the selector, and Stylelint turns the count into a place.
 */
import { createRequire } from 'node:module';
import type { Rule, Syntax } from 'postcss';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import recommended from '../recommended.js';
import customSyntax from '../syntax.js';
import { compile, sass1, sass2 } from './dart-sass.js';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as Syntax;

/** Core rules that report a part of a selector. */
const RULES = {
  'selector-class-pattern': '^x',
  'selector-type-no-unknown': true,
  'selector-pseudo-class-no-unknown': true,
  'selector-pseudo-element-no-unknown': true,
  'selector-id-pattern': '^x',
  'selector-max-id': 0,
} as const;

/**
 * Lints a text with the rules above.
 *
 * @param code - The text
 * @param syntax - The syntax that reads it
 * @returns The place and the rule of each report
 */
async function lint(code: string, syntax: Syntax): Promise<string[]> {
  const config = { customSyntax: syntax, rules: RULES } as stylelint.Config;
  const { results } = await stylelint.lint({ code, config });
  return results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, rule }) =>
      `${line}:${column}-${endLine}:${endColumn} ${rule}`,
  );
}

describe('a report in a selector', () => {
  it.each([
    ['one space', '.x .d', 1],
    ['a selector on three lines', '.x:is(\n  .x,\n  .d)', 1],
    ['a list with an indent', '.x,\n  .d', 1],
    ['a list with no indent', '.x,\n.d', 1],
    ['spaces', '.x   .d', 1],
    ['a comment', '.x /* .e */ .d', 1],
    ['a comment that touches a class', '.x/* a */.d', 1],
    ['a space before the comma', '.x , .d', 1],
    ['no space after the comma', '.x,.d', 1],
    ['no space at a combinator', '.x>.d', 1],
    ['spaces after a combinator', '.x >   zzz', 1],
    ['a part with two reports', '.x  #d', 2],
    ['a pseudo-class', '.x  :zz', 1],
    ['a pseudo-element', '.x  ::zz', 1],
    ['a string with spaces', '.x[a="b   c"]   .d', 1],
    ['a trailing comment', '.x   .d // a', 1],
    ['a comment at a combinator', '.x/* a */>/* .e */.d', 1],
    ['a comment in parentheses', '.x:is(/* .e */.d/* b */)', 1],
    ['a comment before a comma', '.x/* a */,\n.d', 1],
    ['a comment on two lines', '.x /* a\n .e */ .d', 1],
    ['an interpolation', '#{".x"}   .d', 0],
  ])('has the place of SCSS: %s', async (_name, selector, count) => {
    const sass = `${selector}\n  top: 0\n`;
    const scss = `${selector}\n{ top: 0; }\n`;
    for (const version of [sass1, sass2]) expect(compile(version, sass).css).toContain('top: 0');
    const places = await lint(sass, customSyntax);
    expect(places).toHaveLength(count);
    expect(places).toEqual(await lint(scss, postcssScss));
  });

  // postcss-scss turns the comment into a block comment, which moves the place two columns.
  it('has its place after the comment of a line', async () => {
    const places = ['2:1-2:3 selector-class-pattern'];
    expect(await lint('.x, // a, .e\n.d\n  top: 0\n', customSyntax)).toEqual(places);
  });

  it('has its place in a nested rule, a percentage and a file with a byte order mark', async () => {
    const code =
      '.x\n  &  .d\n    top: 0\n@keyframes x\n  0%,\n  50%\n    top: 0\n.x   .e\n  top: 0\n';
    const places = ['2:6-2:8 selector-class-pattern', '8:6-8:8 selector-class-pattern'];
    expect(await lint(code, customSyntax)).toEqual(places);
    expect(await lint(`\uFEFF${code}`, customSyntax)).toEqual(places);
  });

  it('has its place in an at-rule and in a list of keyframes', async () => {
    const rules = { ...RULES, 'keyframe-selector-notation': 'percentage' };
    const places = async (code: string, syntax: Syntax) => {
      const config = { customSyntax: syntax, rules } as stylelint.Config;
      const { results } = await stylelint.lint({ code, config });
      return results[0]!.warnings.map(({ line, column }) => `${line}:${column}`).sort();
    };
    const sass = '@media print\n  .x   .d\n    top: 0\n@keyframes x\n  0%  ,  from\n    top: 0\n';
    const scss =
      '@media print {\n  .x   .d {\n top: 0 }}\n@keyframes x { 0%  ,  from { top: 0 }}\n';
    expect(await places(sass, customSyntax)).toEqual(['2:8', '5:10']);
    expect(await places(scss, postcssScss)).toEqual(['2:8', '4:23']);
  });

  it.each(['.a,, .b,, .c', '.a, /* b */, .c,\n\n, .d'])(
    'is no false one in a selector that Sass accepts: %s',
    async (selector) => {
      const code = `${selector}\n  top: 0\n`;
      for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
      const rules = {
        ...recommended.rules,
        'no-duplicate-selectors': true,
      } as stylelint.Config['rules'];
      const config = { customSyntax, plugins: ['./src/index.ts'], rules };
      const { results } = await stylelint.lint({ code, config });
      expect(results[0]!.warnings.map(({ text }) => text)).toEqual([]);
    },
  );

  it('names the place after an empty item of a list', async () => {
    expect(await lint('.x,, .d\n  top: 0\n', customSyntax)).toEqual([
      '1:6-1:8 selector-class-pattern',
    ]);
  });

  it('has its place in a style block', async () => {
    const block = '<style lang="sass">\n.x,\n  .d\n  top: 0\n</style>\n';
    const places = ['3:3-3:5 selector-class-pattern', '8:3-8:5 selector-class-pattern'];
    expect(await lint(block + block, postcssHtml({ sass: customSyntax }))).toEqual(places);
  });

  it('obeys a disable comment on the line of the class', async () => {
    const comment = '// stylelint-disable-line selector-class-pattern';
    expect(await lint(`.x,\n  .d ${comment}\n  top: 0\n`, customSyntax)).toEqual([]);
    expect(await lint(`.d, ${comment}\n.x\n  top: 0\n`, customSyntax)).toEqual([]);
    const block = '/* stylelint-disable-line selector-class-pattern */';
    expect(await lint(`.x ${block} .d\n  top: 0\n`, customSyntax)).toEqual([]);
    const range = '/* stylelint-disable selector-class-pattern */';
    expect(await lint(`.x ${range} .d\n  top: 0\n`, customSyntax)).toEqual([]);
  });
});

describe('the raw selector', () => {
  /**
   * Reads the raw selector of the first rule.
   *
   * @param code - A file
   * @returns The raw selector, if the rule has one
   */
  const raw = (code: string) => (customSyntax.parse(code).first as Rule).raws.selector;

  it('holds the source text, with a space for each character of a // comment', () => {
    expect(raw('.x   .d/* a */, // b\n.e\n  top: 0\n')).toEqual({
      value: '.x .d, .e',
      raw: '.x   .d/* a */,     \n.e',
    });
  });

  it('holds no comment after the selector, and no comment for Stylelint', () => {
    expect(raw('.x   .d /* a */\n  top: 0\n')!.raw).toBe('.x   .d');
    expect(raw('.x /* stylelint-disable-line */ .d\n  top: 0\n')!.raw).toBe(
      `.x${' '.repeat(30)}.d`,
    );
    expect(raw('.x /*lint-enable*/ .d\n  top: 0\n')!.raw).toBe(`.x${' '.repeat(17)}.d`);
  });

  it.each(['not-disabled', '.btn-disable', 'see stylelint-disable'])(
    'holds the comment "%s", which is no command',
    (text) => {
      const selector = `.x /* ${text} */ .d`;
      expect(raw(`${selector}\n  top: 0\n`)!.raw).toBe(selector);
    },
  );

  it('holds the space of an escape at the end', () => {
    expect(raw('.x\\ \n  top: 0\n')).toBeUndefined();
    expect(raw('.x   .d\\  // a\n  top: 0\n')!.raw).toBe('.x   .d\\ ');
  });

  it('leaves out the comma of an empty item, as Sass does', () => {
    expect(raw('.x,, .d\n  top: 0\n')!.raw).toBe('.x , .d');
    expect(raw('.x,, .d,, .e\n  top: 0\n')!.raw).toBe('.x , .d , .e');
    expect(raw('.x,  \\g, .d\n  top: 0\n')!.raw).toBe('.x,  \\g, .d');
    expect(raw(':is(.x),, .d\n  top: 0\n')!.raw).toBe(':is(.x) , .d');
    expect(raw('.x   :foo(a,,b)[a=",,"]\n  top: 0\n')!.raw).toBe('.x   :foo(a,,b)[a=",,"]');
  });

  it('is absent when the selector is the source text, as in PostCSS', () => {
    expect(raw('.x .d, .e > .f\n  top: 0\n')).toBeUndefined();
  });
});
