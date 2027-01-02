/**
 * The header of an at-rule, and the parts of it that Sass writes to the CSS as text.
 */
import type { AtRule } from 'postcss';
import { isCssFunction } from './css-functions.js';
import { headerText } from './source.js';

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
const EVALUATED_IMPORT_PART = /(?<![\w\u0080-\uFFFF-])(?:and|supports|url)$/i;

/** The `supports()` of `@import`, and `@supports` before its first parenthesis. */
const SUPPORTS = /(?<![\w-])supports$/i;

/** The end of a name before a parenthesis. */
const NAME_END = /[\p{L}\p{N}_-]$/u;

/** The functions of `@supports` that hold raw text. */
const RAW_SUPPORTS_FUNCTION = /(?<![\w-])(?:selector|font-tech|font-format)$/i;

/**
 * The name of a custom property in a condition. An interpolation is a run of one letter, and a
 * no-break space is a letter too.
 */
const CUSTOM_PROPERTY = /^[ \t\n\r\f]*--[\w\u0080-\uFFFF-]*[ \t\n\r\f]*$/;

/** The name of another property in a condition, when the text holds all of it, with no escape. */
const PROPERTY = /^\s*([\w-]+)\s*$/;

/** An escape of CSS: a character, or its hexadecimal number with one space after it. */
const ESCAPE = /\\(?:[\da-f]{1,6}\s?|[^])/gi;

/** The length of the longest name before a parenthesis that the patterns look for, and one more. */
const NAME_LENGTH = 'font-format'.length + 1;

/**
 * Finds the end of the name in each condition such as `(top: 1px)`: the first `:` outside deeper
 * parentheses.
 *
 * @param text - The text, with strings, comments and interpolations hidden
 * @returns The index of the `:` by the index of the open parenthesis, for each one that has a name
 */
function nameEnds(text: string): ReadonlyMap<number, number> {
  const ends = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') open.push(i);
    else if (text[i] === ')') open.pop();
    else if (text[i] === ':' && open.length > 0 && !ends.has(open.at(-1)!)) {
      ends.set(open.at(-1)!, i);
    }
  }
  return ends;
}

/**
 * Finds the open parentheses around a place of a text.
 *
 * @param text - The text, with strings, comments and interpolations hidden
 * @param index - The place
 * @returns The index of each open parenthesis, from the outer one to the inner one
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
  return found.reverse();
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
 * @param text - The header, with strings, comments and interpolations hidden, and a letter outside
 * ASCII for an escape
 * @param colons - The {@link nameEnds} of the text
 * @param index - The index of the part
 * @param isImport - `true` for `@import`, which evaluates its media queries too
 * @returns What Sass does with the part
 */
function conditionPlace(
  text: string,
  colons: ReadonlyMap<number, number>,
  index: number,
  isImport: boolean,
): HeaderPlace {
  const parentheses = openParentheses(text, index);
  if (isImport) {
    const name = text.slice(0, parentheses[0] ?? 0);
    if (!NAME_END.test(name)) return null;
    // Sass writes `layer()` and any function that it does not know as text.
    if (!EVALUATED_IMPORT_PART.test(name)) return 'text';
    if (!SUPPORTS.test(name)) return null;
  }
  const before = (open: number): string => text.slice(Math.max(0, open - NAME_LENGTH), open);
  const isCall = (open: number): boolean => NAME_END.test(before(open));
  for (const [depth, open] of parentheses.entries()) {
    if (RAW_SUPPORTS_FUNCTION.test(before(open))) return 'text';
    const colon = colons.get(open);
    if (colon === undefined) continue;
    const name = text.slice(open + 1, colon);
    if (CUSTOM_PROPERTY.test(name)) return 'text';
    // Sass evaluates all of the value, also the argument of a function.
    const property = PROPERTY.exec(name)?.[1]?.toLowerCase();
    return property && !parentheses.slice(depth + 1).some(isCall) ? { property } : null;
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
    // An escape is a part of a name, such as `--a\:b`. In a string or an interpolation, a letter in
    // its place changes nothing. A letter outside ASCII keeps `c\6fntent` away from the names of
    // the properties, because the escape can give any name.
    const letters = text.split('');
    for (const { 0: escape, index } of headerText(atRule).matchAll(ESCAPE)) {
      letters.fill('\u3400', index, index + escape.length);
    }
    const words = letters.join('');
    const colons = nameEnds(words);
    return (index) => conditionPlace(words, colons, index, name === 'import');
  }
  const lowerName = name.toLowerCase();
  const isText =
    !SASS_AT_RULES.has(lowerName) ||
    (name !== lowerName && EVALUATED_IN_CSS.includes(lowerName)) ||
    isCssFunction(atRule);
  return () => (isText ? 'text' : null);
}
