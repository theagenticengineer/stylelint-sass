/**
 * Rule: `sass/double-slash-comment-inline`
 *
 * Require or disallow a `//` comment at the end of a line of code.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * .card
 *   padding: 8px // the grid
 *
 * // GOOD with "never"
 * .card
 *   // the grid
 *   padding: 8px
 * ```
 */
import stylelint from 'stylelint';
import { commentsAboveText, isInline, placeFinder, sassComments } from '../../utils/comments.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/double-slash-comment-inline';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/double-slash-comment-inline.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected //-comment to be inline comment',
  rejected: 'Unexpected inline //-comment',
});

/**
 * Stylelint rule function for `sass/double-slash-comment-inline`.
 *
 * Reports each `//` after code with `"never"`, and each `//` on its own line with `"always"`.
 *
 * @param primary - `"always"` or `"never"`
 * @param secondaryOptions - `ignore: ["stylelint-commands"]` accepts each comment that starts with
 * `stylelint-`
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const isValid = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: ['always', 'never'] },
      { actual: secondaryOptions, possible: { ignore: ['stylelint-commands'] }, optional: true },
    );
    if (!isValid) return;

    const { ignore } = (secondaryOptions ?? {}) as { ignore?: string | string[] };
    const ignoresCommands = ignore?.includes('stylelint-commands');
    const place = placeFinder(root);
    const noPlace = primary === 'always' ? commentsAboveText(root) : undefined;
    for (const comment of sassComments(root)) {
      if (comment.isBlock || (ignoresCommands && comment.text.startsWith('stylelint-'))) continue;
      if (isInline(root, comment) === (primary === 'always')) continue;
      if (comment.node && noPlace?.has(comment.node)) continue;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        node: root,
        ...place(comment.start, comment.end),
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
