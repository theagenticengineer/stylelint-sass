/**
 * Rule: `sass/no-slash-division`
 *
 * Disallow `/` as a division that Dart Sass 1 runs. Dart Sass 2 writes the slash to the CSS, with
 * no error and no warning: `$gap / 2` gives `7px / 2`. `math.div()` and `calc()` take its place. A
 * slash that both versions write to the CSS stays, as in `font: 12px/1.5`.
 *
 * @example
 * ```sass
 * // BAD
 * .card
 *   width: $gap / 2
 *
 * // GOOD
 * @use "sass:math"
 *
 * .card
 *   width: math.div($gap, 2)
 * ```
 */
import stylelint from 'stylelint';
import { walkExpressions } from '../../utils/expressions.js';
import { isDivision, isOperation, operatorPlace } from '../../utils/operators.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-slash-division';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-slash-division.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected:
    'Unexpected division with "/". Use "math.div()" to divide, or "#{$a}/#{$b}" to separate two ' +
    'values',
});

/**
 * Stylelint rule function for `sass/no-slash-division`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each slash of the Sass expressions
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walk((node) => {
      walkExpressions(node, (expression) => {
        if (!isOperation(expression) || !isDivision(expression)) return;
        // Beside the deprecated `if()` function the slash has no place: the statement gets the
        // report.
        const place = operatorPlace(node, expression);
        utils.report({
          message: messages.rejected,
          node,
          ...(place && rangeInNode(node, place.index, place.endIndex)),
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
