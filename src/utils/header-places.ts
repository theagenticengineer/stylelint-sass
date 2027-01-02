/**
 * The header of an at-rule, and the parts of it that Sass writes to the CSS as text.
 */
import type { AtRule } from 'postcss';
import { isCssFunction } from './css-functions.js';

/** The at-rules of CSS where Sass evaluates the text. */
const EVALUATED_IN_CSS = ['import', 'media', 'supports'];

/**
 * The at-rules that Sass reads. It writes the text of each other at-rule to the CSS as it is, also
 * of `@MEDIA`.
 */
const SASS_AT_RULES: ReadonlySet<string> = new Set([
  ...EVALUATED_IN_CSS,
  'at-root',
  'charset',
  'content',
  'debug',
  'each',
  'else',
  'elseif',
  'error',
  'extend',
  'for',
  'forward',
  'function',
  'if',
  'include',
  'mixin',
  'return',
  'use',
  'warn',
  'while',
]);

/** The names before a parenthesis of `@import` where Sass evaluates the text. */
const EVALUATED_IMPORT_PART = /(?<![\w-])(?:and|supports|url)$/i;

/** The `supports()` of `@import`, and `@supports` before its first parenthesis. */
const SUPPORTS = /(?<![\w-])supports$/i;

/** The end of a name before a parenthesis. */
const NAME_END = /[\p{L}\p{N}_-]$/u;

/** The functions of `@supports` that hold raw text. */
const RAW_SUPPORTS_FUNCTION = /(?<![\w-])(?:selector|font-tech|font-format)$/i;

/**
 * Finds the open parentheses around a place of a text.
 *
 * @param text - The text, with strings, comments and interpolations hidden
 * @param index - The place
 * @returns The index of each open parenthesis, from the inner one to the outer one
 */
function openParentheses(text: string, index: number): number[] {
  const found: number[] = [];
  for (let i = index - 1, closed = 0; i >= 0; i--) {
    if (text[i] === ')') closed++;
    else if (text[i] === '(') {
      if (closed > 0) closed--;
      else found.push(i);
    }
  }
  return found;
}

/**
 * The place of a variable or a call in a header:
 *
 * - `'text'`: Sass writes it to the CSS as it is.
 * - a property: Sass evaluates it, as the value of a condition of `@supports`.
 * - `null`: Sass evaluates it, or stops there.
 */
export type HeaderPlace = 'text' | { property: string } | null;

/**
 * Finds the place of a part of `@supports`, or of an `@import` of CSS.
 *
 * @param text - The header, with strings, comments and interpolations hidden
 * @param index - The index of the part
 * @param isImport - `true` for `@import`, which evaluates its media queries too
 * @returns What Sass does with the part
 */
function conditionPlace(text: string, index: number, isImport: boolean): HeaderPlace {
  const parentheses = openParentheses(text, index);
  if (isImport) {
    const before = text.slice(0, parentheses.at(-1) ?? 0);
    if (!NAME_END.test(before)) return null;
    // Sass writes `layer()` and any function that it does not know as text.
    if (!EVALUATED_IMPORT_PART.test(before)) return 'text';
    if (!SUPPORTS.test(before)) return null;
  }
  let inFunction = false;
  for (const open of parentheses) {
    const before = text.slice(0, open);
    if (RAW_SUPPORTS_FUNCTION.test(before)) return 'text';
    const property = /^\s*([\w-]+)\s*:/.exec(text.slice(open + 1, index))?.[1]?.toLowerCase();
    if (property?.startsWith('--')) return 'text';
    if (NAME_END.test(before) && !SUPPORTS.test(before)) inFunction = true;
    // Sass evaluates the argument of a function.
    else if (property) return inFunction ? null : { property };
  }
  return null;
}

/**
 * Reads the header of an at-rule, such as `(width > $a)` of `@container`.
 *
 * @param atRule - An at-rule of the tree
 * @param text - Its header, with strings, comments and interpolations hidden
 * @returns The place of the part at an index of the text
 *
 * @example
 * ```ts
 * // @supports (--b: $a) and (top: $a)
 * const placeAt = headerPlaces(atRule, rawText(headerText(atRule)));
 * placeAt(16); // 'text'
 * placeAt(30); // { property: 'top' }
 * ```
 */
export function headerPlaces(atRule: AtRule, text: string): (index: number) => HeaderPlace {
  // postcss-scss gives `@return$a` the name `return$a`, and `@return+b(1)` the name `return+b`.
  const name = /^[\p{L}\p{N}_#\\-]*/u.exec(atRule.name)![0];
  if (name === 'supports' || name === 'import') {
    return (index) => conditionPlace(text, index, name === 'import');
  }
  const lowerName = name.toLowerCase();
  const isText =
    !SASS_AT_RULES.has(lowerName) ||
    (name !== lowerName && EVALUATED_IN_CSS.includes(lowerName)) ||
    isCssFunction(atRule);
  return () => (isText ? 'text' : null);
}
