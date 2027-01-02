import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/at-rule-conditional-no-parentheses';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const MESSAGE = `Unexpected parentheses in the condition (${RULE})`;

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
 * Writes a stylesheet with a condition on its fourth line.
 *
 * @param condition - The text after `@if`
 * @returns The stylesheet
 */
const sheet = (condition: string): string => `$a: 1
$b: true
$l: 1, 2
@if ${condition}
  .x
    b: 1
@else
  .x
    b: 2
`;

/** A form, the condition, the place of each report, and the condition after the repair. */
type Fault = [form: string, condition: string, places: string[], repaired: string];

describe(RULE, () => {
  it.each<Fault>([
    ['a variable', '($b)', ['4:5'], '$b'],
    ['two pairs', '(($b))', ['4:5', '4:6'], '$b'],
    ['spaces inside', '( $b )', ['4:5'], '$b'],
    ['a comment inside', '(/* ) */ $b)', ['4:5'], '/* ) */ $b'],
    ['a comparison', '($a == 1)', ['4:5'], '$a == 1'],
    ['a string with a parenthesis', '("a)" == ")")', ['4:5'], '"a)" == ")"'],
    ['a call', '(type-of($a) == number)', ['4:5'], 'type-of($a) == number'],
    ['and and or', '($a == 1 and $b or false)', ['4:5'], '$a == 1 and $b or false'],
    ['not', '(not $b)', ['4:5'], 'not $b'],
    ['a negative number', '(-$a)', ['4:5'], '-$a'],
    ['an interpolation', '(#{$b})', ['4:5'], '#{$b}'],
    ['the parent selector', '(&)', ['4:5'], '&'],
    ['a list in square brackets', '([1, 2])', ['4:5'], '[1, 2]'],
    ['a pair around a list', '((1, 2))', ['4:5'], '(1, 2)'],
    ['a pair around a map', '((a: 1))', ['4:5'], '(a: 1)'],
    ['a slash in a call', '(nth(1/2 1, 2) == 1)', ['4:5'], 'nth(1/2 1, 2) == 1'],
    ['a slash in a string', '("a/b" == "a/b")', ['4:5'], '"a/b" == "a/b"'],
    ['a slash in an interpolation', '(#{1/2} == 1)', ['4:5'], '#{1/2} == 1'],
    ['each operand of or', '($a == 2) or ($a == 1)', ['4:5', '4:18'], '$a == 2 or $a == 1'],
    ['each operand of and', '($a == 1) and ($b)', ['4:5', '4:19'], '$a == 1 and $b'],
    [
      'three operands',
      '($a == 1) and ($b) and ($a)',
      ['4:5', '4:19', '4:28'],
      '$a == 1 and $b and $a',
    ],
    ['the first operand', '($a == 2) or nth($l, 1)', ['4:5'], '$a == 2 or nth($l, 1)'],
    ['the last operand', '$b and ($a == 2)', ['4:12'], '$b and $a == 2'],
    ['an operand with no space', '($a == 1)and($a == 2)', ['4:5', '4:17'], '$a == 1 and $a == 2'],
    ['or in or', '$b or ($a or false)', ['4:11'], '$b or $a or false'],
    ['and in and', '($b and $a) and $a == 1', ['4:5'], '$b and $a and $a == 1'],
    ['not in and', '(not $b) and $a', ['4:5'], 'not $b and $a'],
    ['an operand beside not', '($a == 1) and not ($a == 2)', ['4:5'], '$a == 1 and not ($a == 2)'],
    [
      'an operand beside a pair that stays',
      '($a == 2 or $b) and ($a == 2)',
      ['4:25'],
      '($a == 2 or $b) and $a == 2',
    ],
    ['a pair in a pair that stays', '(($a == 2) or $b) and $a', ['4:6'], '($a == 2 or $b) and $a'],
    ['one pair of two', '(($a == 2 or $b)) and $a == 2', ['4:5'], '($a == 2 or $b) and $a == 2'],
    [
      'a pair in a pair on several lines',
      '($b and\n    ($a == 2))',
      ['5:5'],
      '($b and\n    $a == 2)',
    ],
    [
      'or in a pair on several lines',
      '$b and (\n    ($a or $b))',
      ['5:5'],
      '$b and (\n    $a or $b)',
    ],
  ])('reports %s', async (_form, condition, places, repaired) => {
    expect(await lint(true, sheet(condition))).toEqual(places.map((at) => `${at} ${MESSAGE}`));
    expect(await lint(true, sheet(repaired))).toEqual([]);
    expect(css(sheet(repaired))).toEqual(css(sheet(condition)));
  });

  it.each<[form: string, condition: string]>([
    ['no parentheses', '$b'],
    ['a sum in a comparison', '(1 + 1) == 2'],
    ['two sums', '(1 + 1) * (2 - 1)'],
    ['two comparisons', '($a == 1) == ($a == 1)'],
    ['or in and', '($b or $a) and $a == 2'],
    ['or after and', '$a == 2 and ($b or $a)'],
    ['or on both sides', '($b or $a) and ($a or $b)'],
    ['and in or', '($b and $a) or $a == 2'],
    ['and after or', '$a == 2 or ($b and $a)'],
    ['a list', '(1, 2)'],
    ['a list with spaces', '(1 2)'],
    ['a list in an operand', '($a $b) and $b'],
    ['a list of one value', '(1,)'],
    ['a list in a comparison', '(1, 2) == $l'],
    ['a map', '(a: 1)'],
    ['an empty list', '()'],
    ['a slash', '(4px/2)'],
    ['a slash in a comparison', '(4px/2 == 2px)'],
    ['a slash before another sign', '(1/2 == 0 + 1)'],
    ['a slash after a sign', '(-(1)/2)'],
    ['a slash in an operand', '(1/2 + "" == "0.5") and $b'],
    ['a slash after not', '(not 1/2) or $b'],
    ['not', 'not ($a == 1)'],
    ['not with no space', 'not($b)'],
    ['a call', 'type-of($a)'],
    ['a pair in an argument', 'if(sass($b): ($a))'],
    ['a pair in a list', '[($a)]'],
    ['a line break', '($b and\n    $a)'],
    ['a line break before the end', '($b\n    )'],
    ['a line comment', '($b // c\n    )'],
    ['CRLF', '($b\r\n    and $a)'],
  ])('accepts %s', async (_form, condition) => {
    expect(await lint(true, sheet(condition))).toEqual([]);
    css(sheet(condition));
  });

  it.each<[form: string, code: string, place: string, repaired: string]>([
    [
      '@if with no space',
      '$a: 1\n$b: true\n$l: 1, 2\n@if($b)\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
      '4:4',
      '$a: 1\n$b: true\n$l: 1, 2\n@if $b\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
    ],
    [
      'a pair on the next line',
      '$a: 1\n$b: true\n$l: 1, 2\n@if\n  ($b)\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
      '5:3',
      '$a: 1\n$b: true\n$l: 1, 2\n@if $b\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
    ],
    [
      'a pair after a comment',
      '$a: 1\n$b: true\n$l: 1, 2\n@if /* ( */ ($b)\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
      '4:13',
      '$a: 1\n$b: true\n$l: 1, 2\n@if /* ( */ $b\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
    ],
    [
      'a pair before a comment',
      '$a: 1\n$b: true\n$l: 1, 2\n@if ($b) // )\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
      '4:5',
      '$a: 1\n$b: true\n$l: 1, 2\n@if $b // )\n  .x\n    b: 1\n@else\n  .x\n    b: 2\n',
    ],
    [
      '@while',
      '$i: 1\n@while ($i < 3)\n  .x\n    b: $i\n  $i: $i + 1\n',
      '2:8',
      '$i: 1\n@while $i < 3\n  .x\n    b: $i\n  $i: $i + 1\n',
    ],
    [
      '@while with no space',
      '$i: 1\n@while($i < 3)\n  .x\n    b: $i\n  $i: $i + 1\n',
      '2:7',
      '$i: 1\n@while $i < 3\n  .x\n    b: $i\n  $i: $i + 1\n',
    ],
    [
      '@else if with no space',
      '$a: true\n@if not $a\n  .x\n    b: 1\n@else if($a)\n  .x\n    b: 2\n',
      '5:9',
      '$a: true\n@if not $a\n  .x\n    b: 1\n@else if $a\n  .x\n    b: 2\n',
    ],
    [
      '@else if',
      '$a: true\n@if not $a\n  .x\n    b: 1\n@else if ($a)\n  .x\n    b: 2\n',
      '5:10',
      '$a: true\n@if not $a\n  .x\n    b: 1\n@else if $a\n  .x\n    b: 2\n',
    ],
  ])('reports %s', async (_form, code, place, repaired) => {
    expect(await lint(true, code)).toEqual([`${place} ${MESSAGE}`]);
    expect(await lint(true, repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it('names the line of each clause', async () => {
    const code = `=a($b)
  @if ($b == 1)
    c: 1
  @else if ($b == 2)
    c: 2
  @else if($b == 3)
    c: 3
  @else
    c: 4
`;
    const places = ['2:7', '4:12', '6:11'];
    expect(await lint(true, code)).toEqual(places.map((at) => `${at} ${MESSAGE}`));
  });

  it('marks the pair', async () => {
    const { results } = await stylelint.lint({
      code: sheet('$b and ($a == 1)'),
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: true } },
    });
    const { line, column, endLine, endColumn } = results[0]!.warnings[0]!;
    expect([line, column, endLine, endColumn]).toEqual([4, 12, 4, 21]);
  });

  it.each(['(1)', '$a ($b)', '(a) and'])('accepts %s of another at-rule', async (text) => {
    expect(await lint(true, `@return-if ${text}\n  b: 1\n`)).toEqual([]);
  });

  it('accepts capitals, which Sass writes to the CSS', async () => {
    expect(await lint(true, '@IF ($a)\n  b: 1\n@WHILE ($a)\n  b: 1\n')).toEqual([]);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n.x\n  @if (1)\n    b: 1\n</style>\n';
    expect(await lint(true, page, html)).toEqual([`4:7 ${MESSAGE}`]);
  });

  it('reads .scss through sass-parser', async () => {
    const code =
      '@if($a){} @else if ($a) and $b {} @elseif (c) {} @else if\n(d) {} @while (e\n) {}';
    const places = ['1:4', '1:20', '2:1'];
    expect(await lint(true, code, sassParserScss)).toEqual(places.map((at) => `${at} ${MESSAGE}`));
  });

  it('accepts a tree of postcss-scss, which has no condition', async () => {
    expect(await lint(true, '@if ($a) {} @else if ($b) {} @else {}', 'postcss-scss')).toEqual([]);
  });

  it('refuses an unknown option', async () => {
    const { results } = await stylelint.lint({
      code: '.x\n  @if (1)\n    b: 1\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
