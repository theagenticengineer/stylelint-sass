import { describe, it, expect } from 'vitest';
import type { Declaration, Root } from 'postcss';
import customSyntax from '../syntax.js';
import { holdsQuotedString } from './variable-values.js';

/**
 * Asks for the variable `$n` at the declaration of `top`.
 *
 * @param code - The `.sass` source
 * @returns `true` when the value is a quoted string
 */
function answer(code: string): boolean {
  let place: Declaration | undefined;
  (customSyntax.parse!(code) as unknown as Root).walkDecls('top', (decl) => void (place = decl));
  return holdsQuotedString(place!, 'n');
}

const USE = '.a\n  top: $n\n';

describe('holdsQuotedString', () => {
  it.each([
    ['a string', `$n: "a"\n${USE}`],
    ['a string with interpolation', `$n: "a-#{$b}"\n${USE}`],
    ['a default', `$n: "a" !default\n${USE}`],
    ['two strings', `$n: "a"\n$n: "b"\n${USE}`],
    ['a variable of the block', '$n: a\n.a\n  $n: "a"\n  top: $n\n'],
    ['a variable of the block around', '.a\n  $n: "a"\n  .b\n    top: $n\n'],
    ['a !global assignment', `=m\n  $n: "a" !global\n${USE}`],
    ['a !global assignment in the block', '.a\n  $n: "a" !global\n  top: $n\n'],
    ['a !global word beside a string of the block', '.a\n  $n: "a"\n  $n: b !global\n  top: $n\n'],
    ['another variable in a mixin', `$n: "a"\n=m\n  $n: a\n${USE}`],
    ['a string inside @if', `$n: "a"\n@if $c\n  $n: "b"\n${USE}`],
    ['a use in a mixin', '$n: "a"\n=m($x)\n  top: $n\n'],
  ])('is true for %s', (_name, code) => {
    expect(answer(code)).toBe(true);
  });

  it.each([
    ['a word', `$n: a\n${USE}`],
    ['a call', `$n: unquote("a")\n${USE}`],
    ['no assignment in the file', USE],
    ['a string and a word', `$n: "a"\n@if $c\n  $n: b\n${USE}`],
    ['a string and a !global word', `$n: "a"\n=m\n  $n: b !global\n${USE}`],
    ['a !global word in the block', '.a\n  $n: a !global\n  top: $n\n'],
    ['a !global string beside a word of the block', '.a\n  $n: a\n  $n: "a" !global\n  top: $n\n'],
    ['a parameter', '$n: "a"\n=m($n)\n  top: $n\n'],
    ['a parameter with a string default', '=m($n: "a")\n  top: $n\n'],
    ['a parameter of a content block', '$n: "a"\n.a\n  +m using ($n)\n    top: $n\n'],
    ['a variable of @each', '$n: "a"\n@each $n in b, c\n  .a\n    top: $n\n'],
    ['a variable of @for', '$n: "a"\n@for $n from 1 to 3\n  .a\n    top: $n\n'],
    ['a string of another block', `.b\n  $n: "a"\n${USE}`],
  ])('is false for %s', (_name, code) => {
    expect(answer(code)).toBe(false);
  });
});
