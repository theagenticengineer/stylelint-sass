/**
 * Source text helpers.
 *
 * sass-parser rewrites some text on its way into the tree: a color becomes hex, `!important`
 * stays inside the value, spacing disappears, and a trailing `//` comment has no node. These
 * helpers read the text of a node as the author wrote it.
 */
import type { AtRule, Declaration, Node, Root, Rule } from 'postcss';
import { interpolationEnd } from './interpolation.js';

/**
 * Finds how far the offsets of a node stand from the text of its file. In a file with a byte order
 * mark, the text has no mark, sass-parser counts it, and PostCSS and postcss-scss leave it out.
 *
 * @param node - A node of a stylesheet
 * @returns 1 for a node of sass-parser in a file with the mark, and 0 for any other node
 */
function markShift(node: Node): number {
  return node.source?.input.hasBOM && 'sassType' in node ? 1 : 0;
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
  const shift = markShift(node);
  return source.input.css.slice(source.start.offset - shift, source.end.offset - shift);
}

/** A range of a report: where it starts, and the position after its last character. */
export interface SourceRange {
  /** The line and the column of the first character. */
  start: { line: number; column: number };
  /** The line and the column after the last character. */
  end: { line: number; column: number };
}

/**
 * Finds the lines and the columns of a part of a node, for `utils.report`.
 *
 * Stylelint finds them with the offsets of the node. In a file with a byte order mark those
 * offsets are one too high, so a range that reaches the end of a line ends on the next line.
 * This reads the text of the node itself.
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
  const begin = node.source?.start;
  const text = nodeText(node);
  if (!begin || !text) return { index, endIndex };
  // sass-parser counts the mark as a column of the first line.
  const shift = begin.line === 1 ? markShift(node) : 0;
  let line = begin.line;
  let column = begin.column - shift;
  let start = { line, column };
  for (let i = 0; i <= endIndex; i++) {
    if (i === index) start = { line, column };
    if (i === endIndex) break;
    if (text[i] === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { start, end: { line, column } };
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
  /** `true` when the text ends where the statement ends. */
  whole?: boolean;
  /** `true` when a line that ends with a comma goes on, as in a selector list. */
  list?: boolean;
  /** Called with the index of the start and the end of each comment. */
  onComment?: (start: number, end: number) => void;
}

/**
 * Reads source text from an index, and replaces each comment by spaces, so every index stays
 * the same. A string, with its interpolations, and the content of `url()` hide brackets and comment
 * marks. A comment hides brackets too.
 *
 * With `whole` unset, the text ends where the first logical line ends: at a line break outside
 * `( )` and `[ ]`, or at a `//` comment outside them. With `whole` set, the text has its end
 * already, so a line break goes on and a `//` comment ends at its own line break.
 *
 * @param text - The source text of a node
 * @param from - The index to start at
 * @param options - Where the text ends, and a listener for the comments
 * @returns The text with each comment replaced by spaces
 */
function withoutComments(
  text: string,
  from: number,
  { whole = false, list = false, onComment }: ReadOptions = {},
): string {
  let line = '';
  // In a list, a line that ends with a comma goes on in the next line.
  const goesOn = (): boolean => whole || (list && line.trimEnd().endsWith(','));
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
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(' || char === '[') {
      depth++;
      if (char === '(' && rawUrlDepth === -1 && /url$/i.test(line.slice(-3))) rawUrlDepth = depth;
    } else if (char === ')' || char === ']') {
      if (rawUrlDepth === depth) rawUrlDepth = -1;
      depth = Math.max(0, depth - 1);
    } else if (rawUrlDepth === -1 && char === '/' && text[i + 1] === '/') {
      if (depth === 0 && !goesOn()) break;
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
    } else if (char === '\n' && depth === 0 && !goesOn()) {
      break;
    }
    line += char;
  }
  return line;
}

/**
 * Finds each comment of a text, past strings and the content of `url()`.
 *
 * @param text - A source text
 * @returns The index of the start and the end of each comment, in source order
 *
 * @example
 * ```ts
 * commentRanges('top: 0 // note'); // [[7, 14]]
 * commentRanges('src: url(//a.b)'); // []
 * ```
 */
export function commentRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  withoutComments(text, 0, { whole: true, onComment: (start, end) => ranges.push([start, end]) });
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
  let text = nodeText(decl);
  // The children of a nested property are inside the node, after the value.
  const childOffset = (decl as Declaration & { nodes?: Node[] }).nodes?.[0]?.source?.start?.offset;
  const ownOffset = decl.source?.start?.offset;
  if (childOffset !== undefined && ownOffset !== undefined) {
    text = text.slice(0, childOffset - ownOffset);
  }
  let statement = withoutComments(text, 0, { whole: true }).trimEnd();
  if (statement.endsWith(';')) statement = statement.slice(0, -1).trimEnd();
  const mark = IMPORTANT_MARK.exec(statement);
  return mark ? { index: mark.index, endIndex: mark.index + mark[0].length } : null;
}

/**
 * Returns the first line of an at-rule as the author wrote it: the name and the parameters,
 * with their spacing and parentheses, and without a trailing comment.
 *
 * sass-parser normalises `params`: `@mixin size ($w)` gives `size($w)`, and `@include box()`
 * gives `box`.
 *
 * @param atRule - An at-rule of the sass-parser tree
 * @param from - The index of the name in the text of the node, for an `@else`
 * @returns The first line, or an empty string when the node has no source
 *
 * @example
 * ```ts
 * headerText(atRule); // '=size ($w)'
 * ```
 */
export function headerText(atRule: AtRule, from = 0): string {
  return withoutComments(nodeText(atRule), from).trimEnd();
}

/**
 * Finds the brace that opens the block of a rule, in a `.css` or `.scss` file.
 *
 * @param text - The text of a rule up to its first statement, with comments as spaces
 * @returns The index of the brace, or `-1` in the indented syntax, which has none
 */
function blockStart(text: string): number {
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '\\') i++;
    else if (text.startsWith('#{', i)) i = interpolationEnd(text, i) - 1;
    else if (quote) quote = char === quote ? '' : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === '{') return i;
  }
  return -1;
}

/**
 * Tells whether a stylesheet is plain CSS, which Sass does not read: a `.css` file.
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
  return /\.css$/i.test(root.source?.input.file ?? '');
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
  const text = nodeText(rule);
  if (!text) return '';
  const first = rule.nodes?.[0]?.source?.start;
  const head = first ? text.slice(0, first.offset - rule.source!.start!.offset) : text;
  const code = withoutComments(head, 0, { whole: true });
  const end = blockStart(code);
  if (end !== -1) return code.slice(0, end).trimEnd();
  return withoutComments(text, 0, { list: true }).trimEnd();
}
