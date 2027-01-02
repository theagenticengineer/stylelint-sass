import type { AtRule, Root } from 'postcss';
import { scss } from 'sass-parser';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';
import { clauseRange } from './clauses.js';
import { nodeText } from './source.js';

/**
 * Cuts the header of each clause of a stylesheet from the source.
 *
 * @param code - A stylesheet
 * @param syntax - The parser
 * @returns The headers, in source order
 */
function headers(
  code: string,
  syntax: Pick<typeof scss, 'parse'> | typeof customSyntax = customSyntax,
): string[] {
  const root = syntax.parse!(code) as unknown as Root;
  const found: string[] = [];
  root.walkAtRules(/^(?:if|else)$/, (node: AtRule) => {
    const { index, endIndex } = clauseRange(node);
    found.push(nodeText(node).slice(index, endIndex));
  });
  return found;
}

describe('clauseRange', () => {
  it.each([
    ['one clause', '@if $a\n  b\n    top: 0\n', ['@if $a']],
    [
      'each clause of a chain',
      '@if $a\n  b\n    top: 0\n@else if $b\n  b\n    top: 0\n@else\n  b\n    top: 0\n',
      ['@if $a', '@else if $b', '@else'],
    ],
    [
      'a chain inside a clause',
      '@if $a\n  @if $b\n    $c: 1\n  @else\n    $c: 2\n@else if $d\n  $c: 3\n',
      ['@if $a', '@if $b', '@else', '@else if $d'],
    ],
    [
      'two chains in a row',
      '@if $a\n  $c: 1\n@else\n  $c: 2\n@if $b\n  $c: 1\n@else if $d\n  $c: 2\n',
      ['@if $a', '@else', '@if $b', '@else if $d'],
    ],
    [
      '@else in a string',
      '@if $a\n  $c: "@else"\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      '@else in a comment',
      '@if $a\n  $c: 1 // @else\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      '@else in the comment of an empty clause',
      '@if $a // @else\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      'a clause with no statement',
      '@if $a\n@else if $b\n@else\n  $c: 1\n',
      ['@if $a', '@else if $b', '@else'],
    ],
    ['capitals', '@if $a\n  $c: 1\n@ELSE if $b\n  $c: 2\n', ['@if $a', '@ELSE if $b']],
    [
      '@else in the condition of an empty clause',
      '@if $a == "@else"\n@else if $b\n  $c: 1\n',
      ['@if $a == "@else"', '@else if $b'],
    ],
    [
      'a clause after an open comment',
      '@if $a\n  .a\n    /* note\n    top: 1px\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      'a clause after an open comment at the end',
      '@if $a\n  $c: 1\n  /* @else\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      'a clause after a comment line',
      '@if $a\n  $c: 1\n  // @else\n@else if $b\n  $c: 1\n',
      ['@if $a', '@else if $b'],
    ],
    [
      'a byte order mark',
      '\ufeff@if $a\n  $c: 1\n@else if $b\n  $c: 2\n',
      ['@if $a', '@else if $b'],
    ],
    [
      'a brace below an empty clause',
      '@if $a\n@else if $b\n  .b\n    --x: {y}\n@else\n  $c: 1\n',
      ['@if $a', '@else if $b', '@else'],
    ],
    [
      'an empty clause with an interpolation on two lines',
      '@if #{$a +\n  $b}\n@else\n  .b\n    --x: {y}\n',
      ['@if #{$a +\n  $b}', '@else'],
    ],
    [
      'a condition on two lines',
      '@if ($a or\n  $b)\n  $c: 1\n@else\n  $c: 2\n',
      ['@if ($a or\n  $b)', '@else'],
    ],
  ])('finds %s', (_name, code, expected) => {
    expect(headers(code)).toEqual(expected);
  });

  it.each([
    [
      'one line',
      '@if $a { b { top: 0 } } @else if $b { $c: 1 } @else { $c: 2 }',
      ['@if $a', '@else if $b', '@else'],
    ],
    [
      'a line break',
      '@if $a and\n  $b { $c: 1; }\n@else\n{ $c: 2; }',
      ['@if $a and\n  $b', '@else'],
    ],
    [
      'an empty clause on two lines',
      '@if $a and /*\n@else */\n  $b\n{}\n// @else\n@else\n{ $c: 1; }',
      ['@if $a and /*\n@else */\n  $b', '@else'],
    ],
    [
      '@else in a comment',
      '@if $a {} /* @else */ @else if $b { $c: 1 } /* @else */ @else {}',
      ['@if $a', '@else if $b', '@else'],
    ],
    ['an empty clause', '@if $a {} @else if $b {} @else {}', ['@if $a', '@else if $b', '@else']],
  ])('finds each clause of SCSS with %s', (_name, code, expected) => {
    expect(headers(code, scss)).toEqual(expected);
  });

  it('reads a chain of 2000 empty clauses once', () => {
    const count = 2000;
    const code = `@if $a {}${' @else if $a {}'.repeat(count)}`;
    const root = scss.parse(code) as unknown as Root;
    const clauses = root.nodes as AtRule[];
    const start = performance.now();
    const last = clauses.map(clauseRange).at(-1)!;
    expect(performance.now() - start).toBeLessThan(1000);
    expect(code.slice(last.index, last.endIndex)).toBe('@else if $a');
    expect(last.endIndex).toBe(code.length - ' {}'.length);
  });
});
