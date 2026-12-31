/**
 * Rule: `sass/percent-placeholder-pattern`
 *
 * Enforce a naming pattern for `%placeholder` selectors.
 * Default enforces `kebab-case`.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule (camelCase)
 * %visuallyHidden
 *   display: none
 * ```
 */
import stylelint from 'stylelint';
import {
  matchesPattern,
  PRIVATE_OR_PUBLIC_KEBAB_CASE,
  toRegExp,
  unescapeIdentifier,
} from '../../utils/patterns.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/percent-placeholder-pattern';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/percent-placeholder-pattern.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param name - The placeholder name that violated the pattern
 * @param pattern - The expected pattern as a string
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (name: string, pattern: string) => `Expected %${name} to match pattern "${pattern}"`,
});

/** The default pattern, which the option `true` selects. `recommended` sets the same one. */
const DEFAULT_PATTERN = PRIVATE_OR_PUBLIC_KEBAB_CASE;

/**
 * Stylelint rule function for `sass/percent-placeholder-pattern`.
 *
 * Walks all rules and checks those whose selector starts with `%`
 * against the configured pattern.
 *
 * @param primary - `true` for the default pattern, or a regex pattern (string or RegExp) to match
 *   placeholder names against
 * @returns A PostCSS plugin callback that walks rules
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      // An empty string would be a pattern that accepts every name.
      possible: [
        (v: unknown) => v === true || v instanceof RegExp || (typeof v === 'string' && v !== ''),
      ],
    });
    if (!validOptions) return;

    const pattern = primary === true ? DEFAULT_PATTERN : toRegExp(primary);
    if (!pattern) return;

    root.walkRules((rule) => {
      const selector = rule.selector;

      // Only check placeholder selectors (%name)
      if (!selector.startsWith('%')) return;

      // An interpolated name is only known once Sass runs.
      if (selector.includes('#{')) return;

      // sass-parser keeps CSS escapes in selectors as written, while Sass compares the decoded
      // name, so `%f\6Fo` is `%foo`.
      const name = unescapeIdentifier(selector.slice(1));

      if (!matchesPattern(name, pattern)) {
        utils.report({
          message: messages.expected(name, pattern.toString()),
          node: rule,
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
