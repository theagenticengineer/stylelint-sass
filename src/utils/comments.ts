/**
 * The comments of a stylesheet, as the author wrote them.
 *
 * sass-parser joins the `//` lines below each other in one node, and it has no node for a comment
 * that follows code or stands inside a value, a list or a selector. This file reads each of them
 * from the source text.
 */
import type { Comment, Node, Root } from 'postcss';
import { INTERPOLATED, hasRawValue, hideQuoted, hideRanges } from './raw-text.js';
import {
  commentRanges,
  nodeText,
  sourcePlace,
  textBeforeChildren,
  type SourceRange,
} from './source.js';

/** A comment as SCSS has it: a block comment, or one `//` with its text. */
export interface WrittenComment {
  /** The text without its marks. */
  text: string;
  /** The offset of its first mark in the text of the input. */
  start: number;
  /** The offset after it. */
  end: number;
  /** `true` for a block comment. */
  isBlock: boolean;
  /** The node of the tree that holds the comment. */
  node?: Comment;
  /** `true` for a deeper line with no `//`, which belongs to the comment above it. */
  isRest?: boolean;
}

/**
 * An unquoted `url-prefix()`, in lower case as Sass needs it. Sass reads it as a URL in each header
 * that it keeps as text, such as the one of `@document`.
 */
const URL_PREFIX = /(?<![\w-]|[^\0-\x7F])url-prefix\(\s*(?:[^\s"'()]+\s*)?\)/g;

/**
 * A part of an `@import`: a string, a block comment, a `//` comment, a run of white space, the
 * start of a `url()`, a run of other characters, or one character.
 */
const IMPORT_PART =
  /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\/\*[^]*?\*\/|\/\/.*|\s+|url\([^)]*|[^\s"'(),/;]+|[^]/iy;

/** An `@charset` below a comment. */
const CHARSET = /\s*@charset\b/y;

/** The text after the only name of a media query. */
const LIST_GOES_ON = /(?:\s|\/\*[^]*?\*\/)*,/y;

/** The `and` of a media query, before its parenthesis. */
const AND = /(?<![\w-])and$/i;

/**
 * Tells whether a part of an `@import` starts a list of media queries. Sass reads a name as one
 * when a comma follows it, so the `layer` of `"a.css" layer supports(a: b), "b"` is none.
 *
 * @param header - The source text of the at-rule
 * @param index - The index of the part
 * @param text - The part
 * @returns `true` for the `screen` of `screen, print` and for the parenthesis of
 * `"a.css" (width: 1px)`, and `false` for the name and the parenthesis of `supports(a: b)`
 */
function isQuery(header: string, index: number, text: string): boolean {
  if (text === '(') return !/[\w-]/.test(header[index - 1]!) || AND.test(header.slice(0, index));
  LIST_GOES_ON.lastIndex = index + text.length;
  return /^[^\s"'(),/;]/.test(text) && !/^url\(/i.test(text) && LIST_GOES_ON.test(header);
}

/**
 * Finds each unquoted argument of an `@import` of the indented syntax. Sass reads it as text up to
 * a comma, a semicolon or the end of the line, also `//` and `/*`. After a media query, as in
 * `"a.css" screen, print`, each comma goes on with the queries.
 *
 * @param header - The source text of the at-rule
 * @returns The index of the start and the end of each one, and `isLast` for an import that ends
 * with one
 */
function importTexts(header: string): { texts: [number, number][]; isLast: boolean } {
  const texts: [number, number][] = [];
  let isLast = false;
  let isStart = true;
  let depth = 0;
  IMPORT_PART.lastIndex = '@import'.length;
  for (let part = IMPORT_PART.exec(header); part; part = IMPORT_PART.exec(header)) {
    const { 0: text, index } = part;
    if (isStart && /^(?:\s|\/[/*])/.test(text)) continue;
    if (isStart) isLast = !/^(?:["',;]|url\()/i.test(text);
    if (isStart && isLast) {
      const end = index + /^[^,;\n\r\f]*/.exec(header.slice(index))![0].length;
      texts.push([index, end]);
      IMPORT_PART.lastIndex = end;
    } else if (depth === 0 && !isStart && isQuery(header, index, text)) break;
    else if (/^(?:url)?\(/i.test(text)) depth++;
    else if (text === ')') depth--;
    isStart = depth === 0 && text === ',';
  }
  return { texts, isLast };
}

/**
 * Finds each comment above a statement with no place for a comment at the end of its line. Sass
 * reads it as a part of an unquoted name in `@import`, and it stops after `@charset`.
 *
 * @param root - The root of the tree
 * @returns The comment nodes of an indented stylesheet that stand above such a statement
 *
 * @example
 * ```ts
 * // // a
 * // @import color
 * commentsAboveText(root).has(root.first as Comment); // true
 * ```
 */
export function commentsAboveText(root: Root): Set<Node> {
  const found = new Set<Node>();
  if (!('sassType' in root)) return found;
  // Adds a comment and the ones above it.
  const add = (nodes: readonly Node[], last: number) => {
    for (let i = last; nodes[i]?.type === 'comment'; i--) found.add(nodes[i]!);
  };
  root.walkAtRules('import', (rule) => {
    const nodes = rule.parent!.nodes!;
    if (importTexts(nodeText(rule)).isLast) add(nodes, nodes.indexOf(rule) - 1);
  });
  root.walkComments((comment) => {
    // sass-parser has no node for `@charset`.
    CHARSET.lastIndex = sourcePlace(comment).end;
    if (!CHARSET.test(root.source!.input.css)) return;
    const nodes = comment.parent!.nodes!;
    add(nodes, nodes.indexOf(comment));
  });
  return found;
}

/**
 * Splits a comment node of sass-parser into the comments of its lines, as SCSS has them.
 *
 * @param node - A comment node of the tree
 * @returns One entry for each line that holds text, or one for a block comment
 */
function commentsOf(node: Comment): WrittenComment[] {
  const source = nodeText(node);
  const place = sourcePlace(node);
  if (source.startsWith('/*')) {
    const text = source.slice(2).replace(/\*\/$/, '');
    return [{ text: text.trim(), ...place, isBlock: true, node }];
  }
  const comments: WrittenComment[] = [];
  let offset = place.start;
  for (const line of source.split(/[\n\r\f]/)) {
    const text = line.trim();
    const start = offset + line.length - line.trimStart().length;
    const end = start + text.length;
    const isRest = !text.startsWith('//');
    if (text) {
      const content = isRest ? text : text.slice(2).trim();
      comments.push({ text: content, start, end, isBlock: false, node, isRest });
    }
    offset += line.length + 1;
  }
  return comments;
}

/**
 * Finds each comment of a stylesheet, with a node in the tree or without one.
 *
 * @param root - The root of the tree
 * @param texts - The start and the end of each part of the source where a comment mark is text
 * @returns The comments in source order
 */
function findComments(root: Root, texts: readonly [number, number][]): WrittenComment[] {
  const comments: WrittenComment[] = [];
  const places = [...texts];
  root.walkComments((comment) => {
    const { start, end } = sourcePlace(comment);
    comments.push(...commentsOf(comment));
    places.push([start, end]);
  });
  root.walkAtRules((rule) => {
    for (const { index, 0: url } of textBeforeChildren(rule).matchAll(URL_PREFIX)) {
      const { start } = sourcePlace(rule);
      places.push([start + index, start + index + url.length]);
    }
  });
  // The comments with a node go: the lines of such a comment are no code, so a quote there opens no
  // string. Sass ends a line at a carriage return and a form feed too.
  places.sort((a, b) => a[0] - b[0]);
  const { css } = root.source!.input;
  const code = hideRanges(css.replace(/[\r\f]/g, '\n'), places);
  for (const [start, to] of commentRanges(code)) {
    const text = css.slice(start, to).trimEnd();
    const isBlock = text.startsWith('/*');
    const content = text.slice(2, isBlock ? -2 : undefined).trim();
    comments.push({ text: content, start, end: start + text.length, isBlock });
  }
  return comments.sort((a, b) => a.start - b.start);
}

/**
 * Finds each comment of a stylesheet. A comment mark in the value of a custom property counts too,
 * because Stylelint reads its commands there.
 *
 * @param root - The root of the tree
 * @returns The comments in source order
 *
 * @example
 * ```ts
 * // a
 * // b
 * // .card // c
 * allComments(root).map(({ text }) => text); // ['a', 'b', 'c']
 * ```
 */
export function allComments(root: Root): WrittenComment[] {
  return findComments(root, []);
}

/** A part of a raw text with no interpolation. */
const PLAIN = new RegExp(`[^${INTERPOLATED}]+`, 'g');

/**
 * Finds each comment that Sass reads as a comment: a block comment, and each `//`. In the value of
 * a custom property and in the `result` of a function of CSS, a comment mark is text outside `#{}`.
 * A deeper line with no `//` belongs to the comment above it, and it has no entry.
 *
 * @param root - The root of the tree
 * @returns The comments in source order
 *
 * @example
 * ```ts
 * // .card
 * //   --note: 1 // a
 * //   top: 0 // b
 * sassComments(root).map(({ text }) => text); // ['b']
 * ```
 */
export function sassComments(root: Root): WrittenComment[] {
  const texts: [number, number][] = [];
  root.walkDecls((decl) => {
    if (!hasRawValue(decl)) return;
    const { start } = sourcePlace(decl);
    for (const { index, 0: text } of hideQuoted(nodeText(decl)).matchAll(PLAIN)) {
      texts.push([start + index, start + index + text.length]);
    }
  });
  root.walkAtRules('import', (rule) => {
    const { start } = sourcePlace(rule);
    for (const [from, to] of importTexts(nodeText(rule)).texts)
      texts.push([start + from, start + to]);
  });
  return findComments(root, texts).filter(({ isRest }) => !isRest);
}

/**
 * Tells whether a comment shares its line with text before it.
 *
 * @param root - The root of the tree
 * @param comment - A comment of the tree
 * @returns `true` for a comment after code, `false` for a comment on a line of its own
 *
 * @example
 * ```ts
 * // .card // a
 * isInline(root, sassComments(root)[0]!); // true
 * ```
 */
export function isInline(root: Root, comment: WrittenComment): boolean {
  const { css } = root.source!.input;
  let i = comment.start - 1;
  while (i >= 0 && /[^\S\n\r\f]/.test(css[i]!)) i--;
  return i >= 0 && !/[\n\r\f]/.test(css[i]!);
}

/**
 * Builds the function that turns offsets of the text of a stylesheet into places for
 * `utils.report`.
 *
 * @param root - The root of the tree
 * @returns A function from the offsets of a start and an end to a place in the file
 *
 * @example
 * ```ts
 * // .card // a
 * placeFinder(root)(6, 10); // { start: { line: 1, column: 7 }, end: { line: 1, column: 11 } }
 * ```
 */
export function placeFinder(root: Root): (start: number, end: number) => SourceRange {
  const { input, start: first } = root.source!;
  const lines = [0];
  for (const { index } of input.css.matchAll(/\n/g)) lines.push(index + 1);
  const place = (offset: number) => {
    let low = 0;
    let high = lines.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (lines[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    // A `<style>` block starts on a line of its file, and its first line can follow the tag.
    const column = offset - lines[low]! + (low === 0 ? first!.column : 1);
    return { line: first!.line + low, column };
  };
  return (start, end) => ({ start: place(start), end: place(end) });
}
