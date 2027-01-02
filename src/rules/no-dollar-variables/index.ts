/**
 * Rule: `sass/no-dollar-variables`
 *
 * Disallow the declaration of Sass variables.
 *
 * @example
 * ```sass
 * // BAD
 * $gap: 4px
 * .card
 *   margin: $gap
 *
 * // GOOD
 * .card
 *   margin: 4px
 * ```
 */
import type { AtRule, Node } from 'postcss';
import stylelint from 'stylelint';
import { isNameOrPattern, matchesOption } from '../../utils/patterns.js';
import { isPlainCss, rangeInNode } from '../../utils/source.js';
import { writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-dollar-variables';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-dollar-variables.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string) => `Unexpected Sass variable '${variable}'`,
});

/** The secondary options of the rule. */
interface SecondaryOptions {
  /** The kinds of blocks whose variables pass. */
  ignoreInside?: string | string[];
  /** The names and the patterns of the at-rules whose variables pass. */
  ignoreInsideAtRules?: unknown;
}

/**
 * Lists the names of the at-rules around a node. `=` is a `mixin`, and `+` is an `include`.
 *
 * @param node - A node of the tree
 * @returns The names in lower case, from the inner one to the outer one
 */
function atRulesAround(node: Node): string[] {
  const names: string[] = [];
  for (let { parent } = node; parent; parent = parent.parent as typeof parent) {
    if (parent.type === 'atrule') names.push((parent as AtRule).name.toLowerCase());
  }
  return names;
}

/**
 * Stylelint rule function for `sass/no-dollar-variables`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The blocks where a variable passes
 * @returns A PostCSS plugin callback that reads each declaration of a variable
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: [true] },
      {
        actual: secondaryOptions,
        possible: {
          ignoreInside: ['at-rule', 'if-else'],
          ignoreInsideAtRules: [
            (entry: unknown) => isNameOrPattern(entry) && !String(entry).startsWith('@'),
          ],
        },
        optional: true,
      },
    );
    if (!validOptions || isPlainCss(root)) return;

    const { ignoreInside = [], ignoreInsideAtRules = [] } = (secondaryOptions ??
      {}) as SecondaryOptions;
    const ignored = [ignoreInside].flat();

    root.walkDecls(/^\$/, (decl) => {
      const around = atRulesAround(decl);
      if (ignored.includes('at-rule') && around.length > 0) return;
      if (ignored.includes('if-else') && around.some((name) => /^(?:if|else)$/.test(name))) return;
      if (around.some((name) => matchesOption(ignoreInsideAtRules, name))) return;
      const written = writtenName(decl);
      utils.report({
        message: messages.rejected,
        messageArgs: [written],
        node: decl,
        ...rangeInNode(decl, 0, written.length),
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
