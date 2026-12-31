/**
 * Rule: `sass/declaration-nested-properties-no-divided-groups`
 *
 * Disallow a nested property that is written in more than one group in a block.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   font:
 *     size: 12px
 *   top: 0
 *   font:
 *     weight: 700
 * ```
 */
import type { ChildNode, Container, Declaration } from 'postcss';
import stylelint from 'stylelint';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-nested-properties-no-divided-groups';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-nested-properties-no-divided-groups.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (property: string) =>
    `Expected all nested properties of "${property}" to be in one group`,
});

/** A declaration that holds nested properties: `font:` with `size` under it. */
type Group = Declaration & { nodes: ChildNode[] };

/**
 * Tells whether a node is a group of nested properties with a plain name.
 *
 * @param node - A child of a block
 * @returns `true` for a declaration with children and no interpolation in its name
 */
function isGroup(node: ChildNode): node is Group {
  return (
    node.type === 'decl' &&
    Array.isArray((node as { nodes?: unknown }).nodes) &&
    !node.prop.includes('#{')
  );
}

/**
 * Stylelint rule function for `sass/declaration-nested-properties-no-divided-groups`.
 *
 * Checks each block alone: a rule, an at-rule, or a group of nested properties.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reports each divided group
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    /**
     * Reports the groups of one block that share a name, then checks the blocks inside it.
     *
     * @param block - A node that holds children
     */
    function check(block: Container): void {
      const groups = new Map<string, Group[]>();
      // A nested property of postcss-scss has children and no `each`, when Stylelint holds
      // another copy of PostCSS.
      block.nodes?.forEach((child) => {
        if (isGroup(child)) groups.set(child.prop, [...(groups.get(child.prop) ?? []), child]);
        if ('nodes' in child && Array.isArray(child.nodes)) check(child as unknown as Container);
      });
      for (const [property, sameName] of groups) {
        if (sameName.length < 2) continue;
        for (const group of sameName) {
          utils.report({
            message: messages.expected,
            messageArgs: [property],
            node: group,
            index: 0,
            endIndex: property.length,
            result,
            ruleName,
          });
        }
      }
    }

    check(root);
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
