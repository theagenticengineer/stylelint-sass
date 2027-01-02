import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/dollar-variable-colon-space-after';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const EXPECTED = `Expected one space after ":" (${RULE})`;
const AT_LEAST = `Expected a space after ":" (${RULE})`;
const REJECTED = `Unexpected space after ":" (${RULE})`;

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
 * Compiles a stylesheet, with a rule that prints `$a`.
 *
 * @param code - The stylesheet
 * @returns The CSS of both versions of Dart Sass
 */
function css(code: string) {
  return [sass1, sass2].map((sass) => {
    const result = compile(sass, code.includes('.x') ? code : `${code}\n.x\n  b: $a\n`);
    expect(result.error).toBeUndefined();
    return result.css;
  });
}

/** An option, a form, the code, the place of the report, and the code after the repair. */
type Fault = [option: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    ['always', 'no space', '$a:10px', '1:3', '$a: 10px'],
    ['always', 'no space in a rule', '.x\n  $a:10px\n  b: $a', '2:5', '.x\n  $a: 10px\n  b: $a'],
    ['always', 'a space before the colon alone', '$a :10px', '1:4', '$a : 10px'],
    ['always', 'two spaces', '$a:  10px', '1:3', '$a: 10px'],
    ['always', 'a tab', '$a:\t10px', '1:3', '$a: 10px'],
    ['always', 'a line break', '$a:\n  10px', '1:3', '$a: 10px'],
    ['always', 'CRLF', '$a:\r\n  10px', '1:3', '$a: 10px'],
    ['always', 'an empty line', '$a:\n\n  10px', '1:3', '$a: 10px'],
    ['always', 'a flag', '$a:10px!default', '1:3', '$a: 10px!default'],
    ['always', 'several lines', '$a:max(1px,\n  2px)', '1:3', '$a: max(1px,\n  2px)'],
    ['always', 'a list in parentheses', '$a:(1px,\n  2px)', '1:3', '$a: (1px,\n  2px)'],
    ['always', 'a comment', '$a:/* c */ 10px', '1:3', '$a: /* c */ 10px'],
    ['always', 'a comment to the end of the line', '$a:// c\n  10px', '1:3', '$a: // c\n  10px'],
    ['always', 'a comment before the colon', '$a /* b: */:1px', '1:12', '$a /* b: */: 1px'],
    [
      'always',
      'a module',
      '@use "m"\nm.$a:3px\n.x\n  b: 1',
      '2:5',
      '@use "m"\nm.$a: 3px\n.x\n  b: 1',
    ],
    ['never', 'a space', '$a: 10px', '1:3', '$a:10px'],
    ['never', 'a space in a rule', '.x\n  $a : 1px\n  b: $a', '2:6', '.x\n  $a :1px\n  b: $a'],
    ['never', 'two spaces', '$a:  10px', '1:3', '$a:10px'],
    ['never', 'a tab', '$a :\t10px', '1:4', '$a :10px'],
    ['never', 'a line break', '$a :\n  10px', '1:4', '$a :10px'],
    ['never', 'CRLF', '$a :\r\n  10px', '1:4', '$a :10px'],
    ['never', 'a sign', '$a: -1px', '1:3', '$a:-1px'],
    ['never', 'a comment to the end of the line', '$a: // c\n  10px', '1:3', '$a:// c\n  10px'],
    ['always-single-line', 'no space', '$a :10px', '1:4', '$a : 10px'],
    ['always-single-line', 'two spaces', '$a:  10px', '1:3', '$a: 10px'],
    ['always-single-line', 'a tab', '$a:\t10px', '1:3', '$a: 10px'],
    ['always-single-line', 'a line break', '$a:\n  10px', '1:3', '$a: 10px'],
    ['always-single-line', 'CRLF', '$a:\r\n  10px', '1:3', '$a: 10px'],
    ['always-single-line', 'a comment after it', '$a:1px // c', '1:3', '$a: 1px // c'],
    ['at-least-one-space', 'no space', '$a:10px', '1:3', '$a: 10px'],
    ['at-least-one-space', 'a tab', '$a:\t10px', '1:3', '$a: 10px'],
    ['at-least-one-space', 'a line break', '$a:\n  10px', '1:3', '$a: 10px'],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    const messages: Record<string, string> = { never: REJECTED, 'at-least-one-space': AT_LEAST };
    expect(await lint(option, code)).toEqual([`${place} ${messages[option] ?? EXPECTED}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['always', 'a space', '$a: 10px'],
    ['always', 'a space before the colon too', '$a : 10px'],
    ['always', 'a line break before the colon', '$a\n  : 10px'],
    ['always', 'CRLF before the colon', '$a\r\n  : 10px'],
    ['always', 'a URL with a colon', '$a: url(data:application/font-woff;charset=utf-8)'],
    ['always', 'a comment after the space', '$a: // c\n  10px'],
    ['always', 'a property', '.x\n  b:10px'],
    ['always', 'a custom property', '.x\n  --b:10px'],
    ['always', 'the default of a parameter', '@function f($b:10)\n  @return $b\n$a: f()'],
    ['always', 'an argument', '@function f($b)\n  @return $b\n$a: f($b:10)'],
    ['always', 'the variables of @use', '@use "m" with ($a:10)\n.x\n  b: m.$a'],
    ['always', 'the key of a map', '$b: (c:1)\n$a: 1'],
    ['always', 'a line break before several lines', '$a:\n  max(1px,\n    2px)'],
    ['always', 'a line break before a comment line', '$a:\n  // c\n  10px'],
    ['always', 'a byte order mark', '\uFEFF$a: 10px'],
    ['never', 'no space', '$a:10px'],
    ['never', 'a space before the colon alone', '$a :10px'],
    ['never', 'a line break before the colon', '$a\n  :10px'],
    ['never', 'a map', '$b:(key: value)\n$a:1'],
    ['never', 'a line break before several lines', '$a:\n  max(1px,\n    2px)'],
    ['always-single-line', 'a space', '$a: 10px'],
    ['always-single-line', 'no space before several lines', '$a:max(1px,\n  2px)'],
    ['always-single-line', 'a tab before several lines', '$a:\tmax(1px,\r\n  2px)'],
    ['always-single-line', 'a line break before several lines', '$a:\n  max(1px,\n    2px)'],
    ['at-least-one-space', 'a space', '$a: 10px'],
    ['at-least-one-space', 'many spaces', '$a:    10px'],
    ['at-least-one-space', 'a space and a line break', '$a: \n  10px'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('reads the line of a file with a byte order mark', async () => {
    expect(await lint('always', '\uFEFF$a:1\n$b:2')).toEqual([
      `1:3 ${EXPECTED}`,
      `2:3 ${EXPECTED}`,
    ]);
  });

  it('marks the colon alone', async () => {
    const { results } = await stylelint.lint({
      code: '$a:\n  10px',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.warnings[0]).toMatchObject({ line: 1, column: 3, endLine: 1, endColumn: 4 });
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n$a:1px\n.x\n  $b: 2px\n  c: $b\n</style>\n';
    expect(await lint('always', page, html)).toEqual([`3:3 ${EXPECTED}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      '$a:1px;\n$b: 2px;\na { $c:1px,\n  2px; $d:\n  1px,\n  2px; $e:\n 3px }\n@mixin m($f:1) { top: $f; }\n';
    const places = ['1:3', '3:7', '6:10'];
    expect(await lint('always', code, syntax)).toEqual(places.map((at) => `${at} ${EXPECTED}`));
  });

  it('throws on no value that postcss-scss alone accepts', async () => {
    expect(await lint('always', '$a:;\n$b:', 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '$a:1px',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'sometimes' } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
