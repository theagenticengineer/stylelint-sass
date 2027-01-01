/**
 * Rule: `sass/keyframe-declaration-no-important`
 *
 * Disallow `!important` in a keyframe, where the browser drops the whole declaration. The core rule
 * `keyframe-declaration-no-important` throws on a `.sass` file, so this rule reads the mark from the
 * source text of each declaration.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * @keyframes fade
 *   from
 *     opacity: 0 !important
 * ```
 */
import stylelint from 'stylelint';
import { importantMark, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/keyframe-declaration-no-important';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/keyframe-declaration-no-important.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected !important in a keyframe',
});

/** The name of `@keyframes`, also with a vendor prefix. */
const KEYFRAMES = /^(?:-[a-z]+-)?keyframes$/i;

/**
 * Stylelint rule function for `sass/keyframe-declaration-no-important`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each declaration inside `@keyframes`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walkAtRules(KEYFRAMES, (keyframes) => {
      keyframes.walkDecls((decl) => {
        const mark = importantMark(decl);
        if (!mark) return;
        utils.report({
          message: messages.rejected,
          node: decl,
          ...rangeInNode(decl, mark.index, mark.endIndex),
          result,
          ruleName,
        });
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
