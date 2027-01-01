/**
 * Rule: `sass/comment-no-loud`
 *
 * Disallow a comment with `/*`. Sass writes a comment of that kind to the CSS.
 *
 * @example
 * ```sass
 * // BAD
 * /* The card *\/
 * .card
 *   padding: 8px
 *
 * // GOOD
 * // The card
 * .card
 *   padding: 8px
 * ```
 */
import stylelint from 'stylelint';
import { placeFinder, sassComments } from '../../utils/comments.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/comment-no-loud';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/comment-no-loud.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected // for comments instead of /*',
});

/**
 * Stylelint rule function for `sass/comment-no-loud`.
 *
 * Reports each comment with `/*`, also one that follows code or stands inside a value.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - `ignore: ["preserved-comments"]` accepts each `/*!` comment that Sass
 * writes to the CSS
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const isValid = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      { actual: secondaryOptions, possible: { ignore: ['preserved-comments'] }, optional: true },
    );
    if (!isValid) return;

    const { ignore } = (secondaryOptions ?? {}) as { ignore?: string | string[] };
    const ignoresPreserved = ignore?.includes('preserved-comments');
    const { css } = root.source!.input;
    const place = placeFinder(root);
    for (const { start, end, isBlock, node } of sassComments(root)) {
      // A comment with no node stands inside a statement. Sass drops it from most of them, with and
      // without the mark.
      if (!isBlock || (ignoresPreserved && node && css.startsWith('/*!', start))) continue;
      utils.report({
        message: messages.expected,
        node: root,
        ...place(start, end),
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
