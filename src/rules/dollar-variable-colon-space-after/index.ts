/**
 * Rule: `sass/dollar-variable-colon-space-after`
 *
 * Require or disallow a space after the colon of a variable.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * $gap:1px
 *
 * // GOOD with "always"
 * $gap: 1px
 * ```
 */
import stylelint from 'stylelint';
import { hasLineBreak, variableColon } from '../../utils/lines.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-colon-space-after';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-colon-space-after.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected one space after ":"',
  expectedAtLeast: 'Expected a space after ":"',
  rejected: 'Unexpected space after ":"',
});

/**
 * Stylelint rule function for `sass/dollar-variable-colon-space-after`.
 *
 * Accepts a line break before a value on several lines, which
 * `sass/dollar-variable-colon-newline-after` asks for.
 *
 * @param primary - `"always"`, `"never"`, `"always-single-line"` or `"at-least-one-space"`
 * @returns A PostCSS plugin callback that reads each variable declaration
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never', 'always-single-line', 'at-least-one-space'],
    });
    if (!isValid) return;

    root.walkDecls(/^(?:[^$.#]+\.)?\$/, (decl) => {
      const colon = variableColon(decl);
      if (!colon) return;
      const { index, after, gap, value } = colon;
      if (primary === 'always-single-line' && hasLineBreak(value)) return;
      if (hasLineBreak(after) && hasLineBreak(gap.slice(after.length) + value)) return;

      let message = messages.expected;
      if (primary === 'never') {
        if (!after) return;
        message = messages.rejected;
      } else if (primary === 'at-least-one-space') {
        if (after.startsWith(' ')) return;
        message = messages.expectedAtLeast;
      } else if (after === ' ') return;

      utils.report({
        message,
        node: decl,
        ...rangeInNode(decl, index, index + 1),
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
