import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { Scopes } from './scopes.js';

const root = postcss.parse('a { b { } } c { }');
const [a, c] = root.nodes as postcss.Rule[];
const b = a!.first as postcss.Rule;

describe('Scopes', () => {
  it('knows a name of the same scope', () => {
    const scopes = new Scopes(false);
    expect([root, a!, b, root, b].map((scope) => scopes.declare('$x', scope))).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(scopes.declare('$y', root)).toBe(false);
  });

  it('knows a name of each scope around it with `nested`', () => {
    const scopes = new Scopes(true);
    expect([a!, c!, b, root, c!].map((scope) => scopes.declare('$x', scope))).toEqual([
      false,
      false,
      true,
      false,
      true,
    ]);
  });
});
