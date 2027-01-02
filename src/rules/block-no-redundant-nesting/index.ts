/**
 * Rule: `sass/block-no-redundant-nesting`
 *
 * Disallow a rule whose one statement is another rule. The two fit in one selector.
 *
 * @example
 * ```sass
 * // BAD
 * .card
 *   .title
 *     top: 0
 *
 * // GOOD
 * .card .title
 *   top: 0
 * ```
 */
import type { Rule } from 'postcss';
import stylelint from 'stylelint';
import {
  enclosingRule,
  placesParent,
  readSelectorParts,
  type SelectorPart,
} from '../../utils/selector-parts.js';
import { nodeText, rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/block-no-redundant-nesting';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/block-no-redundant-nesting.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected nesting for a single child rule',
});

/**
 * Reads the selector of a rule that holds one selector.
 *
 * @param rule - The parent or its child
 * @returns The parts, or `null` for a list and for an interpolation that can hold a list
 */
function singleSelector(rule: Rule): SelectorPart[] | null {
  const list = readSelectorParts(selectorText(rule));
  return list?.length === 1 && !list[0]!.some(({ isUnknown }) => isUnknown) ? list[0]! : null;
}

/**
 * Tells whether the selector of a child fits in the selector of its parent, with the same CSS.
 *
 * `&` stands for the parent and for each rule around it. So `.x &` two levels deep puts `.x` before
 * the outer rule, and one selector can not do that in the same place. In `:is(&)`, an outer
 * selector that starts with a sign has no place.
 *
 * @param rule - The rule with one child
 * @param child - The child
 * @returns `true` when one selector can replace the two
 */
function fitsIn(rule: Rule, child: Rule): boolean {
  const outer = singleSelector(rule);
  const inner = singleSelector(child);
  if (!outer || !inner) return false;
  if (!placesParent(inner)) return true;
  return enclosingRule(rule) === null && !outer[0]!.combinator;
}

/**
 * Stylelint rule function for `sass/block-no-redundant-nesting`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that walks rules
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walkRules((rule) => {
      // Sass writes a block comment to the CSS, and it drops a `//` comment.
      const statements = rule.nodes.filter(
        (node) => node.type !== 'comment' || nodeText(node).startsWith('/*'),
      );
      const [child] = statements;
      if (statements.length !== 1 || child!.type !== 'rule') return;
      if (!fitsIn(rule, child as Rule)) return;
      utils.report({
        message: messages.rejected,
        node: child!,
        ...rangeInNode(child!, 0, selectorText(child as Rule).length),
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
