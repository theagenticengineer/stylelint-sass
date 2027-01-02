/**
 * Rule: `sass/double-slash-comment-whitespace-inside`
 *
 * Require or disallow a space after the `//` of a comment.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * //the grid
 *
 * // GOOD with "always"
 * // the grid
 * /// the grid
 * ```
 */
import stylelint from 'stylelint';
import { placeFinder, sassComments } from '../../utils/comments.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/double-slash-comment-whitespace-inside';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/double-slash-comment-whitespace-inside.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected a space after //',
  rejected: 'Unexpected space after //',
});

/** The slashes, the space and the text of a `//` comment. */
const COMMENT = /^(\/+)(\s*)(.*)/;

/**
 * Stylelint rule function for `sass/double-slash-comment-whitespace-inside`.
 *
 * Reads each `//` line on its own, and reports at the first character after the slashes.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    const place = placeFinder(root);
    for (const { start, end, isBlock } of sassComments(root)) {
      const [, slashes, space, text] = COMMENT.exec(root.source!.input.css.slice(start, end)) ?? [];
      if (isBlock || !text || (space !== '') === (primary === 'always')) continue;
      const index = start + slashes!.length;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        node: root,
        ...place(index, index + 1),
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
