/**
 * Rule: `sass/at-function-pattern`
 *
 * Enforce a naming pattern for `@function` names.
 * Default enforces `kebab-case`. A function of CSS, such as `@function --gap()`, passes.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule (camelCase)
 * @function toRem($px)
 *   @return $px * 0.0625rem
 * ```
 */
import type { AtRule } from 'postcss';
import stylelint from 'stylelint';
import {
  isPatternOption,
  matchesPattern,
  PRIVATE_OR_PUBLIC_KEBAB_CASE,
  toRegExp,
} from '../../utils/patterns.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-function-pattern';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-function-pattern.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param name - The function name that violated the pattern
 * @param pattern - The expected pattern as a string
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (name: string, pattern: string) =>
    `Expected @function "${name}" to match pattern "${pattern}"`,
});

/** The default pattern, which the option `true` selects. `recommended` sets the same one. */
const DEFAULT_PATTERN = PRIVATE_OR_PUBLIC_KEBAB_CASE;

/**
 * Extract the function name from `atRule.params`.
 *
 * The params string contains the function name followed by optional
 * parenthesised arguments, e.g. `"to-rem($px)"` or `"get-base-size"`.
 *
 * @param params - The raw `params` string from the `@function` at-rule
 * @returns The function name (first word before `(` or whitespace)
 *
 * @example
 * ```ts
 * extractFunctionName('to-rem($px)'); // 'to-rem'
 * extractFunctionName('spacing($m)'); // 'spacing'
 * ```
 */
function extractFunctionName(params: string): string {
  const trimmed = params.trim();
  const match = trimmed.match(/^([^\s(]+)/);
  return match ? match[1]! : trimmed;
}

/**
 * Tells whether an at-rule defines a function of CSS, such as `@function --gap()`. CSS asks for the
 * two hyphens, and Sass writes the function to the CSS.
 *
 * sass-parser gives the name of the Sass function `__gap` as `--gap` too, on a `function-rule`.
 *
 * @param atRule - A `@function` at-rule
 * @returns `true` for a function of CSS
 *
 * @example
 * ```ts
 * isCssFunction(atRule); // true for '@function --gap()', false for '@function __gap()'
 * ```
 */
function isCssFunction(atRule: AtRule): boolean {
  const { sassType } = atRule as { sassType?: string };
  return sassType !== 'function-rule' && atRule.params.startsWith('--');
}

/**
 * Stylelint rule function for `sass/at-function-pattern`.
 *
 * Walks all `@function` at-rules and checks their names against
 * the configured pattern.
 *
 * @param primary - `true` for the default pattern, or a regex pattern (string or RegExp) to match
 *   function names against
 * @returns A PostCSS plugin callback that walks at-rules
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [isPatternOption],
    });
    if (!validOptions) return;

    const pattern = primary === true ? DEFAULT_PATTERN : toRegExp(primary);
    if (!pattern) return;

    root.walkAtRules('function', (atRule) => {
      if (isCssFunction(atRule)) return;
      const name = extractFunctionName(atRule.params);

      if (!matchesPattern(name, pattern)) {
        utils.report({
          message: messages.expected(name, pattern.toString()),
          node: atRule,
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
