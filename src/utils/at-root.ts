/**
 * The query of `@at-root`.
 */
import type { AtRule } from 'postcss';

/** The query of an `@at-root` that keeps the rules around it, such as `(without: media)`. */
const KEEPS_RULES = /^\((?:without:(?!.*\b(?:all|rule)\b)|with:.*\b(?:all|rule)\b)/i;

/**
 * Tells whether `@at-root` holds a selector. postcss-scss gives `@at-root .a { … }` as one at-rule,
 * and sass-parser gives an at-rule with the rule `.a` in it.
 *
 * @param atRule - An at-rule of a stylesheet
 * @returns `true` for `@at-root .a`, and `false` for a query and for `@at-root` alone
 *
 * @example
 * ```ts
 * holdsSelector(atRule); // true for '@at-root .a', false for '@at-root (without: media)'
 * ```
 */
export function holdsSelector({ name, params }: AtRule): boolean {
  return name === 'at-root' && /^[^(]/.test(params);
}

/**
 * Tells whether Sass takes the content of an at-rule out of the rules around it.
 *
 * @param atRule - An at-rule of the sass-parser tree
 * @returns `true` for `@at-root`, unless its query keeps the rules
 *
 * @example
 * ```ts
 * leavesRules(atRule); // true for '@at-root', false for '@at-root (without: media)'
 * ```
 */
export function leavesRules({ name, params }: AtRule): boolean {
  return name === 'at-root' && !KEEPS_RULES.test(params);
}
