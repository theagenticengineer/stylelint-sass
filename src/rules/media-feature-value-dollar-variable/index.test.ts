import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import { scss as sassParserScss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const scss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;
const parserScss = {
  parse: (code: string) => sassParserScss.parse(code),
  stringify: customSyntax.stringify,
} as unknown as stylelint.CustomSyntax;
const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/media-feature-value-dollar-variable';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @param codeFilename - The name of the file
 * @returns The result of Stylelint
 */
async function lint(
  setting: unknown,
  code: string,
  syntax: stylelint.CustomSyntax = customSyntax,
  codeFilename?: string,
) {
  const { results } = await stylelint.lint({
    code,
    codeFilename,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  return results[0]!;
}

/**
 * Gives the place of each report: its line, its first column and the column after it.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @param codeFilename - The name of the file
 * @returns The places, in source order
 */
async function places(
  setting: unknown,
  code: string,
  syntax?: stylelint.CustomSyntax,
  codeFilename?: string,
): Promise<string[]> {
  const { warnings, invalidOptionWarnings } = await lint(setting, code, syntax, codeFilename);
  expect(invalidOptionWarnings).toEqual([]);
  return warnings.map(({ line, column, endColumn }) => `${line}:${column}-${endColumn}`);
}

/**
 * Compiles two stylesheets, and expects the same CSS on both versions of Dart Sass.
 *
 * @param code - The reported code
 * @param repaired - The code after the repair of the page
 */
function expectSameCss(code: string, repaired: string): void {
  for (const sass of [sass1, sass2]) {
    const before = compile(sass, code);
    expect(before.error).toBeUndefined();
    expect(compile(sass, repaired)).toMatchObject({ css: before.css });
  }
}

/**
 * Writes an `@media` with a block.
 *
 * @param query - The text after `@media`
 * @returns The stylesheet
 */
const media = (query: string): string => `@media ${query}\n  b\n    top: 0\n`;

/**
 * Gives the text under each report.
 *
 * @param setting - The setting of the rule
 * @param query - The text after `@media`
 * @returns The texts, in source order
 */
async function reported(setting: unknown, query: string): Promise<string[]> {
  const { warnings, invalidOptionWarnings } = await lint(setting, media(query));
  expect(invalidOptionWarnings).toEqual([]);
  const lines = media(query).split('\n');
  return warnings.map(({ line, column, endLine, endColumn }) =>
    line === endLine
      ? lines[line - 1]!.slice(column - 1, endColumn! - 1)
      : `${lines[line - 1]!.slice(column - 1)}\n${lines[endLine! - 1]!.slice(0, endColumn! - 1)}`,
  );
}

describe(`${RULE} with "always"`, () => {
  // The cases of stylelint-scss.
  it.each([
    'print',
    '(max-width: $val)',
    '(max-width:$val)',
    '(max-width: $val )',
    '(max-width:\n    $val)',
    '(max-width: config.$val)',
    '(max-width: #{$val})',
    '(max-width: #{ $val })',
    '(max-width: #{config.$val})',
    '(max-width: #{ config.$val })',
    '(min-width: $a) and (max-width: $b)',
    '(min-width: $a), print and (max-width: #{$b})',
  ])('accepts %j, as stylelint-scss does', async (query) => {
    expect(await reported('always', query)).toEqual([]);
  });

  it.each<[string, string[]]>([
    ['(max-width: 100px)', ['100px']],
    ['(max-width:100px)', ['100px']],
    ['(max-width: 100px )', ['100px']],
    ['(max-width:\n    100px)', ['100px']],
    ['(max-width: 100px\n    )', ['100px']],
    ['(max-width: #{$val} + 10px)', ['#{$val} + 10px']],
    ['(max-width: #{$val + 10px})', ['#{$val + 10px}']],
    ['(max-width: #{$val + $x})', ['#{$val + $x}']],
    ['(max-width: 100px + 10px)', ['100px + 10px']],
    ['(max-width: 100px + $var)', ['100px + $var']],
    ['(max-width: $var + 100px)', ['$var + 100px']],
    ['(max-width: fn($p))', ['fn($p)']],
    ['(pointer: fine)', ['fine']],
    ['(min-width: $a) and (max-width: 100px)', ['100px']],
    ['(min-width: 1px) and (max-width: $a), (max-width: 3px)', ['1px', '3px']],
  ])('reports the value of %j, as stylelint-scss does', async (query, expected) => {
    expect(await reported('always', query)).toEqual(expected);
  });

  it.each(['none', 'dark', 'fine', 'no-preference', 'rec2020', 'LANDSCAPE', '-webkit-x'])(
    'takes ignore: ["keywords"] for %s',
    async (keyword) => {
      const setting = ['always', { ignore: ['keywords'] }];
      expect(await reported(setting, `(a: ${keyword}) and (b: 1px)`)).toEqual(['1px']);
      expect(await reported('always', `(a: ${keyword})`)).toEqual([keyword]);
    },
  );

  it.each(['"fine"', 'fine + a', 'fine#{$x}', 'fine()', '1fine', 'a b'])(
    'reports %s with ignore: ["keywords"]',
    async (value) => {
      const setting = ['always', { ignore: ['keywords'] }];
      expect(await reported(setting, `(a: ${value})`)).toEqual([value]);
    },
  );

  it.each<[string, string[]]>([
    // The range syntax.
    ['(400px <= width <= 700px)', ['400px', '700px']],
    ['(1px<width<=2px)', ['1px', '2px']],
    ['(width > 1px + 2px)', ['1px + 2px']],
    ['(width >= $a) and (300px > height)', ['300px']],
    ['($a <= width <= #{$b})', []],
    ['(width = 300px)', ['300px']],
    ['(max-#{$side} > 300px)', ['300px']],
    ['(calc(1px) < width)', ['calc(1px)']],
    ['(-webkit-x > 1px)', ['1px']],
    ['(_x > 1px)', ['1px']],
    // No side is the plain name of a feature.
    ['(#{$feature} > 300px)', []],
    ['($feature > 300px)', []],
    ['(width == 300px)', []],
    ['(width != 300px)', []],
    ['(2px == width)', []],
    ['(2px != width)', []],
    // A comparison in a value is a part of it.
    ['(a: 1px < 2px)', ['1px < 2px']],
    // The argument of a call has a colon of its own.
    ['(fn($a: 1px))', []],
    ['(f2($a: 1px))', []],
    ['(f_($a: 1px))', []],
    ['(f-($a: 1px))', []],
    ['(é($a: 1px))', []],
    // A comment holds no feature.
    ['(/* a: 1px */ color)', []],
    ['(/* ( */ a: 1px)', ['1px']],
    // Sass divides in a variable.
    ['(aspect-ratio: 16/9)', []],
    ['(aspect-ratio > 16 / 9)', []],
    ['(aspect-ratio: if(sass(true): 16/9))', []],
    ['(aspect-ratio: "16/9")', ['"16/9"']],
    // The name of the feature and a whole query.
    ['(#{$feature}: 300px)', ['300px']],
    ['(max-#{$side}: $a)', []],
    ['#{$query}', []],
    ['#{"(max-width: 300px)"}', []],
    ['(color)', []],
    ['(--wide)', []],
    // Nested conditions.
    ['((a: 1px) or (b: $b))', ['1px']],
    ['(not (a: 1px))', ['1px']],
    ['not (a: 1px)', ['1px']],
    ['(width > (1px + 2px))', ['(1px + 2px)']],
    ['(a: fn((b: 1px)))', ['fn((b: 1px))']],
    // Strings, comments and names.
    ['(a: $b) /* (c: 1px) */', []],
    ['(a: $b) // (c: 1px)', []],
    ['(/* c: 1px */ a: $b)', []],
    ['(a: /* 1px */ $b)', []],
    ['(a: "b) (c: d")', ['"b) (c: d"']],
    ['(a: #{"b) (c: d"})', ['#{"b) (c: d"}']],
    ['(a\\:b: 1px)', ['1px']],
    ['(a: $my_gap-1)', []],
    ['(a: $größe)', []],
    ['(a: mod_x.$b)', []],
    ['(a: -$b)', ['-$b']],
    ['(a: ($b))', ['($b)']],
    ['(a: $b $c)', ['$b $c']],
    ['(a: #{$b}#{$c})', ['#{$b}#{$c}']],
    ['(a: #{$b}px)', ['#{$b}px']],
    ['(a: "$b")', ['"$b"']],
    ['(a: url(b:c))', ['url(b:c)']],
  ])('reads %j', async (query, expected) => {
    expect(await reported('always', query)).toEqual(expected);
  });
});

describe(`${RULE} with "never"`, () => {
  // The cases of stylelint-scss.
  it.each<[string, string[]]>([
    ['print', []],
    ['(max-width: 100px + 10px)', []],
    ['(max-width:\n    100px)', []],
    ['(max-width: $val)', ['$val']],
    ['(max-width: fn($p))', ['fn($p)']],
    ['(max-width: 100px + $var)', ['100px + $var']],
    ['(max-width: #{$val + 10px})', ['#{$val + 10px}']],
    ['(min-width: 1px) and (max-width: $a)', ['$a']],
  ])('reads %j, as stylelint-scss does', async (query, expected) => {
    expect(await reported('never', query)).toEqual(expected);
  });

  it.each<[string, string[]]>([
    ['(max-width: config.$a)', ['config.$a']],
    ['($a <= width <= 700px)', ['$a']],
    ['(width >= #{fn("#{$a}")})', ['#{fn("#{$a}")}']],
    ['(aspect-ratio: $a/2)', ['$a/2']],
    ['(a: "$b")', []],
    ['(a: "\\#{$b}")', []],
    ['(a: "#{$b}")', ['"#{$b}"']],
    ['(a: #{"$b"})', []],
    ['(a: #{"}$b"})', []],
    ['(a: #{"#{"$c"}"} + "$b")', []],
    ['(a: #{/* $b */ 1px})', []],
    ['(a: 1px /* $b */ + 1px)', []],
    ['(a: "#{/* $b */ 1px}")', []],
    ['(a: #{"/* " + $b})', ['#{"/* " + $b}']],
    ['(a: 1px) /* $b */', []],
    ['(a: fn(1px))', []],
    ['(a: \\$b)', []],
    ['(#{$feature}: 300px)', []],
    ['#{$query}', []],
    ['(a: $größe)', ['$größe']],
    ['(a: $_)', ['$_']],
    // The name of an argument is no variable.
    ['(a: fn($b: 1px))', []],
    ['(a: fn(1px, $b_2-c /* d */ : 1px))', []],
    ['(a: fn($b\\:c: 1px))', []],
    ['(a: fn($b: $c))', ['fn($b: $c)']],
    ['(a: fn($b))', ['fn($b)']],
    ['(a: fn((1px), $b: 1px))', []],
    ['(a: fn(1px) + $b)', ['fn(1px) + $b']],
    ['(a: map.get(($b: 1px), c))', ['map.get(($b: 1px), c)']],
    ['(a: fn(1px, // $b\n    2px))', []],
  ])('reads %j', async (query, expected) => {
    expect(await reported('never', query)).toEqual(expected);
  });
});

describe(RULE, () => {
  it.each<[string, string]>([
    ['@MEDIA, which Sass writes as it is', '@MEDIA (a: 1px)\n  b\n    top: 0\n'],
    ['@import', '@import url(a) (min-width: 1px)\n'],
    ['@supports', '@supports (top: 1px)\n  b\n    top: 0\n'],
    ['@container', '@container (width > 1px)\n  b\n    top: 0\n'],
    ['@include', '.x\n  +media("(a: 1px)")\n    top: 0\n'],
    ['@custom-media', '@custom-media --a (width: 1px)\n'],
  ])('leaves %s', async (_name, code) => {
    expect(await places('always', code)).toEqual([]);
    expect(await places('never', code.replace('1px', '#{$a}'))).toEqual([]);
  });

  it('gives its messages', async () => {
    const always = await lint('always', media('(a: 1px)'));
    const never = await lint('never', media('(a: $b)'));
    expect([...always.warnings, ...never.warnings].map(({ text }) => text)).toEqual([
      `Expected a Sass variable in place of "1px" (${RULE})`,
      `Unexpected Sass variable in the value "$b" (${RULE})`,
    ]);
  });

  it.each<[unknown]>([
    [true],
    ['sometimes'],
    [['always', { ignore: ['numbers'] }]],
    [['always', { except: ['keywords'] }]],
  ])('refuses the setting %j', async (setting) => {
    const { invalidOptionWarnings, warnings } = await lint(setting, media('(a: 1px)'));
    expect(invalidOptionWarnings).toHaveLength(1);
    expect(warnings).toEqual([]);
  });

  // Each row: the setting, the reported code, and the code after the repair of the page.
  it.each([
    [
      'always',
      '.x\n  top: 0\n  @media (min-width: 300px + 1px)\n    top: 1px\n  left: 0\n',
      '.x\n  top: 0\n  $wide: 300px + 1px\n  @media (min-width: $wide)\n    top: 1px\n  left: 0\n',
    ],
    [
      'always',
      media('(300px <= width <= 400px) and (orientation: landscape)'),
      '$a: 300px\n$b: 400px\n$c: landscape\n' + media('($a <= width <= $b) and (orientation: $c)'),
    ],
    [
      'always',
      '@function em($p)\n  @return $p * 1em\n' + media('(min-width: em(40))'),
      '@function em($p)\n  @return $p * 1em\n$wide: em(40)\n' + media('(min-width: $wide)'),
    ],
    [
      'never',
      '@each $name, $w in (a: 1px, b: 2px)\n  @media (min-width: $w)\n    .#{$name}\n      top: 0\n',
      '@media (min-width: 1px)\n  .a\n    top: 0\n@media (min-width: 2px)\n  .b\n    top: 0\n',
    ],
    ['never', `$wide: 300px\n${media('(min-width: $wide + 1px)')}`, media('(min-width: 301px)')],
    [
      'never',
      '=from($w)\n  @media (min-width: $w)\n    @content\n.x\n  +from(1px)\n    top: 0\n' +
        '  +from(2px)\n    top: 1px\n',
      '=from-small\n  @media (min-width: 1px)\n    @content\n=from-wide\n' +
        '  @media (min-width: 2px)\n    @content\n.x\n  +from-small\n    top: 0\n' +
        '  +from-wide\n    top: 1px\n',
    ],
  ])('has a repair with the same CSS: %s, %j', async (setting, code, repaired) => {
    expect(await places(setting, code)).not.toEqual([]);
    expect(await places(setting, repaired)).toEqual([]);
    expectSameCss(code, repaired);
  });

  it.each<[string, string, stylelint.CustomSyntax, string, string[]]>([
    ['postcss-scss', '@media (a: 1px) { b { c: d } }\n', scss, 'a.scss', ['1:12-15']],
    ['postcss-scss, no space', '@media(a:1px){ b { c: d } }\n', scss, 'a.scss', ['1:10-13']],
    ['sass-parser', '@media (a: 1px) { b { c: d } }\n', parserScss, 'a.scss', ['1:12-15']],
    [
      'a <style> block',
      '<style lang="sass">\n@media (a: 1px)\n  b\n    c: d\n</style>\n',
      html,
      'a.vue',
      ['2:12-15'],
    ],
    ['CSS', '@media (a: 1px) { b { c: d } }\n', scss, 'a.css', []],
    ['an open parenthesis', '@media (a: 1px', scss, 'a.scss', []],
    ['a closed parenthesis', '@media ) (a: 1px) { b { c: d } }', scss, 'a.scss', ['1:14-17']],
  ])('reads %s', async (_name, code, syntax, file, expected) => {
    expect(await places('always', code, syntax, file)).toEqual(expected);
  });

  it('reads a long query in linear time', async () => {
    const query = `${'('.repeat(20_000)}a: 1px${')'.repeat(20_000)}`;
    const wide = Array.from({ length: 20_000 }, () => '(a: $b)').join(' and ');
    const start = performance.now();
    expect(await places('always', `@media ${query} { b { c: d } }`, scss)).toHaveLength(1);
    expect(await places('always', `@media ${wide} { b { c: d } }`, scss)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
