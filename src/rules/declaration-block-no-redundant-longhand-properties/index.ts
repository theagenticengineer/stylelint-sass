/**
 * Rule: `sass/declaration-block-no-redundant-longhand-properties`
 *
 * Disallow longhand properties that one shorthand property can replace. Runs the core rule
 * `declaration-block-no-redundant-longhand-properties` on the CSS view of the file, where each
 * child of a nested property carries its full name and `!important` comes from the source text.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   margin-top: 1px
 *   margin-right: 2px
 *   margin-bottom: 3px
 *   margin-left: 4px
 * ```
 */
import stylelint from 'stylelint';
import { checkCssView, cssView } from '../../utils/css-view.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-block-no-redundant-longhand-properties';

/**
 * The core rule that checks the CSS view.
 */
const CORE_RULE = 'declaration-block-no-redundant-longhand-properties';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-block-no-redundant-longhand-properties.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (shorthand: string) => `Expected shorthand property "${shorthand}"`,
  unexpectedLonghand: (longhand: string, shorthand: string) =>
    `Redundant longhand property "${longhand}" after shorthand property "${shorthand}"`,
});

/**
 * Tells whether a value is a string or a regular expression.
 *
 * @param value - An option value
 * @returns `true` for the values that the core rule accepts in its lists
 */
const isPattern = (value: unknown): boolean => typeof value === 'string' || value instanceof RegExp;

/**
 * Stylelint rule function for `sass/declaration-block-no-redundant-longhand-properties`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary options of the core rule: `ignoreShorthands` and
 * `ignoreLonghands`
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
          ignoreShorthands: [isPattern],
          ignoreLonghands: [(value: unknown) => typeof value === 'string'],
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
    await checkCssView(check, (origin, report) => {
      // The core message names the shorthand property, and the longhand property before it
      // when one repeats the value of its shorthand property.
      const names = [...report.text.matchAll(/"([^"]+)"/g)].map((match) => match[1]!);
      const shorthand = names.at(-1);
      if (!shorthand) return;
      utils.report({
        ...(names.length > 1
          ? { message: messages.unexpectedLonghand, messageArgs: [names[0]!, shorthand] }
          : { message: messages.expected, messageArgs: [shorthand] }),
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
