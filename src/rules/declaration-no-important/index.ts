/**
 * Rule: `sass/declaration-no-important`
 *
 * Disallow `!important` within declarations. Reads the mark from the source text of each
 * declaration, because the core rule `declaration-no-important` throws on a `.sass` file. The
 * rule has the reach of the core rule on SCSS: a declaration with an interpolated name and a
 * Sass variable are read too.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   color: red !important
 * ```
 */
import stylelint from 'stylelint';
import { importantMark, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-no-important';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-no-important.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected !important',
});

/**
 * Stylelint rule function for `sass/declaration-no-important`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each declaration of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walkDecls((decl) => {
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
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
