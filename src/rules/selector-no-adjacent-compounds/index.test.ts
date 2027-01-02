import { createRequire } from 'node:module';
import { scss } from 'sass-parser';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

const RULE = 'sass/selector-no-adjacent-compounds';

/**
 * Lints `.sass` with the rule.
 *
 * @param code - The `.sass` source
 * @returns The problems as `line:column-endLine:endColumn text`
 */
async function lint(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
  });
  return results[0]!.warnings.map(
    (w) => `${w.line}:${w.column}-${w.endLine}:${w.endColumn} ${w.text}`,
  );
}

describe(RULE, () => {
  // BAD cases from the spec
  it('rejects a type selector after an attribute selector', async () => {
    expect(await lint('[class]a\n  color: red\n')).toEqual([
      `1:8-1:9 Expected whitespace or a combinator between "[class]" and "a" (${RULE})`,
    ]);
  });

  it('rejects adjacent compounds inside a nested rule', async () => {
    expect(await lint('.card\n  &[data-x]span\n    color: red\n')).toEqual([
      `2:12-2:16 Expected whitespace or a combinator between "[data-x]" and "span" (${RULE})`,
    ]);
  });

  it('rejects a type selector after a functional pseudo-class', async () => {
    expect(await lint('.a:not(.b)p\n  color: red\n')).toEqual([
      `1:11-1:12 Expected whitespace or a combinator between ":not(.b)" and "p" (${RULE})`,
    ]);
  });

  it('rejects a namespaced type selector and a type selector after :nth-child()', async () => {
    expect(await lint('[x]|a\n  color: red\n.a:nth-child(2n)b\n  color: red\n')).toHaveLength(2);
  });

  it('rejects each adjacent compound of a selector list split over lines', async () => {
    const problems = await lint('.a,\n[x]b,\n.c\n  color: red\n');
    expect(problems.map((p) => p.split(' ')[0])).toEqual(['2:4-2:5']);
  });

  it.each([
    ['a // comment', '.a, // [x]\n[b]c\n  top: 0\n', '2:4-2:5'],
    ['a block comment on two lines', '.a, /* x\n*/ [b]c\n  top: 0\n', '2:7-2:8'],
    ['an interpolation on two lines', '#{"a" +\n  "b"}[b]c\n  top: 0\n', '2:10-2:11'],
    [
      'an interpolation in an interpolation',
      '#{"a" + #{"b"} +\n  "c"}[b]c\n  top: 0\n',
      '2:10-2:11',
    ],
    ['an interpolation with a line for its end', '#{\n  "a"\n  }[b]c\n  top: 0\n', '3:7-3:8'],
    ['a nested interpolation on two lines', '#{"a#{"b" +\n  "c"}"}[b]c\n  top: 0\n', '2:12-2:13'],
  ])('reads a selector after %s', async (_name, code, place) => {
    expect(compile(sass1, code).ids).toEqual(['adjacent-compounds']);
    expect(compile(sass2, code).error).toContain('Adjacent compound selectors');
    expect((await lint(code)).map((p) => p.split(' ')[0])).toEqual([place]);
  });

  it('gives the right column in a file with a byte order mark', async () => {
    const problems = await lint('\uFEFF[b]c\n  top: 0\n');
    expect(problems.map((p) => p.split(' ')[0])).toEqual(['1:4-1:5']);
  });

  // GOOD cases from the spec
  it.each([
    ['the type selector first', 'a[class]\n  color: red\n'],
    ['whitespace between compounds', '[class] a\n  color: red\n'],
    ['a combinator between compounds', '[class] > a\n  color: red\n'],
    ['pseudo-classes and pseudo-elements', 'a:hover::before\n  color: red\n'],
    ['compound classes', '.a.b[x]\n  color: red\n'],
    [
      'parent selector suffixes',
      '.card\n  &__title\n    color: red\n  &:not(.x)\n    color: red\n',
    ],
    ['placeholders', '%base[x]\n  color: red\n'],
    ['interpolation', '.a#{$x}b\n  color: red\n[#{$attr}]\n  color: red\n'],
    ['a functional pseudo-class closing before a class', ':is(.a).b\n  color: red\n'],
    // Dart Sass 1.109 and 2.3 accept `[x]*` without a deprecation warning.
    ['the universal selector after an attribute selector', '[x]*\n  color: red\n'],
    ['attribute values with brackets in strings', '[data-x="]a"]\n  color: red\n'],
    ['a line name beside a track size', '.a\n  grid-template-columns: [b]minmax(0, 1fr)\n'],
    ['at-rules and declarations', '@media (min-width: 1px)\n  .a\n    color: red\n'],
  ])('accepts %s', async (_, code) => {
    expect(await lint(code)).toEqual([]);
  });

  it('is part of recommended', () => {
    expect(recommended.rules[RULE]).toBe(true);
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
   * Lists the reports as `line:column-endColumn`.
   *
   * @param code - The text of the file
   * @param syntax - The parser, or `undefined` for PostCSS
   * @returns The place of each report
   */
  const places = async (code: string, syntax?: stylelint.CustomSyntax): Promise<string[]> => {
    const { results } = await stylelint.lint({
      code,
      config: {
        plugins: ['./src/index.ts'],
        rules: { [RULE]: true },
        ...(syntax ? { customSyntax: syntax } : {}),
      },
    });
    const { warnings } = results[0]!;
    expect(warnings.filter(({ rule }) => rule !== RULE)).toEqual([]);
    return warnings.map(({ line, column, endColumn }) => `${line}:${column}-${endColumn}`);
  };

  const CSS: [name: string, code: string, expected: string[]][] = [
    ['grid-template-columns', '.a { grid-template-columns: [full]minmax(0, 1fr) }', []],
    ['grid-template-rows', '.a {\n  grid-template-rows: [full]auto;\n}', []],
    ['grid-template', '.a { grid-template: [b]auto / [c]auto }', []],
    ['grid', '.a { grid: [b]auto / auto }', []],
    ['a value after a function', '.a { border: calc(1px)solid }', []],
    ['a value in a nested rule', '.a { .b { grid-template-rows: [b]auto } }', []],
    ['a line break between two compounds', '[b]\nc { top: 0 }', []],
    ['a selector on two lines', '.a\n[b]c { top: 0 }', ['2:4-5']],
    ['a Windows line break', '.a\r\n[b]c { top: 0 }', ['2:4-5']],
    ['a selector list', '.a,\n[b]c { top: 0 }', ['2:4-5']],
    ['a comment with a bracket', '.a /* [x]y { */\n[b]c { top: 0 }', ['2:4-5']],
    ['a rule in a rule', '.a { [b]c { top: 0 } }', ['1:9-10']],
    ['a rule in two rules', '.a { .b { [b]c { top: 0 } } }', ['1:14-15']],
    ['a selector beside a value', '[b]c { grid-template-rows: [d]auto }', ['1:4-5']],
    ['a universal selector before a type', '*a { top: 0 }', ['1:2-3']],
    ['a universal selector after a type', 'a*b { top: 0 }', ['1:3-4']],
    ['a universal selector after a space', '.a *-b { top: 0 }', ['1:5-7']],
    ['a universal selector with a namespace', '*|a, *|*, a|* { top: 0 }', []],
    ['a universal selector before a class', '*.a, *[b], ** { top: 0 }', []],
    ['an asterisk in brackets', '[b*=c], :lang(*-CH), ::part(*a) { top: 0 }', []],
    ['an escaped hash before the block', '[b]c.d\\#{e: f(g)h}', ['1:4-5']],
    ['an escaped asterisk', '.a\\*b { top: 0 }', []],
    ['a brace in a string', '[b="{"]c { top: 0 }', ['1:8-9']],
    ['an empty rule', '[b]c {}', ['1:4-5']],
    ['a byte order mark', '\uFEFF[b]c { top: 0 }', ['1:4-5']],
  ];
  const SCSS: typeof CSS = [
    ['a string in an interpolation in a string', '[b="#{"]a"}"] { top: 0 }', []],
    ['a selector after such a string', '[b="#{"]a"}"]c { top: 0 }', ['1:14-15']],
    ['a brace in an interpolation', '[b="#{"}]d"}"] { top: 0 }', []],
    ['a nested property', '.a { grid: { template-rows: [b]auto; } }', []],
    ['a nested property after an asterisk', '.a { *font: { size: 1px; } }', []],
    ['a variable in a rule', '.a { $x: [b]c; d: $x; }', []],
    ['a // comment', '.a // [x]y {\n[b]c { top: 0 }', ['2:4-5']],
    ['@at-root', '.a { @at-root [b]c { top: 0 } }', ['1:18-19']],
    ['@at-root alone', '@at-root .a\n[b]c { top: 0 }', ['2:4-5']],
  ];

  it.each([
    ...CSS.map((one) => ['css', ...one] as const),
    ...SCSS.map((one) => ['scss', ...one] as const),
  ])('agrees with Dart Sass in %s on %s', (syntax, _name, code, expected) => {
    const isReported = expected.length > 0;
    expect(compile(sass1, code, undefined, syntax)).toMatchObject({
      ids: isReported ? ['adjacent-compounds'] : [],
    });
    const { error } = compile(sass2, code, undefined, syntax);
    if (isReported) expect(error).toContain('Adjacent compound selectors');
    else expect(error).toBeUndefined();
  });

  it.each(CSS)('reads %s in CSS', async (_name, code, expected) => {
    expect(await places(code)).toEqual(expected);
  });

  it.each([...CSS, ...SCSS])('reads %s in postcss-scss', async (_name, code, expected) => {
    expect(await places(code, postcssScss)).toEqual(expected);
  });

  it.each([...CSS, ...SCSS])('reads %s in SCSS of sass-parser', async (_name, code, expected) => {
    expect(await places(code, sassParserScss)).toEqual(expected);
  });
});
