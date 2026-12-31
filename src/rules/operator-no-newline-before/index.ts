/**
 * Rule: `sass/operator-no-newline-before`
 *
 * Disallow a line break between an operator and its left operand. The indented syntax accepts one
 * inside brackets.
 *
 * @example
 * ```sass
 * // BAD
 * $a: ($b
 *   + 1px)
 *
 * // GOOD
 * $a: ($b + 1px)
 * ```
 */
import stylelint from 'stylelint';
import { walkOperators } from '../../utils/operators.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/operator-no-newline-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/operator-no-newline-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (operator: string) => `Unexpected line break before "${operator}"`,
});

/**
 * Stylelint rule function for `sass/operator-no-newline-before`.
 *
 * Reads each operator of math and of comparisons that Sass runs, and the text between it and its
 * left operand.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    walkOperators(root, ({ node, operation, before, index, endIndex }) => {
      if (!/[\n\r\f]/.test(before)) return;
      utils.report({
        message: messages.rejected(operation.operator),
        node,
        ...rangeInNode(node, index, endIndex),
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
