/**
 * Descriptors: the names that a CSS at-rule takes in place of properties, such as `src` in
 * `@font-face` and `size` in `@page`.
 *
 * A mixin body and the content block of an include can land in such an at-rule, so a rule that
 * checks a declaration there accepts a descriptor beside a property. The names and their value
 * grammars come from the lexer of the Stylelint run, which also holds the at-rules that a
 * project adds with `languageOptions.syntax`.
 */
import type stylelint from 'stylelint';

/** The part of the css-tree lexer that describes at-rules. */
interface AtRuleLexer {
  atrules?: Record<string, { descriptors?: Record<string, unknown> | null } | undefined>;
  matchAtruleDescriptor?(atRule: string, name: string, value: string): { error?: unknown };
}

/**
 * Lists the at-rules of the run that take a descriptor of a name.
 *
 * @param result - The PostCSS result of the Stylelint run
 * @param name - A full property name, such as `font-display`
 * @returns The names of the at-rules, without `@`
 */
function atRulesWith(result: stylelint.PostcssResult, name: string): [AtRuleLexer, string[]] {
  const lexer = (result.stylelint as { lexer?: AtRuleLexer }).lexer ?? {};
  const key = name.toLowerCase();
  const found = Object.entries(lexer.atrules ?? {})
    .filter(([, atRule]) => atRule?.descriptors && Object.hasOwn(atRule.descriptors, key))
    .map(([atRule]) => atRule);
  return [lexer, found];
}

/**
 * Tells whether a name is a descriptor of a CSS at-rule.
 *
 * @param result - The PostCSS result of the Stylelint run
 * @param name - A full property name
 * @returns `true` when one at-rule or more takes a descriptor of that name
 *
 * @example
 * ```ts
 * isDescriptor(result, 'font-display'); // true: @font-face takes it
 * isDescriptor(result, 'colr'); // false
 * ```
 */
export function isDescriptor(result: stylelint.PostcssResult, name: string): boolean {
  return atRulesWith(result, name)[1].length > 0;
}

/**
 * Tells whether a value fits a descriptor of a name, in one at-rule or more.
 *
 * @param result - The PostCSS result of the Stylelint run
 * @param name - A full property name
 * @param value - The value text
 * @returns `true` when the value follows the grammar of that descriptor
 *
 * @example
 * ```ts
 * fitsDescriptor(result, 'font-weight', '100 900'); // true: a range in @font-face
 * fitsDescriptor(result, 'font-weight', 'blok'); // false
 * ```
 */
export function fitsDescriptor(
  result: stylelint.PostcssResult,
  name: string,
  value: string,
): boolean {
  const [lexer, atRules] = atRulesWith(result, name);
  return atRules.some((atRule) => {
    try {
      return !lexer.matchAtruleDescriptor?.(atRule, name.toLowerCase(), value).error;
    } catch {
      return false;
    }
  });
}

/** The part of the css-tree lexer that lists the properties. */
interface PropertyLexer {
  properties?: Record<string, unknown>;
  matchProperty?(name: string, value: string): { error?: unknown };
}

/**
 * Tells whether a name is a property of the lexer of the run.
 *
 * A mixin body can land inside a nested property, where Sass joins the two names: `family`
 * inside `font:` is `font-family`. The CSS view picks the full name that is a property.
 *
 * @param result - The PostCSS result of the Stylelint run
 * @param name - A full property name
 * @returns `true` when the lexer holds a property of that name
 *
 * @example
 * ```ts
 * isProperty(result, 'font-family'); // true
 * isProperty(result, 'font-radius'); // false
 * ```
 */
export function isProperty(result: object, name: string): boolean {
  const { lexer } = (result as { stylelint?: { lexer?: PropertyLexer } }).stylelint ?? {};
  return Boolean(lexer?.properties && Object.hasOwn(lexer.properties, name.toLowerCase()));
}

/**
 * Tells whether a value fits a property of the lexer of the run.
 *
 * A mixin body can land inside a nested property, where `size: 4` is `tab-size: 4`. The CSS view
 * gives such full names, and this check reads the value by the grammar of each one.
 *
 * @param result - The PostCSS result of the Stylelint run
 * @param name - A full property name
 * @param value - The value text
 * @returns `true` when the value follows the grammar of that property
 *
 * @example
 * ```ts
 * fitsProperty(result, 'tab-size', '4'); // true
 * fitsProperty(result, 'font-size', '4'); // false
 * ```
 */
export function fitsProperty(
  result: stylelint.PostcssResult,
  name: string,
  value: string,
): boolean {
  const { lexer } = result.stylelint as { lexer?: PropertyLexer };
  if (!isProperty(result, name) || !lexer?.matchProperty) return false;
  try {
    return !lexer.matchProperty(name.toLowerCase(), value).error;
  } catch {
    return false;
  }
}
