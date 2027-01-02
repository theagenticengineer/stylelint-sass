/**
 * The place of a report of a core rule in a value and in the parameters of an at-rule. A core rule
 * counts characters in the text that sass-parser writes, and the place is one of the source text.
 */
import { createRequire } from 'node:module';
import type { Rule, Syntax } from 'postcss';
import postcssHtml from 'postcss-html';
import { sass } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as Syntax;

/** Core rules that report a part of a value, with one fault for each. */
const RULES: stylelint.Config['rules'] = {
  'color-no-invalid-hex': true,
  'length-zero-no-unit': true,
  'number-max-precision': 2,
  'unit-no-unknown': true,
  'unit-disallowed-list': ['pt'],
  'function-disallowed-list': ['bad', 'b-c-d'],
  'function-name-case': 'lower',
  'function-url-quotes': 'always',
  'function-url-no-scheme-relative': true,
  'function-url-scheme-disallowed-list': ['ftp'],
  'media-type-no-deprecated': true,
  'color-function-notation': 'modern',
  'alpha-value-notation': 'percentage',
  'value-keyword-case': ['lower', { ignoreKeywords: ['/^\\$/'] }],
};

/**
 * Lints a text and reads the source text at the place of each report.
 *
 * @param code - The text
 * @param syntax - The syntax that reads it
 * @param rules - The rules to run
 * @returns The rule and the text of each report, in source order
 */
async function named(
  code: string,
  syntax: Syntax = customSyntax,
  rules = RULES,
): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { customSyntax: syntax, rules } });
  const lines = code.replace(/^\uFEFF/, '').split('\n');
  const offset = (line: number, column: number): number =>
    lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0) + column - 1;
  return results[0]!.warnings
    .map((warning) => ({
      rule: warning.rule,
      start: offset(warning.line, warning.column),
      end: offset(warning.endLine!, warning.endColumn!),
    }))
    .sort((a, b) => a.start - b.start)
    .map(({ rule, start, end }) => `${rule}: ${lines.join('\n').slice(start, end)}`);
}

/**
 * Lints a text and gives the place of each report.
 *
 * @param code - The text
 * @param syntax - The syntax that reads it
 * @param rules - The rules to run
 * @returns The line and the column of each report
 */
async function places(
  code: string,
  syntax: Syntax = customSyntax,
  rules = RULES,
): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config: { customSyntax: syntax, rules } });
  return results[0]!.warnings.map(({ line, column }) => `${line}:${column}`);
}

/** The report of `bad()`. This rule reads each value, also one with a variable. */
const BAD = 'function-disallowed-list: bad';

/** The reports of `url( ftp://a.b )`. */
const URL_REPORTS = [
  'function-url-quotes: ftp://a.b',
  'function-url-scheme-disallowed-list: ftp://a.b',
];

/** The value of the issue, with its fault on the third line. */
const MAP = '$m: ( // note\n  a: 1,\n  k: #ggg)\n';

describe('a report of a core rule in a value', () => {
  it.each([
    ['top: 0px', '2:9'],
    ['top:   0px', '2:11'],
    ['top:0px', '2:8'],
    ['top:\t0px', '2:9'],
    ['top : 0px', '2:10'],
    ['color: #ab', '2:10'],
    ['top: 1.234px', '2:8'],
    ['top: 1foo', '2:9'],
    ['margin: 1px   0px', '2:18'],
    ['margin: 1px\t0px', '2:16'],
    ['width: bad(1px)  bad(2px)', '2:10 2:20'],
    ['margin: 0px !important', '2:12'],
    ['src: url( a.png )', '2:13'],
  ])('has the place of SCSS: %s', async (value, place) => {
    const found = await places(`.a\n  ${value}\n`);
    expect(found.join(' ')).toBe(place);
    expect(found).toEqual(await places(`.a {\n  ${value};\n}\n`, postcssScss));
  });

  it.each([
    ['LF', MAP],
    ['CRLF', MAP.replaceAll('\n', '\r\n')],
    ['a byte order mark', `\uFEFF${MAP}`],
  ])('has its line in a value on several lines: %s', async (_name, code) => {
    expect(await places(code)).toEqual(['3:6']);
    expect(await named(code)).toEqual(['color-no-invalid-hex: #ggg']);
  });

  it.each(['\n', '\r\n'])('goes silent with a disable comment on its line', async (end) => {
    const code = MAP.replace('#ggg)', '#ggg) // stylelint-disable-line color-no-invalid-hex');
    expect(await places(code.replaceAll('\n', end))).toEqual([]);
    const { results } = await stylelint.lint({
      code: MAP.replace('note', 'stylelint-disable-line color-no-invalid-hex'),
      config: { customSyntax, rules: RULES, reportNeedlessDisables: true },
    });
    expect(results[0]!.warnings.map(({ rule, line }) => [rule, line])).toEqual([
      ['color-no-invalid-hex', 3],
      ['--report-needless-disables', 1],
    ]);
  });

  it.each([
    ['a block comment before the value', 'top: /* 0px */ bad()', [BAD]],
    ['a block comment before the colon', 'top/* a */: 0px', ['length-zero-no-unit: px']],
    ['a block comment that touches it', 'margin: 1px/* 0px */0px', ['length-zero-no-unit: px']],
    ['a long comment', `margin: 1px /* ${'a, b '.repeat(30)}*/ 0px`, ['length-zero-no-unit: px']],
    ['a color name', 'border: 0px red bad()', ['length-zero-no-unit: px', BAD]],
    ['a short hex color', 'border: #FFF   bad()', [BAD]],
    ['color names alone', 'border-color: red  blue  aqua bad()', [BAD]],
    ['a number with no zero', 'margin: .1234px  bad()', ['number-max-precision: .1234', BAD]],
    [
      'a number with a zero at its end',
      'margin: 1.50foo  0px',
      ['unit-no-unknown: foo', 'length-zero-no-unit: px'],
    ],
    ['a number with an exponent', 'margin: 1e3px bad()', [BAD]],
    ['a sum with no spaces', 'width: 1px+bad()', [BAD]],
    ['parentheses', 'width: ((1px+2px)*3)+bad()', [BAD]],
    ['a comma at the end of a list', 'margin: f((1px,2px,),bad())', [BAD]],
    [
      'a comma at the end of a call',
      'width: bad( 1px , ) bad()',
      ['function-disallowed-list: bad', BAD],
    ],
    ['a name with an underscore', 'width: $a_b_c  a_b(1px) bad()', [BAD]],
    [
      'two spellings of one name',
      'width: $a_b-c b_c-d(1px) b-c_d(1px)',
      ['function-disallowed-list: b_c-d', 'function-disallowed-list: b-c_d'],
    ],
    [
      'a number with a negative exponent',
      'width: f(1e-3px) bad()',
      ['number-max-precision: 1e-3', BAD],
    ],
    ['two kinds of quotes', `content: 'a' bad() "b" bad()`, [BAD, BAD]],
    ['a string', `content: 'a  "b"  // c'  bad()`, [BAD]],
    ['a string with an escape', String.raw`content: 'a \' b \62  c'  bad()`, [BAD]],
    ['an interpolation', 'width: #{$a+$b}  a#{ $c }b bad()', [BAD]],
    ['an interpolation in a string', 'content: "#{$a+$b}  c"  bad()', [BAD]],
    ['an interpolation in the name', 'w#{$a+1}x:  bad()', [BAD]],
    ['a flag', 'width: bad()  !IMPORTANT', [BAD]],
    ['a capital in a function', 'width:  BAD(1px)', ['function-name-case: BAD']],
    ['a keyword', 'display:  Block', ['value-keyword-case: Block']],
    [
      'a color function',
      'color:  rgba( 1,2 , 3, .5 )',
      ['color-function-notation: rgba( 1,2 , 3, .5 )', 'alpha-value-notation: .5'],
    ],
    ['a url with no scheme', 'src:  a url("//a.b")', ['function-url-no-scheme-relative: "//a.b"']],
    [
      'a url in capitals',
      'src:  a URL( "ftp://a.b" )',
      ['function-name-case: URL', 'function-url-scheme-disallowed-list: "ftp://a.b"'],
    ],
    ['a url with a scheme', 'src:  a url( ftp://a.b )', URL_REPORTS],
    ['a custom property', '--a:b  bad()', [BAD]],
    ['a custom property with a mark of a comment', '--a: bad(//) bad()', [BAD, BAD]],
    ['a custom property with a space', '--a: b /* c */  bad()', [BAD]],
  ])('names its text past %s', async (_name, value, texts) => {
    expect(await named(`.a\n  ${value}\n`)).toEqual(texts);
  });

  it.each([
    ['a flag of Sass', '$a:  bad()  !default', [BAD]],
    ['a name with an underscore', '$a_b: 1px  bad()', [BAD]],
    ['a list with a comma at its end', '$a: (1px,)\n$b:  (1px , bad(),)', [BAD]],
    ['a comment with the same text', '$a: f(1, // 2) bad() , bad(\n  2) bad()', [BAD]],
    ['lines after an operator', '$a: 1px +\n  2px +\n  bad()', [BAD]],
    ['a map in a map', "$a: (\n  'b': ( // c\n    d: red,\n    e: bad(),\n  ),\n  f: 1\n)", [BAD]],
    [
      'a nested property with a value',
      '.a\n  font:  0px\n    size:   bad()',
      ['length-zero-no-unit: px', BAD],
    ],
  ])('names its text in %s', async (_name, code, texts) => {
    expect(await named(code)).toEqual(texts);
  });

  it('names an empty string', async () => {
    const rules = { 'declaration-property-value-disallowed-list': { content: ['/./'] } };
    const found = await named(".a\n  content:  ''\n", customSyntax, rules);
    expect(found).toEqual(["declaration-property-value-disallowed-list: ''"]);
  });

  it('names each color of a list', async () => {
    const colors = '$a: red  #ff0000  #FFF  0px\n';
    expect(await named(colors, customSyntax, { 'color-no-hex': true })).toEqual([
      'color-no-hex: red',
      'color-no-hex: #ff0000',
      'color-no-hex: #FFF',
    ]);
  });

  it('has its place in a style block', async () => {
    const block = `<template>\n  <a />\n</template>\n\n<style lang="sass">\n${MAP}</style>\n`;
    const syntax = postcssHtml({ sass: customSyntax });
    expect(await places(block, syntax)).toEqual(['8:6']);
    expect(await named(block, syntax)).toEqual(['color-no-invalid-hex: #ggg']);
  });
});

describe('a report of a core rule in the parameters of an at-rule', () => {
  it.each([
    ['an include', '.a\n  @include  b( 1px ,  0px )', ['length-zero-no-unit: px']],
    ['a short include', '.a\n  +b( 1px,0px )', ['length-zero-no-unit: px']],
    [
      'the arguments of a block',
      '.a\n  +b() using ($a:  0px)\n    top: 1',
      ['length-zero-no-unit: px'],
    ],
    ['the first argument of a short include', '.a\n  +b( 0px )', ['length-zero-no-unit: px']],
    ['a short mixin', '=b( $a : 0px )\n  top: 1', ['length-zero-no-unit: px']],
    ['a mixin', '@mixin b($a_b:  0px)\n  top: 1', ['length-zero-no-unit: px']],
    ['a return', '@function a()\n  @return  0px', ['length-zero-no-unit: px']],
    ['a condition', '.a\n  @if($a==0px)\n    top: 1', ['length-zero-no-unit: px']],
    ['a media query', '@media  ( min-width:0px )\n  .a\n    top: 1', ['length-zero-no-unit: px']],
    ['a media type', '@media  tv', ['media-type-no-deprecated: tv']],
    [
      'a url',
      '@import  url(//a.b)  print',
      ['function-url-no-scheme-relative: //a.b', 'function-url-quotes: //a.b'],
    ],
    ['arguments on two lines', '.a\n  @include b(1px, // c\n    0px)', ['length-zero-no-unit: px']],
  ])('names its text in %s', async (_name, code, texts) => {
    expect(await named(code)).toEqual(texts);
  });

  it('names the header of a short mixin', async () => {
    const rules = { 'at-rule-prelude-no-invalid': true } as const;
    const found = await named('=a-b( $c:  0 )\n  top: 1\n', customSyntax, rules);
    expect(found).toEqual(['at-rule-prelude-no-invalid: a-b( $c:  0 )']);
  });

  it.each(['@import   a-b', '@import   a-b,   c-d'])(
    'names an import with no quotes: %s',
    async (code) => {
      const rules = { 'import-notation': 'url' } as const;
      expect(await named(`${code}\n`, customSyntax, rules)).toEqual(['import-notation: a-b']);
    },
  );

  it('has the line of its @else', async () => {
    const code = '.a\n  @if $a\n    top: 1\n\n  @else if $a  == 0px\n    top: 2\n';
    expect(await places(code)).toEqual(['5:20']);
  });
});

// The core rules of the presets `recommended` of this library, `stylelint-config-recommended` and
// `stylelint-config-standard` that report a part of a value or of parameters.
describe('each core rule of a preset names the text that it names in SCSS', () => {
  const kebab = '^[a-z-]+$';
  it.each<[string, unknown, string, string]>([
    ['alpha-value-notation', 'percentage', 'color:  f(1,2)  rgb(0 0 0  /  .5)', '.5'],
    ['color-function-alias-notation', 'without-alpha', 'color:  a  rgba(0 0 0 / 5%)', 'rgba'],
    ['color-function-notation', 'modern', 'color:  a  rgb(0,0 , 0)', 'rgb(0,0 , 0)'],
    ['color-no-invalid-hex', true, 'border:  a   #ab', '#ab'],
    ['declaration-property-value-no-unknown', true, 'display:   blok', 'blok'],
    ['font-family-no-duplicate-names', true, 'font-family:  a,b  ,  a', 'a'],
    ['font-family-no-missing-generic-family-keyword', true, 'font-family:  a  ,  b', 'b'],
    [
      'function-linear-gradient-no-nonstandard-direction',
      true,
      'a:  linear-gradient(top, b)',
      'top',
    ],
    ['function-name-case', 'lower', 'top:  a   Fn(1px)', 'Fn'],
    ['function-url-quotes', 'always', 'src:  a   url(b.png)', 'b.png'],
    ['hue-degree-notation', 'angle', 'color:  a   hsl( 120  10%  10%)', '120'],
    ['length-zero-no-unit', true, 'margin:  1px   0px', 'px'],
    ['lightness-notation', 'percentage', 'color:  a   lch( .5  0  0)', '.5'],
    ['named-grid-areas-no-invalid', true, 'grid-template-areas:  "a"   ""', '""'],
    ['number-max-precision', 2, 'margin:  1px   1.234px', '1.234'],
    ['shorthand-property-no-redundant-values', true, 'margin:   1px   1px', '1px   1px'],
    ['unit-no-unknown', true, 'margin:  1px   1foo', 'foo'],
    ['value-keyword-case', 'lower', 'display:   Block', 'Block'],
    ['value-no-invalid', true, 'top:  calc(1px  +  2)', '1px  +  2'],
    ['value-no-vendor-prefix', true, 'cursor:   -webkit-grab', '-webkit-grab'],
    ['custom-property-no-missing-var-function', true, '--a: 1;color:  b   --a', '--a'],
    ['container-name-pattern', kebab, 'container-name:   aB', 'aB'],
    ['at-rule-prelude-no-invalid', true, '@property   b', 'b'],
    ['import-notation', 'url', '@import   "a.css"', '"a.css"'],
    ['keyframes-name-pattern', kebab, '@keyframes   aB', 'aB'],
    ['layer-name-pattern', kebab, '@layer   a ,  bC', 'bC'],
    ['media-feature-name-no-unknown', true, '@media   ( unknown : 1px )', 'unknown'],
    ['media-feature-name-value-no-unknown', true, '@media   ( hover :  1px )', '1px'],
    [
      'media-feature-range-notation',
      'context',
      '@media   a  and  ( min-width:1px )',
      '( min-width:1px )',
    ],
    ['media-type-no-deprecated', true, '@media   tv', 'tv'],
  ])('%s', async (name, option, code, text) => {
    if (!(name in stylelint.rules)) return;
    const rules = { [name]: option } as typeof RULES;
    const isBlock = /^@(?!import|layer)/.test(code);
    const sassCode = code.startsWith('@') ? `${code}\n` : `.a\n  ${code.replace(';', '\n  ')}\n`;
    const scssCode = code.startsWith('@') ? code + (isBlock ? ' {}' : ';') : `.a { ${code}; }`;
    const found = await named(sassCode, customSyntax, rules);
    expect(found).toEqual([`${name}: ${text}`]);
    expect(found).toEqual(await named(scssCode, postcssScss, rules));
  });
});

describe('the tree that a rule reads', () => {
  const code =
    '$a:red !default\n.a\n  --b:c\n  margin:1px  2px\n  font:bold\n    size:1px\n' +
    '  @include  b\n  @if($a)\n    top: 1\n  @else\n    top: 2\n  @include c\n    top: 3\n' +
    '=d\n  @content(1px)\n@media  print\n  .e\n    top: 4\n@at-root .f\n  top: 5\n@font-face\n  src:a\n';

  it('keeps the text of each statement', () => {
    const textsOf = (parse: typeof sass.parse): string[] => {
      const texts: string[] = [];
      parse(code).walk((node) => void texts.push(node.toString()));
      return texts;
    };
    expect(textsOf(customSyntax.parse)).toEqual(textsOf((css) => sass.parse(css)));
  });

  it('finds the place in a value that a fix wrote', () => {
    const decl = customSyntax.parse('.a\n  margin:  1px   2px  3px').first.first;
    // The index is one of `margin:1px 2px 3px`.
    const range = { index: 11, endIndex: 14 };
    expect(decl.rangeBy(range)).toMatchObject({ start: { column: 18 }, end: { column: 21 } });
    decl.value = '10px 2px 3px';
    expect(decl.rangeBy({ index: 12, endIndex: 15 })).toEqual(decl.rangeBy({ word: '2px' }));
  });

  it('finds the place after a new name', () => {
    const decl = customSyntax.parse('.a\n  top:  1px   2px').first.first;
    expect(decl.rangeBy({ index: 8, endIndex: 11 }).start.column).toBe(15);
    decl.prop = 'bottom';
    expect(decl.rangeBy({ index: 11, endIndex: 14 }).start.column).toBe(15);
  });

  // A rule that reads `toString()` counts past the value, in the children of a nested property.
  it('leaves an index past the value to PostCSS', () => {
    const code = '.a\n  font:   1px\n    size: 2px\n';
    const [own, plain] = [customSyntax.parse(code), sass.parse(code)].map((root) => {
      const decl = (root.first as unknown as Rule).first!;
      return [8, 20].map((index) => decl.rangeBy({ index, endIndex: index + 3 }));
    });
    expect(own![0]).not.toEqual(plain![0]);
    expect(own![1]).toEqual(plain![1]);
  });

  it('finds a space of a string', () => {
    const decl = customSyntax.parse("$a:  f(1,2)  'b   c'").first;
    // The index is one of `$a:f(1, 2) "b   c"`.
    expect(decl.rangeBy({ index: 15, endIndex: 16 }).start.column).toBe(18);
  });

  it('finds a word, an index alone and the whole node as PostCSS does', () => {
    const decl = customSyntax.parse('.a\n  margin:  1px   2px').first.first;
    expect(decl.rangeBy({ word: '2px' })).toMatchObject({ start: { column: 18, offset: 20 } });
    expect(decl.rangeBy({ index: 11 })).toEqual({
      start: { line: 2, column: 18, offset: 20 },
      end: { line: 2, column: 19, offset: 21 },
    });
    expect(decl.rangeBy()).toMatchObject({ start: { column: 3 }, end: { column: 22 } });
  });
});

describe('time', () => {
  it('reads a value with many reports once', async () => {
    const entries = Array.from({ length: 5000 }, (_, i) => `  k${i}:  bad()`).join(',\n');
    const begin = performance.now();
    expect(await places(`$m: (\n${entries})\n`)).toHaveLength(5000);
    expect(await places(`.a\n  @include b(${'0px, '.repeat(20000)})\n`)).toHaveLength(20000);
    expect(performance.now() - begin).toBeLessThan(5000);
  });

  // PostCSS reads the file from its start for a place with no offset.
  it.each([
    ['sass/selector-class-pattern', '^b$', (i: number) => `.a${i}\n  top: 1px\n`],
    ['sass/no-unused-private-members', true, (i: number) => `%-a${i}\n  top: 1px\n`],
    ['sass/comment-no-loud', true, (i: number) => `/* ${i} */\n$a: 1\n`],
    ['sass/double-slash-comment-inline', 'never', (i: number) => `$a${i}: 1 // b\n`],
  ])('%s gives 10,000 reports in a file', async (rule, option, statement) => {
    const code = Array.from({ length: 10_000 }, (_, i) => statement(i)).join('');
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [rule]: option } };
    // The first run loads the plugin.
    await stylelint.lint({ code: statement(0), config });
    const begin = performance.now();
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings).toHaveLength(10_000);
    expect(performance.now() - begin).toBeLessThan(2000);
  });
});
