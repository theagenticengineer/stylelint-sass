/**
 * Rule: `sass/at-function-parentheses-space-before`
 *
 * Require or disallow a space before the parenthesis of a `@function` declaration.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * @function double ($n)
 *   @return $n * 2
 *
 * // GOOD with "never"
 * @function double($n)
 *   @return $n * 2
 * ```
 */
import stylelint from 'stylelint';
import { isCssFunction } from '../../utils/css-functions.js';
import { misplacedParenthesis, NAME } from '../../utils/parentheses.js';
import { rangeInNode, textBeforeChildren } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-function-parentheses-space-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-function-parentheses-space-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected one space before "("',
  rejected: 'Unexpected space before "("',
});

/** The start of a declaration, up to the end of its name. */
const HEAD = new RegExp(String.raw`^@function\s*${NAME}`, 'i');

/**
 * Stylelint rule function for `sass/at-function-parentheses-space-before`.
 *
 * Accepts `@function --double ($n)`. Sass writes a function of CSS to the CSS as it is, and a
 * browser reads `--double(` as one word.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that reads each `@function`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    root.walkAtRules('function', (atRule) => {
      if (isCssFunction(atRule)) return;
      const index = misplacedParenthesis(textBeforeChildren(atRule), HEAD, primary);
      if (index === null) return;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        node: atRule,
        ...rangeInNode(atRule, index, index + 1),
        result,
        ruleName,
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
