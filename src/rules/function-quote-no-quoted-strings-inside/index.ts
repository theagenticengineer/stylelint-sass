/**
 * Rule: `sass/function-quote-no-quoted-strings-inside`
 *
 * Disallow `quote()` around a quoted string. Sass returns the string as it is.
 *
 * @example
 * ```sass
 * // BAD
 * $family: string.quote("Open Sans")
 *
 * // GOOD
 * $family: "Open Sans"
 * ```
 */
import stylelint from 'stylelint';
import { walkRedundantCalls } from '../../utils/quotes.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-quote-no-quoted-strings-inside';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-quote-no-quoted-strings-inside.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected quoted string inside "${name}()"`,
});

/**
 * Stylelint rule function for `sass/function-quote-no-quoted-strings-inside`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `quote()`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    walkRedundantCalls(root, 'quote', ({ node, name, index }) => {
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
