import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-else-empty-line-before';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const REJECTED = `Unexpected empty line before @else (${RULE})`;

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The line, the column and the text of each report
 */
async function lint(
  setting: unknown,
  code: string,
  syntax: stylelint.CustomSyntax | 'postcss-scss' = customSyntax,
) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  const { warnings, invalidOptionWarnings, parseErrors } = results[0]!;
  expect([...invalidOptionWarnings, ...parseErrors]).toEqual([]);
  return warnings.map(({ line, column, text }) => `${line}:${column} ${text}`);
}

/**
 * Compiles a stylesheet.
 *
 * @param code - The stylesheet
 * @returns The CSS of both versions of Dart Sass
 */
function css(code: string) {
  return [sass1, sass2].map((sass) => {
    const result = compile(sass, code);
    expect(result.error).toBeUndefined();
    return result.css;
  });
}

/** A setting of the rule by the name that a test shows. */
const SETTINGS: Record<string, unknown> = {
  never: 'never',
};

/** A setting, a form, the code, the place of the report, and the code after the repair. */
type Fault = [setting: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    [
      'never',
      'an empty line',
      '.a\n  @if false\n    top: 0\n\n  @else\n    top: 1px\n',
      '5:3',
      '.a\n  @if false\n    top: 0\n  @else\n    top: 1px\n',
    ],
    [
      'never',
      'two empty lines',
      '.a\n  @if false\n    top: 0\n\n\n  @else if true\n    top: 1px\n',
      '6:3',
      '.a\n  @if false\n    top: 0\n  @else if true\n    top: 1px\n',
    ],
    [
      'never',
      'lines of spaces and tabs',
      '.a\n  @if false\n    top: 0\n    \n\t\n  @else\n    top: 1px\n',
      '6:3',
      '.a\n  @if false\n    top: 0\n  @else\n    top: 1px\n',
    ],
    [
      'never',
      'CRLF',
      '.a\r\n  @if false\r\n    top: 0\r\n\r\n  @else\r\n    top: 1px\r\n',
      '5:3',
      '.a\r\n  @if false\r\n    top: 0\r\n  @else\r\n    top: 1px\r\n',
    ],
    [
      'never',
      'a deeper block above',
      '@if true\n  .a\n    .b\n      top: 0\n\n@else\n  .a\n    top: 1px\n',
      '6:1',
      '@if true\n  .a\n    .b\n      top: 0\n@else\n  .a\n    top: 1px\n',
    ],
    [
      'never',
      'an empty clause above',
      '.a\n  @if false\n\n  @else\n    top: 1px\n',
      '4:3',
      '.a\n  @if false\n  @else\n    top: 1px\n',
    ],
    [
      'never',
      'a comment above',
      '.a\n  @if false\n    top: 0\n    // @else\n\n  @else\n    top: 1px\n',
      '6:3',
      '.a\n  @if false\n    top: 0\n    // @else\n  @else\n    top: 1px\n',
    ],
    [
      'never',
      'a block comment with no end above',
      '.a\n  @if true\n    top: 0\n    /* b\n\n  @else\n    top: 1px\n',
      '6:3',
      '.a\n  @if true\n    top: 0\n    /* b\n  @else\n    top: 1px\n',
    ],
    [
      'never',
      'a comment beside the code above',
      '.a\n  @if false\n    top: 0 // b\n\n  @else // c\n    top: 1px\n',
      '5:3',
      '.a\n  @if false\n    top: 0 // b\n  @else // c\n    top: 1px\n',
    ],
    [
      'never',
      'a variable above',
      '.a\n  @if true\n    $b: 1\n\n  @else\n    top: 1px\n',
      '5:3',
      '.a\n  @if true\n    $b: 1\n  @else\n    top: 1px\n',
    ],
  ])('%s reports %s', async (setting, _form, code, place, repaired) => {
    expect(await lint(SETTINGS[setting], code)).toEqual([`${place} ${REJECTED}`]);
    expect(await lint(SETTINGS[setting], repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[setting: string, form: string, code: string]>([
    [
      'never',
      'no empty line',
      '.a\n  @if false\n    top: 0\n  @else if true\n    top: 1px\n  @else\n    top: 2px\n',
    ],
    [
      'never',
      'an empty line in a clause',
      '.a\n  @if false\n\n    top: 0\n\n    left: 0\n  @else\n\n    top: 1px\n',
    ],
    ['never', 'an empty line above @if', '.a\n  top: 0\n\n  @if true\n    left: 0\n'],
    ['never', 'another at-rule', '@if true\n  .a\n    top: 0\n\n@media print\n  .a\n    top: 0\n'],
    [
      'never',
      '@elseif, which Dart Sass 2 writes to the CSS',
      '.a\n  @if false\n    top: 0\n\n  @elseif true\n    top: 1px\n',
    ],
    ['never', '@else in a string and a comment', '.a\n  top: "@else"\n\n  // @else\n'],
  ])('%s accepts %s', async (setting, _form, code) => {
    expect(await lint(SETTINGS[setting], code)).toEqual([]);
    css(code);
  });

  it('names the line of each clause', async () => {
    const code = `=a($b)
  @if $b == 1
    c: 1

  @else if $b == 2
    c: 2
    @if $b
      c: 3

    @else
      c: 4

  @else
    c: 5
`;
    expect(await lint('never', code)).toEqual(
      ['5:3', '10:5', '13:3'].map((at) => `${at} ${REJECTED}`),
    );
  });

  it('reads an indented block of a page', async () => {
    const page =
      '<p>a</p>\n<style lang="sass">\n.x\n  @if 1\n    b: 1\n\n  @else\n    b: 2\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`7:3 ${REJECTED}`]);
  });

  it('marks the name', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  @if true\n    top: 0\n\n  @else\n    left: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'never' } },
    });
    const places = results[0]!.warnings.map((warning) => [warning.column, warning.endColumn]);
    expect(places).toEqual([[3, 8]]);
  });

  it('leaves a node of another plugin out', async () => {
    // A node that a plugin adds has no place in the text.
    const syntax = {
      ...sassParserScss,
      parse: (code: string) => {
        const root = scss.parse(code.toString());
        root.walk((node) => {
          if (node.type !== 'rule') node.source = undefined;
        });
        return root;
      },
    } as unknown as stylelint.CustomSyntax;
    expect(await lint('never', '@if $a { @debug 1; }\n\n@else { @debug 2; }', syntax)).toEqual([]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const places = async (setting: string, code: string) =>
      (await lint(SETTINGS[setting], code, syntax)).map((text) => text.split(' ')[0]);
    const code =
      'a { @if $a { b: 1; }\n\n@else if $a { b: 2;\n\n} @else { b: 3; }\n@if $a { }\n@else { } }\n';
    expect(await places('never', code)).toEqual(['3:1']);
  });

  it('accepts code that postcss-scss alone reads', async () => {
    expect(await lint('never', '@else;\n@else', 'postcss-scss')).toEqual([]);
    expect(await lint('never', '@if $a {}\n\n@elseif $a {}', 'postcss-scss')).toEqual([]);
  });

  it.each([true, 'always'].map((setting) => [setting]))(
    'refuses the unknown setting %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: '.a\n  @if true\n    top: 0\n\n  @else\n    left: 0\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.warnings).toEqual([]);
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    },
  );
});
