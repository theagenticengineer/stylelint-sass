import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/selector-no-bogus-combinators';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column text side`.
 *
 * @param code - The `.sass` source
 * @returns One line per report, with the text of the source that it marks and the empty side
 *
 * @example
 * ```ts
 * await reports('> .a\n  b: c\n'); // ['1:1 > before']
 * ```
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  const { warnings, parseErrors, invalidOptionWarnings } = results[0]!;
  expect([...parseErrors, ...invalidOptionWarnings]).toEqual([]);
  return warnings.map(({ line, column, endColumn, text }) => {
    const marked = code.split('\n')[line - 1]!.slice(column - 1, endColumn! - 1);
    return `${line}:${column} ${marked} ${/(\S+) it /.exec(text)?.[1] ?? text}`;
  });
}

describe(RULE, () => {
  it.each<[string, string, string[]]>([
    ['a leading >', '> .a\n  b: c\n', ['1:1 > before']],
    ['a leading +', '+ .a\n  b: c\n', ['1:1 + before']],
    ['a leading ~', '~ .a\n  b: c\n', ['1:1 ~ before']],
    ['a trailing combinator', '.a >\n  b: c\n', ['1:4 > after']],
    ['a trailing combinator with no space', '.a>\n  b: c\n', ['1:3 > after']],
    ['one after an attribute', '[a="]"] >\n  b: c\n', ['1:9 > after']],
    ['one after a string', '.a:foo(")") >\n  b: c\n', ['1:13 > after']],
    ['one after an escape', '.a\\) >\n  b: c\n', ['1:6 > after']],
    ['a combinator alone', '>\n  b: c\n', ['1:1 > before']],
    ['a combinator on each side', '> .a +\n  b: c\n', ['1:1 > before', '1:6 + after']],
    ['one selector of a list', '.a, > .b\n  b: c\n', ['1:5 > before']],
    ['a list on two lines', '.a ~,\n.b\n  b: c\n', ['1:4 ~ after']],
    ['a comment before it', '/* x */\n> .a\n  b: c\n', ['2:1 > before']],
    ['a comment after it', '.a > /* + */\n  b: c\n', ['1:4 > after']],
    ['an interpolation after it', '$s: ".a"\n> #{$s}\n  b: c\n', ['2:1 > before']],
    ['an interpolation before it', '$s: ".a"\n#{$s} >\n  b: c\n', ['2:7 > after']],
    ['a remainder in an interpolation', '> .a-#{5 % 3}\n  b: c\n', ['1:1 > before']],
    ['the parent selector after it', '.x\n  > &\n    b: c\n', ['2:3 > before']],
    ['the parent selector before it', '.x\n  & >\n    b: c\n', ['2:5 > after']],
    ['the parent selector at the end', '.x\n  > .y &\n    b: c\n', ['2:3 > before']],
    ['the parent selector in a mixin', '=m\n  > &\n    b: c\n.x\n  +m\n', ['2:3 > before']],
    ['a trailing one in a mixin', '=m\n  .a >\n    b: c\n.x\n  +m\n', ['2:6 > after']],
    ['a leading one in @media', '@media print\n  > .a\n    b: c\n', ['2:3 > before']],
    ['a leading one in @if', '@if true\n  > .a\n    b: c\n', ['2:3 > before']],
    ['a leading one in @scope', '@scope (.x)\n  > .a\n    b: c\n', ['2:3 > before']],
    ['a leading one in @at-root', '.x\n  @at-root\n    > .a\n      b: c\n', ['3:5 > before']],
    ['a leading one after @at-root', '.x\n  @at-root > .a\n    b: c\n', ['2:12 > before']],
    ['@at-root of a mixin', '=m\n  @at-root > .a\n    b: c\n.x\n  +m\n', ['2:12 > before']],
    [
      'a query that takes the rules out',
      '.x\n  @at-root (without: rule)\n    > .a\n      b: c\n',
      ['3:5 > before'],
    ],
    ['a nested rule below it', '> .a\n  .b\n    b: c\n', ['1:1 > before']],
    ['a pseudo-class below it', '> .a\n  &:hover\n    b: c\n', ['1:1 > before']],
    ['a nested @at-root with &', '> .a\n  @at-root\n    & .z\n      b: c\n', ['1:1 > before']],
    ['two rules below it', '> .a\n  .b\n    b: c\n  .d\n    b: c\n', ['1:1 > before']],
    ['the parent alone below it', '.a >\n  &\n    b: c\n', ['1:4 > after']],
    ['the parent at the end below it', '.a >\n  .z &\n    b: c\n', ['1:4 > after']],
    ['two in a row', '.a >\n  > .b\n    b: c\n', ['2:3 > before']],
    ['two in a row in a list', '.a >\n  .b, + .c\n    b: c\n', ['2:7 + before']],
    ['two in a row in a list above', '.a, .z >\n  > .b\n    b: c\n', ['2:3 > before']],
    ['two in a row around &', '.a >\n  & > .b\n    b: c\n', ['2:5 > before']],
    ['two in a row before &', '> .a\n  .z + &\n    b: c\n', ['2:6 + after']],
    ['a declaration of a nested property', '> .a\n  font:\n    size: 1px\n', ['1:1 > before']],
    ['a custom property', '> .a\n  --b: c\n', ['1:1 > before']],
    ['a comment that reaches the CSS', '> .a\n  /* c */\n', ['1:1 > before']],
    ['a declaration in @if', '.a >\n  @if true\n    b: c\n', ['1:4 > after']],
    ['an at-rule of CSS', '.a >\n  @foo x\n', ['1:4 > after']],
    ['an extend', '.b\n  b: c\n.a >\n  @extend .b\n', ['3:4 > after']],
    ['a mixin that writes', '=m\n  b: c\n> .a\n  +m\n', ['3:1 > before']],
    ['a mixin with content', '=m\n  @content\n> .a\n  +m\n    b: c\n', ['3:1 > before']],
    ['a placeholder in a list', '.a, > %b\n  b: c\n', ['1:5 > before']],
    ['a list with a placeholder around it', '%p, .a\n  .b >\n    c: d\n', ['2:6 > after']],
    ['a trailing one after & at the root', '& >\n  b: c\n', ['1:3 > after']],
    ['& in :not()', '.a\n  > *:not(&__b)\n    c: d\n', ['2:3 > before']],
    ['& in :has()', '.a\n  > *:has(&)\n    c: d\n', ['2:3 > before']],
    ['& in :has() of :not()', '.a\n  > *:not(:has(&))\n    c: d\n', ['2:3 > before']],
    ['& in :nth-child()', '.a\n  > *:nth-child(2 of &)\n    c: d\n', ['2:3 > before']],
    ['& in :not() of a mixin', '=m\n  > *:not(&)\n    c: d\n.a\n  +m\n', ['2:3 > before']],
    ['a leading one around & in :not()', '> .a\n  .b:not(&)\n    c: d\n', ['1:1 > before']],
    [
      'a leading one around & first in :not()',
      '> .a\n  .b:not(& .e)\n    c: d\n',
      ['1:1 > before'],
    ],
    ['a leading one around & and :not(&)', '> .a\n  .b:not(&) &\n    c: d\n', ['1:1 > before']],
    ['a trailing one around & in :not()', '.a >\n  .b:not(&)\n    c: d\n', ['1:4 > after']],
    ['a trailing one around & in :has()', '.a >\n  .b:has(.e &)\n    c: d\n', ['1:4 > after']],
    ['two in a row before & in :not()', '> .a\n  .b:not(.e > &)\n    c: d\n', ['2:13 > after']],
    ['two in a row in :has()', '> .a\n  .b:has(> &)\n    c: d\n', ['2:10 > after']],
    ['two in a row after & in :not()', '.a >\n  .b:not(& > .e)\n    c: d\n', ['2:12 > before']],
    ['a selector beside & around a leading one', '> .a\n  & + .b\n    c: d\n', ['1:1 > before']],
    ['& in the text of a pseudo-class', '> .a\n  .b:foo(&)\n    c: d\n', ['1:1 > before']],
  ])('reports %s', async (_name, code, expected) => {
    expect(compile(sass1, code).ids).toContain('bogus-combinators');
    expect(compile(sass2, code).error).toBeDefined();
    expect(await reports(code)).toEqual(expected);
  });

  it.each<[string, string, string[]]>([
    ['a leading one in :not()', '.a:not(> .b)', ['1:8 > before']],
    ['a leading one in :is()', '.a:is(.b, + .c)', ['1:11 + before']],
    ['a leading one in :where()', '.a:where(~ .b)', ['1:10 ~ before']],
    ['a leading one in :matches()', '.a:matches(> .b)', ['1:12 > before']],
    ['a leading one in :-moz-any()', '.a:-moz-any(> .b)', ['1:13 > before']],
    ['a leading one in :current()', ':current(> .b)', ['1:10 > before']],
    ['a leading one in :host()', ':host(> .b)', ['1:7 > before']],
    ['a leading one in :host-context()', ':host-context(> .b)', ['1:15 > before']],
    ['a leading one in ::-x-slotted()', '.a::-x-slotted(> .b)', ['1:16 > before']],
    ['a leading one behind a long prefix', '.a:-webkit-host-context(> .b)', ['1:25 > before']],
    ['a leading one in ::slotted()', '.a::slotted(> .b)', ['1:13 > before']],
    ['a leading one in :nth-child()', '.a:nth-child(2n + 1 of > .b)', ['1:24 > before']],
    ['a trailing one in :nth-last-child()', '.a:nth-last-child(2 of .b >)', ['1:27 > after']],
    ['a trailing one in :not()', '.a:not(.b >)', ['1:11 > after']],
    ['a trailing one in :has()', '.a:has(> .b >)', ['1:13 > after']],
    ['a leading one in :is() of :has()', '.a:has(:is(> .b))', ['1:12 > before']],
    ['one alone in :not()', '.a:not(>)', ['1:8 > before']],
    ['an interpolation in :not()', '.a:not(> #{".b"})', ['1:8 > before']],
  ])('reports %s', async (_name, selector, expected) => {
    const code = `${selector}\n  b: c\n`;
    expect(compile(sass1, code).ids).toContain('bogus-combinators');
    expect(compile(sass2, code).error).toBeDefined();
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a combinator between two selectors', '.a > .b + .c ~ .d\n  b: c\n'],
    ['a leading one in a rule', '.x\n  > .a, + .b\n    b: c\n'],
    ['a leading one in @media of a rule', '.x\n  @media print\n    > .a\n      b: c\n'],
    ['a leading one in @if of a rule', '.x\n  @if true\n    > .a\n      b: c\n'],
    ['a leading one in a mixin', '=m\n  > .a\n    b: c\n.x\n  +m\n'],
    ['a leading one in @media of a mixin', '=m\n  @media print\n    > .a\n      b: c\n.x\n  +m\n'],
    ['a leading one in a content block', '=m\n  .x\n    @content\n+m\n  > .a\n    b: c\n'],
    ['a leading one in @at-root of a selector', '.x\n  @at-root .y\n    > .a\n      b: c\n'],
    ['a query that keeps the rules', '.x\n  @at-root (without: media)\n    > .a\n      b: c\n'],
    ['a leading one with :not() in a rule', '.x\n  > .a:not(.c)\n    b: c\n'],
    ['the parent selector first', '.x\n  & > .a\n    b: c\n'],
    ['the parent selector after @at-root', '.x\n  @at-root & > .a\n    b: c\n'],
    ['the parent selector in an interpolation', '.x\n  @at-root #{&} > .a\n    b: c\n'],
    ['the parent selector last', '.x\n  .y > &\n    b: c\n'],
    ['a trailing one with nested rules', '.a >\n  .b\n    b: c\n  .d\n    b: c\n'],
    ['a trailing one with a nested &', '.a >\n  & .b\n    b: c\n'],
    ['a trailing one with & alone', '.a >\n  &\n    .b\n      b: c\n'],
    ['a trailing one with & between', '.a >\n  .z & .y\n    b: c\n'],
    ['a trailing one in @media', '.a >\n  @media print\n    .b\n      b: c\n'],
    ['a trailing one with a mixin', '=m\n  .b\n    b: c\n.a >\n  +m\n'],
    ['a trailing one with a content block', '=m\n  .b\n    @content\n.a >\n  +m\n    b: c\n'],
    [
      'a rule that a mixin puts between two',
      '=m\n  .b\n    @content\n.a >\n  +m\n    > .d\n      b: c\n',
    ],
    ['a placeholder around a mixin', '=m\n  @content\n> %a\n  +m\n    .b\n      b: c\n'],
    ['a trailing one with a variable', '.a >\n  $x: 1\n  .b\n    b: $x\n'],
    ['a trailing one with a silent comment', '.a > // c\n  // d\n  .b\n    b: c\n'],
    ['a trailing one with a font', '.a >\n  @font-face\n    src: a\n  .b\n    b: c\n'],
    ['a trailing one with a mixin inside', '.a >\n  =m\n    b: c\n  .b\n    +m\n'],
    ['a leading one with & at the end', '> .a\n  .z &\n    b: c\n'],
    ['a leading one with @at-root', '> .a\n  @at-root .z\n    b: c\n'],
    ['a rule that writes nothing', '> .a\n  $x: 1\n'],
    ['a message', '> .a\n  @if false\n    @warn "x"\n    @error "x"\n    @debug "x"\n'],
    ['a function', '.a >\n  @function f()\n    @return 1\n  .b\n    b: f()\n'],
    ['a variable of a module', '@use "m"\n.a >\n  m.$a: 1\n  .b\n    b: c\n'],
    ['the content of a mixin', '=m\n  .a >\n    @content\n+m\n  .b\n    b: c\n'],
    ['a placeholder with &', '> %a\n  & .b\n    b: c\n'],
    ['a pseudo-element', '.a::is(> .b)\n  b: c\n'],
    ['a quote in a string', '.a:foo("\\"), >") .b\n  b: c\n'],
    ['a string in a string', '.a:foo("#{"), >"}") .b\n  b: c\n'],
    ['a placeholder', '> %a\n  b: c\n.b\n  @extend %a\n'],
    ['a list of placeholders', '> %a, + %c\n  b: c\n'],
    ['a rule in a placeholder', '> %a\n  .b\n    b: c\n'],
    ['a leading one around & in :has()', '> .a\n  .b:has(&)\n    c: d\n'],
    ['a leading one around & in :has() of :not()', '> .a\n  .b:not(:has(&))\n    c: d\n'],
    ['a leading one around & at the end of :not()', '> .a\n  .b:not(.e &)\n    c: d\n'],
    ['a trailing one around & first in :not()', '.a >\n  .b:not(& .e)\n    c: d\n'],
    ['& in the text of a pseudo-class', '.a\n  > *:foo(:not(&))\n    c: d\n'],
    ['a leading one in :has()', '.a:has(> .b, + .c)\n  b: c\n'],
    ['a leading one in :has() of :not()', '.a:not(:has(> .b))\n  b: c\n'],
    ['the text of another pseudo-class', '.a:foo(> .b):global(:not(> .c))\n  b: c\n'],
    ['the sign of :nth-child()', '.a:nth-child(+2n + 1)\n  b: c\n'],
    ['an attribute', '[a=">"] .b[c="] >"]\n  b: c\n'],
    ['a string in a pseudo-class', '.a:foo(") >") .b\n  b: c\n'],
    ['an escape', '.a\\> .b\n  b: c\n'],
    ['a trailing escape', '.a .b\\>\n  b: c\n'],
    ['an interpolation that holds one', '$s: ".a >"\n#{$s} .b\n  b: c\n'],
    ['the steps of keyframes', '@keyframes k\n  from, 50%\n    b: c\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) {
      const { error, texts } = compile(sass, code);
      expect({ error, texts }).toEqual({ error: undefined, texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  // Dart Sass 2 writes a selector that the browser drops, with no warning.
  it.each([
    ['a leading one', '> .a\n  @media print\n    b: c\n', '> .a {', ['1:1 > before']],
    ['a trailing one', '.a >\n  @media print\n    b: c\n', '.a > {', ['1:4 > after']],
    ['one above a rule', '.a >\n  .b\n    b: c\n  d: e\n', '.a > {', ['1:4 > after']],
  ])('reports %s that Sass writes with no warning', async (_name, code, css, expected) => {
    const { css: written, texts } = compile(sass2, code);
    expect(written).toContain(css);
    expect(texts).toEqual([]);
    expect(await reports(code)).toEqual(expected);
  });

  // Sass 1 drops these with no warning, and Sass 2 stops.
  it.each([
    ['two in a row on a placeholder', '.a ~\n  + %p\n    b: c\n', ['2:3 + before']],
    ['one in a rule that writes nothing', '.a:not(> .b)\n  $x: 1\n', ['1:8 > before']],
  ])('reports %s', async (_name, code, expected) => {
    expect(compile(sass2, code).error).toBeDefined();
    expect(await reports(code)).toEqual(expected);
  });

  it('accepts a trailing one with a nested @import', async () => {
    const code = '.a >\n  @import "m"\n';
    const { css, error, ids } = compile(sass2, code, '.b\n  b: c\n');
    expect({ css, error, ids }).toEqual({ css: '.a > .b {\n  b: c;\n}', ids: ['import'] });
    expect(await reports(code)).toEqual([]);
  });

  it('reads deep lists', async () => {
    const list = Array.from({ length: 12 }, (_, i) => `.a${i}`).join(', ');
    const lines = Array.from({ length: 9 }, (_, depth) => `${'  '.repeat(depth)}${list}\n`);
    expect(await reports(`> .b\n  c: d\n${lines.join('')}${'  '.repeat(9)}b: c\n`)).toEqual([
      '1:1 > before',
    ]);
  });

  it.each([
    ['an extend in a placeholder', '.b\n  b: c\n> %a\n  @extend .b\n'],
    ['the parent selector in an interpolation', '.a >\n  #{&}\n    b: c\n'],
    ['& in :not() inside a placeholder', '%p\n  > .b:not(&)\n    c: d\n'],
    ['a longer selector with & in :not()', '%p\n  ~ .t:not(&:hover)\n    c: d\n'],
    ['a mixin with no rule around its block', '=m\n  @content\n+m\n  > .a\n    b: c\n'],
    ['a mixin after a trailing one', '=m\n  b: c\n.a >\n  +m\n'],
    ['a mixin that writes beside its block', '=m\n  b: c\n  @content\n> .a\n  +m\n    $x: 1\n'],
  ])('gives no report on %s, a limit', async (_name, code) => {
    expect(compile(sass1, code).ids).toContain('bogus-combinators');
    expect(compile(sass2, code).error).toBeDefined();
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a mixin of placeholders', '=m\n  %p\n    b: c\n> .a\n  +m\n', ['4:1 > before']],
    ['a placeholder in :is()', '> .b:is(%p)\n  c: d\n', ['1:1 > before']],
    [
      'two that meet and write nothing',
      '.a\n  .z + & +\n    + .b\n      $x: 1\n',
      ['3:5 + before'],
    ],
  ])('reports %s, a limit', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it('gives no report on a placeholder that another rule extends, a limit', async () => {
    const code = '> %a\n  b: c\n.b\n  @extend %a\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code)).toEqual({ css: '> .b {\n  b: c;\n}', ids: [], texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('reads a rule with a long body and long lists', async () => {
    const body = '  b: c\n'.repeat(130_000);
    expect(await reports(`> .a\n${body}`)).toEqual(['1:1 > before']);
    const list = (write: (i: number) => string) => Array.from({ length: 300 }, (_, i) => write(i));
    const code = `${list((i) => `.a${i} +`).join(', ')}\n  ${list((i) => `.b${i}`).join(', ')}\n    c: d\n`;
    expect(await reports(code)).toEqual([]);
  }, 60_000);

  it('leaves two combinators in one selector to the parser', async () => {
    const { results } = await stylelint.lint({ code: '.a > > .b\n  b: c\n', config });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual(['CssSyntaxError']);
    expect(compile(sass2, '.a > > .b\n  b: c\n').error).toBeDefined();
  });

  it('names the combinator and its empty side', async () => {
    const { results } = await stylelint.lint({ code: '> .a +\n  b: c\n', config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected combinator ">". Write a selector before it (${RULE})`,
      `Unexpected combinator "+". Write a selector after it (${RULE})`,
    ]);
  });

  it('accepts a leading one around the block of a mixin that writes placeholders', async () => {
    const code = '=m\n  @content\n> .a\n  +m\n    %p\n      b: c\n    @at-root .z\n      b: c\n';
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code)).toEqual({ css: '.z {\n  b: c;\n}', ids: [], texts: [] });
    }
    expect(await reports(code)).toEqual([]);
  });

  it('reports a leading one around the block of a mixin with a rule', async () => {
    const code = '=m\n  @content\n> .a\n  +m\n    .b\n      b: c\n';
    expect(compile(sass1, code).ids).toContain('bogus-combinators');
    expect(compile(sass2, code).error).toBeDefined();
    expect(await reports(code)).toEqual(['3:1 > before']);
  });
});

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

/** Reads SCSS with the nodes of sass-parser. */
const sassParserScss = {
  parse: (css: string | { toString(): string }, options?: object) =>
    scss.parse(css.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

describe(`${RULE} in a file with braces`, () => {
  /**
   * Lists the reports as `line:column`.
   *
   * @param code - The text of the file
   * @param syntax - The parser, or `undefined` for PostCSS
   * @param codeFilename - The name of the file
   * @returns The place of each report
   */
  const places = async (
    code: string,
    syntax?: stylelint.CustomSyntax,
    codeFilename?: string,
  ): Promise<string[]> => {
    const plain = { plugins: config.plugins, rules: config.rules };
    const { results } = await stylelint.lint({
      code,
      ...(codeFilename ? { codeFilename } : {}),
      config: syntax ? { ...plain, customSyntax: syntax } : plain,
    });
    const { warnings, parseErrors } = results[0]!;
    expect(parseErrors).toEqual([]);
    expect(warnings.filter(({ rule }) => rule !== RULE)).toEqual([]);
    return warnings.map(({ line, column }) => `${line}:${column}`);
  };

  const CSS: [name: string, code: string, expected: string[]][] = [
    ['a line break after it', '.a >\n.b { top: 0 }', []],
    ['a line break before it', '.a\n> .b { top: 0 }', []],
    ['a list on two lines', '.a >\n  .b,\n.c { top: 0 }', []],
    ['an empty line', '.a +\n\n.b { top: 0 }', []],
    ['a Windows line break', '.a >\r\n.b { top: 0 }', []],
    ['a line break in a pseudo-class', '.a:is(.b >\n .c) { top: 0 }', []],
    ['a comment on its line', '.a > /* { + */\n.b { top: 0 }', []],
    ['a comment on the next line', '.a >\n/* > */\n.b { top: 0 }', []],
    ['a brace in a string', '[a="{"] >\n.b { top: 0 }', []],
    ['an escaped brace', '.a\\{ >\n.b { top: 0 }', []],
    ['a block with a selector on its line', '.a { .b >\n.c { top: 0 } }', []],
    ['a block with no space', '.a>\n.b{top:0}', []],
    ['an empty block', '.a >\n.b {}', []],
    ['a comment first in the block', '.a >\n.b { /* c */ top: 0 }', []],
    ['a trailing one', '.a\n> { top: 0 }', ['2:1']],
    ['a trailing one after a string', '[a="{"]\n> { top: 0 }', ['2:1']],
    ['a trailing one after an escape', '.a\\{\n> { top: 0 }', ['2:1']],
    ['a trailing one before a block', '.a >{top: 0}', ['1:4']],
    ['a leading one', '>\n.a { top: 0 }', ['1:1']],
    ['a leading one on the second line', '.a,\n> .b { top: 0 }', ['2:1']],
    ['a trailing one in :not()', '.a\n.c:not(.b >) { top: 0 }', ['2:11']],
    ['a byte order mark', '\uFEFF> .b { top: 0 }', ['1:1']],
    ['a byte order mark on the first line', '\uFEFF.a { top: 0 }\n> .b { top: 0 }', ['2:1']],
    ['a byte order mark beside valid rules', '\uFEFF.a >\n.b { top: 0 }\n.c > .d {}', []],
  ];
  const SCSS: typeof CSS = [
    ['a // comment on its line', '.a > // { + x\n.b { top: 0 }', []],
    ['a // comment on the next line', '.a >\n// >\n.b { top: 0 }', []],
    ['an interpolation', '.a#{"{"} >\n.b { top: 0 }', []],
    ['an interpolation in a string', '[a="#{"\\"{"}"] >\n.b { top: 0 }', []],
    ['a trailing one before a // comment', '.a\n> // x\n{ top: 0 }', ['2:1']],
    ['a // comment in the block', '.a > {\n  // x\n  .b { top: 0 }\n}', []],
    ['a // comment after the brace', '.a > { // x\n  .b { top: 0 }\n}', []],
    ['a // comment after a rule', '.a > {\n  .b { top: 0 } // x\n}', []],
    ['a // comment in @media', '.a > {\n  @media print {\n    // x\n    .b { top: 0 }\n  }\n}', []],
    ['a // comment beside a variable', '> .a { // x\n  $b: 1;\n}', []],
    ['a /* */ comment in the block', '.a > {\n  /* x */\n  .b { top: 0 }\n}', ['1:4']],
    ['@at-root with a selector', '.p { @at-root .q { > .a { top: 0 } } }', []],
    ['@at-root with a selector on its line', '.p { @at-root .q\n{ > .a { top: 0 } } }', []],
    ['@at-root with an interpolation', '.p { @at-root #{"{ >"} { > .a, > .b { top: 0 } } }', []],
    ['@at-root in a trailing one', '.a > { @at-root .y { top: 0 } }', []],
    ['@at-root with &', '.a { @at-root & > .y { top: 0 } }', []],
    ['@at-root with a query', '.a { @at-root (without: media) { > .y { top: 0 } } }', []],
    ['a leading one after @at-root', '.p { @at-root > .a { top: 0 } }', ['1:15']],
    ['a leading one after @at-root in a list', '.p { @at-root .b,\n> .a { top: 0 } }', ['2:1']],
    ['a leading one around @at-root with &', '> .a { @at-root &:hover { top: 0 } }', ['1:1']],
    ['a trailing one after @at-root', '.p { @at-root .a > { top: 0 } }', ['1:18']],
    ['one in :not() after @at-root', '.p { @at-root .a:not(> .b) { top: 0 } }', ['1:22']],
    ['a leading one in @at-root', '.p { @at-root { > .a { top: 0 } } }', ['1:17']],
    [
      'a query that takes the rules out',
      '.p { @at-root (without: rule) { > .a { top: 0 } } }',
      ['1:33'],
    ],
    ['> & in a rule', '.a { > & { top: 0 } }', ['1:6']],
  ];
  // CSS nesting puts the parent before a relative selector, also with `&`.
  const NESTING: typeof CSS = [
    ['> & in a rule', '.a { > & { top: 0 } }', []],
    ['> with & later', '.a { > .b & { top: 0 } }', []],
    ['> & in > .b', '.a { > .b { > & { top: 0 } } }', []],
    ['a leading one in @media of a rule', '.a { @media print { > .b { top: 0 } } }', []],
    ['a leading one in @scope', '@scope (.a) { > .b { top: 0 } }', []],
    ['a leading one in @scope in capitals', '@SCOPE (.a) { > .b { top: 0 } }', []],
    ['a leading one at the root', '> .b { top: 0 }', ['1:1']],
    ['a leading one in @media', '@media print { > .b { top: 0 } }', ['1:16']],
    ['a trailing one in a rule', '.a { .b > { top: 0 } }', ['1:9']],
    ['a trailing one around a rule', '.a > { .b { top: 0 } }', ['1:4']],
    ['a trailing one after &', '.a { & > { top: 0 } }', ['1:8']],
    ['a leading one in :not()', '.a { .b:not(> .c) { top: 0 } }', ['1:13']],
  ];

  it.each(CSS)('reads %s in CSS', async (_name, code, expected) => {
    expect(await places(code)).toEqual(expected);
  });

  it.each([...CSS, ...NESTING])('reads %s in a .css file', async (_name, code, expected) => {
    expect(await places(code, undefined, 'a.css')).toEqual(expected);
  });

  it('reads a file with the ending .CSS as CSS', async () => {
    expect(await places('.a { > & { top: 0 } }', undefined, 'A.CSS')).toEqual([]);
  });

  it('reads a .scss file as Sass', async () => {
    expect(await places('.a { > & { top: 0 } }', postcssScss, 'a.scss')).toEqual(['1:6']);
  });

  it.each(NESTING.filter(([name]) => !name.includes('@scope')))(
    'agrees with the CSS parser of Dart Sass on %s',
    (_name, code, expected) => {
      const { error, texts } = compile(sass2, code, undefined, 'css');
      expect(texts).toEqual([]);
      expect(error !== undefined).toBe(expected.length > 0);
    },
  );

  // Sass reads the text of an interpolation as a selector, and `.a{` is none.
  it.each(SCSS.filter(([name]) => !name.includes('interpolation')))(
    'agrees with Dart Sass on %s in SCSS',
    (_name, code, expected) => {
      const { error, texts } = compile(sass2, code, undefined, 'scss');
      expect(texts).toEqual([]);
      expect(error !== undefined).toBe(expected.length > 0);
    },
  );

  it.each([...CSS, ...SCSS])('reads %s in postcss-scss', async (_name, code, expected) => {
    expect(await places(code, postcssScss)).toEqual(expected);
  });

  it.each([...CSS, ...SCSS])('reads %s in SCSS of sass-parser', async (_name, code, expected) => {
    expect(await places(code, sassParserScss)).toEqual(expected);
  });
});
