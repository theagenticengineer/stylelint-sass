import {
  sass,
  type FunctionExpression,
  type NumberExpression,
  type VariableDeclaration,
} from 'sass-parser';
import type { Root } from 'postcss';
import { describe, expect, it } from 'vitest';
import { argumentOf, callReader, ownFunctions, writtenCalls } from './calls.js';
import { walkExpressions } from './expressions.js';

/**
 * Reads each expression of a file.
 *
 * @param code - The text of the file
 * @returns The full name of each call that the reader answers
 */
function calls(code: string): string[] {
  const root = sass.parse(code) as unknown as Root;
  const readCall = callReader(root);
  const names: string[] = [];
  root.walk((node) => {
    walkExpressions(node, (expression) => {
      const call = readCall(expression);
      if (call) names.push(call.fullName);
    });
  });
  return names;
}

describe('callReader', () => {
  it('reads calls alone', () => {
    const code = '@use "sass:math" as m\n$a: m.$pi 1 "b" $c f-#{d}(e) m.div(1, 2) red(blue)\n';
    expect(calls(code)).toEqual(['m.div', 'red']);
  });

  it('leaves out a function of the file and of a module of the project', () => {
    const code = '@use "ui"\n@function my_red($a)\n  @return 1\n$a: my-red(1) ui.red(2) red(3)\n';
    expect(calls(code)).toEqual(['red']);
  });
});

describe('ownFunctions', () => {
  it('writes each name with hyphens', () => {
    const code = '@function a_b($c)\n  @return 1\n@function d($c)\n  @return 1\n';
    expect([...ownFunctions(sass.parse(code) as unknown as Root)]).toEqual(['a-b', 'd']);
  });
});

describe('argumentOf', () => {
  it.each([
    ['1', 1],
    ['$n: 1', 1],
    ['$o: 2, $n: 1', 1],
    ['$o: 2', undefined],
    ['$o: 2, $n...', undefined],
    ['', undefined],
  ])('finds the argument $n of f(%s)', (args, value) => {
    const { expression } = sass.parse(`$a: f(${args})\n`).first as VariableDeclaration;
    const found = argumentOf((expression as FunctionExpression).arguments, 'n', 0);
    expect((found as NumberExpression | undefined)?.value).toBe(value);
  });
});

describe('writtenCalls', () => {
  it('lists the name, the place and the kind of each call', () => {
    const code = '.a\n  b: m.f(g(1)) "h(1)" url(i.png)\n  --c: j(k(1)) /* l(1) */\n// m(1)\n';
    const root = sass.parse(code) as unknown as Root;
    expect(writtenCalls(root).map(({ name, index, isText }) => [name, index, isText])).toEqual([
      ['m.f', 3, false],
      ['g', 7, false],
      ['url', 20, true],
      ['j', 5, true],
      ['k', 7, true],
    ]);
  });
});
