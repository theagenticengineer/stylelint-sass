/**
 * Rule: `sass/load-partial-extension`
 *
 * Disallow or require the extension of a Sass file in a load URL.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * @use "ui/card.sass"
 *
 * // GOOD with "never"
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
const ruleName = 'sass/load-partial-extension';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/load-partial-extension.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (extension: string, place: string) => `Unexpected extension "${extension}" in ${place}`,
  expected: (place: string) => `Expected an extension in ${place}`,
});

/** An extension that Sass reads. Any other text after a dot is a part of the name. */
const EXTENSION = /\.(?:sass|scss|css)$/;

/**
 * An extension that Sass finds by itself. `.css` tells a CSS file from a Sass file with the same
 * name, and `a.css.sass` with no extension would load `a.css`.
 */
const OPTIONAL_EXTENSION = /(?<=[^/])(?<!\.(?:sass|scss|css))\.(?:sass|scss)$/;

/**
 * Stylelint rule function for `sass/load-partial-extension`.
 *
 * @param primary - `never` to disallow `.sass` and `.scss`, `always` to require an extension
 * @returns A PostCSS plugin callback that reads each load of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['never', 'always'],
    });
    if (!validOptions) return;

    for (const { kind, node, url, index, endIndex } of loadsOf(root)) {
      const path = filePartOf(url);
      // The `exports` of a package decide on the extension, and a package can need it.
      if (path === null || url.startsWith('pkg:')) continue;
      const place = loadName(kind);
      if (primary === 'always') {
        if (EXTENSION.test(path)) continue;
        utils.report({
          message: messages.expected,
          messageArgs: [place],
          node,
          ...rangeInNode(node, index, endIndex),
          result,
          ruleName,
        });
        continue;
      }
      const extension = OPTIONAL_EXTENSION.exec(path)?.[0];
      if (!extension) continue;
      utils.report({
        message: messages.rejected,
        messageArgs: [extension, place],
        node,
        ...rangeInNode(node, endIndex - extension.length, endIndex),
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
