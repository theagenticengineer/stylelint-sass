import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import postcss from 'postcss';
import type { Result } from 'postcss';
import customSyntax from '../syntax.js';
import { buildCssView } from '../utils/css-view.js';

/**
 * The CSS view against Dart Sass: each case is a declaration in one written form, inside one
 * shape of blocks. Dart Sass compiles the case, and the view holds the same declarations as the
 * compiled CSS: the same names, the same `!important`, and the same value for a plain CSS value.
 *
 * The suite runs a fixed part of the cases. `VIEW_CASES=all` runs each form in each shape.
 */

/** The Dart Sass that sass-parser depends on. */
const dartSass = createRequire(createRequire(import.meta.url).resolve('sass-parser'))('sass') as {
  compileString(source: string, options: object): { css: string };
};

/** A declaration form: a full property name, and the text after the colon. */
interface Form {
  /** What the form shows. */
  title: string;
  /** The full property name. A name with a `-` also runs as a child of a nested property. */
  prop: string;
  /** The text after the colon. `\n` starts a line that the shape indents below the name. */
  text: string;
  /** `true` when Dart Sass writes the value as it is, so the values are compared too. */
  plain?: boolean;
}

const FORMS: Form[] = [
  { title: 'a plain value', prop: 'margin-top', text: '1px', plain: true },
  { title: 'a semicolon', prop: 'margin-top', text: '1px;', plain: true },
  { title: 'a space and a semicolon', prop: 'margin-top', text: '1px ;', plain: true },
  { title: '!important', prop: 'margin-top', text: '1px !important', plain: true },
  { title: '!important with no space', prop: 'margin-top', text: '1px!important', plain: true },
  { title: '!important and a semicolon', prop: 'margin-top', text: '1px !important;', plain: true },
  { title: 'a // comment', prop: 'margin-top', text: '1px // note', plain: true },
  {
    title: 'a // comment with marks',
    prop: 'margin-top',
    text: '1px // a; !important',
    plain: true,
  },
  { title: 'a semicolon and a // comment', prop: 'margin-top', text: '1px; // note', plain: true },
  { title: 'a block comment', prop: 'margin-top', text: '1px /* note */', plain: true },
  {
    title: 'a block comment with marks',
    prop: 'margin-top',
    text: '1px /* ; !important */',
    plain: true,
  },
  {
    title: 'comments around !important',
    prop: 'margin-top',
    text: '1px /* a */ !important /* b */; // c',
    plain: true,
  },
  {
    title: 'a comment inside the value',
    prop: 'border-width',
    text: '1px /* c */ 2px;',
    plain: true,
  },
  { title: 'a comment before the colon', prop: 'margin-top', text: ' 1px', plain: true },
  { title: 'brackets over two lines', prop: 'margin-top', text: 'calc(1px +\n2%)', plain: true },
  {
    title: 'brackets, a comment and !important',
    prop: 'margin-top',
    text: 'calc(1px + // one\n2%) !important;',
    plain: true,
  },
  { title: 'square brackets over two lines', prop: 'grid-area', text: '[a\nb]' },
  { title: 'a minus sign before a line break', prop: 'margin-top', text: '10px -\n2px' },
  { title: 'a slash before a line break', prop: 'margin-top', text: '4px /\n2 !important' },
  { title: 'a slash with no space before a line break', prop: 'margin-top', text: '4px/\n2;' },
  {
    title: 'a plus sign, a comment and a line break',
    prop: 'margin-top',
    text: '1px + // one\n2px',
  },
  { title: 'a star before a line break', prop: 'margin-top', text: '2 *\n2px !important;' },
  { title: 'a Sass variable', prop: 'margin-top', text: '$v * 2;' },
  { title: 'a negative variable', prop: 'margin-top', text: '-$v !important' },
  { title: 'interpolation', prop: 'margin-top', text: '#{$v};' },
  { title: 'a Sass function', prop: 'border-color', text: 'darken(red, 10%) !important;' },
  { title: 'a string with marks', prop: 'content', text: '"a;b // c !important";', plain: true },
  { title: 'a string and !important', prop: 'content', text: '"x" !important', plain: true },
  { title: 'url() with slashes', prop: 'background-image', text: 'url(//a.b/c.png);', plain: true },
  { title: 'a custom property', prop: '--gap', text: '1px;', plain: true },
  {
    title: 'a custom property with !important',
    prop: '--gap',
    text: '1px !important',
    plain: true,
  },
  { title: 'a vendor prefix', prop: '-webkit-box-shadow', text: 'none;', plain: true },
  { title: 'a list with commas', prop: 'font-family', text: 'a, b !important;', plain: true },
];

/** A shape of blocks around one declaration. */
interface Shape {
  /** What the shape shows. */
  title: string;
  /** `true` when the declaration is a child of a nested property. */
  group?: boolean;
  /**
   * Writes the source.
   *
   * @param line - Writes the declaration at an indent, with the name to use
   * @param parent - The name of the nested property, for a group shape
   * @returns The `.sass` source
   */
  source(line: (indent: number) => string, parent: string): string;
}

const SHAPES: Shape[] = [
  { title: 'a rule', source: (line) => `.a\n${line(2)}` },
  { title: 'a nested rule', source: (line) => `.a\n  .b\n${line(4)}` },
  { title: '@media', source: (line) => `.a\n  @media print\n${line(4)}` },
  { title: '@supports', source: (line) => `@supports (top: 0)\n  .a\n${line(4)}` },
  { title: '@at-root', source: (line) => `.a\n  @at-root .b\n${line(4)}` },
  { title: '@if', source: (line) => `.a\n  @if true\n${line(4)}` },
  { title: '@else', source: (line) => `.a\n  @if false\n    $z: 0\n  @else\n${line(4)}` },
  { title: '@each', source: (line) => `.a\n  @each $i in 1\n${line(4)}` },
  { title: '@for', source: (line) => `.a\n  @for $i from 1 through 1\n${line(4)}` },
  { title: '@while', source: (line) => `$i: 0\n.a\n  @while $i < 1\n    $i: $i + 1\n${line(4)}` },
  { title: 'a mixin body', source: (line) => `=m\n${line(2)}\n.a\n  +m` },
  { title: 'include content', source: (line) => `=m\n  @content\n.a\n  +m\n${line(4)}` },
  { title: 'a rule after a comment line', source: (line) => `.a\n  // note\n${line(2)}` },
  { title: 'a group', group: true, source: (line, parent) => `.a\n  ${parent}:\n${line(4)}` },
  {
    title: 'a group with a semicolon on a sibling',
    group: true,
    source: (line, parent) => `.a\n  top: 0;\n  ${parent}:\n${line(4)}`,
  },
  {
    title: 'a group under @if',
    group: true,
    source: (line, parent) => `.a\n  @if true\n    ${parent}:\n${line(6)}`,
  },
  {
    title: '@if inside a group',
    group: true,
    source: (line, parent) => `.a\n  ${parent}:\n    @if true\n${line(6)}`,
  },
  {
    title: '@else inside a group',
    group: true,
    source: (line, parent) => `.a\n  ${parent}:\n    @if false\n      $z: 0\n    @else\n${line(6)}`,
  },
  {
    title: '@each inside a group',
    group: true,
    source: (line, parent) => `.a\n  ${parent}:\n    @each $i in 1\n${line(6)}`,
  },
  {
    title: '@for inside a group',
    group: true,
    source: (line, parent) => `.a\n  ${parent}:\n    @for $i from 1 through 1\n${line(6)}`,
  },
  {
    title: '@while inside a group',
    group: true,
    source: (line, parent) =>
      `$i: 0\n.a\n  ${parent}:\n    @while $i < 1\n      $i: $i + 1\n${line(6)}`,
  },
  {
    title: '@if and @each inside a group',
    group: true,
    source: (line, parent) => `.a\n  ${parent}:\n    @if true\n      @each $i in 1\n${line(8)}`,
  },
  {
    title: 'include content inside a group',
    group: true,
    source: (line, parent) => `@mixin m\n  @content\n.a\n  ${parent}:\n    @include m\n${line(6)}`,
  },
  {
    title: 'a group inside a mixin body',
    group: true,
    source: (line, parent) => `=m\n  ${parent}:\n    @if true\n${line(6)}\n.a\n  +m`,
  },
];

/** One generated case. */
interface Case {
  title: string;
  source: string;
  plain: boolean;
}

/**
 * Builds every case: each form in each shape that takes it.
 *
 * @returns The cases, in a fixed order
 */
function buildCases(): Case[] {
  const cases: Case[] = [];
  FORMS.forEach((form, formIndex) => {
    SHAPES.forEach((shape, shapeIndex) => {
      const dash = form.prop.indexOf('-', 2);
      if (shape.group && (dash === -1 || form.prop.startsWith('-'))) return;
      const parent = shape.group ? form.prop.slice(0, dash) : '';
      const name = shape.group ? form.prop.slice(dash + 1) : form.prop;
      // A comment between the name and the colon is one of the forms.
      const written = form.title === 'a comment before the colon' ? `${name} /* c */` : name;
      const line = (indent: number) => {
        const pad = ' '.repeat(indent);
        return `${pad}${written}: ${form.text.trimStart().replace(/\n/g, `\n${pad}    `)}`;
      };
      const all = process.env.VIEW_CASES === 'all';
      if (!all && (formIndex + shapeIndex) % 5 !== 0) return;
      cases.push({
        title: `${form.title}, in ${shape.title}`,
        source: `$v: 1px\n${shape.source(line, parent)}\n`,
        plain: Boolean(form.plain),
      });
    });
  });
  return cases;
}

/**
 * Lists declarations as `name[!]` or `name[!]: value`, sorted.
 *
 * @param root - A plain PostCSS tree
 * @param values - `true` to add the value, with no white space
 * @returns One entry per declaration
 */
function declarations(root: postcss.Root, values: boolean): string[] {
  const found: string[] = [];
  root.walkDecls((decl) => {
    const name = `${decl.prop}${decl.important ? '!' : ''}`;
    found.push(values ? `${name}: ${decl.value.replace(/\s+/g, '')}` : name);
  });
  return found.sort();
}

describe('the CSS view against Dart Sass', () => {
  const cases = buildCases();

  it('has cases for each form and each shape', () => {
    expect(cases.length).toBeGreaterThan(process.env.VIEW_CASES === 'all' ? 600 : 100);
  });

  it.each(cases)('$title', ({ source, plain }) => {
    const { css } = dartSass.compileString(source, { syntax: 'indented', logger: { warn() {} } });
    const result = { processor: postcss() } as unknown as Result;
    const view = buildCssView(customSyntax.parse!(source) as postcss.Root, result);
    // A value that Sass leaves as it is drops its comments in the CSS, and the view writes
    // each comment as spaces.
    expect(declarations(view.root, plain)).toEqual(declarations(postcss.parse(css), plain));
  });
});
