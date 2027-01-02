/**
 * The spaces and the line breaks between the parts of a statement. sass-parser leaves
 * `raws.between` unset, so this reads the source text.
 */
import type { Declaration } from 'postcss';
import { commentRanges, nodeText, withoutCommentText } from './source.js';
import { writtenName } from './variable-values.js';

/** A line break of Sass. */
const LINE_BREAK = /[\n\r\f]/;

/** The text around the colon of a variable. */
export interface VariableColon {
  /** The index of the colon inside `nodeText`. */
  index: number;
  /** The white space that touches the colon from the left. */
  before: string;
  /** The white space that touches the colon from the right. */
  after: string;
  /** `true` when a `//` comment stands before the colon, and the line break ends that comment. */
  followsLineComment: boolean;
  /**
   * The white space between the colon and the value. Each comment is a run of spaces, without the
   * line breaks of a block comment.
   */
  gap: string;
  /** The value with its flags. Each comment is a run of spaces too. */
  value: string;
}

/**
 * Reads the text around the colon of a variable.
 *
 * @param decl - A variable declaration, of a tree of sass-parser or postcss-scss
 * @returns The parts, or `null` when the source is missing or the variable has no value
 *
 * @example
 * ```ts
 * // $gap :  1px // small
 * variableColon(decl); // { index: 5, before: ' ', after: '  ', gap: '  ', value: '1px', ... }
 * ```
 */
export function variableColon(decl: Declaration): VariableColon | null {
  const text = nodeText(decl);
  const code = withoutCommentText(text);
  const nameEnd = writtenName(decl).length;
  const index = nameEnd + /^\s*/.exec(code.slice(nameEnd))![0].length;
  if (code[index] !== ':') return null;

  const rest = code.slice(index + 1).replace(/;$/, '');
  const value = rest.trim();
  if (!value) return null;

  const head = text.slice(nameEnd, index);
  const before = head.slice(head.trimEnd().length);
  return {
    index,
    before,
    after: /^\s*/.exec(text.slice(index + 1))![0],
    followsLineComment: commentRanges(text.slice(0, index)).some(
      ([start, end]) => text.startsWith('//', start) && end >= nameEnd + head.trimEnd().length,
    ),
    gap: rest.slice(0, rest.indexOf(value)),
    value,
  };
}

/**
 * Tells whether a text stands on several lines.
 *
 * @param text - A source text
 * @returns `true` for a text with a line break
 *
 * @example
 * ```ts
 * hasLineBreak('max(1px,\n  2px)'); // true
 * ```
 */
export function hasLineBreak(text: string): boolean {
  return LINE_BREAK.test(text);
}
