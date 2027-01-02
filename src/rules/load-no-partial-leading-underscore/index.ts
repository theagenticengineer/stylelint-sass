/**
 * Rule: `sass/load-no-partial-leading-underscore`
 *
 * Disallow the leading underscore of a partial in a load URL. Sass finds `_card.sass` for `card`.
 *
 * @example
 * ```sass
 * // BAD
 * @use "ui/_card"
 *
 * // GOOD
 * @use "ui/card"
 * ```
 */
import stylelint from 'stylelint';
import { filePartOf, loadName, loadsOf } from '../../utils/loads.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/load-no-partial-leading-underscore';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/load-no-partial-leading-underscore.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (url: string, place: string) => `Unexpected leading underscore of "${url}" in ${place}`,
});

/** One underscore at the start of the file name, with more of a name after it. */
const UNDERSCORE = /(?:^|\/)_(?=[^_./][^/]*$)/;

/**
 * Stylelint rule function for `sass/load-no-partial-leading-underscore`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each load of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    for (const { kind, node, url, endIndex } of loadsOf(root)) {
      const path = filePartOf(url);
      const match = path === null ? null : UNDERSCORE.exec(path);
      if (!match) continue;
      // The path is the end of the URL.
      const index = endIndex - path!.length + match.index + match[0].length - 1;
      utils.report({
        message: messages.rejected,
        messageArgs: [url, loadName(kind)],
        node,
        ...rangeInNode(node, index, index + 1),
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
