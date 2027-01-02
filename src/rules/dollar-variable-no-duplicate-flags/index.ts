/**
 * Rule: `sass/dollar-variable-no-duplicate-flags`
 *
 * Disallow a second `!default` or `!global` on one variable. Dart Sass 2 stops there.
 *
 * @example
 * ```sass
 * // BAD
 * $gap: 8px !default !default
 *
 * // GOOD
 * $gap: 8px !default
 * ```
 */
import stylelint from 'stylelint';
import { nodeText, rangeInNode, withoutCommentText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-no-duplicate-flags';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-no-duplicate-flags.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (flag: string, variable: string) => `Unexpected second ${flag} on '${variable}'`,
});

/** The flags at the end of a variable declaration. */
const FLAGS = /(?:!(?:default|global)\s*)+;?\s*$/;

/**
 * Stylelint rule function for `sass/dollar-variable-no-duplicate-flags`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads the flags of each variable
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walkDecls((node) => {
      // A variable of a module holds its namespace: `config.$gap`.
      if (!node.prop.includes('$') || node.prop.includes('#{')) return;
      const text = withoutCommentText(nodeText(node));
      const flags = FLAGS.exec(text);
      if (!flags) return;
      const seen = new Set<string>();
      for (const { 0: flag, index } of flags[0].matchAll(/!\w+/g)) {
        if (seen.has(flag)) {
          const start = flags.index + index;
          utils.report({
            message: messages.rejected,
            messageArgs: [flag, node.prop],
            node,
            ...rangeInNode(node, start, start + flag.length),
            result,
            ruleName,
          });
        }
        seen.add(flag);
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
