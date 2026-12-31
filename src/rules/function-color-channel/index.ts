/**
 * Rule: `sass/function-color-channel`
 *
 * Disallow the functions of `sass:color` that read one channel, such as `color.red()`. Dart Sass
 * deprecates them, and Dart Sass 2 stops at most of them. `color.channel()` takes their place. The
 * global `red()` belongs to `sass/no-global-function-names`.
 *
 * @example
 * ```sass
 * // BAD
 * $red: color.red($brand)
 *
 * // GOOD
 * $red: color.channel($brand, "red", $space: rgb)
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
const ruleName = 'sass/function-color-channel';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-color-channel.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, advice: string) => `Unexpected deprecated function '${name}'. ${advice}`,
});

/**
 * Stylelint rule function for `sass/function-color-channel`.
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
        const replacement = call?.module === 'color' && CHANNEL_CALLS.get(call.name);
        if (!replacement) return;
        const index = expression.source!.start!.offset - startOffset(node);
        utils.report({
          message: messages.rejected(
            call.fullName,
            readFilter(call, node) ?? `Use '${replacement}' instead`,
          ),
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
