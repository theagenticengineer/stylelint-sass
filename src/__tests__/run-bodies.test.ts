import { describe, expect, it } from 'vitest';
import { sass1, sass2 } from './dart-sass.js';
import { runBodies } from './run-bodies.js';

const FAULT = 'math.div(1, 1)';
const PROBLEM = 'There is no module with namespace "math".';

describe('runBodies', () => {
  it.each([
    ['a function', `@function f($n)\n  @return ${FAULT}\n`],
    ['a function with a default', `@function f($n: 2)\n  @return ${FAULT}\n`],
    ['a function with an escape', `@function f\\:g($n)\n  @return ${FAULT}\n`],
    ['a function outside ASCII', `@function é💡($n)\n  @return ${FAULT}\n`],
    ['a mixin with an escape', `=m\\:n\n  top: ${FAULT}\n`],
    ['a mixin', `=m\n  top: ${FAULT}\n`],
    ['a content block', `=m\n  @content\na\n  +m\n    top: ${FAULT}\n`],
    ['@if', `a\n  @if false\n    top: ${FAULT}\n`],
    ['@else', `a\n  @if true\n    top: 0\n  @else\n    top: ${FAULT}\n`],
    [
      '@else if',
      `a\n  @if true\n    top: 0\n  @else if false\n    top: ${FAULT}\n  @else\n    top: 1\n`,
    ],
    ['the text after an @if', `@function f($n)\n  @if $n\n    @return 1\n  @return ${FAULT}\n`],
    [
      'the text after two @if that return',
      `@function f($n)\n  @if $n\n    @return 1\n  @if $n\n    @return 2\n  @return ${FAULT}\n`,
    ],
    [
      'a condition after one that is true',
      `a\n  @if true\n    top: 0\n  @else if ${FAULT}\n    top: 1\n`,
    ],
    ['a block indented with four spaces', `a\n    @if false\n        top: ${FAULT}\n`],
    ['a condition', `a\n  @if false\n    top: 0\n  @else if ${FAULT}\n    top: 1\n`],
    ['the root', `a\n  top: ${FAULT}\n`],
  ])('finds a fault in %s', (_name, code) => {
    for (const sass of [sass1, sass2]) {
      expect(runBodies(sass, code, () => '1').problems).toEqual([PROBLEM]);
    }
  });

  it('gives the id of a deprecation in a body', () => {
    const run = runBodies(sass1, '@function f($n)\n  @return $n / 2\n', () => '4px');
    expect(run).toMatchObject({ ids: ['slash-div'], unreached: [] });
    expect(run.problems).toHaveLength(1);
  });

  it.each([
    ['a mixin that a later one hides', '=m\n  top: 0\n=m\n  top: 1\n', ['=m']],
    ['a loop with no turn', 'a\n  @each $b in ()\n    top: $b\n', ['  @each $b in ()']],
    ['a mixin inside a rule', 'a\n  =m\n    top: 0\n', ['  =m']],
    [
      'a statement after a loop that returns',
      '@function f($n)\n  @each $a in 1, 2\n    @return $a\n  @return 3\n',
      ['  @return 3'],
    ],
    [
      'a statement after a @return',
      '@function f($n)\n  @return 1\n  // a\n  @return 2\n',
      ['  @return 2'],
    ],
    ['a statement after an @error', '=m\n  @error "a"\n  top: 0\n', ['  top: 0']],
  ])('names %s', (_name, code, unreached) => {
    const run = runBodies(sass2, code, () => '1');
    expect(run.unreached).toEqual(unreached);
  });

  it('reaches each branch that returns', () => {
    const code = '@function f($n)\n  @if $n\n    @return 1\n  @else\n    @return 2\n';
    expect(runBodies(sass2, code, () => '1')).toEqual({ problems: [], ids: [], unreached: [] });
  });

  it('accepts a message of the stylesheet itself', () => {
    const code = 'a\n  @if true\n    @warn "b"\n  @else\n    @error "c"\n';
    expect(runBodies(sass2, code, () => '1')).toEqual({ problems: [], ids: [], unreached: [] });
  });
});
