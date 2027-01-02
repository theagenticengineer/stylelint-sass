import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-else-if-parentheses-space-before';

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

/**
 * Writes a stylesheet with a clause on its fifth line.
 *
 * @param text - The text from the clause on
 * @returns The stylesheet
 */
const sheet = (text: string): string => `$a: true
@if not $a
  .x
    b: 1
${text}
  .x
    b: 2
`;

/** An option, a form, the code, the place of the report, and the code after the repair. */
type Fault = [option: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    ['always', 'no space', sheet('@else if($a)'), '5:9', sheet('@else if ($a)')],
    ['always', 'two spaces', sheet('@else if  ($a)'), '5:11', sheet('@else if ($a)')],
    ['always', 'a tab', sheet('@else if\t($a)'), '5:10', sheet('@else if ($a)')],
    ['always', 'a line break', sheet('@else if\n  ($a)'), '6:3', sheet('@else if ($a)')],
    ['always', 'CRLF', sheet('@else if\r\n  ($a)'), '6:3', sheet('@else if ($a)')],
    [
      'always',
      'several parts',
      sheet('@else if($a == 0 or ($a == 5 and $a) or $a)'),
      '5:9',
      sheet('@else if ($a == 0 or ($a == 5 and $a) or $a)'),
    ],
    [
      'always',
      'a part of the condition',
      sheet('@else if($a or false) and $a'),
      '5:9',
      sheet('@else if ($a or false) and $a'),
    ],
    ['always', 'a comment', sheet('@else if/* ( */($a)'), '5:16', sheet('@else if/* ( */ ($a)')],
    [
      'always',
      'a comment after @else',
      sheet('@else /* if ( */ if($a)'),
      '5:20',
      sheet('@else /* if ( */ if ($a)'),
    ],
    ['always', 'capitals', sheet('@ELSE IF($a)'), '5:9', sheet('@ELSE IF ($a)')],
    [
      'always',
      'a comment after a line comment',
      sheet('@else if // c\n  /* d */($a)'),
      '6:10',
      sheet('@else if // c\n  /* d */ ($a)'),
    ],
    ['never', 'a space', sheet('@else if ($a)'), '5:10', sheet('@else if($a)')],
    ['never', 'two spaces', sheet('@else if  ($a)'), '5:11', sheet('@else if($a)')],
    ['never', 'a line break', sheet('@else if\n  ($a)'), '6:3', sheet('@else if($a)')],
    [
      'never',
      'several parts',
      sheet('@else if ($a == 0 or ($a == 5 and $a) or $a)'),
      '5:10',
      sheet('@else if($a == 0 or ($a == 5 and $a) or $a)'),
    ],
  ])('%s reports %s', async (option, _form, code, place, repaired) => {
    expect(await lint(option, code)).toEqual([`${place} ${MESSAGES[option]}`]);
    expect(await lint(option, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[option: string, form: string, code: string]>([
    ['always', 'one space', sheet('@else if ($a)')],
    ['always', 'no parentheses', sheet('@else if $a')],
    ['always', 'a parenthesis in the condition', sheet('@else if $a or($a > 5 and $a < 10)')],
    ['always', 'not', sheet('@else if not($a == 1)')],
    ['always', 'a call', sheet('@else if type-of($a) == bool')],
    ['always', 'a name that starts with if', sheet('@else if if(sass($a): 1)')],
    ['always', '@else alone', sheet('@else')],
    ['always', '@if and @while', '$i: 1\n@if($i == 1)\n  .x\n    b: 1\n@while($i < 2)\n  $i: 2\n'],
    ['always', 'a line break after a comment', sheet('@else if // c\n  ($a)')],
    ['always', '@elseif, which Sass writes to the CSS', sheet('@elseif($a)')],
    ['always', 'another at-rule', '@bar if(1)\n  b: 1\n'],
    ['never', 'no space', sheet('@else if($a)')],
    ['never', 'no parentheses', sheet('@else if $a')],
    ['never', 'a parenthesis in the condition', sheet('@else if $a or ($a > 5 and $a < 10)')],
    ['never', 'a line break after a comment', sheet('@else if // c \r\n  ($a)')],
  ])('%s accepts %s', async (option, _form, code) => {
    expect(await lint(option, code)).toEqual([]);
    css(code);
  });

  it('names the line of each clause', async () => {
    const code = `=a($b)
  @if $b == 1
    c: 1
  @else if($b == 2)
    c: 2
    @if $b
      c: 3
    @else if($b == 3)
      c: 4
  @else if($b == 4)
    c: 5
  @else
    c: 6
`;
    const places = ['4:11', '8:13', '10:11'];
    expect(await lint('always', code)).toEqual(places.map((at) => `${at} ${MESSAGES.always}`));
  });

  it('reads an indented block of a page', async () => {
    const page =
      '<p>a</p>\n<style lang="sass">\n.x\n  @if 1\n    b: 1\n  @else if (2)\n    b: 2\n</style>\n';
    expect(await lint('never', page, html)).toEqual([`6:12 ${MESSAGES.never}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const code =
      'a { @if $a { b: 1; } @else if ($a) { b: 2; }\n@else if($a) { b: 3; } @else if\n($a) { b: 4; } @else { b: 5; } }\n';
    expect(await lint('never', code, syntax)).toEqual(
      ['1:31', '3:1'].map((at) => `${at} ${MESSAGES.never}`),
    );
  });

  it('accepts @elseif of .scss, which Dart Sass 2 writes to the CSS', async () => {
    const code = '@if $a {} @elseif ($a) {} @else if ($a) {}';
    expect(await lint('never', code, sassParserScss)).toEqual([`1:36 ${MESSAGES.never}`]);
  });

  it('accepts code that postcss-scss alone reads', async () => {
    const code = '@else;\n@else if;\n@else if {}\n@else iffy ($a) {}\n@else ($a) {}\n@else if';
    expect(await lint('never', code, 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: sheet('@else if ($a)'),
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
