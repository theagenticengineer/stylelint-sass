import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-function-parentheses-space-before';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const MESSAGES: Record<string, string> = {
  always: `Expected one space before "(" (${RULE})`,
  never: `Unexpected space before "(" (${RULE})`,
};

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

/** An option, a form, the code, the place of the report, and the code after the repair. */
type Fault = [option: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    [
      'never',
      'a space',
      '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:13',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'two spaces',
      '@function a  ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:14',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'a tab',
      '@function a\t($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:13',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'a line break',
      '@function a\n  ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '2:3',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'CRLF',
      '@function a\r\n  ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '2:3',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'a name with a hyphen',
      '@function a-b_c ($n)\n  @return 1\n.x\n  b: a-b_c(2)\n',
      '1:17',
      '@function a-b_c($n)\n  @return 1\n.x\n  b: a-b_c(2)\n',
    ],
    [
      'never',
      'a name that starts with two lines',
      '@function __a ($n)\n  @return 1\n.x\n  b: _-a(2)\n',
      '1:15',
      '@function __a($n)\n  @return 1\n.x\n  b: _-a(2)\n',
    ],
    [
      'never',
      'empty parentheses',
      '@function a ()\n  @return 1\n.x\n  b: a()\n',
      '1:13',
      '@function a()\n  @return 1\n.x\n  b: a()\n',
    ],
    [
      'never',
      'a comment',
      '@function a /* ( */ ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:21',
      '@function a /* ( */($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'never',
      'a comment after a line comment',
      '@function a // c\n  /* d */ ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '2:11',
      '@function a // c\n  /* d */($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'always',
      'no space',
      '@function a($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:12',
      '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'always',
      'two spaces',
      '@function a  ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:14',
      '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'always',
      'a tab',
      '@function a\t($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:13',
      '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'always',
      'a line break',
      '@function a\n  ($n)\n  @return 1\n.x\n  b: a(2)\n',
      '2:3',
      '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    [
      'always',
      'a hyphen',
      '@function a-b($n)\n  @return 1\n.x\n  b: a-b(2)\n',
      '1:14',
      '@function a-b ($n)\n  @return 1\n.x\n  b: a-b(2)\n',
    ],
    [
      'always',
      'spaces after @function',
      '@function  a($n)\n  @return 1\n.x\n  b: a(2)\n',
      '1:13',
      '@function  a ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['never', 'no space', '@function a($n)\n  @return 1\n.x\n  b: a(2)\n'],
    ['never', 'empty parentheses', '@function a()\n  @return 1\n.x\n  b: a()\n'],
    ['never', 'a default', '@function a($n: (1))\n  @return 1\n.x\n  b: a(2)\n'],
    ['never', 'spaces after @function', '@function  a($n)\n  @return 1\n.x\n  b: a(2)\n'],
    [
      'never',
      'a line break after a comment',
      '@function a // c\n  ($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    ['never', 'CRLF after a comment', '@function a // c \r\n  ($n)\n  @return 1\n.x\n  b: a(2)\n'],
    ['never', 'a function of CSS', '@function --a (--n)\n  result: 1px\n.x\n  b: --a(2)\n'],
    ['always', 'a function of CSS', '@function --a(--n)\n  result: 1px\n.x\n  b: --a(2)\n'],
    [
      'always',
      'a line break after a comment',
      '@function a // c\n($n)\n  @return 1\n.x\n  b: a(2)\n',
    ],
    ['always', 'one space', '@function a ($n: 10)\n  @return 1\n.x\n  b: a(2)\n'],
    ['always', 'empty parentheses', '@function a ()\n  @return 1\n.x\n  b: a()\n'],
    ['always', 'a call', '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n'],
    ['always', 'another at-rule', '@bar foo(1)\n  b: 1\n'],
    ['always', 'capitals, which Sass writes to the CSS', '@FUNCTION a($n)\n  b: 1\n'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n@function a ($n)\n  @return $n\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`3:13 ${MESSAGES.never}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      '@function a ($n) { @return 1; }\n@function b($n) { @return 1; }\n@function c\n($n) { @return 1; }\n@function d // e\n  ($n) { @return 1; }\n@function --e (--n) { result: 1; }\n';
    expect(await lint('never', code, syntax)).toEqual(
      ['1:13', '4:1'].map((at) => `${at} ${MESSAGES.never}`),
    );
  });

  it('accepts code that postcss-scss alone reads', async () => {
    const code =
      '@function;\n@function {}\n@function a#{$b} ($n) {}\n@function ($n) {}\n@function a';
    expect(await lint('never', code, 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '@function a ($n)\n  @return 1\n.x\n  b: a(2)\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
