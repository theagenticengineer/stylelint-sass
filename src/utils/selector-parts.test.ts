import { describe, expect, it } from 'vitest';
import { countParents, readSelectorParts } from './selector-parts.js';

describe('countParents', () => {
  it.each([
    ['.a > .b', 0],
    ['& .a', 1],
    ['.a:not(&, & .b)', 2],
    ['& + &:not(.a &)', 3],
    ['&[title="a & b"]', 1],
  ])('counts the parent selectors of %s', (selector, count) => {
    expect(countParents(readSelectorParts(selector)![0]!)).toBe(count);
  });
});
