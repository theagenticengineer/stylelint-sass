/**
 * Rule: `sass/at-mixin-parentheses-space-before`
 *
 * Require or disallow a space before the parenthesis of a `@mixin` declaration.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * =size ($width)
 *   width: $width
 *
 * // GOOD with "never"
 * =size($width)
 *   width: $width
 * ```
 */
import stylelint from 'stylelint';
import { misplacedParenthesis, NAME } from '../../utils/parentheses.js';
import { rangeInNode, textBeforeChildren } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-mixin-parentheses-space-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-mixin-parentheses-space-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected one space before "("',
  rejected: 'Unexpected space before "("',
});

/** The start of a declaration, up to the end of its name. */
const HEAD = new RegExp(String.raw`^(?:=|@mixin)\s*${NAME}`, 'i');

/**
 * Stylelint rule function for `sass/at-mixin-parentheses-space-before`.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that reads each `@mixin`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    root.walkAtRules('mixin', (atRule) => {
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
