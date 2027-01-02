import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { scss } from 'sass-parser';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/function-no-missing-interpolation-in-custom-property';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn name | property`.
 *
 * @param code - The text of the file
 * @param syntax - The parser
 * @returns One line per report
 */
async function reports(code: string, syntax = customSyntax): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { ...config, customSyntax: syntax } });
  return results[0]!.warnings.map(({ line, column, endColumn, text }) => {
    const [, name, property] =
      /^Expected function "(.+)" to be interpolated when using it with (.+) \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${name} | ${property}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a module', '@use "sass:math"\n.a\n  --x: math.div(1px, 2)\n', ['3:8-16 math.div | --x']],
    ['an alias', '@use "sass:math" as m\n.a\n  --x: m.div(1px, 2)\n', ['3:8-13 m.div | --x']],
    ['a module of the project', '@use "ui/_lib"\n.a\n  --x: lib.gap()\n', ['3:8-15 lib.gap | --x']],
    ['a built-in module with no @use', '.a\n  --x: map.get($m, k)\n', ['2:8-15 map.get | --x']],
    ['a global function', '.a\n  --x: darken(red, 10%)\n', ['2:8-14 darken | --x']],
    [
      'a function of `as *`',
      '@use "sass:math" as *\n.a\n  --x: div(1px, 2)\n',
      ['3:8-11 div | --x'],
    ],
    [
      'a function of the file',
      '@function my-gap($n)\n  @return $n\n.a\n  --x: my_gap(1)\n',
      ['4:8-14 my_gap | --x'],
    ],
    [
      'a call inside a CSS function',
      '.a\n  --x: calc(percentage(1) + 1px)\n',
      ['2:13-23 percentage | --x'],
    ],
    ['the outer call alone', '.a\n  --x: map-get(map-get($a, b), c)\n', ['2:8-15 map-get | --x']],
    [
      'two calls',
      '.a\n  --x: ceil(1.2) floor(1.2)\n',
      ['2:8-12 ceil | --x', '2:18-23 floor | --x'],
    ],
    ['a call after an interpolation', '.a\n  --x: #{$a} ceil(1.2)\n', ['2:14-18 ceil | --x']],
    ['an interpolated name', '.a\n  --#{$n}: ceil(1.2)\n', ['2:12-16 ceil | --#{$n}']],
    ['no space after the colon', '.a\n  --x:ceil(1.2)\n', ['2:7-11 ceil | --x']],
    ['a value on two lines', '.a\n  --x: (a,\n    ceil(1.2))\n', ['3:5-9 ceil | --x']],
    ['a mixin', '=m\n  --x: ceil(1.2)\n', ['2:8-12 ceil | --x']],
    [
      'a namespace with two hyphens',
      '@use "sass:math" as --m\n.a\n  --x: --m.div(4px, 2) --div(4px, 2)\n',
      ['3:8-15 --m.div | --x'],
    ],
    ['a byte order mark', '\uFEFF.a\n  --x: ceil(1.2)\n', ['2:8-12 ceil | --x']],
    [
      'a percentage selector above',
      '@keyframes k\n  50%\n    --x: ceil(1.2)\n',
      ['3:10-14 ceil | --x'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['an interpolated call', '@use "sass:math"\n.a\n  --x: #{math.div(1px, 2)}\n'],
    ['nested interpolated calls', '.a\n  --x: calc(#{map-get(map-get($a, b), "}")} + 1px)\n'],
    [
      'CSS functions',
      '.a\n  --x: calc(min(1px, 2px) + max(1px, var(--y)))\n  --y: rgba(0 0 0 / 50%)\n',
    ],
    [
      'CSS functions with a Sass name',
      '.a\n  --x: invert(1) opacity(50%) round(up, 1px, 2px) random(1, 2)\n',
    ],
    ['an unknown function', '.a\n  --x: gap(1)\n'],
    ['a function of an unknown module', '@use "lib" as *\n.a\n  --x: gap(1)\n'],
    ['a plain CSS function', '@function --gap($n)\n  result: 1px\n.a\n  --x: --gap(1)\n'],
    ['a string', '.a\n  --x: "darken(red, 10%)"\n'],
    ['a string with a quote in its interpolation', `.a\n  --x: "#{f("it's")} ceil(1)"\n`],
    ['a comment', '.a\n  --x: 1px /* darken(red, 10%) */\n'],
    ['a variable before a parenthesis', '.a\n  --x: $darken(1)\n'],
    ['a part of a word', '.a\n  --x: my-darken(1) #{$a}darken(1)\n'],
    [
      'a property that Sass evaluates',
      '.a\n  width: ceil(1.2px)\n  #{--x}: ceil(1.2px)\n  $x: ceil(1.2)\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('follows a disable comment', async () => {
    expect(await reports(`.a\n  --x: ceil(1.2) /* stylelint-disable-line ${RULE} */\n`)).toEqual(
      [],
    );
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  --x: ceil(1)\n',
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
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

describe(`${RULE} in a function of CSS`, () => {
  /** The start of each stylesheet, in both syntaxes. */
  const HEAD = {
    indented: '@use "sass:math"\n@function gap($n)\n  @return $n\n',
    scss: '@use "sass:math";\n@function gap($n) {\n  @return $n; }\n',
  };

  /**
   * Compiles a source with both versions of Dart Sass.
   *
   * @param code - The stylesheet
   * @param syntax - The syntax of the source
   * @returns The CSS on one line, which is the same on both versions
   */
  const css = (code: string, syntax: 'indented' | 'scss'): string => {
    const [first, second] = [sass1, sass2].map((sass) => compile(sass, code, undefined, syntax));
    expect(first).toEqual({ css: first!.css, ids: [], texts: [] });
    expect(second).toEqual(first);
    return first!.css.replace(/\s+/g, ' ');
  };

  it.each([
    [
      'result',
      '@function --f()\n  result: math.div(4px, 2)\n',
      '@function --f() {\n  result: math.div(4px, 2); }',
      'result: math.div(4px, 2)',
      '5:11-19 math.div | result',
    ],
    [
      '@media',
      '@function --f()\n  @media print\n    result: calc(gap(2px) + 1px)\n',
      '@function --f() {\n  @media print {\n    result: calc(gap(2px) + 1px); } }',
      'calc(gap(2px) + 1px)',
      '6:18-21 gap | result',
    ],
    [
      'a default of a parameter',
      '@function --f(--a: gap(1px))\n  result: 1px\n',
      '@function --f(--a: gap(1px)) { result: 1px; }',
      '--a: gap(1px)',
      '4:20-23 gap | @function',
    ],
  ])('reports a call in %s', async (_name, indented, braces, text, expected) => {
    expect(css(HEAD.indented + indented, 'indented')).toContain(text);
    expect(css(HEAD.scss + braces, 'scss')).toContain(text);
    expect(await reports(HEAD.indented + indented)).toEqual([expected]);
    expect(await reports(HEAD.scss + braces, postcssScss)).toEqual([expected]);
    expect(await reports(HEAD.scss + braces, sassParserScss)).toEqual([expected]);
  });

  it.each([
    [
      'an interpolated call',
      '@function --f(--a: #{gap(1px)})\n  result: #{math.div(4px, 2)}\n',
      '--a: 1px) { result: 2px',
    ],
    ['another property', '@function --f()\n  width: gap(1px)\n', 'width: 1px'],
    [
      'result as a nested property',
      '@function --f()\n  font:\n    result: gap(1px)\n',
      'font-result: 1px',
    ],
    ['a local variable', '@function --f()\n  $a: gap(1px)\n  result: #{$a}\n', 'result: 1px'],
    ['result in a rule', '.a\n  result: gap(1px)\n', 'result: 1px'],
    [
      'CSS functions',
      '@function --f(--a type(<length>): min(1px, 2px))\n  result: --g(var(--a))\n',
      'result: --g(var(--a))',
    ],
  ])('accepts %s', async (_name, code, text) => {
    expect(css(HEAD.indented + code, 'indented')).toContain(text);
    expect(await reports(HEAD.indented + code)).toEqual([]);
  });

  it('tells a function of Sass with hyphens from the function of CSS with its name', async () => {
    const code =
      '@function __f()\n  @return 1px\n@function --f()\n  result: 2px\n.a\n  --x: --f() __f()\n';
    expect(css(code, 'indented')).toContain('--x: --f() __f()');
    expect(await reports(code)).toEqual(['6:14-17 __f | --x']);
    const braces =
      '@function __f() { @return 1px; }\n@function --f() { result: 2px; }\n.a { --x: --f() __f(); }\n';
    expect(await reports(braces, postcssScss)).toEqual(['3:17-20 __f | --x']);
  });

  it('accepts a call of an unknown function beside the function of CSS with its name', async () => {
    expect(await reports('@function --f()\n  result: 2px\n.a\n  --x: __f()\n')).toEqual([]);
  });
});

describe(`${RULE} after an at-rule that Sass writes as text`, () => {
  /** Each at-rule with a call of `gap()`, without its `@`, and whether a block follows. */
  const TEXT: [header: string, hasBlock: boolean][] = [
    ['container (width > gap(2))', true],
    ['container (min-width:gap(2))', true],
    ['container(width > gap(2))', true],
    ['container style(--b: gap(2))', true],
    ['container (width > calc(gap(2) + 1px))', true],
    ['layer gap(2)', true],
    ['layer b, gap(2)', false],
    ['page gap(2)', true],
    ['scope (gap(2)) to (.b)', true],
    ['property gap(2)', true],
    ['custom-media --b (width > gap(2))', false],
    ['namespace b url(gap(2))', false],
    ['b-c gap(2)', true],
    ['#{"media"} (width > gap(2))', true],
    ['MEDIA (width > gap(2))', true],
    ['supports (--b: gap(2))', true],
    ['supports selector(gap(2))', true],
    ['supports not (font-tech(gap(2)))', true],
    ['import "b.css" layer(gap(2))', false],
    ['import "b.css" supports(--b: gap(2))', false],
    ['import "b.css" foo-(gap(2))', false],
    ['supports SELECTOR(gap(2))', true],
    ['import "b.css" \\78supports(top: gap(2))', false],
    ['import "b.css" \\78url(gap(2))', false],
  ];

  /**
   * Writes a stylesheet with one at-rule, in both syntaxes.
   *
   * @param header - The at-rule, without its `@`
   * @param hasBlock - Whether a block follows
   * @returns The indented source and the SCSS source
   */
  const stylesheets = (header: string, hasBlock: boolean): { indented: string; scss: string } => ({
    indented: `@function gap($n)\n  @return $n\n@${header}${hasBlock ? '\n  .b\n    top: 0' : ''}\n`,
    scss: `@function gap($n) {\n  @return $n; }\n@${header}${hasBlock ? ' { .b { top: 0 } }' : ';'}\n`,
  });

  /**
   * Compiles a source with both versions of Dart Sass.
   *
   * @param code - The stylesheet
   * @param syntax - The syntax of the source
   * @returns The CSS, which holds the same at-rule on both versions
   */
  const css = (code: string, syntax: 'indented' | 'scss' = 'indented'): string => {
    const [first, second] = [sass1, sass2].map((sass) => compile(sass, code, undefined, syntax));
    expect([first!.error, second!.error]).toEqual([undefined, undefined]);
    expect(second!.css).toBe(first!.css);
    return first!.css;
  };

  it.each(TEXT)('reports the call of @%s', async (header, hasBlock) => {
    const { indented, scss: braces } = stylesheets(header, hasBlock);
    expect(css(indented)).toContain('gap(2)');
    expect(css(braces, 'scss')).toContain('gap(2)');
    const column = header.indexOf('gap(') + 2;
    const place = /^[^\s(]+/.exec(header)![0];
    const expected = [`3:${column}-${column + 3} gap | @${place}`];
    expect(await reports(indented)).toEqual(expected);
    expect(await reports(braces, postcssScss)).toEqual(expected);
    expect(await reports(braces, sassParserScss)).toEqual(expected);
  });

  it.each(TEXT)('accepts #{} around the call of @%s', async (header, hasBlock) => {
    const repaired = header.replace('gap(2)', '#{gap(2)}');
    const { indented, scss: braces } = stylesheets(repaired, hasBlock);
    expect(css(indented)).not.toContain('gap(');
    expect(await reports(indented)).toEqual([]);
    expect(await reports(braces, postcssScss)).toEqual([]);
  });

  it.each([
    ['media (width > gap(2px))', true],
    ['supports (top: gap(2))', true],
    ['supports (top: b(gap(2)))', true],
    ['import "b.css" (width > gap(2px))', false],
    ['import "b.css" supports(top: gap(2))', false],
    ['import url(gap(2))', false],
    ['if gap(2)', true],
    ['each $a in gap(2)', true],
    ['debug gap(2)', false],
  ] satisfies [string, boolean][])(
    'accepts the call of @%s, which Sass evaluates',
    async (header, hasBlock) => {
      const { indented, scss: braces } = stylesheets(header, hasBlock);
      for (const sass of [sass1, sass2]) expect(compile(sass, indented).css).not.toContain('gap(');
      expect(await reports(indented)).toEqual([]);
      expect(await reports(braces, postcssScss)).toEqual([]);
    },
  );

  it.each([
    [
      'a module',
      '@use "sass:math"\n@container (width > math.div(9px, 2))\n  .b\n    top: 0\n',
      'math.div',
    ],
    [
      'a global function',
      '@container (width > map-get((a: 1px), a))\n  .b\n    top: 0\n',
      'map-get',
    ],
    [
      'a function that gives a name',
      '@use "sass:string"\n@layer string.unquote("a")\n',
      'string.unquote',
    ],
  ])('reports %s', async (_name, code, name) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain(`${name}(`);
    expect(await reports(code)).toEqual([expect.stringContaining(` ${name} | @`)]);
  });

  it.each([
    [
      'functions of CSS',
      '@container (width > calc(min(1px, 2px) + max(1px, 2px)))\n  .b\n    top: 0\n',
    ],
    ['a string', '@b "gap(2)"\n'],
    ['a comment', '@layer a // gap(2)\n'],
    ['a class with the name', '@scope (.gap(2))\n  .b\n    top: 0\n'],
    ['a page selector', '@page :nth(2)\n  margin: 0\n'],
    ['a pseudo-class in @scope', '@scope (.a:has(.b))\n  .b\n    top: 0\n'],
    ['a pseudo-element', '@custom-selector :--a .b::part(c)\n'],
    ['a pseudo-class in selector()', '@supports selector(:has(a))\n  .b\n    top: 0\n'],
    ['a style query', '@container style(--a: 1)\n  .b\n    top: 0\n'],
    ['a scroll-state query', '@container not scroll-state(stuck: top)\n  .b\n    top: 0\n'],
    ['the functions of @supports', '@supports selector(a) and font-tech(woff)\n  .b\n    top: 0\n'],
    ['the functions of @import', '@import "b.css" layer(a) supports(top: 0)\n'],
    ['the functions of @document', '@document url-prefix("a"), domain("b")\n  .b\n    top: 0\n'],
  ])('accepts %s beside a Sass function with its name', async (_name, code) => {
    const names = [
      'gap',
      'has',
      'part',
      'style',
      'scroll-state',
      'selector',
      'font-tech',
      'layer',
      'supports',
      'url-prefix',
      'domain',
    ];
    const functions = names.map((name) => `@function ${name}($a...)\n  @return 1\n`).join('');
    expect(await reports(functions + code)).toEqual([]);
  });

  it.each(
    (
      'active-view-transition-type cue cue-region current dir has heading highlight host ' +
      'host-context is lang matches nth nth-child nth-col nth-last-child nth-last-col ' +
      'nth-last-of-type nth-of-type part picker scroll-button slotted state ' +
      'view-transition-group view-transition-group-children view-transition-image-pair ' +
      'view-transition-new view-transition-old where deep global -webkit-any HAS'
    ).split(' '),
  )('accepts the selector :%s() and reports the function with its name', async (name) => {
    const code = (header: string) =>
      `@function ${name}($a)\n  @return 1\n@${header}\n  .b\n    top: 0\n`;
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code(`scope (:${name}(b))`)).css).toContain(`:${name}(b)`);
    }
    expect(await reports(code(`scope (:${name}(b))`))).toEqual([]);
    expect(await reports(code(`container (width > ${name}(b))`))).toHaveLength(1);
  });

  it.each([
    'anchored',
    'domain',
    'media-document',
    'regexp',
    'scroll-state',
    'style',
    'STYLE',
    'url-prefix',
  ])('accepts the function %s() of an at-rule, and reports a call inside it', async (name) => {
    const functions = `@function ${name}($a)\n  @return 1\n@function gap($a)\n  @return 1\n`;
    const code = (value: string) => `${functions}@b-c ${name}(${value})\n`;
    expect(await reports(code('a'))).toEqual([]);
    expect(await reports(code('gap(1)'))).toHaveLength(1);
  });

  it.each([
    ['to', 'scope (.a) to(b)'],
    ['to', 'SCOPE (.a) to(b)'],
    ['TO', 'scope (.a) TO(b)'],
    ['selector', 'when selector(b)'],
    ['supports', 'when supports(b)'],
    ['media', 'when media(b)'],
    ['font-tech', 'when font-tech(b)'],
    ['font-format', 'when font-format(b)'],
  ])('accepts %s() in @%s, and reports it in another at-rule', async (name, header) => {
    const code = (text: string) =>
      `@function ${name}($a)\n  @return 1\n@${text}\n  .b\n    top: 0\n`;
    expect(css(code(header))).toContain(`@${header}`);
    expect(await reports(code(header))).toEqual([]);
    expect(await reports(code(`layer ${name}(b)`))).toHaveLength(1);
  });

  it.each([
    ['domain', '--a: domain(2)', '3:20-26 domain | @function'],
    ['style', '--a: style(2)', '3:20-25 style | @function'],
    ['current', '--a:current(2)', '3:19-26 current | @function'],
  ])('reports %s() in the header of a function of CSS', async (name, parameter, report) => {
    const code = `@function ${name}($n)\n  @return $n\n@function --f(${parameter})\n  result: 1px\n`;
    expect(css(code)).toContain(parameter);
    expect(await reports(code)).toEqual([report]);
  });

  it.each([
    ['container', 'container(width > 1px)'],
    ['scope', 'scope(.a)'],
    ['b-c', 'b-c(d)'],
    ['CONTAINER', 'CONTAINER(width > 1px)'],
  ])('accepts the name of @%s before a parenthesis', async (name, header) => {
    const indented = `@function ${name}($n)\n  @return $n\n@${header}\n  .b\n    top: 0\n`;
    const braces = `@function ${name}($n) { @return $n; }\n@${header} { .b { top: 0 } }\n`;
    const written = `@${header.replace('(', ' (')}`;
    expect(css(indented)).toContain(written);
    expect(css(braces, 'scss')).toContain(written);
    expect(await reports(indented)).toEqual([]);
    expect(await reports(braces, postcssScss)).toEqual([]);
    expect(await reports(braces, sassParserScss)).toEqual([]);
  });

  it('reports a call of a function with the name of the at-rule', async () => {
    const code =
      '@function container($n)\n  @return $n\n@container(width > container(1))\n  .b\n    top: 0\n';
    expect(css(code)).toContain('container(1)');
    expect(await reports(code)).toEqual(['3:20-29 container | @container']);
  });

  it.each(['my-selector', 'my-font-format'])(
    'accepts a function of @supports that Sass does not know: %s()',
    async (name) => {
      const code = `@function gap($n)\n  @return $n\n@supports ${name}(gap(2))\n  .b\n    top: 0\n`;
      expect(css(code)).toContain(`${name}(gap(2))`);
      expect(await reports(code)).toEqual([]);
    },
  );

  it.each(['return+gap(2)', 'return"a"+gap(2)'])(
    'accepts a call that touches the name in SCSS: @%s',
    async (statement) => {
      const code = `@function gap($n) { @return $n; }\n@function b() { @${statement}; }\n.a { top: b(); }\n`;
      expect(css(code, 'scss')).toMatch(/top: (?:\+2|2|"a2");/);
      expect(await reports(code, postcssScss)).toEqual([]);
    },
  );

  it.each([
    'if-b gap(2)',
    'if_b gap(2)',
    'if2 gap(2)',
    'if\\+ gap(2)',
    'ifé gap(2)',
    'media#{""} (a: gap(2))',
  ])('reports a call after a name that starts as an at-rule of Sass: @%s', async (header) => {
    const code = `@function gap($n) { @return $n; }\n@${header} { .b { top: 0 } }\n`;
    expect(css(code, 'scss')).toContain('gap(2)');
    expect(await reports(code, postcssScss)).toHaveLength(1);
  });
});
