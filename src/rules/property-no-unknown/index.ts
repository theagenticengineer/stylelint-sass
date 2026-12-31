/**
 * Rule: `sass/property-no-unknown`
 *
 * Disallow unknown properties. Runs the core rule `property-no-unknown` on the CSS view of the
 * file, where each child of a nested property carries its full name. In a mixin body and in the
 * content block of an include, a descriptor of a CSS at-rule passes too, such as `src`.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   colr: red
 *   font:
 *     sise: 12px
 * ```
 */
import type { AtRule, Node, Rule } from 'postcss';
import stylelint from 'stylelint';
import { checkCssView, cssView } from '../../utils/css-view.js';
import { isDescriptor } from '../../utils/descriptors.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/property-no-unknown';

/**
 * The core rule that checks the CSS view.
 */
const CORE_RULE = 'property-no-unknown';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/property-no-unknown.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (property: string) => `Unexpected unknown property "${property}"`,
});

/**
 * Tells whether a value is a string or a regular expression, or a list of them.
 *
 * @param value - An option value
 * @returns `true` for the values that the core rule accepts in its lists
 */
const isPattern = (value: unknown): boolean => typeof value === 'string' || value instanceof RegExp;

/**
 * Tells whether a name matches one entry of an option list.
 *
 * @param list - The option value: a string, a regular expression, or a list of them
 * @param name - The name to match
 * @returns `true` when one entry is the name, or a `/pattern/` that matches it
 */
function matches(list: unknown, name: string): boolean {
  return [list].flat().some((entry) => {
    if (entry instanceof RegExp) return entry.test(name);
    if (typeof entry !== 'string') return false;
    const pattern = /^\/(.+)\/([a-z]*)$/.exec(entry);
    return pattern ? new RegExp(pattern[1]!, pattern[2]).test(name) : entry === name;
  });
}

/**
 * Stylelint rule function for `sass/property-no-unknown`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary options of the core rule: `ignoreProperties`,
 * `ignoreSelectors`, `ignoreAtRules` and `checkPrefixed`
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
          ignoreProperties: [isPattern],
          ignoreSelectors: [isPattern],
          ignoreAtRules: [isPattern],
          checkPrefixed: [(value: unknown) => typeof value === 'boolean'],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    // The view turns a Sass at-rule into a `&` rule, so the wrapper reads `ignoreSelectors`
    // and `ignoreAtRules` in the Sass tree, and the core rule never meets the `&` rule.
    const { ignoreSelectors, ignoreAtRules, ...coreOptions } = (secondaryOptions ?? {}) as {
      ignoreSelectors?: unknown;
      ignoreAtRules?: unknown;
    };
    const check = {
      view: cssView(root, result),
      coreRule: CORE_RULE,
      settings: [true, { ...coreOptions, ignoreAtRules: ignoreAtRules ?? [] }],
      result,
      ruleName,
    } satisfies Parameters<typeof checkCssView>[0];
    await checkCssView(check, (origin) => {
      // A mixin body can land in `@font-face` or `@page`, where the name is a descriptor.
      const { descriptorPlace, names } = origin;
      if (descriptorPlace && names.some((name) => isDescriptor(result, name))) return;
      let rule: Rule | undefined;
      for (let node: Node | undefined = origin.declaration.parent; node; node = node.parent) {
        if (node.type === 'atrule' && matches(ignoreAtRules, (node as AtRule).name)) return;
        if (node.type === 'rule') rule ??= node as Rule;
      }
      if (rule && matches(ignoreSelectors, rule.selector)) return;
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
