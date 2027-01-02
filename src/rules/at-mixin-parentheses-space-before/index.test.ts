import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-mixin-parentheses-space-before';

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
      '@mixin a ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:10',
      '@mixin a($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'never',
      'a space after the shorthand',
      '=a ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:4',
      '=a($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'never',
      'two spaces',
      '=a  ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:5',
      '=a($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    ['never', 'a tab', '=a\t($n)\n  b: 1\n.x\n  +a(2)\n', '1:4', '=a($n)\n  b: 1\n.x\n  +a(2)\n'],
    [
      'never',
      'a name with a hyphen',
      '@mixin a-b_c ($n)\n  b: 1\n.x\n  +a-b_c(2)\n',
      '1:14',
      '@mixin a-b_c($n)\n  b: 1\n.x\n  +a-b_c(2)\n',
    ],
    [
      'never',
      'an escape of a number',
      '=\\28  ($n)\n  b: 1\n.x\n  +\\28 (2)\n',
      '1:7',
      '=\\28($n)\n  b: 1\n.x\n  +\\28 (2)\n',
    ],
    [
      'never',
      'an escape in the name',
      '=sm\\:a ($n)\n  b: 1\n.x\n  +sm\\:a(2)\n',
      '1:8',
      '=sm\\:a($n)\n  b: 1\n.x\n  +sm\\:a(2)\n',
    ],
    [
      'never',
      'an escaped parenthesis',
      '=a\\( ($n)\n  b: 1\n.x\n  +a\\((2)\n',
      '1:6',
      '=a\\(($n)\n  b: 1\n.x\n  +a\\((2)\n',
    ],
    [
      'never',
      'a space in the name',
      '=\\61 b ($n)\n  b: 1\n.x\n  +ab(2)\n',
      '1:8',
      '=\\61 b($n)\n  b: 1\n.x\n  +ab(2)\n',
    ],
    [
      'never',
      'an escape of six digits',
      '=\\000061 b ($n)\n  b: 1\n.x\n  +ab(2)\n',
      '1:12',
      '=\\000061 b($n)\n  b: 1\n.x\n  +ab(2)\n',
    ],
    [
      'always',
      'two spaces after an escape',
      '=\\28  ($n)\n  b: 1\n.x\n  +\\28 (2)\n',
      '1:7',
      '=\\28 ($n)\n  b: 1\n.x\n  +\\28 (2)\n',
    ],
    [
      'never',
      'a name outside ASCII',
      '=é ($n)\n  b: 1\n.x\n  +é(2)\n',
      '1:4',
      '=é($n)\n  b: 1\n.x\n  +é(2)\n',
    ],
    ['never', 'empty parentheses', '=a ()\n  b: 1\n.x\n  +a\n', '1:4', '=a()\n  b: 1\n.x\n  +a\n'],
    [
      'never',
      'a space after the sign and the name',
      '= a ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:5',
      '= a($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'never',
      'a comment',
      '=a /* ( */ ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:12',
      '=a /* ( */($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'never',
      'a comment after @mixin',
      '@mixin/* c */a ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:16',
      '@mixin/* c */a($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'never',
      'a default with a parenthesis',
      '=a ($n, $m: ")(")\n  b: 1\n.x\n  +a(2)\n',
      '1:4',
      '=a($n, $m: ")(")\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'always',
      'no space',
      '@mixin a($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:9',
      '@mixin a ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'always',
      'no space after the shorthand',
      '=a($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:3',
      '=a ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'always',
      'two spaces',
      '=a  ($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:5',
      '=a ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    ['always', 'a tab', '=a\t($n)\n  b: 1\n.x\n  +a(2)\n', '1:4', '=a ($n)\n  b: 1\n.x\n  +a(2)\n'],
    [
      'always',
      'a hyphen',
      '@mixin a-b($n)\n  b: 1\n.x\n  +a-b(2)\n',
      '1:11',
      '@mixin a-b ($n)\n  b: 1\n.x\n  +a-b(2)\n',
    ],
    [
      'always',
      'spaces after @mixin',
      '@mixin  a($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:10',
      '@mixin  a ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'always',
      'a comment',
      '=a/* ( */($n)\n  b: 1\n.x\n  +a(2)\n',
      '1:10',
      '=a/* ( */ ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
    [
      'always',
      'a name on the next line',
      '@mixin\n  a($n)\n  b: 1\n.x\n  +a(2)\n',
      '2:4',
      '@mixin\n  a ($n)\n  b: 1\n.x\n  +a(2)\n',
    ],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['never', 'no space', '@mixin a($n)\n  b: 1\n.x\n  +a(2)\n'],
    ['never', 'no space after the shorthand', '=a($n)\n  b: 1\n.x\n  +a(2)\n'],
    ['never', 'no parentheses', '@mixin a\n  b: 1\n.x\n  +a\n'],
    ['never', 'no parentheses in the shorthand', '=a\n  b: 1\n.x\n  +a\n'],
    ['never', 'spaces after @mixin', '@mixin  a($n: 10)\n  b: 1\n.x\n  +a(2)\n'],
    ['never', 'empty parentheses', '=a()\n  b: 1\n.x\n  +a\n'],
    ['never', 'spaces inside the parentheses', '=a( $n )\n  b: 1\n.x\n  +a(2)\n'],
    ['never', 'a call', '=a($n)\n  b: 1\n.x\n  +a (2)\n'],
    ['never', 'a parenthesis in the block', '=a\n  b: (1 + 2)\n.x\n  +a\n'],
    ['always', 'one space', '@mixin a ($n: 10)\n  b: 1\n.x\n  +a(2)\n'],
    ['always', 'one space after the shorthand', '=a ($n)\n  b: 1\n.x\n  +a(2)\n'],
    ['always', 'no parentheses', '@mixin a\n  b: 1\n.x\n  +a\n'],
    ['always', 'empty parentheses', '=a ()\n  b: 1\n.x\n  +a\n'],
    ['always', 'an escape of a number', '=\\28 ($n)\n  b: 1\n.x\n  +\\28 (2)\n'],
    ['always', 'another at-rule', '@bar foo(1)\n  b: 1\n'],
    ['always', 'capitals, which Sass writes to the CSS', '@MIXIN a($n)\n  b: 1\n'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n=a ($n)\n  b: $n\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`3:4 ${MESSAGES.never}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      '@mixin a ($n) { b: 1; }\n@mixin b($n) { b: 1; }\n@mixin c\n($n) { b: 1; }\n@mixin d // e\n  ($n) { b: 1; }\n@mixin e{ b: (1); }\n';
    expect(await lint('never', code, syntax)).toEqual(
      ['1:10', '4:1'].map((at) => `${at} ${MESSAGES.never}`),
    );
  });

  it('accepts code that postcss-scss alone reads', async () => {
    const code = '@mixin;\n@mixin {}\n@mixin a#{$b} ($n) {}\n@mixin ($n) {}\n@mixin a';
    expect(await lint('never', code, 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '=a ($n)\n  b: 1\n.x\n  +a(2)\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
