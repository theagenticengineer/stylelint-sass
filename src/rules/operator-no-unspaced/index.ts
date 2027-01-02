/**
 * Rule: `sass/operator-no-unspaced`
 *
 * Require spaces around math and comparison operators (`+`, `-`, `*`, `/`,
 * `%`, `==`, `!=`, `<`, `>`, `<=`, `>=`). A hyphen with no space
 * can be a part of a name or of a unit.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule
 * .box
 *   width: $a+$b
 *
 * // GOOD — spaced operator
 * .box
 *   width: $a + $b
 * ```
 */
import stylelint from 'stylelint';
import { walkOperators } from '../../utils/operators.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/operator-no-unspaced';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/operator-no-unspaced.md',
  fixable: true,
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param operator - The operator that is missing surrounding spaces
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (operator: string) => `Expected spaces around operator "${operator}"`,
});

/**
 * Stylelint rule function for `sass/operator-no-unspaced`.
 *
 * Reads each expression of each statement: values, conditions, arguments, defaults and
 * interpolations. The spacing comes from the source text, because sass-parser normalises it.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback
 *
 * @example
 * ```json
 * { "sass/operator-no-unspaced": true }
 * ```
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!validOptions) return;

    walkOperators(root, ({ node, operation, before, after, index, endIndex }) => {
      if (/\s$/.test(before) && /^\s/.test(after)) return;
      const { operator, raws } = operation;
      utils.report({
        message: messages.rejected(operator),
        node,
        ...rangeInNode(node, index, endIndex),
        result,
        ruleName,
        fix: {
          apply: () => {
            raws.beforeOperator = ' ';
            raws.afterOperator = ' ';
          },
          node,
        },
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
