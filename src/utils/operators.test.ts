import type { Declaration, Root } from 'postcss';
import type { BinaryOperationExpression } from 'sass-parser';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';
import { walkExpressions } from './expressions.js';
import { isOperation, operatorPlace } from './operators.js';
import { nodeText } from './source.js';

/**
 * Finds the operators of the first declaration.
 *
 * @param code - A stylesheet of the indented syntax
 * @returns Each operator as `index:text`, cut from the source, or `null` with no place
 */
function operators(code: string): (string | null)[] {
  const root = customSyntax.parse!(code) as unknown as Root;
  const found: (string | null)[] = [];
  root.walkDecls((decl: Declaration) => {
    walkExpressions(decl, (expression) => {
      if (!isOperation(expression)) return;
      const place = operatorPlace(decl, expression as BinaryOperationExpression);
      found.push(place && `${place.index}:${nodeText(decl).slice(place.index, place.endIndex)}`);
    });
  });
  return found;
}

describe('operatorPlace', () => {
  it.each([
    ['an operator', 'a\n  top: $a+ 1\n', ['7:+']],
    ['an operator of two characters', '$b: $a>=1\n', ['6:>=']],
    ['the operators of a sum', '$b: 1+2 - 3\n', ['8:-', '5:+']],
    ['an operator after a comment with the same sign', '$b: $a /* + */ + 1\n', ['15:+']],
    ['an operator after parentheses', '$b: ($a)*2\n', ['8:*']],
    ['an operator after a byte order mark', '\ufeff$b: $a+1\n', ['6:+']],
    ['no place beside the if() function', '$b: if($a, 1, 2)+1\n$c: 1+if($a, 1, 2)\n', [null, null]],
  ])('finds %s', (_name, code, expected) => {
    expect(operators(code)).toEqual(expected);
  });
});
