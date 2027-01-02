import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/dollar-variable-colon-space-before';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const MESSAGES: Record<string, string> = {
  always: `Expected one space before ":" (${RULE})`,
  never: `Unexpected space before ":" (${RULE})`,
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
    ['always', 'no space', '$a: 200px', '1:3', '$a : 200px'],
    ['always', 'no space in a rule', '.x\n  $a: 1px\n  b: $a', '2:5', '.x\n  $a : 1px\n  b: $a'],
    ['always', 'two spaces', '$a  : 200px', '1:5', '$a : 200px'],
    ['always', 'a tab', '$a\t: 200px', '1:4', '$a : 200px'],
    ['always', 'a line break', '$a\n: 200px', '2:1', '$a : 200px'],
    ['always', 'CRLF', '$a\r\n  : 200px', '2:3', '$a : 200px'],
    ['always', 'a comment', '$a/* c */: 200px', '1:10', '$a/* c */ : 200px'],
    ['never', 'a space', '$a : 200px', '1:4', '$a: 200px'],
    ['never', 'a space in a rule', '.x\n  $a : 1px\n  b: $a', '2:6', '.x\n  $a: 1px\n  b: $a'],
    ['never', 'two spaces', '$a  : 200px', '1:5', '$a: 200px'],
    ['never', 'a tab', '$a\t: 200px', '1:4', '$a: 200px'],
    ['never', 'a line break', '$a\n: 200px', '2:1', '$a: 200px'],
    ['never', 'CRLF', '$a\r\n  : 200px', '2:3', '$a: 200px'],
    ['never', 'a comment with a colon', '$a /* b: */ : 1px', '1:13', '$a /* b: */: 1px'],
    ['never', 'a comment with two slashes', '$a /* // */\n  : 1px', '2:3', '$a /* // */: 1px'],
    [
      'never',
      'a module',
      '@use "m"\nm.$a : 3px\n.x\n  b: 1',
      '2:6',
      '@use "m"\nm.$a: 3px\n.x\n  b: 1',
    ],
    ['never', 'two comments', '$a // c\n  /* d */ : 1px', '2:11', '$a // c\n  /* d */: 1px'],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['always', 'a space', '$a :200px'],
    ['always', 'a space after the colon too', '$a : 200px'],
    ['always', 'a line break after the colon', '$a :\n  200px'],
    ['always', 'CRLF after the colon', '$a :\r\n  200px'],
    ['always', 'a property', '.x\n  b: 10px'],
    ['always', 'a URL with a colon', '$a : url(data:application/font-woff;charset=utf-8)'],
    ['always', 'the default of a parameter', '@function f($b:10)\n  @return $b\n$a : f()'],
    ['always', 'the variables of @use', '@use "m" with ($a:10)\n.x\n  b: m.$a'],
    // The line break ends the comment, so the colon cannot move up.
    ['always', 'a line break after a comment', '$a // c\n: 200px'],
    ['never', 'a line break after a comment', '$a // c\n  : 200px'],
    ['never', 'CRLF after a comment', '$a // c  \r\n  : 200px'],
    ['never', 'no space', '$a:200px'],
    ['never', 'a space after the colon', '$a: 200px'],
    ['never', 'a line break after the colon', '$a:\n  200px'],
    ['never', 'CRLF after the colon', '$a:\r\n  200px'],
    ['never', 'a comment beside the colon', '$a /* c */: 200px'],
    ['never', 'the key of a map', '$b: (c : 1)\n$a: 1'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n$a : 1px\n.x\n  $b: 2px\n  c: $b\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`3:4 ${MESSAGES.never}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code = '$a : 1px;\n$b: 2px;\na { $c\n: 1px; width : 10px; $d // c\n  : 2px; }\n';
    const places = ['1:4', '4:1'];
    expect(await lint('never', code, syntax)).toEqual(
      places.map((at) => `${at} ${MESSAGES.never}`),
    );
  });

  it('accepts code that postcss-scss alone reads', async () => {
    expect(await lint('always', '$a/b: 1px;\n$c/: 1px;\n$d: ;', 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '$a : 1px',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
