/**
 * Rule: `sass/operator-no-unspaced`
 *
 * Require spaces around math and comparison operators (`+`, `-`, `*`, `/`,
 * `%`, `==`, `!=`, `<`, `>`, `<=`, `>=`). Unspaced operators hurt
 * readability and can be ambiguous.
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
import { walkExpressions } from '../../utils/expressions.js';
import { isOperation, isSeparator, operatorPlace } from '../../utils/operators.js';
import { nodeText, rangeInNode } from '../../utils/source.js';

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
 * The set of binary operators that this rule checks for spacing.
 * Excludes `=` (assignment in `@each`) and logical operators (`and`, `or`)
 * which are always keyword-spaced.
 */
const CHECKED_OPERATORS = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=']);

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

    root.walk((node) => {
      walkExpressions(node, (expression) => {
        if (!isOperation(expression)) return;
        const { operator, raws } = expression;
        if (!CHECKED_OPERATORS.has(operator) || isSeparator(expression)) return;
        const place = operatorPlace(node, expression);
        if (!place) return;
        const text = nodeText(node);
        if (/\s/.test(text[place.index - 1]!) && /\s/.test(text[place.endIndex]!)) return;
        utils.report({
          message: messages.rejected(operator),
          node,
          ...rangeInNode(node, place.index, place.endIndex),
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
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
