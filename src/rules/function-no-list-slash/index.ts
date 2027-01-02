/**
 * Rule: `sass/function-no-list-slash`
 *
 * Disallow `list.slash()`. In Dart Sass 2, a slash between the values makes the same list.
 *
 * @example
 * ```sass
 * // BAD
 * grid-area: list.slash($row, $column)
 *
 * // GOOD, on Dart Sass 2
 * grid-area: $row / $column
 * ```
 */
import stylelint from 'stylelint';
import { callReader } from '../../utils/calls.js';
import { walkExpressions } from '../../utils/expressions.js';
import { rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-no-list-slash';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-no-list-slash.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected '${name}()'. Use a slash-separated list instead`,
});

/**
 * Stylelint rule function for `sass/function-no-list-slash`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `list.slash()`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const readCall = callReader(root);
    root.walk((node) => {
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        if (call?.module !== 'list' || call.name !== 'slash') return;
        const index = expression.source!.start!.offset - startOffset(node);
        utils.report({
          message: messages.rejected(call.fullName),
          node,
          ...rangeInNode(node, index, index + call.fullName.length),
          result,
          ruleName,
        });
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
