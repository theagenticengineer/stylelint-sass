/**
 * Rule: `sass/dollar-variable-colon-space-before`
 *
 * Require or disallow a space before the colon of a variable.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * $gap : 1px
 *
 * // GOOD with "never"
 * $gap: 1px
 * ```
 */
import stylelint from 'stylelint';
import { variableColon } from '../../utils/lines.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-colon-space-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-colon-space-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected one space before ":"',
  rejected: 'Unexpected space before ":"',
});

/**
 * Stylelint rule function for `sass/dollar-variable-colon-space-before`.
 *
 * Accepts a colon on the line after a `//` comment, because the line break ends the comment.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that reads each variable declaration
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    root.walkDecls(/^(?:[^$.#]+\.)?\$/, (decl) => {
      const colon = variableColon(decl);
      if (!colon || colon.followsLineComment) return;
      if (colon.before === (primary === 'always' ? ' ' : '')) return;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        node: decl,
        ...rangeInNode(decl, colon.index, colon.index + 1),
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
