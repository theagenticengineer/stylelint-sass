/**
 * Rule: `sass/function-call-no-string-name`
 *
 * Disallow the name of a function in `meta.call()`. Dart Sass 2 asks for the function itself.
 *
 * @example
 * ```sass
 * // BAD
 * $gap: meta.call("double", 4px)
 *
 * // GOOD
 * $gap: meta.call(meta.get-function("double"), 4px)
 * ```
 */
import type { Node } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { argumentOf, callReader } from '../../utils/calls.js';
import { isVariable, walkExpressions } from '../../utils/expressions.js';
import { rangeInNode, startOffset } from '../../utils/source.js';
import { assignmentsOf } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-call-no-string-name';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-call-no-string-name.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) =>
    `Unexpected string as the function of '${name}()'. Use 'meta.get-function()' instead`,
});

/**
 * Tells whether an expression is a string for sure.
 *
 * @param expression - An argument of a call, or a part of one
 * @param place - The statement that holds the expression, or `undefined` to leave variables unknown
 * @returns `true` for a string, a sum, a difference or a slash with a string, and a variable of the
 * file that holds a string in each of its assignments
 */
function isString(expression: AnyExpression, place?: Node): boolean {
  if (expression.sassType === 'parenthesized') return isString(expression.inParens, place);
  if (expression.sassType === 'binary-operation') {
    const { left, right, operator } = expression;
    // `or` gives its left side when that one is a string, and `and` its right side then.
    if (operator === 'or') return isString(left, place);
    if (operator === 'and') return isString(right, place);
    return '+-/'.includes(operator) && (isString(left, place) || isString(right, place));
  }
  if (!isVariable(expression)) return expression.sassType === 'string';
  if (!place || expression.namespace) return false;
  const assignments = assignmentsOf(place, expression.variableName);
  return (
    assignments.length > 0 && assignments.every((assignment) => isString(assignment.expression))
  );
}

/**
 * Stylelint rule function for `sass/function-call-no-string-name`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `meta.call()`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const readCall = callReader(root);
    root.walk((node) => {
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        if (call?.name !== 'call') return;
        const called = argumentOf(call.expression.arguments, 'function', 0);
        if (!called || !isString(called, node)) return;
        const { start, end } = called.source!;
        const from = startOffset(node);
        utils.report({
          message: messages.rejected(call.fullName),
          node,
          ...rangeInNode(node, start!.offset - from, end!.offset - from),
          result,
          ruleName,
        });
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
