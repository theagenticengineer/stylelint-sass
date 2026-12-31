/**
 * Rule: `sass/at-if-no-null`
 *
 * Disallow explicit `null` comparisons in the conditions of `@if` and `@else if`.
 * A condition is false for `null`, so `@if $x` takes the place of `@if $x != null`, and
 * `@if not $x` takes the place of `@if $x == null`. The two differ for `false` alone.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule
 * .card
 *   @if $x != null
 *     color: red
 *
 * // GOOD: false for `null` too
 * .card
 *   @if $x
 *     color: red
 * ```
 */
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { clauseRange } from '../../utils/clauses.js';
import { walkExpressions } from '../../utils/expressions.js';
import { isOperation } from '../../utils/operators.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-if-no-null';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-if-no-null.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected null comparison. Use Sass truthiness instead',
});

/**
 * Tells whether an expression compares a value with `null`.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns `true` for `$x == null`, `$x != null`, and the same with `null` first
 */
function isNullComparison(expression: AnyExpression): boolean {
  if (!isOperation(expression)) return false;
  const { left, operator, right } = expression;
  return (
    (operator === '==' || operator === '!=') &&
    (left.sassType === 'null' || right.sassType === 'null')
  );
}

/**
 * Stylelint rule function for `sass/at-if-no-null`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that walks the clauses of each `@if` chain
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!validOptions) return;

    root.walkAtRules(/^(?:if|else)$/, (node) => {
      let found = false;
      walkExpressions(node, (expression) => {
        found ||= isNullComparison(expression);
      });
      if (!found) return;
      const { index, endIndex } = clauseRange(node);
      utils.report({
        message: messages.rejected,
        node,
        ...rangeInNode(node, index, endIndex),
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
