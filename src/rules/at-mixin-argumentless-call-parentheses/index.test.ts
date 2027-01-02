import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-mixin-argumentless-call-parentheses';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const MESSAGES: Record<string, (name: string) => string> = {
  always: (name) => `Expected "()" in the call of "${name}" (${RULE})`,
  never: (name) => `Unexpected "()" in the call of "${name}" (${RULE})`,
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

/**
 * Writes a stylesheet with a call on its tenth line.
 *
 * @param text - The text from the call on
 * @returns The stylesheet
 */
const sheet = (text: string): string => `=a($n: 1)
  b: $n
  @content
=c($l...)
  b: length($l)
=using
  b: 1
  @content(3)
.x
  ${text}
`;

/** An option, a form, the name, the code, the place, and the code after the repair. */
type Fault = [
  option: string,
  form: string,
  name: string,
  code: string,
  place: string,
  repaired: string,
];

describe(RULE, () => {
  it.each<Fault>([
    ['never', 'the shorthand', 'a', sheet('+a()'), '10:5', sheet('+a')],
    ['never', '@include', 'a', sheet('@include a()'), '10:13', sheet('@include a')],
    ['never', 'a space before', 'a', sheet('+a ()'), '10:6', sheet('+a')],
    ['never', 'a space inside', 'a', sheet('+a( )'), '10:5', sheet('+a')],
    ['never', 'a line break inside', 'a', sheet('+a(\n  )'), '10:5', sheet('+a')],
    ['never', 'CRLF inside', 'a', sheet('+a(\r\n  )'), '10:5', sheet('+a')],
    ['never', 'a rest argument', 'c', sheet('+c()'), '10:5', sheet('+c')],
    ['never', 'a content block', 'a', sheet('+a()\n    d: 1'), '10:5', sheet('+a\n    d: 1')],
    [
      'never',
      'using',
      'using',
      sheet('+using() using ($v)\n    d: $v'),
      '10:9',
      sheet('+using using ($v)\n    d: $v'),
    ],
    [
      'never',
      'using beside the parentheses',
      'using',
      sheet('@include using ()using($v)\n    d: $v'),
      '10:18',
      sheet('@include using using($v)\n    d: $v'),
    ],
    [
      'never',
      'a module',
      'l.put-a',
      '@use "m" as l\n.x\n  +l.put-a()\n',
      '3:11',
      '@use "m" as l\n.x\n  +l.put-a\n',
    ],
    [
      'never',
      'a name with a hyphen and a line',
      'get-a_b',
      '=get_a-b\n  c: 1\n.x\n  +get-a_b()\n',
      '4:11',
      '=get_a-b\n  c: 1\n.x\n  +get-a_b\n',
    ],
    [
      'never',
      'an escape',
      'sm\\:a',
      '=sm\\:a\n  c: 1\n.x\n  +sm\\:a()\n',
      '4:9',
      '=sm\\:a\n  c: 1\n.x\n  +sm\\:a\n',
    ],
    ['never', 'a comment before', 'a', sheet('+a/* ( */()'), '10:12', sheet('+a/* ( */')],
    ['never', 'a comment after', 'a', sheet('+a() // ('), '10:5', sheet('+a // (')],
    [
      'never',
      'a call at the root',
      'a',
      '=a\n  .x\n    b: 1\n+a()\n',
      '4:3',
      '=a\n  .x\n    b: 1\n+a\n',
    ],
    ['always', 'the shorthand', 'a', sheet('+a'), '10:4', sheet('+a()')],
    ['always', '@include', 'a', sheet('@include a'), '10:12', sheet('@include a()')],
    ['always', 'a comment', 'a', sheet('+a // ()'), '10:4', sheet('+a() // ()')],
    [
      'always',
      'a comment after @include',
      'a',
      sheet('@include /* b() */ a'),
      '10:22',
      sheet('@include /* b() */ a()'),
    ],
    ['always', 'a content block', 'a', sheet('+a\n    d: 1'), '10:4', sheet('+a()\n    d: 1')],
    [
      'always',
      'using',
      'using',
      sheet('+using using ($v)\n    d: $v'),
      '10:4',
      sheet('+using() using ($v)\n    d: $v'),
    ],
    [
      'always',
      'using with no space',
      'using',
      sheet('+using using($v)\n    d: $v'),
      '10:4',
      sheet('+using() using($v)\n    d: $v'),
    ],
    [
      'always',
      'a module',
      'l.put-a',
      '@use "m" as l\n.x\n  +l.put-a\n',
      '3:4',
      '@use "m" as l\n.x\n  +l.put-a()\n',
    ],
    [
      'always',
      'an escape of a number',
      '\\28 ',
      '=\\28()\n  b: 1\n.x\n  +\\28 \n',
      '4:4',
      '=\\28()\n  b: 1\n.x\n  +\\28 ()\n',
    ],
  ])('%s reports %s', async (option, _form, name, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]!(name)}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['never', 'no parentheses', sheet('+a')],
    ['never', 'using', sheet('+using using ($v)\n    d: $v')],
    ['never', 'using with no value', sheet('+a using ()\n    d: 1')],
    ['never', 'an argument', sheet('+a(2)')],
    ['never', 'a string with parentheses', sheet('+a("()")')],
    ['never', 'an empty list', sheet('+c(())')],
    ['never', 'an argument and using', sheet('@include c ("()")\n  +using using ($v)\n    d: $v')],
    ['never', 'a comment inside', sheet('+a(/* none */)')],
    ['never', 'a line comment inside', sheet('+a( // none\n  )')],
    ['never', 'a declaration', '=e()\n  b: 1\n.x\n  +e\n'],
    ['never', '@content', '=e\n  @content()\n.x\n  +e\n    b: 1\n'],
    [
      'never',
      'an escape that takes the next space',
      '=\\28()\n  b: 1\n  @content(3)\n.x\n  +\\28()using ($v)\n    d: $v\n',
    ],
    ['never', 'capitals, which Sass writes to the CSS', '.x\n  @INCLUDE a()\n'],
    ['always', 'empty parentheses', sheet('+a()')],
    ['always', 'a space before', sheet('@include a ( )')],
    ['always', 'an argument', sheet('+a( 10)')],
    ['always', 'empty parentheses and using', sheet('+using()using ($v)\n    d: $v')],
    ['always', 'a comment before the parentheses', sheet('+a/* c */()')],
    ['always', 'a comment inside', sheet('+a(/* none */)')],
    ['always', 'a declaration', '=e\n  b: 1\n.x\n  +e()\n'],
    ['always', 'another at-rule', '@bar foo\n  b: 1\n'],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n.x\n  +a()\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`4:5 ${MESSAGES['never']!('a')}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      'a { @include a() ; @include b; @include c (){ d: (1); } @include e\n() using ($f) { g: 1; }\n' +
      '@include h{ i: (1); } @include j(1); @include k using ($l) { m: 1; } @include n }';
    expect(await lint('never', code, syntax)).toEqual([
      `1:15 ${MESSAGES['never']!('a')}`,
      `1:43 ${MESSAGES['never']!('c')}`,
      `2:1 ${MESSAGES['never']!('e')}`,
    ]);
    expect(await lint('always', code, syntax)).toEqual([
      `1:29 ${MESSAGES['always']!('b')}`,
      `3:10 ${MESSAGES['always']!('h')}`,
      `3:47 ${MESSAGES['always']!('k')}`,
      `3:79 ${MESSAGES['always']!('n')}`,
    ]);
  });

  it.each(['always', 'never'])('%s accepts code that postcss-scss alone reads', async (option) => {
    const code = '@include;\n@include {}\n@include ();\n@include "a" ();\n@include';
    expect(await lint(option, code.replace(/^.*"a".*\n/m, ''), 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: sheet('+a()'),
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
