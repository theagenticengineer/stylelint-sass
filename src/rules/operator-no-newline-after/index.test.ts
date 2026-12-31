import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/operator-no-newline-after';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn operator`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  const { warnings, parseErrors } = results[0]!;
  expect(parseErrors).toEqual([]);
  return warnings.map(({ line, column, endColumn, text }) => {
    const [, operator] = /^Unexpected line break after "(.+)" \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${operator}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a value with no parentheses', 'a\n  top: $a +\n    1px\n', ['2:11-12 +']],
    ['a value in parentheses', 'a\n  top: ($a -\n    1px)\n', ['2:12-13 -']],
    [
      'each operator',
      '.a\n  top: f($a *\n    2, $a %\n    2, $a ==\n    2, $a !=\n    2, $a <\n    2, $a >\n    2, $a <=\n    2, $a >=\n    2)\n',
      [
        '2:13-14 *',
        '3:11-12 %',
        '4:11-13 ==',
        '5:11-13 !=',
        '6:11-12 <',
        '7:11-12 >',
        '8:11-13 <=',
        '9:11-13 >=',
      ],
    ],
    ['a division', '$a: $b /\n  2\n', ['1:8-9 /']],
    ['a division of numbers in parentheses', '$a: (4px /\n  2)\n', ['1:10-11 /']],
    ['calc()', 'a\n  width: calc(100% -\n    1px)\n', ['2:20-21 -']],
    ['no space before the operator', '$a: $b+\n  2\n', ['1:7-8 +']],
    ['a // comment', '$a: $b + // c\n  2\n', ['1:8-9 +']],
    ['a comment on two lines', '$a: ($b + /* c\n  d */ 2)\n', ['1:9-10 +']],
    ['two operators of one sum', '$a: ($b +\n  $c +\n  $d)\n', ['2:6-7 +', '1:9-10 +']],
    ['square brackets', '$a: [$b +\n  1]\n', ['1:9-10 +']],
    ['a nested function', '$a: f(g($b +\n  1), 2)\n', ['1:12-13 +']],
    ['a map', '$a: (k: $b +\n  1)\n', ['1:12-13 +']],
    ['an argument of a mixin', '+m($a: $b +\n  1)\n', ['1:11-12 +']],
    ['a default of a mixin', '=m($a: $b +\n  1)\n  top: $a\n', ['1:11-12 +']],
    ['a default of a function', '@function f($a: $b +\n  1)\n  @return $a\n', ['1:20-21 +']],
    ['@return', '@function f($a)\n  @return $a +\n    1\n', ['2:14-15 +']],
    [
      '@if and @else if',
      '@if $a ==\n    1\n  b\n    top: 0\n@else if $a ==\n    2\n  b\n    top: 0\n',
      ['1:8-10 ==', '5:13-15 =='],
    ],
    ['interpolation in a selector', 'a#{$b +\n  1}\n  top: 0\n', ['1:7-8 +']],
    ['interpolation in a string', 'a\n  top: "x#{$b +\n    1}"\n', ['2:15-16 +']],
    ['@media', '@media (min-width: $a +\n  1px)\n  b\n    top: 0\n', ['1:23-24 +']],
    ['the if() function in parentheses', '$a: (if(sass($b): 1; else: 2)) +\n  2\n', ['1:32-33 +']],
    ['a line break of Windows', '$a: $b +\r\n  2\r\n', ['1:8-9 +']],
    ['a carriage return', '$a: $b +\r  2\n', ['1:8-9 +']],
    ['a form feed', '$a: $b +\f  2\n', ['1:8-9 +']],
    ['a byte order mark', '\ufeff$a: $b +\n  2\n', ['1:8-9 +']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['an operator inside a line', '$a: ($b + 1,\n  2)\n'],
    ['a line break before the operator', '$a: ($b\n  + 1)\n'],
    [
      'a slash that Sass writes to the CSS',
      'a\n  grid-area: 1 /\n    3\n  font: 12px/\n    1.5 serif\n',
    ],
    ['a slash of a CSS function', 'a\n  color: rgb(0 0 0 /\n    50%)\n'],
    ['and, or and not', '@if $a and\n    $b or\n    not\n    $c\n  b\n    top: 0\n'],
    ['one operand after a sign', 'a\n  top: -\n    $a\n'],
    ['an operator in a string', '$a: ("b +",\n  c)\n'],
    ['an operator in a comment', '$a: (b, // +\n  c)\n'],
    ['the text of a custom property', 'a\n  --b: (1 +\n    2)\n'],
    ['the filter syntax of Internet Explorer', 'a\n  filter: alpha(opacity=\n    50)\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('reports nothing on %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('refuses another option', async () => {
    const rules = { [RULE]: ['never'] };
    const { results } = await stylelint.lint({
      code: '$a: $b +\n  2\n',
      config: { ...config, rules },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
