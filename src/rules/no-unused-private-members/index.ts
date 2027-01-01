/**
 * Rule: `sass/no-unused-private-members`
 *
 * Disallow a private variable, function, mixin or placeholder that its file never uses. A name that
 * starts with `-` or `_` is private: a file that loads the module cannot reach it.
 *
 * @example
 * ```sass
 * // BAD: nothing reads the variable
 * $-gap: 8px
 *
 * // GOOD
 * $-gap: 8px
 * .card
 *   padding: $-gap
 * ```
 */
import stylelint from 'stylelint';
import { rangeInNode } from '../../utils/source.js';
import { unusedPrivateMembers } from '../../utils/symbols.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-unused-private-members';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-unused-private-members.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (member: string) => `Unexpected unused private member "${member}"`,
});

/**
 * Stylelint rule function for `sass/no-unused-private-members`.
 *
 * Reports each private member at its first definition, when the file never uses it.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    if (!utils.validateOptions(result, ruleName, { actual: primary })) return;

    for (const { node, written, index } of unusedPrivateMembers(root)) {
      utils.report({
        message: messages.rejected(written),
        node,
        ...rangeInNode(node, index, index + written.length),
        result,
        ruleName,
      });
    }
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
