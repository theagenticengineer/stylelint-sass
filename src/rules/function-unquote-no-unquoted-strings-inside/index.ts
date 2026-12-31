/**
 * Rule: `sass/function-unquote-no-unquoted-strings-inside`
 *
 * Disallow `unquote()` around an unquoted string. Sass returns the string as it is.
 *
 * @example
 * ```sass
 * // BAD
 * $side: string.unquote(left)
 *
 * // GOOD
 * $side: left
 * ```
 */
import stylelint from 'stylelint';
import { walkRedundantCalls } from '../../utils/quotes.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-unquote-no-unquoted-strings-inside';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-unquote-no-unquoted-strings-inside.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected unquoted string inside "${name}()"`,
});

/**
 * Stylelint rule function for `sass/function-unquote-no-unquoted-strings-inside`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `unquote()`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    walkRedundantCalls(root, 'unquote', ({ node, name, index }) => {
      utils.report({
        message: messages.rejected(name),
        node,
        ...rangeInNode(node, index, index + name.length),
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
