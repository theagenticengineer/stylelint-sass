/**
 * Rule: `sass/at-else-if-parentheses-space-before`
 *
 * Require or disallow a space before the parenthesis of `@else if`.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * @else if($wide)
 *   width: 50%
 *
 * // GOOD with "always"
 * @else if ($wide)
 *   width: 50%
 * ```
 */
import stylelint from 'stylelint';
import { clauseRange } from '../../utils/clauses.js';
import { misplacedParenthesis } from '../../utils/parentheses.js';
import { nodeText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-else-if-parentheses-space-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-else-if-parentheses-space-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected one space before "("',
  rejected: 'Unexpected space before "("',
});

/** The start of an `@else if`, in any case. Dart Sass 2 writes `@elseif` to the CSS. */
const HEAD = /^@else\s+if/i;

/**
 * Stylelint rule function for `sass/at-else-if-parentheses-space-before`.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that reads each `@else` clause
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    root.walkAtRules('else', (node) => {
      const clause = clauseRange(node);
      const header = nodeText(node).slice(clause.index, clause.endIndex);
      const index = misplacedParenthesis(header, HEAD, primary);
      if (index === null) return;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        node,
        ...rangeInNode(node, clause.index + index, clause.index + index + 1),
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
