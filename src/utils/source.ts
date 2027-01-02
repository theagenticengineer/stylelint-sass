/**
 * Source text helpers.
 *
 * sass-parser rewrites some text on its way into the tree: a color becomes hex, `!important`
 * stays inside the value, spacing disappears, and a trailing `//` comment has no node. These
 * helpers read the text of a node as the author wrote it.
 */
import type { AtRule, Declaration, Node, Root, Rule, Source } from 'postcss';
import type { Root as SassRoot } from 'sass-parser';
import { interpolationEnd } from './interpolation.js';

/** The property of the input of a file with a byte order mark, when its places leave the mark out. */
const MARK_LEFT_OUT = Symbol.for('stylelint-sass: byte order mark left out');

/**
 * Parses a file without its byte order mark, and tells the input that the file has one. So each
 * place in the tree is the place that an editor shows, as in PostCSS. Sass takes one mark out, and
 * reads a second one as a part of the code, so a file with two marks goes to the parser as it is. So
 * does a file with U+FFFE after the mark.
 *
 * @param css - The text of the file
 * @param parse - The parser
 * @returns The tree
 *
 * @example
 * ```ts
 * parseWithoutMark('\uFEFF$a: 1', (text) => sass.parse(text)).first!.source!.start!.column; // 1
 * ```
 */
export function parseWithoutMark(css: string, parse: (css: string) => SassRoot): SassRoot {
  if (!/^\uFEFF(?![\uFEFF\uFFFE])/.test(css)) return parse(css);
  const root = parse(css.slice(1));
  Object.assign(root.source!.input, { hasBOM: true, [MARK_LEFT_OUT]: true });
  return root;
}

/**
 * Finds how far the offsets of a node stand from the text of its file. In a file with a byte order
 * mark, the text has no mark. sass-parser on its own counts it, and PostCSS, postcss-scss and
 * {@link parseWithoutMark} leave it out.
 *
 * @param node - A node of a stylesheet
 * @returns 1 for a node that sass-parser itself placed in a file with the mark, and 0 for any other
 *
 * @example
 * ```ts
 * markShift(sass.parse('\uFEFF$a: 1').first!); // 1
 * markShift(sass.parse('$a: 1').first!); // 0
 * ```
 */
export function markShift(node: Node): number {
  const input = node.source?.input;
  return input?.hasBOM && 'sassType' in node && !(MARK_LEFT_OUT in input) ? 1 : 0;
}

/**
 * Finds where the text of a `<style>` block starts in a file. postcss-html adds that place to the
 * offsets of each statement, and the input of the block holds the text of the block alone.
 *
 * @param node - A statement of a stylesheet
 * @returns The offset of the block, and 0 for a statement of a file with one stylesheet
 */
function blockShift(node: Node): number {
  const root = node.root();
  return root.type === 'root' ? (root.source?.start?.offset ?? 0) : 0;
}

/**
 * Returns the offset of a statement on the scale of its expressions. sass-parser counts both from
 * the start of the stylesheet. In a `<style>` block, postcss-html moves the statements and leaves
 * the expressions.
 *
 * @param statement - A statement of the sass-parser tree
 * @returns The offset to subtract from the offset of an expression, for an index inside
 * {@link nodeText}
 *
 * @example
 * ```ts
 * const index = expression.source!.start!.offset - startOffset(decl);
 * ```
 */
export function startOffset(statement: Node): number {
  return (statement.source?.start?.offset ?? 0) - blockShift(statement);
}

/**
 * Returns the source text of a node, from its first to its last character.
 *
 * The text of a declaration includes its trailing comment and the children of a nested property.
 *
 * @param node - A node of the sass-parser tree
 * @returns The text, or an empty string when the node has no source
 *
 * @example
 * ```ts
 * nodeText(decl); // 'color:   red // note'
 * ```
 */
export function nodeText(node: Node): string {
  const { source } = node;
  if (!source?.start || !source.end) return '';
  const { start, end } = sourcePlace(node);
  return source.input.css.slice(start, end);
}

/**
 * Finds the place of a node in the text of its input. That text has no byte order mark, and in a
 * `<style>` block it is the text of the block alone.
 *
 * PostCSS and postcss-scss give no end to an at-rule that is the last word of a file, such as
 * `@import`. Its place ends with the text.
 *
 * @param node - A node of the tree, with a source
 * @returns The offsets of its start and its end
 *
 * @example
 * ```ts
 * const { start, end } = sourcePlace(node);
 * node.source!.input.css.slice(start, end) === nodeText(node); // true
 * ```
 */
export function sourcePlace(node: Node): { start: number; end: number } {
  const { start, end, input } = node.source!;
  const shift = markShift(node) + blockShift(node);
  return { start: start!.offset - shift, end: end ? end.offset - shift : input.css.length };
}

/** The place of a character in a file. */
export interface SourcePlace {
  /** The line, from 1. */
  line: number;
  /** The column, from 1. */
  column: number;
  /** The offset. Without it, PostCSS reads the file from its start for each report. */
  offset?: number;
}

/** A range of a report: where it starts, and the position after its last character. */
export interface SourceRange {
  /** The place of the first character. */
  start: SourcePlace;
  /** The place after the last character. */
  end: SourcePlace;
}

/**
 * Finds the last number of a sorted list that is not greater than another number.
 *
 * @param length - The length of the list
 * @param numberAt - Gives a number of the list
 * @param limit - The number to compare with
 * @returns Its index in the list, or 0 when each number is greater
 *
 * @example
 * ```ts
 * const lines = [0, 10, 20];
 * lastUpTo(3, (i) => lines[i]!, 15); // 1
 * ```
 */
export function lastUpTo(
  length: number,
  numberAt: (index: number) => number,
  limit: number,
): number {
  let low = 0;
  let high = length;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (numberAt(middle) <= limit) low = middle;
    else high = middle;
  }
  return low;
}

/** The index of each line in the text of a node. The source of a node stays the same. */
const lineTables = new WeakMap<Source, number[]>();

/**
 * Finds the place of a character of a node.
 *
 * @param node - A node with a source
 * @param index - The index of the character inside {@link nodeText}
 * @returns Its place in the file
 *
 * @example
 * ```ts
 * // $a: f(1,
 * //   2)
 * placeInNode(decl, 11); // { line: 2, column: 3, offset: 11 }
 * ```
 */
export function placeInNode(node: Node, index: number): Required<SourcePlace> {
  const source = node.source!;
  const begin = source.start!;
  let lines = lineTables.get(source);
  if (!lines) {
    lines = [0, ...Array.from(nodeText(node).matchAll(/\n/g), (match) => match.index + 1)];
    lineTables.set(source, lines);
  }
  const line = lastUpTo(lines.length, (i) => lines[i]!, index);
  const shift = markShift(node);
  // sass-parser counts the mark as a column of the first line.
  const first = begin.column - (begin.line === 1 ? shift : 0);
  return {
    line: begin.line + line,
    column: index - lines[line]! + (line === 0 ? first : 1),
    offset: begin.offset - shift + index,
  };
}

/**
 * Finds the lines and the columns of a part of a node, for `utils.report`.
 *
 * Stylelint finds them with the offsets of the node. In a tree that sass-parser itself builds for a
 * file with a byte order mark, those offsets are one too high, so a range that reaches the end of a
 * line ends on the next line. This reads the text of the node itself.
 *
 * @param node - A node of the sass-parser tree
 * @param index - The index of the first character inside {@link nodeText}
 * @param endIndex - The index after the last character
 * @returns `start` and `end` for `utils.report`, or the two indexes when the node has no source
 *
 * @example
 * ```ts
 * utils.report({ message, node: decl, ...rangeInNode(decl, 0, 5), result, ruleName });
 * ```
 */
export function rangeInNode(
  node: Node,
  index: number,
  endIndex: number,
): SourceRange | { index: number; endIndex: number } {
  if (!nodeText(node)) return { index, endIndex };
  return { start: placeInNode(node, index), end: placeInNode(node, endIndex) };
}

/** The parts of a declaration as the author wrote them. */
export interface DeclarationText {
  /** The property name, or the name of a Sass variable with its `$`. A comment stays out. */
  name: string;
  /**
   * The value text, without `!important` and without a trailing comment. Each comment inside
   * the value is a run of spaces of the same length, so an index in the value is an index in
   * the source. A value on several lines keeps its line breaks.
   */
  value: string;
  /** The index of the value inside {@link nodeText}. */
  valueIndex: number;
  /** `true` when the declaration ends with `!important`. */
  important: boolean;
}

/** How {@link withoutComments} reads a text. */
interface ReadOptions {
  /** `true` when the text ends where the statement ends, `false` when it can hold a block. */
  whole?: boolean;
  /** `true` when `//` is text, as in CSS and in the value of a custom property. */
  isRaw?: boolean;
  /** Called with the index of the start and the end of each comment. */
  onComment?: (start: number, end: number) => void;
}

/**
 * The start of a `url()` whose content is text. Sass reads the arguments of `my-url()` and of a
 * `url()` with a string as code.
 */
const RAW_URL = /(?<![\w}-]|[^\0-\x7F])url\((?!\s*["'])/iy;

/** The start of the next statement, after a line break: the `@` of an `@else`. */
const NEXT_AT_RULE = /\s*@/y;

/**
 * Reads source text from an index, and replaces each comment by spaces, so every index stays
 * the same. A string, with its interpolations, and the content of `url()` hide brackets and comment
 * marks. A comment hides brackets too.
 *
 * With `whole` unset, the text is a header and what follows it up to its first statement. The
 * header ends at the brace of the block, which stands outside `( )`, `[ ]` and `#{ }`. In the
 * indented syntax no brace follows, and an empty clause of an `@if` chain ends at the next `@else`,
 * outside `( )` and `[ ]` too.
 *
 * @param text - The source text of a node
 * @param from - The index to start at
 * @param options - Where the text ends, and a listener for the comments
 * @returns The text with each comment replaced by spaces
 */
function withoutComments(
  text: string,
  from: number,
  { whole = false, isRaw = false, onComment }: ReadOptions = {},
): string {
  let line = '';
  let depth = 0;
  let rawUrlDepth = -1;
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const char = text[i]!;
    if (quote) {
      if (text.startsWith('#{', i)) {
        // The interpolation can hold strings of its own, with the same quotes.
        const end = interpolationEnd(text, i);
        line += text.slice(i, end);
        i = end - 1;
        continue;
      }
      line += char;
      if (char === '\\') line += text[++i] ?? '';
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '\\') {
      // An escape: the next character is part of a name, so `\'` opens no string.
      line += char + (text[++i] ?? '');
      continue;
    }
    if (text.startsWith('#{', i)) {
      // Its brace opens no block, and inside it a block brace stands in a string alone.
      line += '#{';
      i++;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (!whole && char === '{' && depth === 0) {
      return line;
    } else if (char === '(' || (char === '[' && rawUrlDepth === -1)) {
      depth++;
      RAW_URL.lastIndex = Math.max(0, i - 3);
      if (char === '(' && rawUrlDepth === -1 && RAW_URL.test(text)) rawUrlDepth = depth;
    } else if (char === ')' || (char === ']' && rawUrlDepth === -1)) {
      if (rawUrlDepth === depth) rawUrlDepth = -1;
      depth = Math.max(0, depth - 1);
    } else if (!isRaw && rawUrlDepth === -1 && char === '/' && text[i + 1] === '/') {
      // The statement goes on after the comment, on the next line.
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      onComment?.(i, stop);
      line += ' '.repeat(stop - i);
      i = stop - 1;
      continue;
    } else if (rawUrlDepth === -1 && char === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      onComment?.(i, stop);
      line += ' '.repeat(stop - i);
      i = stop - 1;
      continue;
    } else if (!whole && char === '\n' && depth === 0) {
      NEXT_AT_RULE.lastIndex = i;
      if (NEXT_AT_RULE.test(text)) return line;
    }
    line += char;
  }
  return line;
}

/**
 * Finds each comment of a text, past strings and the content of `url()`.
 *
 * @param text - A source text
 * @param isRaw - `true` when `//` is text, so `/* *\/` alone is a comment
 * @returns The index of the start and the end of each comment, in source order
 *
 * @example
 * ```ts
 * commentRanges('top: 0 // note'); // [[7, 14]]
 * commentRanges('src: url(//a.b)'); // []
 * ```
 */
export function commentRanges(text: string, isRaw = false): [number, number][] {
  const ranges: [number, number][] = [];
  const onComment = (start: number, end: number) => ranges.push([start, end]);
  withoutComments(text, 0, { whole: true, isRaw, onComment });
  return ranges;
}

/**
 * Replaces each comment of a text by spaces, so every index stays the same.
 *
 * @param text - A source text
 * @returns The text with a run of spaces in place of each comment
 *
 * @example
 * ```ts
 * withoutCommentText('$a /* + *\/ + 1'); // '$a         + 1'
 * ```
 */
export function withoutCommentText(text: string): string {
  return withoutComments(text, 0, { whole: true });
}

/** A block comment, or white space, between the name of a declaration and its colon. */
const BEFORE_COLON = /^(?:\s|\/\*[\s\S]*?\*\/)*:[^\S\n]*/;

/**
 * Reads the name, the value and `!important` of a declaration from the source text.
 *
 * @param decl - A declaration of the sass-parser tree, or a Sass variable declaration
 * @returns The parts, or `null` when the name is interpolated or the source is missing
 *
 * @example
 * ```ts
 * // color: red !important // note
 * declarationText(decl); // { name: 'color', value: 'red', valueIndex: 7, important: true }
 * ```
 */
export function declarationText(decl: Declaration): DeclarationText | null {
  let text = nodeText(decl);
  // sass-parser keeps a comment that touches the name inside `prop`.
  const written = decl.prop;
  if (!text || written.includes('#{') || !text.startsWith(written)) return null;
  const between = BEFORE_COLON.exec(text.slice(written.length));
  if (!between) return null;
  // The node ends where the declaration ends, so a value goes on after an operator at the end
  // of a line. The children of a nested property are inside the node, after the value.
  const child = (decl as Declaration & { nodes?: Node[] }).nodes?.[0];
  const childOffset = child?.source?.start?.offset;
  const ownOffset = decl.source?.start?.offset;
  if (childOffset !== undefined && ownOffset !== undefined) {
    text = text.slice(0, childOffset - ownOffset);
  }
  const name = written.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const valueIndex = written.length + between[0].length;
  let value = withoutComments(text, valueIndex, { whole: true }).trimEnd();
  // A semicolon ends a statement of the indented syntax, and one line holds one statement.
  if (value.endsWith(';')) value = value.slice(0, -1).trimEnd();
  const flag = /!\s*important$/i.exec(value);
  if (flag) value = value.slice(0, flag.index).trimEnd();
  return { name, value, valueIndex, important: Boolean(flag) };
}

/**
 * Returns the source text of a declaration, without the children of a nested property.
 *
 * @param decl - A declaration
 * @returns The name and the value
 *
 * @example
 * ```ts
 * // margin: 1px
 * //   top: 2px
 * ownText(decl); // 'margin: 1px\n  '
 * ```
 */
export function ownText(decl: Declaration): string {
  const text = nodeText(decl);
  const childOffset = (decl as Declaration & { nodes?: Node[] }).nodes?.[0]?.source?.start?.offset;
  const ownOffset = decl.source?.start?.offset;
  if (childOffset === undefined || ownOffset === undefined) return text;
  return text.slice(0, childOffset - ownOffset);
}

/** `!important` at the end of a statement, before the Sass flags of a variable. */
const IMPORTANT_MARK = /!\s*important(?=(?:\s*!\s*(?:default|global))*$)/i;

/**
 * Finds `!important` at the end of a declaration, in the source text.
 *
 * The name can hold interpolation, and the declaration can be a Sass variable. A comment, a
 * string, a trailing `;` and the flags `!default` and `!global` hide no mark and make none.
 *
 * @param decl - A declaration of the sass-parser tree, or a Sass variable declaration
 * @returns The indexes of the mark inside {@link nodeText}, or `null` when there is none
 *
 * @example
 * ```ts
 * // #{$prop}: red /* !important *\/ !important;
 * importantMark(decl); // { index: 30, endIndex: 40 }
 * ```
 */
export function importantMark(decl: Declaration): { index: number; endIndex: number } | null {
  let statement = withoutComments(ownText(decl), 0, { whole: true }).trimEnd();
  if (statement.endsWith(';')) statement = statement.slice(0, -1).trimEnd();
  const mark = IMPORTANT_MARK.exec(statement);
  return mark ? { index: mark.index, endIndex: mark.index + mark[0].length } : null;
}

/**
 * Returns the source text of a rule or an at-rule up to its first statement.
 *
 * @param node - A rule or an at-rule
 * @returns The text, or the whole text of a node with no statement
 */
export function textBeforeChildren(node: Rule | AtRule): string {
  const first = node.nodes?.[0]?.source?.start;
  const text = nodeText(node);
  return first && text ? text.slice(0, first.offset - node.source!.start!.offset) : text;
}

/**
 * Returns the header of an at-rule as the author wrote it: the name and the parameters, with
 * their spacing and parentheses, and without a trailing comment. In the indented syntax the header
 * is the first line. In a `.css` or `.scss` file it ends at the block.
 *
 * sass-parser normalises `params`: `@mixin size ($w)` gives `size($w)`, and `@include box()`
 * gives `box`.
 *
 * @param atRule - An at-rule of the sass-parser tree
 * @param from - The index of the name in the text of the node, for an `@else`
 * @returns The header, or an empty string when the node has no source
 *
 * @example
 * ```ts
 * headerText(atRule); // '=size ($w)'
 * ```
 */
export function headerText(atRule: AtRule, from = 0): string {
  return withoutComments(textBeforeChildren(atRule), from).trimEnd();
}

/**
 * Tells whether a stylesheet is plain CSS, which Sass does not read: a `.css` file, or a `<style>`
 * block of CSS.
 *
 * @param root - The root of a stylesheet
 * @returns `true` for CSS, `false` for Sass and for a file with no name
 *
 * @example
 * ```ts
 * isPlainCss(root); // true for 'main.css', false for 'main.sass'
 * ```
 */
export function isPlainCss(root: Root): boolean {
  // postcss-html names the language of a `<style>` block, whatever the name of the file.
  const { input, lang } = (root.source ?? {}) as Partial<Source> & { lang?: string };
  return lang ? /^css$/i.test(lang) : /\.css$/i.test(input?.file ?? '');
}

/**
 * Tells whether a rule is a nested property. postcss-scss reads `*font: { }` and, in an at-rule,
 * `font: { }` as a rule whose selector ends with the colon.
 *
 * @param node - A node of a stylesheet
 * @returns `true` for a rule that holds the second part of property names
 *
 * @example
 * ```ts
 * isNestedProperty(rule); // true for '*font: { size: 1px }', false for 'a:hover { top: 0 }'
 * ```
 */
export function isNestedProperty(node: Node): node is Rule {
  return node.type === 'rule' && (node as Rule).selector.endsWith(':');
}

/**
 * Returns the selector of a rule as the author wrote it, on every line of a selector list. In a
 * `.css` or `.scss` file, a line break is white space, and the selector ends at its block.
 *
 * sass-parser normalises `selector`: `.a   >   .b ,.c` gives `.a > .b, .c`, and a comment
 * goes. In the returned text, each comment is a run of spaces of the same length, so an index
 * in the text is an index in the source of the rule.
 *
 * @param rule - A rule, or the `@at-root .a` of postcss-scss, whose text starts with its name
 * @returns The selector text, or an empty string when the node has no source
 *
 * @example
 * ```ts
 * // .a,
 * // .b // note
 * selectorText(rule); // '.a,\n.b'
 * ```
 */
export function selectorText(rule: Rule | AtRule): string {
  return withoutComments(textBeforeChildren(rule), 0).trimEnd();
}
