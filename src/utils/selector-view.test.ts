import { describe, it, expect } from 'vitest';
import postcss from 'postcss';
import { sass } from 'sass-parser';
import { buildSelectorView, sourceQuotes, standardSelector } from './selector-view.js';

describe('standardSelector', () => {
  it.each([
    ['.a, %foo-bar', '.a, .foo-bar'],
    ['.a %foo-bar', '.a .foo-bar'],
    ['%a:hover', '.a:hover'],
    ['.a%x', '.a.x'],
    ['%_private', '._private'],
    ['&-suffix', '.xxxxxxx'],
    ['&__el:hover', '.xxxx:hover'],
    ['&-1, &1', '.xx, .x'],
    ['& + &', '* + *'],
    ['.b &', '.b *'],
    ['&.b:not(&)', '*.b:not(*)'],
    ['a,, b', 'a,  b'],
    ['a, ,, b', 'a,    b'],
    ['.a,\n.b', '.a, .b'],
    ['.a,\r\n.b', '.a,  .b'],
  ])('rewrites %j as %j', (selector, expected) => {
    expect(standardSelector(selector)).toBe(expected);
    expect(standardSelector(selector)).toHaveLength(selector.length);
  });

  it.each([
    ['.w-50\\%'],
    ['a[title="50%x"]'],
    ["a[title='&-y,, z']"],
    ['.a\\&-b'],
    ['li:nth-child(2n + 1)'],
    ['50%'],
  ])('keeps %j', (selector) => {
    expect(standardSelector(selector)).toBe(selector);
  });
});

describe('sourceQuotes', () => {
  it.each([
    [
      'a quote that the view replaced',
      '".card" is invalid after "::before"',
      '.a::before.card',
      '.a::before%card',
      '"%card" is invalid after "::before"',
    ],
    [
      'a suffix of the parent selector',
      '".xx" is invalid here',
      '.xx b',
      '&-1 b',
      '"&-1" is invalid here',
    ],
    [
      'a quote that is the same in both texts',
      'combinators are invalid after "::before"',
      '.x::before b',
      '%x::before b',
      'combinators are invalid after "::before"',
    ],
    [
      'a quote that the selector does not hold',
      'pseudo-elements are invalid within ":not()"',
      '.a:not(.b::before)',
      '%a:not(%b::before)',
      'pseudo-elements are invalid within ":not()"',
    ],
    [
      'a class beside a placeholder of the same name',
      '".b" is invalid',
      '.b .b::x',
      '%b .b::x',
      '".b" is invalid',
    ],
    [
      'a quote over a line break',
      '".a, .b" is invalid',
      '.a, .b',
      '%a,\n%b',
      '"%a, %b" is invalid',
    ],
    ['texts of two lengths', '".a" is invalid', '.a', '%a b', '".a" is invalid'],
  ])('keeps the text of the source for %s', (_name, reason, plain, source, expected) => {
    expect(sourceQuotes(reason, plain, source)).toBe(expected);
  });
});

describe('buildSelectorView', () => {
  const build = (code: string) => {
    const root = sass.parse(code);
    const result = postcss().process('a{}', { from: undefined }).sync();
    return buildSelectorView(root as unknown as postcss.Root, result);
  };

  it('gives one plain rule for each rule, at every depth', () => {
    const view = build('.a, %x\n  top: 0\n  &-b\n    top: 0\n  @at-root .c &\n    top: 0\n');
    expect(view.root.nodes.map((node) => (node as postcss.Rule).selector)).toEqual([
      '.a, .x',
      '.xx',
      '.c *',
    ]);
  });

  it('leaves out interpolation and the selectors of @keyframes', () => {
    const view = build('.a-#{$n}\n  top: 0\n@keyframes k\n  from\n    top: 0\n.b\n  top: 0\n');
    expect(view.root.nodes.map((node) => (node as postcss.Rule).selector)).toEqual(['.b']);
  });

  it('gives each rule a line of the view text that starts with its selector', () => {
    const view = build('.a\n  top: 0\n.b c\n  top: 0\n');
    const second = view.root.nodes[1] as postcss.Rule;
    expect(second.source?.start).toEqual({ offset: 5, line: 2, column: 1 });
    expect(second.source?.input.css).toBe('.a{}\n.b c{}');
    expect(second.rangeBy({ index: 3, endIndex: 4 })).toMatchObject({
      start: { line: 2, column: 4 },
      end: { line: 2, column: 5 },
    });
  });

  it('finds the rule of the source, with its text', () => {
    const view = build('.a   >   .b\n  top: 0\n');
    const origin = view.origin(view.root.first);
    expect(origin?.text).toBe('.a   >   .b');
    expect(origin?.rule.selector).toBe('.a > .b');
    expect(view.origin({})).toBeUndefined();
  });
});
