import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/dollar-variable-colon-newline-after';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const MESSAGES: Record<string, string> = {
  always: `Expected a line break after ":" (${RULE})`,
  'always-multi-line': `Expected a line break after ":" with a value on several lines (${RULE})`,
};

/**
 * Lints a stylesheet.
 *
 * @param rules - The rules, or the setting of this rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The line, the column and the text of each report
 */
async function lint(
  rules: string | stylelint.Config['rules'],
  code: string,
  syntax: stylelint.CustomSyntax | 'postcss-scss' = customSyntax,
) {
  const { results } = await stylelint.lint({
    code,
    config: {
      plugins: ['./src/index.ts'],
      customSyntax: syntax,
      rules: typeof rules === 'string' ? { [RULE]: rules } : rules,
    },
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
    const use = '@use "sass:meta"\n';
    const result = compile(
      sass,
      code.includes('.x') ? code : `${use}${code}\n.x\n  b: meta.inspect($a)\n`,
    );
    expect(result.error).toBeUndefined();
    return result.css;
  });
}

/** An option, a form, the code, the place of the report, and the code after the repair. */
type Fault = [option: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    ['always', 'no space', '$a :100px', '1:4', '$a :\n  100px'],
    ['always', 'two spaces', '$a :  100px', '1:4', '$a :\n  100px'],
    ['always', 'a tab', '$a :\t100px', '1:4', '$a :\n  100px'],
    ['always', 'a space', '$a: 100px', '1:3', '$a:\n  100px'],
    ['always', 'a rule', '.x\n  $a: 1px\n  b: $a', '2:5', '.x\n  $a:\n    1px\n  b: $a'],
    ['always', 'parentheses on one line', '$a: (100px)', '1:3', '$a:\n  (100px)'],
    ['always', 'a URL', '$a: url(data:a/b;c)', '1:3', '$a:\n  url(data:a/b;c)'],
    ['always', 'a comment', '$a: /* c */ 1px', '1:3', '$a:\n  /* c */ 1px'],
    ['always', 'a comment on two lines', '$a: /* c\n  d */ 1px', '1:3', '$a:\n  /* c\n  d */ 1px'],
    ['always', 'a flag', '$a:1px!default', '1:3', '$a:\n  1px!default'],
    [
      'always',
      'a module',
      '@use "m"\nm.$a: 3px\n.x\n  b: 1',
      '2:5',
      '@use "m"\nm.$a:\n  3px\n.x\n  b: 1',
    ],
    ['always-multi-line', 'a call', '$a: max(1px,\n  2px)', '1:3', '$a:\n  max(1px,\n    2px)'],
    ['always-multi-line', 'no space', '$a:max(1px,\n  2px)', '1:3', '$a:\n  max(1px,\n    2px)'],
    [
      'always-multi-line',
      'a call open at the end',
      '$a: max(\n  1px,\n  2px\n)',
      '1:3',
      '$a:\n  max(\n    1px,\n    2px\n  )',
    ],
    ['always-multi-line', 'CRLF', '$a: max(1px,\r\n  2px)', '1:3', '$a:\r\n  max(1px,\r\n    2px)'],
    [
      'always-multi-line',
      'a list in brackets',
      '$a: [1px,\n  2px]',
      '1:3',
      '$a:\n  [1px,\n    2px]',
    ],
    ['always-multi-line', 'an operator', '$a: 1px +\n  2px', '1:3', '$a:\n  1px +\n    2px'],
    [
      'always-multi-line',
      'two pairs',
      '$a: (1px + 2px) *\n  (3)',
      '1:3',
      '$a:\n  (1px + 2px) *\n    (3)',
    ],
    [
      'always-multi-line',
      'a string with a parenthesis',
      '$a: ("(" +\n  "b") + ("c")',
      '1:3',
      '$a:\n  ("(" +\n    "b") + ("c")',
    ],
    [
      'always-multi-line',
      'an interpolation',
      '$a: "x#{1 +\n  2}"',
      '1:3',
      '$a:\n  "x#{1 +\n    2}"',
    ],
    [
      'always-multi-line',
      'a flag',
      '$a: max(1px,\n  2px) !default',
      '1:3',
      '$a:\n  max(1px,\n    2px) !default',
    ],
    [
      'always-multi-line',
      'a comment',
      '$a: /* c */ max(1px,\n  2px)',
      '1:3',
      '$a:\n  /* c */ max(1px,\n    2px)',
    ],
    [
      'always-multi-line',
      'a form feed',
      '$a: max(1px,\f  2px)',
      '1:3',
      '$a:\f  max(1px,\f    2px)',
    ],
    ['always-multi-line', 'CR', '$a: max(1px,\r  2px)', '1:3', '$a:\r  max(1px,\r    2px)'],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['always', 'a line break', '$a:\n  100px'],
    ['always', 'a line break in a rule', '.x\n  $a:\n    100px\n  b: $a'],
    ['always', 'a line break and no indentation', '$a :\n100px'],
    ['always', 'a line break on both sides', '$a\n:\n  100px'],
    ['always', 'CRLF on both sides', '$a\r\n:\r\n  100px'],
    ['always', 'parentheses on the next line', '$a:\n  (100px)'],
    ['always', 'a property', '.x\n  width: 100px'],
    ['always', 'a map', '$a: (\n  foo: 1,\n  bar: 2,\n)'],
    ['always', 'a map with !default', '$a: (\n  foo: 1,\n  bar: 2,\n) !default'],
    ['always', 'a map with !default and no space', '$a: (\n  foo: 1,\n  bar: 2,\n)!default'],
    ['always', 'a sum in parentheses', '$a: (1 + 2 + (\n  3\n))'],
    ['always', 'a comment to the end of the line', '$a: // c\n  100px'],
    ['always', 'the default of a parameter', '@function f($b: 1)\n  @return $b\n.x\n  b: f()'],
    ['always', 'the variables of @use', '@use "m" with ($a: 10)\n.x\n  b: m.$a'],
    ['always-multi-line', 'one line', '$a: 100px'],
    ['always-multi-line', 'one line in parentheses', '$a: (100px)'],
    ['always-multi-line', 'a tab', '$a :\t100px'],
    ['always-multi-line', 'a line break before the colon', '$a\n: 100px'],
    ['always-multi-line', 'CRLF before the colon', '$a\r\n: 100px'],
    ['always-multi-line', 'a line break and one line', '$a:\n  0 0 1px red, 0 0 2px blue'],
    ['always-multi-line', 'a property', '.x\n  width: max(1px,\n    2px)'],
    [
      'always-multi-line',
      'a map on the next line',
      '$a:\n  (\n    foo: 1,\n    bar: 2,\n  ) !default',
    ],
    ['always-multi-line', 'a map', '$a: (\n  foo: 1,\n  bar: 2,\n)'],
    ['always-multi-line', 'a map with both flags', '$a: 1\n$a: (\n  foo: 1,\n) !global !default'],
    ['always-multi-line', 'a map with a comment after it', '$a: (\n  foo: 1,\n) // c'],
    ['always-multi-line', 'a map with a parenthesis in a string', '$a: (\n  ")": 1,\n  "(": 2,\n)'],
    ['always-multi-line', 'a map with an escaped parenthesis', '$a: (\n  \\): 1,\n  b: 2,\n)'],
    ['always-multi-line', 'a comment after the value', '$a: 1px /* c\n  d */'],
    ['always-multi-line', 'a comment on two lines', '$a: max(1px, /* c\n  d */ 2px)'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('accepts several values of one variable', async () => {
    const code = '$a: 1\n\n$a:\n  max(2,\n    3)\n\n$a: (\n  bar: 1,\n  qux: 2,\n)\n';
    expect(await lint('always-multi-line', code)).toEqual([]);
  });

  it('marks the colon alone', async () => {
    const { results } = await stylelint.lint({
      code: '$a: max(1px,\n  2px)',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always-multi-line' } },
    });
    expect(results[0]!.warnings[0]).toMatchObject({ line: 1, column: 3, endLine: 1, endColumn: 4 });
  });

  // One form of each value passes the three rules for the colon and the recommended rules.
  it.each([
    ['one line', '$a: 1px\n'],
    ['a call', '$a:\n  max(1px,\n    2px)\n'],
    ['a map', '$a: (\n  "b": 1,\n  "c": 2,\n)\n'],
  ])('agrees with the other rules on %s', async (_form, code) => {
    const colon = {
      'sass/dollar-variable-colon-space-after': 'always',
      'sass/dollar-variable-colon-space-before': 'never',
      [RULE]: 'always-multi-line',
    };
    expect(await lint({ ...recommended.rules, ...colon }, code)).toEqual([]);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n$a: max(1px,\n  2px)\n.x\n  c: $a\n</style>\n';
    expect(await lint('always-multi-line', page, html)).toEqual([
      `3:3 ${MESSAGES['always-multi-line']}`,
    ]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      '$a: 0 0 1px red,\n  0 0 2px blue;\n$b:\n  1px,\n  2px;\n$c: (\n  d: 1\n) !default;\n' +
      'a { $e:1px\n  2px; $f: 1px; }\n';
    const places = ['1:3', '9:7'];
    expect(await lint('always-multi-line', code, syntax)).toEqual(
      places.map((at) => `${at} ${MESSAGES['always-multi-line']}`),
    );
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '$a: max(1px,\n  2px)',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
