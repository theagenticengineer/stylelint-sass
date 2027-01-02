import { describe, it, expect } from 'vitest';
import type { ChildNode, Root } from 'postcss';
import customSyntax from '../syntax.js';
import { isVariable, walkExpressions } from './expressions.js';

/**
 * Lists the variables that the walk of each statement passes.
 *
 * @param code - The `.sass` source
 * @returns The names, in the order of the walk
 */
function variables(code: string): string[] {
  const names: string[] = [];
  (customSyntax.parse!(code) as unknown as Root).walk((node: ChildNode) => {
    walkExpressions(node, (expression) => {
      if (isVariable(expression)) names.push(expression.variableName);
    });
  });
  return names;
}

describe('walkExpressions', () => {
  it.each([
    ['a value', '.a\n  top: $a + f($b, c.$c)\n', ['a', 'b', 'c']],
    ['a list, a map and parentheses', '$x: ($a, ($b $c), (k: $d))\n', ['a', 'b', 'c', 'd']],
    ['a nested property', '.a\n  font: $a\n    size: $b\n', ['a', 'b']],
    ['a property name', '.a\n  m-#{$a}: 1\n', ['a']],
    ['a custom property', '.a\n  --x: $raw #{$a}\n', ['a']],
    ['a string', '.a\n  content: "x#{$a}"\n', ['a']],
    ['a selector', '.a-#{$a}\n  top: 0\n', ['a']],
    ['@if and @else if', '@if $a\n  @debug 1\n@else if $b\n  @debug 1\n', ['a', 'b']],
    ['@while', '@while $a\n  @debug 1\n', ['a']],
    ['@each', '@each $i in $a\n  @debug 1\n', ['a']],
    ['@for', '@for $i from $a through $b\n  @debug 1\n', ['a', 'b']],
    ['@return', '@function f($p: $a)\n  @return $b\n', ['a', 'b']],
    ['@debug, @warn and @error', '@debug $a\n@warn $b\n@error $c\n', ['a', 'b', 'c']],
    ['@mixin and @content', '=m($p: $a)\n  @content($b)\n', ['a', 'b']],
    ['@include', '+m($a, $p: $b)\n', ['a', 'b']],
    ['@use', '@use "x" with ($p: $a, $q: f($b))\n', ['a', 'b']],
    ['@forward', '@forward "x" with ($p: $a !default)\n', ['a']],
    ['@media', '@media (min-width: $a) and #{$b}\n  .a\n    top: 0\n', ['a', 'b']],
    ['@supports', '@supports (top: $a)\n  .a\n    top: 0\n', ['a']],
    ['@keyframes, which is raw', '@keyframes $raw-#{$a}\n  to\n    top: 0\n', ['a']],
  ])('reaches %s', (_name, code, names) => {
    expect(variables(code)).toEqual(names);
  });

  it('skips the parts of an expression when the callback returns false', () => {
    const root = customSyntax.parse!('$x: f($a) $b\n') as unknown as Root;
    const seen: string[] = [];
    walkExpressions(root.first!, (expression) => {
      seen.push(expression.sassType);
      return expression.sassType === 'function-call' ? false : undefined;
    });
    expect(seen).toEqual(['list', 'function-call', 'variable']);
  });
});
