import { describe, it, expect } from 'vitest';
import { matchesOption, unescapeIdentifier } from './patterns.js';

describe('unescapeIdentifier', () => {
  it.each([
    ['f\\6Fo', 'foo'],
    ['\\66 oo', 'foo'],
    ['a\\.b', 'a.b'],
    ['a\\_b', 'a_b'],
    ['\\0', '�'],
    ['\\D800', '�'],
    ['\\110000', '�'],
    ['plain-name', 'plain-name'],
  ])('decodes %s as %s', (written, decoded) => {
    expect(unescapeIdentifier(written)).toBe(decoded);
  });
});

describe('matchesOption', () => {
  it('gives the same answer each time for a pattern with the flag `g`', () => {
    const list = [/^x/g];
    expect([1, 2, 3].map((n) => matchesOption(list, `x${n}`))).toEqual([true, true, true]);
  });
});
