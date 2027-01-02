/**
 * Rule: `sass/at-rule-conditional-no-parentheses`
 *
 * Disallow the parentheses that the condition of `@if`, `@else if` and `@while` works without.
 *
 * @example
 * ```sass
 * // BAD
 * @if ($wide == true)
 *   width: 100%
 *
 * // GOOD
 * @if $wide == true
 *   width: 100%
 * ```
 */
import type { Node } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { clauseRange } from '../../utils/clauses.js';
import { walkExpressions } from '../../utils/expressions.js';
import { hasLineBreak } from '../../utils/lines.js';
import { isOperation } from '../../utils/operators.js';
import { nodeText, rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-rule-conditional-no-parentheses';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-rule-conditional-no-parentheses.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected parentheses in the condition',
});

/** The conditions of the sass-parser tree. The tree of another parser has none. */
interface Conditional {
  ifCondition?: AnyExpression;
  elseCondition?: AnyExpression;
  whileCondition?: AnyExpression;
}

/** The word between two operands of a condition, or `null` for the whole condition. */
type Logic = 'and' | 'or' | null;

/**
 * Reads the word of an operation.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns `"and"` or `"or"`, and `null` for any other expression
 */
function logicOf(expression: AnyExpression): Logic {
  if (!isOperation(expression)) return null;
  const { operator } = expression;
  return operator === 'and' || operator === 'or' ? operator : null;
}

/**
 * Tells whether a pair of parentheses has a use in its condition:
 *
 * - it makes a list: `(1, 2)`;
 * - it groups `or` inside `and`, or shows the group of `and` inside `or`;
 * - it makes Dart Sass 1 divide: `(1/2)`.
 *
 * @param pair - The parentheses, as an expression
 * @param inner - The expression inside it
 * @param around - The word beside the pair
 * @returns `true` for a pair that stays
 */
function isNeeded(pair: AnyExpression, inner: AnyExpression, around: Logic): boolean {
  if (inner.sassType === 'list' && !inner.brackets) return true;
  const logic = logicOf(inner);
  if (around && logic && logic !== around) return true;
  let divides = false;
  walkExpressions(pair as object as Node, (part) => {
    if (isOperation(part)) divides ||= part.operator === '/';
    else return false;
  });
  return divides;
}

/**
 * Lists the pairs of parentheses that a condition works without: around the whole condition, and
 * around an operand of `and` and `or`.
 *
 * @param condition - The condition of an at-rule
 * @param holdsLines - Tells whether a pair holds several lines together
 * @returns The pairs, in source order
 */
function uselessPairs(
  condition: AnyExpression,
  holdsLines: (pair: AnyExpression) => boolean,
): AnyExpression[] {
  const found: AnyExpression[] = [];
  const open: [AnyExpression, Logic][] = [[condition, null]];
  for (let next = open.pop(); next; next = open.pop()) {
    const [expression, around] = next;
    if (expression.sassType === 'parenthesized') {
      const inner = expression.inParens;
      const stays = holdsLines(expression) || isNeeded(expression, inner, around);
      if (!stays) found.push(expression);
      open.push([inner, stays ? null : around]);
    } else if (isOperation(expression) && logicOf(expression)) {
      const logic = logicOf(expression);
      open.push([expression.right, logic], [expression.left, logic]);
    }
  }
  return found;
}

/**
 * Stylelint rule function for `sass/at-rule-conditional-no-parentheses`.
 *
 * @param primary - `true` to turn the rule on
 * @returns A PostCSS plugin callback that reads each condition
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!isValid) return;

    root.walkAtRules(/^(?:if|else|while)$/, (node) => {
      const { ifCondition, elseCondition, whileCondition } = node as Conditional;
      const condition = ifCondition ?? elseCondition ?? whileCondition;
      if (!condition) return;
      const text = nodeText(node);
      // Dart Sass 2 writes `@elseif` to the CSS with its condition.
      if (elseCondition && /^@elseif/i.test(text.slice(clauseRange(node).index))) return;
      const from = startOffset(node);
      const placeOf = ({ source }: AnyExpression): [number, number] => [
        source!.start!.offset - from,
        source!.end!.offset - from,
      ];
      for (const pair of uselessPairs(condition, (it) =>
        hasLineBreak(text.slice(...placeOf(it))),
      )) {
        utils.report({
          message: messages.rejected,
          node,
          ...rangeInNode(node, ...placeOf(pair)),
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
