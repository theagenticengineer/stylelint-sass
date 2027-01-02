import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import postcss, { Rule, type AtRule, type Declaration, type Root } from 'postcss';
import { sass, scss } from 'sass-parser';
import customSyntax from '../syntax.js';
import {
  commentRanges,
  declarationText,
  headerText,
  importantMark,
  isPlainCss,
  nodeText,
  rangeInNode,
  selectorText,
  sourcePlace,
  type SourceRange,
} from './source.js';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as { parse: (code: string) => Root };

/**
 * Parses `.sass` source and returns its declarations in document order.
 *
 * @param code - The `.sass` source
 * @returns Every declaration, nested ones included
 */
function declarations(code: string): Declaration[] {
  const found: Declaration[] = [];
  sass.parse(code).walkDecls((decl) => {
    found.push(decl);
  });
  return found;
}

describe('nodeText', () => {
  it('returns the text of a node as the author wrote it', () => {
    const [decl] = declarations('.a\n  color:   red // note\n');
    expect(nodeText(decl!)).toBe('color:   red // note');
  });

  it('includes the children of a nested property', () => {
    const [font] = declarations('.a\n  font:\n    size: 12px\n');
    expect(nodeText(font!)).toBe('font:\n    size: 12px');
  });

  it('returns an empty text for a node with no source', () => {
    const [decl] = declarations('.a\n  color: red\n');
    const copy = decl!.clone();
    copy.source = undefined;
    expect(nodeText(copy)).toBe('');
  });

  it('reads a node that a rule took out of its tree', () => {
    const rule = sass.parse('$a: 1px\n.b\n  top: 2px\n').nodes[1]! as unknown as Rule;
    const child = rule.first!;
    child.remove();
    expect(nodeText(child)).toBe('top: 2px');
  });
});

describe('sourcePlace', () => {
  it.each([
    ['PostCSS', postcss.parse],
    ['postcss-scss', postcssScss.parse],
  ])('ends an at-rule with no end at the end of the text in %s', (_name, parse) => {
    const code = '.a { top: 0 }\n@import';
    const [rule, atRule] = parse(code).nodes;
    expect(atRule!.source!.end).toBeUndefined();
    expect(sourcePlace(rule!)).toEqual({ start: 0, end: 13 });
    expect(sourcePlace(atRule!)).toEqual({ start: 14, end: code.length });
  });
});

describe('declarationText', () => {
  it('reads the value text, which sass-parser turns into hex for a color', () => {
    const [decl] = declarations('.a\n  color: red\n');
    expect(decl!.value).toBe('#ff0000');
    expect(declarationText(decl!)).toEqual({
      name: 'color',
      value: 'red',
      valueIndex: 7,
      important: false,
    });
  });

  it.each([
    ['a space before !important', 'top: 1px !important', '1px'],
    ['no space before !important', 'top: 1px!important', '1px'],
    ['a space inside !important', 'top: 1px ! important', '1px'],
    ['upper case', 'top: 1px !IMPORTANT', '1px'],
    ['a comment after !important', 'top: 1px !important // why', '1px'],
  ])('reads !important with %s', (_name, line, value) => {
    const [decl] = declarations(`.a\n  ${line}\n`);
    expect(declarationText(decl!)).toMatchObject({ value, important: true });
  });

  it('leaves the word important inside a value alone', () => {
    const [decl] = declarations('.a\n  content: "!important"\n');
    expect(declarationText(decl!)).toMatchObject({ value: '"!important"', important: false });
  });

  it.each([
    ['a // comment', 'color: red // note', 'red'],
    ['a /* */ comment', 'color: red /* note */', 'red'],
    ['// inside a string', 'content: "a // b"', '"a // b"'],
    ['// inside url()', 'background: url(//example.com/a.png)', 'url(//example.com/a.png)'],
    ['a comment after url()', 'background: url(a.png) // note', 'url(a.png)'],
    ['a quote inside a string', "content: 'it\\'s // here'", "'it\\'s // here'"],
  ])('ends the value before %s', (_name, line, value) => {
    const [decl] = declarations(`.a\n  ${line}\n`);
    expect(declarationText(decl!)).toMatchObject({ value });
  });

  it('reads the value of a nested property parent, and stops before its children', () => {
    const [margin, left] = declarations('.a\n  margin: 0\n    left: 1px\n');
    expect(declarationText(margin!)).toMatchObject({ name: 'margin', value: '0' });
    expect(declarationText(left!)).toMatchObject({ name: 'left', value: '1px' });
  });

  it('reads an empty value for a nested property parent with children alone', () => {
    const [font] = declarations('.a\n  font:\n    size: 12px\n');
    expect(declarationText(font!)).toMatchObject({ name: 'font', value: '' });
  });

  it('joins a value that continues on the next line inside parentheses', () => {
    const [decl] = declarations('.a\n  width: calc(1px +\n    2px)\n');
    expect(declarationText(decl!)).toMatchObject({ value: 'calc(1px +\n    2px)' });
  });

  it.each([
    ['a semicolon', 'display: block;', 'block', false],
    ['a semicolon after a space', 'left: 0 ;', '0', false],
    ['a semicolon after !important', 'color: red !important;', 'red', true],
    ['a // comment after the semicolon', 'top: 0; // note', '0', false],
    ['a block comment after the semicolon', 'top: 0; /* note */', '0', false],
    ['a block comment before the semicolon', 'top: 0 /* note */ ;', '0', false],
    ['!important, a comment and a semicolon', 'top: 0 !important /* c */; // d', '0', true],
  ])('ends the value before %s', (_name, line, value, important) => {
    const [decl] = declarations(`.a\n  ${line}\n`);
    expect(declarationText(decl!)).toMatchObject({ value, important });
  });

  it.each([
    ['a string', 'content: "a;b";', '"a;b"'],
    ['url()', 'background: url(a;b);', 'url(a;b)'],
    ['a custom property', '--x: { a: b };', '{ a: b }'],
  ])('keeps a semicolon inside %s', (_name, line, value) => {
    const [decl] = declarations(`.a\n  ${line}\n`);
    expect(declarationText(decl!)).toMatchObject({ value });
  });

  it.each([
    ['a minus sign', 'width: 10px -\n    2px', '10px -\n    2px', false],
    ['a slash', 'width: 1 /\n    2 !important', '1 /\n    2', true],
    ['a slash with no space', 'font: 12px/\n    1.5 serif;', '12px/\n    1.5 serif', false],
    ['a plus sign and a comment', 'width: 1px + // one\n    2px', '1px +       \n    2px', false],
  ])('goes on in the next line after %s', (_name, line, value, important) => {
    const [decl, next] = declarations(`.a\n  ${line}\n  top: 0\n`);
    expect(declarationText(decl!)).toMatchObject({ value, important });
    expect(declarationText(next!)).toMatchObject({ name: 'top', value: '0' });
  });

  it('stops a nested property parent with a value on several lines before its children', () => {
    const [font, size] = declarations('.a\n  font: 12px/\n      1.5 serif\n    size: 1px;\n');
    expect(declarationText(font!)).toMatchObject({ value: '12px/\n      1.5 serif' });
    expect(declarationText(size!)).toMatchObject({ name: 'size', value: '1px' });
  });

  it('gives the index of the value inside the node text', () => {
    const [decl] = declarations('.a\n  display   :   blok\n');
    const text = declarationText(decl!)!;
    expect(nodeText(decl!).slice(text.valueIndex, text.valueIndex + text.value.length)).toBe(
      'blok',
    );
  });

  it('reads a Sass variable declaration', () => {
    const [decl] = declarations('$gap: 4px !default\n');
    expect(declarationText(decl!)).toMatchObject({ name: '$gap', value: '4px !default' });
  });

  it('returns null for an interpolated name', () => {
    const [decl] = declarations('.a\n  margin-#{$side}: 1px\n');
    expect(declarationText(decl!)).toBeNull();
  });
});

describe('headerText', () => {
  /**
   * Parses `.sass` source and returns its first at-rule.
   *
   * @param code - The `.sass` source
   * @returns The first at-rule found, in document order
   */
  function firstAtRule(code: string): AtRule {
    let found: AtRule | undefined;
    sass.parse(code).walkAtRules((atRule) => {
      found ??= atRule;
    });
    return found!;
  }

  it.each([
    ['an at-rule with a block', '@mixin size ($w)\n  width: $w\n', '@mixin size ($w)'],
    ['the = shorthand', '=size ($w)\n  width: $w\n', '=size ($w)'],
    ['an at-rule with no block', '@use "sass:math" as m // note\n', '@use "sass:math" as m'],
    ['an include with empty parentheses', '.a\n  @include box()\n', '@include box()'],
    [
      'an at-rule with braces in parentheses',
      '@supports (--x: {a: $b})\n  .a\n    top: 0\n',
      '@supports (--x: {a: $b})',
    ],
    [
      'a name with an interpolation on two lines',
      '@keyframes #{"a" +\n  "}"}-b\n  to\n    top: 0\n',
      '@keyframes #{"a" +\n  "}"}-b',
    ],
    [
      'an empty clause above one with a brace',
      '@if $a == null\n@else\n  .b\n    --x: {y}\n',
      '@if $a == null',
    ],
  ])('returns the header of %s', (_name, code, header) => {
    expect(headerText(firstAtRule(code))).toBe(header);
  });

  it.each([
    ['a block on its line', '@media print { .a { top: 0 } }', '@media print'],
    [
      'a line break',
      '@media print\n  and (color) { .a { top: 0 } }',
      '@media print\n  and (color)',
    ],
    ['an empty block', '@media print\n{}', '@media print'],
    [
      'a brace in parentheses',
      '@supports (--x: {a: $b})\n  and (top: 0) { .a { top: 0 } }',
      '@supports (--x: {a: $b})\n  and (top: 0)',
    ],
    [
      'a brace in url()',
      '@supports (top: url(a{b)) { .a { top: 0 } }',
      '@supports (top: url(a{b))',
    ],
    ['a map', '@include a((b: "{", c: [d]))\n{ top: 0 }', '@include a((b: "{", c: [d]))'],
    ['a nested interpolation', '@media #{a#{"{"}} { .a { top: 0 } }', '@media #{a#{"{"}}'],
    ['a brace in a string', '@include a("{")\n{ top: 0 }', '@include a("{")'],
  ])('ends at the block of SCSS with %s', (_name, code, header) => {
    expect(headerText(postcssScss.parse(code).first as AtRule)).toBe(header);
  });
});

describe('a value on several lines', () => {
  const read = (code: string) => declarationText(declarations(code)[0]!)!;
  const squeezed = (value: string) => value.replace(/\s+/g, ' ');

  it('skips a // comment inside parentheses, and keeps !important after them', () => {
    const source = 'repeat(2, // two\n    1fr)';
    const text = read(`.a\n  grid-template-columns: ${source} !important\n`);
    expect(squeezed(text.value)).toBe('repeat(2, 1fr)');
    expect(text.value).toHaveLength(source.length);
    expect(text.important).toBe(true);
  });

  it('continues after a line break inside square brackets', () => {
    const source = '[full-start\n    a] 1fr';
    const text = read(`.a\n  grid-template-columns: ${source} !important\n  top: 0\n`);
    expect(squeezed(text.value)).toBe('[full-start a] 1fr');
    expect(text.value).toHaveLength(source.length);
    expect(text.important).toBe(true);
  });

  it('skips a // comment inside square brackets', () => {
    const text = read('.a\n  grid-template-columns: [a // n\n    b] 1fr\n');
    expect(squeezed(text.value)).toBe('[a b] 1fr');
  });

  it('skips a block comment inside parentheses', () => {
    const text = read('.a\n  width: min(1px, /* [ */ 2px)\n  top: 0\n');
    expect(squeezed(text.value)).toBe('min(1px, 2px)');
  });

  it.each([
    ['a bracket inside a string', '.a\n  content: "["\n  top: 0\n', '"["'],
    ['a parenthesis inside a string', ".a\n  content: '('\n  top: 0\n", "'('"],
    ['a bracket inside a block comment', '.a\n  width: 1px /* [ */\n  top: 0\n', '1px'],
    ['a bracket inside a // comment', '.a\n  width: 1px // (\n  top: 0\n', '1px'],
  ])('ends the value at the line break after %s', (_name, code, value) => {
    expect(read(code).value).toBe(value);
  });

  it('keeps each index of the source in the value', () => {
    const [decl] = declarations('.a\n  margin: 1px /* c */ 2px\n');
    const text = declarationText(decl!)!;
    expect(text.value).toBe('1px         2px');
    expect(nodeText(decl!).slice(text.valueIndex + text.value.indexOf('2px'))).toBe('2px');
  });
});

describe('a comment between the name and the colon', () => {
  it('stays out of the property name', () => {
    const [color] = declarations('.a\n  color/* c */: red\n');
    expect(declarationText(color!)).toEqual({
      name: 'color',
      value: 'red',
      valueIndex: 14,
      important: false,
    });
  });

  it('stays out of the name of a nested property', () => {
    const [font] = declarations('.a\n  font/* c */:\n    size: 1px\n');
    expect(declarationText(font!)?.name).toBe('font');
  });

  it('is skipped after a space', () => {
    const [decl] = declarations('.a\n  color /* c */ : red\n');
    expect(declarationText(decl!)).toMatchObject({ name: 'color', value: 'red' });
  });
});

describe('a file with a byte order mark', () => {
  const code = '\uFEFF.a\n  colr: red // note\n@mixin m($a)\n  top: 0\n';

  it('gives the text of a node', () => {
    expect(nodeText(declarations(code)[0]!)).toBe('colr: red // note');
  });

  it('gives the parts of a declaration', () => {
    expect(declarationText(declarations(code)[0]!)).toMatchObject({ name: 'colr', value: 'red' });
  });

  it('gives the first line of an at-rule', () => {
    const mixin = sass.parse(code).nodes[1] as AtRule;
    expect(headerText(mixin)).toBe('@mixin m($a)');
  });
});

describe('rangeInNode', () => {
  it('gives the lines and the columns of a part of a node', () => {
    const [decl] = declarations('.a\n  color: red\n');
    expect(rangeInNode(decl!, 7, 10)).toEqual({
      start: { line: 2, column: 10, offset: 12 },
      end: { line: 2, column: 13, offset: 15 },
    });
  });

  it('follows a value onto its second line', () => {
    const [decl] = declarations('.a\n  width: calc(1px +\n    2px)\n');
    expect(rangeInNode(decl!, 7, 26)).toEqual({
      start: { line: 2, column: 10, offset: 12 },
      end: { line: 3, column: 9, offset: 31 },
    });
    expect(rangeInNode(decl!, 23, 26).start).toEqual({ line: 3, column: 6, offset: 28 });
  });

  it('ends on the line of the node in a file with a byte order mark', () => {
    const [decl] = declarations('\uFEFF.a\n  color: red\n');
    expect(rangeInNode(decl!, 7, 10)).toEqual({
      start: { line: 2, column: 10, offset: 12 },
      end: { line: 2, column: 13, offset: 15 },
    });
  });

  it('leaves the mark out of the columns of the first line', () => {
    const rule = sass.parse('\uFEFF.a\n  color: red\n').first!;
    expect(rangeInNode(rule, 0, 2)).toEqual({
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 3, offset: 2 },
    });
  });

  it('gives the two indexes back for a node with no source', () => {
    const [decl] = declarations('.a\n  color: red\n');
    const copy = decl!.clone();
    copy.source = undefined;
    expect(rangeInNode(copy, 1, 2)).toEqual({ index: 1, endIndex: 2 });
  });

  it('gives the offset that PostCSS finds for the line and the column', () => {
    const code = '.a\n  color: f(1,\n    red)\n';
    const html = postcssHtml({ sass: customSyntax }) as unknown as { parse: typeof sass.parse };
    const block = `<p></p>\n<style lang="sass">\n${code}</style>`;
    for (const root of [customSyntax.parse(code), html.parse(block), sass.parse(`\uFEFF${code}`)]) {
      let decl: Declaration | undefined;
      root.walkDecls((node) => void (decl = node));
      const { start, end } = rangeInNode(decl!, 7, 20) as Required<SourceRange>;
      const places = [start, end].map(({ line, column }) => ({ line, column }));
      expect(decl!.rangeBy({ start: places[0]!, end: places[1]! })).toEqual({ start, end });
    }
  });

  it('reads the file once for many reports', () => {
    const [decl] = declarations(`$a: (${'1,\n'.repeat(20000)})`);
    const begin = performance.now();
    for (let i = 0; i < 20000; i++) rangeInNode(decl!, 5 + i * 3, 6 + i * 3);
    expect(performance.now() - begin).toBeLessThan(1000);
  });
});

describe('commentRanges', () => {
  it.each([
    ['a // comment', 'top: 0 // a', ['// a']],
    ['a block comment', 'top: 0 /* a */ // b\nleft: 0', ['/* a */', '// b']],
    ['a comment inside brackets', '$m: (a: 1, // a\n  b: 2) /* b */', ['// a', '/* b */']],
    ['a mark inside a comment', 'top: 0 // a // b /* c */', ['// a // b /* c */']],
    ['a string', 'content: "// a" // b', ['// b']],
    ['an escaped quote', ".a\\'b // b", ['// b']],
    ['url()', 'src: url(//a.b/c) // b', ['// b']],
    [
      'url() with one bracket',
      'src: f(url(//a[b), /* c */ url( a]//b )) // d',
      ['/* c */', '// d'],
    ],
    ['no comment', 'top: 0', []],
    ['a quote in an interpolated string', `content: "#{f($n, "it's")}" // b`, ['// b']],
    ['a quote three interpolations deep', `content: "#{f("#{g("#{"it's"}")}")}" // b`, ['// b']],
    ['a mark in an interpolated string', `content: "#{"//"}" // b`, ['// b']],
    ['a brace in an interpolated string', `content: "#{"}"}'" // b`, ['// b']],
    ['a quote in a comment of an interpolation', `content: "#{$a /* ' */}" // b`, ['// b']],
    ['an escaped #{', `content: "\\#{'" // b`, ['// b']],
  ])('finds the comments beside %s', (_name, text, comments) => {
    expect(commentRanges(text).map(([start, end]) => text.slice(start, end))).toEqual(comments);
  });
});

describe('isPlainCss', () => {
  it.each([
    ['css', true],
    ['CSS', true],
    ['scss', false],
  ])('reads the language of a style block, here %s', (lang, expected) => {
    const root = postcss.parse('.a { top: 0 }', { from: 'a.vue' });
    Object.assign(root.source!, { lang });
    expect(isPlainCss(root)).toBe(expected);
  });
});

describe('importantMark', () => {
  it.each([
    ['a declaration', '.a\n  color: red !important\n', 11, 21],
    ['no space', '.a\n  color: red!important\n', 10, 20],
    ['a semicolon and a comment', '.a\n  color: red !important ; // note\n', 11, 21],
    ['an interpolated name', '.a\n  #{$p}: red !important\n', 11, 21],
    ['a variable', '$x: red !important\n', 8, 18],
    ['a variable with !default', '$x: red !important !default\n', 8, 18],
    ['the word in a comment before it', '.a\n  top: 0 /* !important */ !important\n', 24, 34],
    [
      'a nested property parent with a value',
      '.a\n  margin: 0 !important\n    left: 1px\n',
      10,
      20,
    ],
    ['a value on two lines', '.a\n  width: 10px -\n    2px !important\n', 22, 32],
  ])('finds the mark of %s', (_name, code, index, endIndex) => {
    const [decl] = declarations(code);
    expect(importantMark(decl!)).toEqual({ index, endIndex });
    expect(nodeText(decl!).slice(index, endIndex)).toMatch(/^!\s*important$/i);
  });

  it.each([
    ['no mark', '.a\n  color: red\n'],
    ['the word in a string', '.a\n  content: "!important"\n'],
    ['the word in a // comment', '.a\n  color: red // !important\n'],
    ['!default alone', '$x: red !default\n'],
    ['a mark on a child alone', '.a\n  margin: 0\n    left: 1px !important\n'],
    ['the word inside a map', '$m: (a: 1px !important)\n'],
  ])('finds none for %s', (_name, code) => {
    const [decl] = declarations(code);
    expect(importantMark(decl!)).toBeNull();
  });
});

describe('selectorText', () => {
  const selectors = (code: string): string[] => {
    const found: string[] = [];
    sass.parse(code).walkRules((rule) => {
      found.push(selectorText(rule));
    });
    return found;
  };

  it('keeps the spacing of the author', () => {
    expect(selectors('.a   >   .b ,.c\n  top: 0\n')).toEqual(['.a   >   .b ,.c']);
  });

  it('follows a selector list over its lines', () => {
    expect(selectors('.a,\n.b, %x\n  top: 0\n')).toEqual(['.a,\n.b, %x']);
  });

  it('ends at a // comment, and replaces a block comment by spaces', () => {
    expect(selectors('.a // note\n  top: 0\n')).toEqual(['.a']);
    expect(selectors('.a /* c */ .b\n  top: 0\n')).toEqual(['.a         .b']);
  });

  it('goes past a // comment after the comma of a list', () => {
    expect(selectors('.a, // one\n.b\n  top: 0\n')).toEqual(['.a,       \n.b']);
  });

  it('follows brackets over a line break', () => {
    expect(selectors('.a:not(.b,\n  .c)\n  top: 0\n')).toEqual(['.a:not(.b,\n  .c)']);
  });

  it('reads a nested rule and a rule of @at-root from their own start', () => {
    expect(selectors('.a\n  &-b\n    top: 0\n  @at-root .c &\n    top: 0\n')).toEqual([
      '.a',
      '&-b',
      '.c &',
    ]);
  });

  it('holds in a file with a byte order mark', () => {
    expect(selectors('\uFEFF.a, %x\n  top: 0\n')).toEqual(['.a, %x']);
  });

  it('ends at the block in SCSS, and reads a line break as white space', () => {
    const found: string[] = [];
    scss.parse('\uFEFF.a >\n.b { .c{top: 0} .d // e\n .f {} }').walkRules((rule) => {
      found.push(selectorText(rule));
    });
    expect(found).toEqual(['.a >\n.b', '.c', '.d     \n .f']);
  });

  it('gives no text for a rule with no source', () => {
    const rule = new Rule({ selector: '.a' });
    rule.append(sass.parse('.b\n  top: 0\n').first!);
    expect(rule.first!.source).toBeDefined();
    expect(selectorText(rule)).toBe('');
  });

  it('reads the @at-root of postcss-scss from its name', () => {
    const found: string[] = [];
    postcssScss.parse('.a { @at-root .b > // c\n .d { top: 0 } }').walkAtRules((rule) => {
      found.push(selectorText(rule));
    });
    expect(found).toEqual(['@at-root .b >     \n .d']);
  });

  it.each([
    ['PostCSS', postcss.parse],
    ['postcss-scss', postcssScss.parse],
    ['the SCSS of sass-parser', (code: string) => scss.parse(code)],
  ])('reads a file with a byte order mark in %s', (_name, parse) => {
    const root = parse('\uFEFF.a { top: 0 }\n.b { left: 0 }');
    const [first, second] = root.nodes as Rule[];
    expect(nodeText(first!)).toBe('.a { top: 0 }');
    expect(nodeText(second!)).toBe('.b { left: 0 }');
    expect(rangeInNode(first!, 0, 2)).toEqual({
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 3, offset: 2 },
    });
    expect(rangeInNode(second!, 0, 2)).toEqual({
      start: { line: 2, column: 1, offset: 14 },
      end: { line: 2, column: 3, offset: 16 },
    });
  });

  it('reads no brace of the statements in the indented syntax', () => {
    expect(selectors('.a\n  --b: {c: d}\n')).toEqual(['.a']);
  });
});

describe('commentRanges', () => {
  it('reads past an at-rule and a brace of the text', () => {
    expect(commentRanges('--x: {\n  @a b; } /* c */')).toEqual([[17, 24]]);
  });
});
