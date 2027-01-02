/**
 * Rule: `sass/declaration-block-no-duplicate-properties`
 *
 * Disallow duplicate properties within a declaration block. Runs the core rule
 * `declaration-block-no-duplicate-properties` on the CSS view of the file, where each child of a
 * nested property carries its full name and `!important` comes from the source text.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   margin:
 *     top: 1px
 *   margin-top: 2px
 * ```
 */
import stylelint from 'stylelint';
import { checkCssView, cssView } from '../../utils/css-view.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-block-no-duplicate-properties';

/**
 * The core rule that checks the CSS view.
 */
const CORE_RULE = 'declaration-block-no-duplicate-properties';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-block-no-duplicate-properties.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (property: string) => `Unexpected duplicate property "${property}"`,
});

/**
 * Tells whether a value is a string or a regular expression.
 *
 * @param value - An option value
 * @returns `true` for the values that the core rule accepts in its lists
 */
const isPattern = (value: unknown): boolean => typeof value === 'string' || value instanceof RegExp;

/**
 * The values of the option `ignore` of the core rule.
 */
const IGNORE = [
  'consecutive-duplicates',
  'consecutive-duplicates-with-different-values',
  'consecutive-duplicates-with-different-syntaxes',
  'consecutive-duplicates-with-same-prefixless-values',
];

/**
 * Stylelint rule function for `sass/declaration-block-no-duplicate-properties`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary options of the core rule: `ignore` and
 * `ignoreProperties`
 * @returns A PostCSS plugin callback that checks the CSS view of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          ignore: IGNORE,
          ignoreProperties: [isPattern],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const check = {
      view: cssView(root, result),
      coreRule: CORE_RULE,
      settings: secondaryOptions ? [true, secondaryOptions] : true,
      result,
      ruleName,
    } satisfies Parameters<typeof checkCssView>[0];
    await checkCssView(check, (origin) => {
      utils.report({
        message: messages.rejected,
        messageArgs: [origin.name],
        node: origin.declaration,
        ...rangeInNode(origin.declaration, 0, origin.text.name.length),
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
