/**
 * Rule: `sass/function-color-no-css-filter`
 *
 * Disallow a CSS filter through `sass:color`. With a number, `color.grayscale()` and
 * `color.invert()` write the filter of CSS, and Dart Sass deprecates that.
 *
 * @example
 * ```sass
 * // BAD
 * filter: color.grayscale(50%)
 *
 * // GOOD
 * filter: grayscale(50%)
 * ```
 */
import stylelint from 'stylelint';
import { callReader } from '../../utils/calls.js';
import { CHANNEL_CALLS } from '../../utils/color-channels.js';
import { filterReader } from '../../utils/color-filters.js';
import { walkExpressions } from '../../utils/expressions.js';
import { rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-color-no-css-filter';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-color-no-css-filter.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, advice: string) => `Unexpected '${name}()' with a number. ${advice}`,
});

/**
 * Stylelint rule function for `sass/function-color-no-css-filter`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `sass:color`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const readCall = callReader(root);
    const readFilter = filterReader(root);
    root.walk((node) => {
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        const advice = readFilter(call, node);
        // `sass/function-color-channel` reports `color.alpha()` and `color.opacity()`.
        if (!call || !advice || CHANNEL_CALLS.has(call.name)) return;
        const index = expression.source!.start!.offset - startOffset(node);
        utils.report({
          message: messages.rejected(call.fullName, advice),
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
