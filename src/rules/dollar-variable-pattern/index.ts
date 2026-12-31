/**
 * Rule: `sass/dollar-variable-pattern`
 *
 * Enforce a naming pattern for `$variable` declarations.
 * Default enforces `kebab-case`.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule (camelCase)
 * $fontSize: 16px
 * ```
 */
import stylelint from 'stylelint';
import { matchesPattern, PRIVATE_OR_PUBLIC_KEBAB_CASE, toRegExp } from '../../utils/patterns.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-pattern';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-pattern.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param name - The variable name that violated the pattern
 * @param pattern - The expected pattern as a string
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (name: string, pattern: string) => `Expected $${name} to match pattern "${pattern}"`,
});

/** The default pattern, which the option `true` selects. `recommended` sets the same one. */
const DEFAULT_PATTERN = PRIVATE_OR_PUBLIC_KEBAB_CASE;

/**
 * Stylelint rule function for `sass/dollar-variable-pattern`.
 *
 * Walks all declarations and checks those whose property starts with `$`
 * against the configured pattern.
 *
 * @param primary - `true` for the default pattern, or a regex pattern (string or RegExp) to
 *   match variable names against
 * @returns A PostCSS plugin callback that walks declarations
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

    root.walkDecls((decl) => {
      const prop = decl.prop;

      // Only check Sass variable declarations ($name)
      if (!prop.startsWith('$')) return;

      const name = prop.slice(1);

      if (!matchesPattern(name, pattern)) {
        utils.report({
          message: messages.expected(name, pattern.toString()),
          node: decl,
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
