import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/operator-no-newline-before';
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
    const [, operator] = /^Unexpected line break before "(.+)" \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${operator}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a value in parentheses', 'a\n  top: ($a\n    + 1px)\n', ['3:5-6 +']],
    ['a subtraction that looks like a list', 'a\n  margin: (1px\n    -$a)\n', ['3:5-6 -']],
    [
      'each operator',
      '.a\n  top: f($a\n    * 2, $a\n    % 2, $a\n    == 2, $a\n    != 2, $a\n    < 2, $a\n    > 2, $a\n    <= 2, $a\n    >= 2)\n',
      ['3:5-6 *', '4:5-6 %', '5:5-7 ==', '6:5-7 !=', '7:5-6 <', '8:5-6 >', '9:5-7 <=', '10:5-7 >='],
    ],
    ['a division in a call', '$a: f($b\n  / 2)\n', ['2:3-4 /']],
    ['a division of numbers in parentheses', '$a: (4px\n  / 2)\n', ['2:3-4 /']],
    ['calc()', 'a\n  width: calc(100%\n    - 1px)\n', ['3:5-6 -']],
    ['no space after the operator', '$a: ($b\n  +1)\n', ['2:3-4 +']],
    ['a // comment', '$a: ($b // c + d\n  + 2)\n', ['2:3-4 +']],
    ['a comment on two lines', '$a: ($b /* c\n  d */ + 2)\n', ['2:8-9 +']],
    ['a closing parenthesis', '$a: (($b\n  ) + ($c\n  )\n  + 2)\n', ['4:3-4 +']],
    ['two operators of one sum', '$a: ($b\n  + $c\n  + $d)\n', ['3:3-4 +', '2:3-4 +']],
    ['square brackets', '$a: [$b\n  + 1]\n', ['2:3-4 +']],
    ['a nested function', '$a: f(g($b\n  + 1), 2)\n', ['2:3-4 +']],
    ['a map', '$a: (k: $b\n  + 1)\n', ['2:3-4 +']],
    ['an argument of +', '+m($a: $b\n  + 1)\n', ['2:3-4 +']],
    ['an argument of @include', '@include m($b\n  + 1)\n', ['2:3-4 +']],
    ['a default of a mixin', '=m($a: $b\n  + 1)\n  top: $a\n', ['2:3-4 +']],
    ['a default of a function', '@function f($a: $b\n  + 1)\n  @return $a\n', ['2:3-4 +']],
    ['@return', '@function f($a)\n  @return ($a\n    + 1)\n', ['3:5-6 +']],
    [
      '@if and @else if',
      '@if ($a\n    == 1)\n  b\n    top: 0\n@else if ($a\n    == 2)\n  b\n    top: 0\n',
      ['2:5-7 ==', '6:5-7 =='],
    ],
    ['interpolation in a selector', 'a#{$b\n  + 1}\n  top: 0\n', ['2:3-4 +']],
    ['interpolation in a value', 'a\n  top: #{$b\n    + 1}\n', ['3:5-6 +']],
    ['@media', '@media (min-width: $a\n  + 1px)\n  b\n    top: 0\n', ['2:3-4 +']],
    ['a line break of Windows', '$a: ($b\r\n  + 2)\r\n', ['2:3-4 +']],
    ['a carriage return', '$a: ($b\r  + 2)\n', ['1:11-12 +']],
    ['a form feed', '$a: ($b\f  + 2)\n', ['1:11-12 +']],
    ['a byte order mark', '\ufeff$a: ($b\n  + 2)\n', ['2:3-4 +']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['an operator inside a line', '$a: (2,\n  $b + 1)\n'],
    ['a line break after the operator', '$a: ($b +\n  1)\n'],
    ['a list with a negative number', 'a\n  margin: (1px\n    -2px)\n'],
    ['a list with a negative name', 'a\n  margin: (b\n    -c)\n'],
    ['a slash of a CSS function', 'a\n  color: rgb(0 0 0\n    / 50%)\n'],
    ['a slash of a grid area in interpolation', 'a\n  grid-area: #{1\n    / 3}\n'],
    ['and, or and not', '@if ($a\n    and $b\n    or not $c)\n  b\n    top: 0\n'],
    ['a line break inside an operand', '$a: (f(1,\n  2) + 1)\n'],
    ['the text of a custom property', 'a\n  --b: (1\n    + 2)\n'],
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
      code: '$a: ($b\n  + 2)\n',
      config: { ...config, rules },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
