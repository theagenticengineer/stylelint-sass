/**
 * Rule: `sass/dollar-variable-no-namespaced-assignment`
 *
 * Disallow an assignment to the variable of a module.
 *
 * @example
 * ```sass
 * // BAD
 * @use "config"
 * config.$gap: 3px
 *
 * // GOOD
 * @use "config" with ($gap: 3px)
 * ```
 */
import stylelint from 'stylelint';
import { rangeInNode } from '../../utils/source.js';
import { writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-no-namespaced-assignment';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-no-namespaced-assignment.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string) => `Unexpected assignment to '${variable}' of a module`,
});

/**
 * Stylelint rule function for `sass/dollar-variable-no-namespaced-assignment`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each variable with a namespace
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [true],
    });
    if (!validOptions) return;

    root.walkDecls(/^[^$.#]+\.\$/, (decl) => {
      const written = writtenName(decl);
      utils.report({
        message: messages.rejected,
        messageArgs: [written],
        node: decl,
        ...rangeInNode(decl, 0, written.length),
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
