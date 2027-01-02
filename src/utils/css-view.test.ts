import { describe, it, expect } from 'vitest';
import postcss from 'postcss';
import type { Result } from 'postcss';
import { sass } from 'sass-parser';
import { buildCssView, cssView } from './css-view.js';

/**
 * Builds the CSS view of `.sass` source, with the PostCSS that the test runs on.
 *
 * @param code - The `.sass` source
 * @returns The view, with its way back to the source
 */
function viewOf(code: string) {
  const result = { processor: postcss() } as unknown as Result;
  return buildCssView(sass.parse(code), result);
}

/**
 * Lists the declarations of a view as `name: value` lines.
 *
 * @param code - The `.sass` source
 * @returns One line per declaration
 */
function lines(code: string): string[] {
  const found: string[] = [];
  viewOf(code).root.walkDecls((decl) => {
    found.push(`${decl.prop}: ${decl.value}${decl.important ? ' !important' : ''}`);
  });
  return found;
}

/**
 * Lists the declarations of a view in document order.
 *
 * @param view - A CSS view
 * @returns Every declaration of the view
 */
function declarationsOf(view: ReturnType<typeof buildCssView>): postcss.Declaration[] {
  const found: postcss.Declaration[] = [];
  view.root.walkDecls((decl) => {
    found.push(decl);
  });
  return found;
}

describe('cssView', () => {
  const result = { processor: postcss() } as unknown as Result;

  it('builds one view for the rules that ask in one synchronous run', () => {
    const root = sass.parse('.a\n  top: 0\n');
    expect(cssView(root, result)).toBe(cssView(root, result));
  });

  it('builds a new view in a later run, after a plugin changed the tree', async () => {
    const root = sass.parse('.a\n  top: 0\n');
    const first = cssView(root, result);
    await Promise.resolve();
    root.first!.remove();
    const second = cssView(root, result);
    expect(second).not.toBe(first);
    expect(second.root.nodes).toEqual([]);
  });

  it('builds one view for each root', () => {
    const code = '.a\n  top: 0\n';
    expect(cssView(sass.parse(code), result)).not.toBe(cssView(sass.parse(code), result));
  });
});

describe('buildCssView', () => {
  it('gives each child of a nested property its full name', () => {
    expect(lines('.a\n  font:\n    family: sans-serif\n    size: 12px\n')).toEqual([
      'font-family: sans-serif',
      'font-size: 12px',
    ]);
  });

  it('keeps a nested property parent that has a value', () => {
    expect(lines('.a\n  margin: 0\n    left: 1px\n')).toEqual(['margin: 0', 'margin-left: 1px']);
  });

  it('joins the names of several nesting levels', () => {
    expect(lines('.a\n  border:\n    top:\n      width: 1px\n')).toEqual(['border-top-width: 1px']);
  });

  it('reads !important from the source, with and without a space', () => {
    expect(lines('.a\n  top: 1px !important\n  left: 2px!important\n')).toEqual([
      'top: 1px !important',
      'left: 2px !important',
    ]);
  });

  it('keeps the value text of the source', () => {
    expect(lines('.a\n  color: red // note\n  width: calc(1px +\n    2px)\n')).toEqual([
      'color: red',
      'width: calc(1px +     2px)',
    ]);
  });

  it('leaves out Sass variables', () => {
    expect(lines('$a: 1px\n.a\n  $b: 2px\n  top: 0\n')).toEqual(['top: 0']);
  });

  it('keeps a mark with no origin for each interpolated name', () => {
    const view = viewOf('.a\n  top: 0\n  #{$p}: 1px\n  #{$q}:\n    size: 1px\n  left: 0\n');
    const all = declarationsOf(view);
    expect(all.map(({ prop }) => prop)).toEqual(['top', '-sass-mark-1', '-sass-mark-2', 'left']);
    expect(all.map((node) => view.origin(node)?.name)).toEqual([
      'top',
      undefined,
      undefined,
      'left',
    ]);
    // The mark has no line of its own, and each block keeps its place.
    expect(view.root.source?.input.css).toBe('top:0\nleft:0');
    expect(view.root.first?.source?.end?.line).toBe(2);
  });

  it('keeps custom properties and vendor prefixes', () => {
    expect(lines('.a\n  --token: 1px\n  -webkit-box-shadow: none\n')).toEqual([
      '--token: 1px',
      '-webkit-box-shadow: none',
    ]);
  });

  it('mirrors rules and CSS at-rules, and turns each Sass block into a & rule', () => {
    const { root } = viewOf(
      '.a\n  top: 0\n  .b\n    left: 0\n  @media (min-width: 1px)\n    right: 0\n' +
        '  @if $x\n    top: 1px\n  @else\n    top: 2px\n  +box\n    bottom: 0\n' +
        '@font-face\n  font-family: x\n',
    );
    const shape = (node: postcss.Container): unknown[] =>
      node.nodes.map((child) =>
        child.type === 'decl'
          ? child.prop
          : child.type === 'rule'
            ? [child.selector, shape(child)]
            : child.type === 'atrule'
              ? [`@${child.name} ${child.params}`.trim(), shape(child)]
              : child.type,
      );
    expect(shape(root)).toEqual([
      [
        '.a',
        [
          'top',
          ['.b', ['left']],
          ['@media (min-width: 1px)', ['right']],
          ['&', ['top']],
          ['&', ['top']],
          ['&', ['bottom']],
        ],
      ],
      ['@font-face', ['font-family']],
    ]);
  });

  it.each([
    ['@if', '@if $x\n      family: serif', ['font-family: serif']],
    [
      '@else',
      '@if $x\n      family: serif\n    @else\n      size: 1px',
      ['font-family: serif', 'font-size: 1px'],
    ],
    ['@each', '@each $i in 1, 2\n      size: 1px', ['font-size: 1px']],
    ['@for', '@for $i from 1 through 2\n      size: 1px', ['font-size: 1px']],
    ['@while', '@while $i < 2\n      size: 1px', ['font-size: 1px']],
    ['the content block of @include', '@include m\n      size: 1px', ['font-size: 1px']],
    [
      '@if and @each, one inside the other',
      '@if $x\n      @each $i in 1, 2\n        size: 1px',
      ['font-size: 1px'],
    ],
  ])('keeps the name of a nested property under %s', (_name, block, expected) => {
    expect(lines(`.a\n  font:\n    ${block}\n`)).toEqual(expected);
  });

  it('keeps the names of two nesting levels under a control at-rule', () => {
    expect(lines('.a\n  border:\n    top:\n      @if $x\n        width: 1px\n')).toEqual([
      'border-top-width: 1px',
    ]);
  });

  it('starts a new name in a rule under a control at-rule', () => {
    expect(lines('.a\n  @if $x\n    font:\n      size: 1px\n    top: 0\n')).toEqual([
      'font-size: 1px',
      'top: 0',
    ]);
  });

  it('gives every node a place in the view text', () => {
    const { root } = viewOf(
      '.a\n  top: 0\n  .b\n    left: 0\n  .empty\n    $x: 1\n  @media print\n    right: 0\n' +
        '  @if $x\n    font:\n      size: 1px\n      family: x\n=m\n  bottom: 0\n.last\n  $y: 1\n',
    );
    const places: string[] = [];
    root.walk((node) => {
      const { start, end } = node.source ?? {};
      const name = node.type === 'rule' ? node.selector : node.type === 'atrule' ? node.name : '';
      places.push(`${node.type} ${name} ${start?.line}-${end?.line}`.replace('  ', ' '));
    });
    expect(places).toEqual([
      'rule .a 1-5',
      'decl 1-1',
      'rule .b 2-2',
      'decl 2-2',
      'rule .empty 3-3',
      'atrule media 3-3',
      'decl 3-3',
      'rule & 4-5',
      'decl 4-4',
      'decl 5-5',
      'rule & 6-6',
      'decl 6-6',
      'rule .last 7-7',
    ]);
  });

  it('builds plain PostCSS nodes that stringify as CSS', () => {
    const { root } = viewOf('.a\n  font:\n    size: 12px\n  top: 0 !important\n');
    expect(root.toString()).toBe('.a{font-size:12px;top:0 !important}');
  });

  it('maps each declaration of the view back to its source', () => {
    const view = viewOf('.a\n  font:\n    size: 12px\n');
    const [decl] = view.root.first && 'nodes' in view.root.first ? view.root.first.nodes : [];
    const origin = view.origin(decl!);
    expect(origin?.name).toBe('font-size');
    expect(origin?.declaration.prop).toBe('size');
    expect(origin?.declaration.source?.start?.line).toBe(3);
    expect(origin?.text.value).toBe('12px');
  });

  it('writes a comment and a line break of a value as spaces of the same length', () => {
    const source = 'repeat(2, // two\n    1fr)';
    const view = viewOf(`.a\n  grid-template-columns: ${source}\n`);
    const [decl] = declarationsOf(view);
    expect(decl!.value.replace(/ +/g, ' ')).toBe('repeat(2, 1fr)');
    expect(decl!.value).toHaveLength(source.length);
  });

  it('takes another text for a value, and keeps the source of it', () => {
    const root = sass.parse('.a\n  border: 1px solid blue\n');
    const result = { processor: postcss() } as unknown as Result;
    const view = buildCssView(root, result, (value, name) =>
      name === 'border' ? value.replace('blue', 'red ') : value,
    );
    const [decl] = declarationsOf(view);
    expect(decl!.value).toBe('1px solid red ');
    expect(view.origin(decl)?.text.value).toBe('1px solid blue');
  });

  it('has a text of its own, with one line for each declaration', () => {
    const view = viewOf('.a\n  font:\n    size: 12px\n  top: 0 !important\n.b\n  color: red\n');
    expect(view.root.source?.input.css).toBe('font-size:12px\ntop:0 !important\ncolor:red');
    expect(declarationsOf(view).map((decl) => decl.source?.start?.line)).toEqual([1, 2, 3]);
    expect(view.originAtLine(2)?.name).toBe('top');
    expect(view.originAtLine(3)?.declaration.source?.start?.line).toBe(6);
    expect(view.originAtLine(4)).toBeUndefined();
    expect(view.originAtLine(undefined)).toBeUndefined();
  });

  it('gives a range inside a declaration as a column of its line', () => {
    const view = viewOf('.a\n  top: 0\n  margin: 1px blok\n');
    const margin = declarationsOf(view)[1]!;
    expect(margin.rangeBy({ word: 'blok' })).toMatchObject({
      start: { line: 2, column: 12 },
      end: { line: 2, column: 16 },
    });
    expect(margin.rangeBy({ index: 7, endIndex: 10 })).toMatchObject({
      start: { line: 2, column: 8 },
      end: { line: 2, column: 11 },
    });
  });

  it.each([
    ['a mixin body', '@mixin m\n  src: a\n', true],
    ['the = shorthand', '=m\n  src: a\n', true],
    ['the content block of an include', '.a\n  @include m\n    src: a\n', true],
    ['the content block of the + shorthand', '+m\n  src: a\n', true],
    ['@if in a mixin body', '=m\n  @if $x\n    src: a\n', true],
    ['@else in a mixin body', '=m\n  @if $x\n    top: 0\n  @else\n    src: a\n', true],
    ['@each in the content block of an include', '+m\n  @each $s in a\n    src: a\n', true],
    ['a nested property in a mixin body', '=m\n  font:\n    display: swap\n', true],
    ['a style rule', '.a\n  src: a\n', false],
    ['a style rule in a mixin body', '=m\n  .a\n    src: a\n', false],
    ['@media in a mixin body', '=m\n  @media print\n    src: a\n', false],
    ['@font-face in a mixin body', '=m\n  @font-face\n    src: a\n', false],
    ['@if in a style rule', '.a\n  @if $x\n    src: a\n', false],
    ['@at-root in a mixin body', '=m\n  @at-root\n    src: a\n', false],
  ])('marks the place of a descriptor: %s', (_name, code, place) => {
    const view = viewOf(code);
    const last = declarationsOf(view).at(-1)!;
    expect(view.origin(last)?.descriptorPlace).toBe(place);
  });

  it.each([
    [
      'a mixin that a nested property includes',
      '=m\n  family: a\n.a\n  font:\n    @include m\n',
      ['font-family', 'family'],
    ],
    [
      'a mixin that two nested properties include',
      '=m\n  top: 0\n.a\n  margin:\n    @include m\n  padding:\n    @include m\n',
      ['margin-top', 'padding-top', 'top'],
    ],
    [
      'a nested property inside such a mixin',
      '=m\n  top:\n    width: 0\n.a\n  border:\n    @include m\n',
      ['border-top-width', 'top-width'],
    ],
    [
      'a mixin that such a mixin includes',
      '=g\n  family: a\n=f\n  +g\n.a\n  font:\n    @include f\n',
      ['font-family', 'family'],
    ],
    [
      'content for @content inside a nested property',
      '=m\n  font:\n    @content\n.a\n  +m\n    family: a\n',
      ['font-family', 'family'],
    ],
    [
      'a mixin that a nested property and a style rule include',
      '=m\n  top: 0\n.a\n  margin:\n    @include m\n  +m\n',
      ['top', 'margin-top'],
    ],
    [
      'content for two @content, one inside a nested property',
      '=m\n  margin:\n    @content\n  @content\n.a\n  +m\n    top: 0\n',
      ['top', 'margin-top'],
    ],
    [
      'content that a second mixin puts inside a nested property',
      '=in\n  font:\n    @content\n=out\n  +in\n    @content\n.a\n  +out\n    family: a\n',
      ['font-family', 'family'],
    ],
    [
      'content that a third mixin puts inside a nested property, in the other order of mixins',
      '=c\n  +b\n    @content\n=b\n  +a\n    @content\n=a\n  font:\n    @content\n.a\n  +c\n    family: a\n',
      ['font-family', 'family'],
    ],
    [
      'content in the content of a mixin that stands after it',
      '=c\n  @content\n=a\n  +b\n    +c\n      @content\n=b\n  font:\n    @content\n.a\n  +a\n    family: a\n',
      ['font-family', 'family'],
    ],
    [
      'the first of two mixins that include each other',
      '.a\n  font:\n    @include f\n=g\n  @if $x\n    +f\n=f\n  +g\n  family: a\n',
      ['font-family', 'family'],
    ],
    [
      'the second of two mixins that include each other',
      '.a\n  font:\n    @include f\n=f\n  +g\n=g\n  @if $x\n    +f\n  family: a\n',
      ['font-family', 'family'],
    ],
    ['a mixin that a style rule includes', '=m\n  family: a\n.a\n  +m\n', ['family']],
    ['a mixin that no place includes', '=m\n  family: a\n', ['family']],
    ['a mixin of another module', '=m\n  family: a\n.a\n  font:\n    @include lib.m\n', ['family']],
    [
      'a style rule in such a mixin',
      '.a\n  font:\n    @include m\n=m\n  .b\n    family: a\n',
      ['family'],
    ],
    ['a declaration of a style rule', '.a\n  font:\n    family: a\n', ['font-family']],
    [
      'a mixin that includes itself',
      '.a\n  font:\n    @include m\n=m\n  x:\n    @include m\n  family: a\n',
      expect.arrayContaining(['family', 'font-family']),
    ],
  ])('gives each name that a declaration can take: %s', (_name, code, names) => {
    const view = viewOf(code);
    const last = declarationsOf(view).at(-1)!;
    expect(view.origin(last)?.names).toEqual(names);
  });

  it('ends on mixins that include each other many times', () => {
    const mixins = Array.from(
      { length: 40 },
      (_, n) => `=m${n}\n  a:\n    @include m${n + 1}\n  b:\n    @include m${n + 1}\n`,
    ).join('');
    const view = viewOf(`${mixins}=m40\n  @include m0\n  family: a\n`);
    expect(view.origin(declarationsOf(view).at(-1)!)?.names).toContain('a-family');
  });

  describe('the name in the view, for a mixin that a nested property includes', () => {
    /** A result with the property names of a Stylelint run. */
    const withLexer = {
      processor: postcss(),
      stylelint: { lexer: { properties: { top: {}, 'font-family': {}, 'margin-top': {} } } },
    } as unknown as Result;
    const code = (body: string, group: string) =>
      `=m\n  ${body}\n.a\n  ${group}:\n    @include m\n`;

    it.each([
      ['the joined name when it alone is a property', code('family: a', 'font'), 'font-family'],
      ['the joined name when both are properties', code('top: 0', 'margin'), 'margin-top'],
      [
        'its own name when a style rule includes the mixin too',
        `${code('top: 0', 'margin')}  +m\n`,
        'top',
      ],
      ['its own name when no name is a property', code('radius: 0', 'font'), 'radius'],
    ])('is %s', (_name, source, name) => {
      const view = buildCssView(sass.parse(source), withLexer);
      const [declaration] = declarationsOf(view);
      expect(declaration!.prop).toBe(name);
      expect(view.origin(declaration)?.name).toBe(name);
      expect(view.root.source?.input.css).toMatch(new RegExp(`^${name}:`));
    });
  });

  it('returns no origin for a node from another tree', () => {
    const view = viewOf('.a\n  top: 0\n');
    expect(view.origin(postcss.decl({ prop: 'top', value: '0' }))).toBeUndefined();
  });
});
