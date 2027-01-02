/**
 * The empty lines around a statement.
 *
 * sass-parser leaves `raws.before` and `raws.after` unset, so this reads the source text.
 */
import type { ChildNode, Comment } from 'postcss';
import { commentsInCode } from './disable-comments.js';
import { nodeText, sourcePlace } from './source.js';

/** White space that Sass reads. */
const WHITE_SPACE = /[ \t\n\r\f]/;

/** Two line breaks with no text between them. */
const EMPTY_LINE = /(?:\n|\r(?!\n)|\f)[ \t]*[\n\r\f]/;

/** What can follow a statement on its line: a semicolon and comments. */
const END_OF_LINE = /(?:[ \t;]+|\/\/[^\n\r\f]*|\/\*[^]*?\*\/)*/y;

/** The white space from a place on. */
const SPACES = /[ \t\n\r\f]*/y;

/**
 * Tells whether white space holds an empty line. A line of spaces and tabs is empty, and two empty
 * lines count as one does.
 *
 * @param space - The white space between two statements
 * @returns `true` for white space with an empty line
 *
 * @example
 * ```ts
 * hasEmptyLine('\n  \n'); // true
 * hasEmptyLine('\r\n'); // false
 * ```
 */
export function hasEmptyLine(space: string): boolean {
  return EMPTY_LINE.test(space);
}

/**
 * Returns the white space before a place.
 *
 * @param text - The text of a stylesheet
 * @param offset - The offset of a statement
 * @returns The white space, or `null` when no other text comes before it
 *
 * @example
 * ```ts
 * spaceBefore('$a: 1\n\n$b: 1', 7); // '\n\n'
 * spaceBefore('\n$a: 1', 1); // null
 * ```
 */
export function spaceBefore(text: string, offset: number): string | null {
  let start = offset;
  while (start > 0 && WHITE_SPACE.test(text[start - 1]!)) start--;
  return start === 0 ? null : text.slice(start, offset);
}

/**
 * Finds the text after a statement, past the semicolon and the comments at the end of its line.
 *
 * @param text - The text of a stylesheet
 * @param end - The offset after the statement
 * @returns The white space, and the offset of the next text
 *
 * @example
 * ```ts
 * spaceAfter('$a: 1; // b\n\n$c: 1', 5); // { space: '\n\n', next: 13 }
 * ```
 */
export function spaceAfter(text: string, end: number): { space: string; next: number } {
  END_OF_LINE.lastIndex = end;
  SPACES.lastIndex = end + END_OF_LINE.exec(text)![0].length;
  const space = SPACES.exec(text)![0];
  return { space, next: SPACES.lastIndex };
}

/** A line break and the slashes of the next `//` comment. */
const NEXT_LINE = /[\n\r\f]\s*(?=\/\/)/;

/**
 * Finds the first line of a comment that holds no code. In `.scss`, sass-parser joins a `//`
 * comment after code with the `//` lines below it, and postcss-scss has a node for each line.
 *
 * @param comment - A comment of the tree
 * @returns The offset of the line in the text of the input, or `null` for a comment after code
 *
 * @example
 * ```ts
 * ownLineOf(root.nodes[1]); // null for '$a: 1; // b', and 12 for '$a: 1; // b\n// c'
 * ```
 */
export function ownLineOf(comment: Comment): number | null {
  if (!comment.source?.start || commentsInCode.has(comment)) return null;
  const { start } = sourcePlace(comment);
  const space = spaceBefore(comment.source.input.css, start);
  if (space === null || /[\n\r\f]/.test(space)) return start;
  const text = nodeText(comment);
  const next = text.startsWith('//') ? NEXT_LINE.exec(text) : null;
  return next && start + next.index + next[0].length;
}

/**
 * Finds the statement or the comment before or after a node, in the same block. A comment at the
 * end of a line of code is a part of that line.
 *
 * @param node - A node of a stylesheet
 * @param side - The side to look at
 * @returns The node, or `undefined` at the end of the block
 *
 * @example
 * ```ts
 * // $a: 1; // b
 * // $c: 1;
 * neighbour(root.last!, 'prev') === root.first; // true
 * ```
 */
export function neighbour(node: ChildNode, side: 'prev' | 'next'): ChildNode | undefined {
  // `next()` of a command in a `<style>` block gives the comments of its group alone.
  const nodes = node.parent!.nodes as ChildNode[];
  const step = side === 'next' ? 1 : -1;
  let index = nodes.indexOf(node) + step;
  for (let other = nodes[index]; other?.type === 'comment'; other = nodes[(index += step)]) {
    if (ownLineOf(other) !== null) break;
  }
  return nodes[index];
}

/**
 * Tells whether the block around a statement stands on one line, as in `a { $b: 1; }`. A block of
 * the indented syntax never does.
 *
 * @param node - A statement of a stylesheet
 * @returns `true` for a statement in such a block
 *
 * @example
 * ```ts
 * inSingleLineBlock(variable); // true for 'a { $b: 1; }'
 * ```
 */
export function inSingleLineBlock(node: ChildNode): boolean {
  const { parent } = node;
  if (!parent || parent.type === 'root') return false;
  const first = (parent.nodes as ChildNode[])[0]!;
  const last = (parent.nodes as ChildNode[]).at(-1)!;
  const { css } = node.source!.input;
  if (!first.source?.start || !last.source?.end) return false;
  const before = spaceBefore(css, sourcePlace(first).start) ?? '';
  const after = spaceAfter(css, sourcePlace(last).end).space;
  const text = css.slice(sourcePlace(first).start, sourcePlace(last).end);
  // A joined copy of a long block would cost time for each of its variables.
  return ![before, after, text].some((part) => /[\n\r\f]/.test(part));
}
