/**
 * Shared naming pattern utilities for rules that enforce naming conventions
 * via user-supplied regular expressions.
 *
 * Used by `sass/dollar-variable-pattern`, `sass/percent-placeholder-pattern`,
 * `sass/at-mixin-pattern`, and `sass/at-function-pattern`.
 */

/**
 * Convert a primary option (string or RegExp) to a `RegExp` instance.
 *
 * Accepts either a `RegExp` object or a string pattern (with or without
 * surrounding slashes). Returns `null` if the input is invalid.
 *
 * Note: string patterns do not support regex flags (e.g. `"/pattern/i"`).
 * Use a `RegExp` object directly when flags are needed.
 *
 * @param pattern - A regex string (e.g. `"^[a-z]+$"`) or `RegExp`
 * @returns The compiled `RegExp`, or `null` if conversion fails
 *
 * @example
 * ```ts
 * toRegExp(/^[a-z]+$/);          // RegExp
 * toRegExp('^[a-z]+$');          // RegExp
 * toRegExp('/^[a-z]+$/');        // RegExp (strips slashes)
 * ```
 */
export function toRegExp(pattern: string | RegExp): RegExp | null {
  if (pattern instanceof RegExp) {
    return pattern;
  }

  if (typeof pattern !== 'string') {
    return null;
  }

  // Strip surrounding slashes if present: "/^foo$/" → "^foo$"
  const stripped =
    pattern.startsWith('/') && pattern.endsWith('/') ? pattern.slice(1, -1) : pattern;

  try {
    return new RegExp(stripped);
  } catch {
    return null;
  }
}

/**
 * Tell whether a value is a valid primary option of a pattern rule.
 *
 * An empty pattern accepts every name, and `"/"` and `"//"` hold an empty one. A string that is no
 * regular expression would turn the rule off with no word.
 *
 * @param value - The primary option
 * @returns `true` for `true`, a `RegExp`, and a string that holds a pattern
 *
 * @example
 * ```ts
 * isPatternOption('/^[a-z]+$/'); // true
 * isPatternOption('//');         // false
 * isPatternOption('(');          // false
 * ```
 */
export function isPatternOption(value: unknown): boolean {
  if (value === true) return true;
  return !/^\/{0,2}$/.test(String(value)) && toRegExp(value as string) !== null;
}

/**
 * Test whether a name matches the given pattern.
 *
 * @param name - The identifier to test (without sigil like `$` or `%`)
 * @param pattern - A `RegExp` to match against
 * @returns `true` if the name matches, `false` otherwise
 *
 * @example
 * ```ts
 * matchesPattern('font-size', /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/); // true
 * matchesPattern('fontSize', /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);  // false
 * ```
 */
export function matchesPattern(name: string, pattern: RegExp): boolean {
  // `test()` starts where the last match ended when the pattern has the flag `g`.
  return name.search(pattern) !== -1;
}

/**
 * Tells whether a name matches one entry of an option list.
 *
 * @param list - The option value: a string, a regular expression, or a list of them
 * @param name - The name to match
 * @returns `true` when one entry is the name, or a `/pattern/` that matches it
 *
 * @example
 * ```ts
 * matchesOption(['color', '/^font-/'], 'font-size'); // true
 * matchesOption('color', 'font-size'); // false
 * ```
 */
export function matchesOption(list: unknown, name: string): boolean {
  return [list].flat().some((entry) => {
    if (entry instanceof RegExp) return matchesPattern(name, entry);
    if (typeof entry !== 'string') return false;
    const pattern = /^\/(.+)\/([a-z]*)$/.exec(entry);
    return pattern ? new RegExp(pattern[1]!, pattern[2]).test(name) : entry === name;
  });
}

/**
 * Tells whether an entry of an option list can match a name of Sass.
 *
 * @param entry - An entry of the option
 * @returns `true` for a name and for a pattern, and `false` for an empty entry, an empty or broken
 * pattern, and a name with parentheses
 *
 * @example
 * ```ts
 * isNameOrPattern('/^font-/'); // true
 * isNameOrPattern('font()'); // false
 * ```
 */
export function isNameOrPattern(entry: unknown): boolean {
  if (entry instanceof RegExp) return true;
  if (typeof entry !== 'string') return false;
  if (!/^\/.+\/[a-z]*$/.test(entry)) return /^[^\s()/]+$/.test(entry);
  try {
    matchesOption(entry, '');
    return true;
  } catch {
    return false;
  }
}

/**
 * Tells whether an entry of an option list matches a name of Sass, where `_` and `-` are one
 * character.
 *
 * @param list - The option value: a string, a regular expression, or a list of them
 * @param names - The forms of the name, as the file writes them
 * @returns `true` when an entry is one of the names, or a pattern that matches one as the file
 * writes it or with `-` for each `_`
 *
 * @example
 * ```ts
 * matchesSassName('my_fn', ['my-fn']); // true
 * matchesSassName('/^my_/', ['my-fn']); // false
 * ```
 */
export function matchesSassName(list: unknown, names: readonly string[]): boolean {
  const entries = [list]
    .flat()
    .map((entry) =>
      typeof entry === 'string' && !entry.startsWith('/') ? entry.replaceAll('_', '-') : entry,
    );
  return names
    .flatMap((name) => [name, name.replaceAll('_', '-')])
    .some((name) => matchesOption(entries, name));
}

/** Matches one CSS escape: up to six hex digits plus one optional whitespace, or one character. */
const CSS_ESCAPE = /\\(?:([0-9a-fA-F]{1,6})[ \t\n\r\f]?|([^\n\r\f0-9a-fA-F]))/g;

/**
 * Decode the CSS escapes of an identifier, as Sass does when it compares names.
 *
 * Code points that are zero, surrogates or beyond U+10FFFF decode to U+FFFD, as in CSS.
 *
 * @param name - An identifier as written in the source, such as `f\6Fo`
 * @returns The identifier with every escape decoded, such as `foo`
 *
 * @example
 * ```ts
 * unescapeIdentifier('f\\6Fo'); // 'foo'
 * unescapeIdentifier('a\\.b');  // 'a.b'
 * ```
 */
export function unescapeIdentifier(name: string): string {
  return name.replace(CSS_ESCAPE, (_, hex: string | undefined, char: string | undefined) => {
    if (char !== undefined) return char;
    const codePoint = parseInt(hex!, 16);
    const valid =
      codePoint > 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff);
    return String.fromCodePoint(valid ? codePoint : 0xfffd);
  });
}

/**
 * The naming pattern of variables, mixins, placeholders and functions: kebab-case, with one
 * leading `-` or `_`. Sass reads that prefix as the mark of a private module member.
 *
 * The four pattern rules use it as their default, and `recommended` sets it on each of them.
 *
 * @example
 * ```ts
 * PRIVATE_OR_PUBLIC_KEBAB_CASE.test('font-size'); // true
 * PRIVATE_OR_PUBLIC_KEBAB_CASE.test('-gap');      // true
 * PRIVATE_OR_PUBLIC_KEBAB_CASE.test('fontSize');  // false
 * ```
 */
export const PRIVATE_OR_PUBLIC_KEBAB_CASE = /^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
