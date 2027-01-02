/**
 * The spaces and the line breaks between the parts of a statement. sass-parser leaves
 * `raws.between` unset, so this reads the source text.
 */
import type { Declaration } from 'postcss';
import { commentRanges, nodeText, withoutCommentText } from './source.js';
import { writtenName } from './variable-values.js';

/** A line break of Sass. */
const LINE_BREAK = /[\n\r\f]/;

/** A character of a statement, with the white space before it. */
export interface CharacterPlace {
  /** The index of the character inside the text. */
  index: number;
  /** The white space that touches the character from the left. */
  before: string;
  /** `true` when a `//` comment stands before the character, on the line above. */
  followsLineComment: boolean;
}

/** The text around the colon of a variable. */
export interface VariableColon extends CharacterPlace {
  /** The white space that touches the colon from the right. */
  after: string;
  /**
   * The white space between the colon and the value. Each comment is a run of spaces, without the
   * line breaks of a block comment.
   */
  gap: string;
  /** The value with its flags. Each comment is a run of spaces too. */
  value: string;
}

/**
 * Finds a character after white space and comments alone.
 *
 * @param text - A source text
 * @param from - The index to start at, after a name
 * @param character - What to find, such as `:`
 * @returns The place, or `null` when other text comes first
 *
 * @example
 * ```ts
 * characterAfter('@mixin size  ($w)', 11, '('); // { index: 13, before: '  ', ... }
 * ```
 */
export function characterAfter(
  text: string,
  from: number,
  character: string,
): CharacterPlace | null {
  const code = withoutCommentText(text);
  const index = from + /^\s*/.exec(code.slice(from))![0].length;
  if (code[index] !== character) return null;
  const head = text.slice(from, index);
  const before = head.slice(head.trimEnd().length);
  return {
    index,
    before,
    followsLineComment: commentRanges(text.slice(0, index)).some(
      ([start, end]) => text.startsWith('//', start) && end >= index - before.length,
    ),
  };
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
  const colon = characterAfter(text, writtenName(decl).length, ':');
  if (!colon) return null;
  const { index } = colon;
  const code = withoutCommentText(text);

  const rest = code.slice(index + 1).replace(/;$/, '');
  const value = rest.trim();
  if (!value) return null;

  return {
    ...colon,
    after: /^\s*/.exec(text.slice(index + 1))![0],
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
