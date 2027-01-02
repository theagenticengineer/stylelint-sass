/**
 * Rule: `sass/function-calculation-no-interpolation`
 *
 * Disallow an interpolation that stands for a whole value in a calculation, such as `calc()`.
 *
 * @example
 * ```sass
 * // BAD
 * .a
 *   width: calc(100% - #{$gap})
 *
 * // GOOD
 * .a
 *   width: calc(100% - $gap)
 * ```
 */
import type { AtRule, Node, Root } from 'postcss';
import type { AnyExpression, FunctionExpression, StringExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { ownFunctions } from '../../utils/calls.js';
import { isVariable, walkExpressions, withoutParentheses } from '../../utils/expressions.js';
import { hasForeignMembers, loadedModules } from '../../utils/modules.js';
import { nodeText, rangeInNode, startOffset } from '../../utils/source.js';
import { assignmentReader, type assignmentsOf } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-calculation-no-interpolation';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-calculation-no-interpolation.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, value: string) =>
    `Unexpected interpolation in "${name}()". Write "${value}"`,
  operation: (name: string, value: string) =>
    `Unexpected interpolation in "${name}()". Store "${value}" in a variable`,
});

/** The calculations that no Sass file defines as a function of its own by habit. */
const COMMON = new Set(['calc', 'clamp', 'max', 'min', 'calc-size']);

/**
 * The other calculations. `abs()` is out, because Dart Sass 1 computes a percentage in it and CSS
 * does not.
 */
const MATH = new Set(
  'acos asin atan atan2 cos exp hypot log mod pow rem round sign sin sqrt tan'.split(' '),
);

/** The strategies where Sass and CSS round a negative half to the same number. */
const SAFE_STRATEGY = /^(?:up|down|to-zero)$/;

/** The expressions that compute a value, so a variable has to hold them. */
const OPERATIONS: ReadonlySet<string> = new Set(['binary-operation', 'unary-operation', 'if-expr']);

/** The values that Sass cannot use in a calculation. */
const NO_OPERAND: ReadonlySet<string> = new Set(['list', 'map', 'boolean', 'null', 'color']);

/** A value of a calculation. */
interface Operand {
  /** The expression. */
  expression: AnyExpression;
  /** `true` for the right side of a division. */
  isDivisor: boolean;
}

/**
 * Tells whether an expression is a division.
 *
 * @param expression - A value, in `#{ }` or in a calculation
 * @returns `true` for `$a / 2`
 */
function isDivision(expression: AnyExpression): boolean {
  return expression.sassType === 'binary-operation' && expression.operator === '/';
}

/**
 * Tells whether an operation gives another result for a text than for a number. Dart Sass 1 divides
 * two numbers in `$font: calc($a + 1px)/1.5`, and a text is never equal to a number.
 *
 * @param expression - An expression outside a calculation
 * @returns `true` for a division and a comparison
 */
function readsText(expression: AnyExpression): boolean {
  return (
    expression.sassType === 'binary-operation' && ['/', '==', '!='].includes(expression.operator)
  );
}

/**
 * Writes an expression with `math.div()` for each division, because Dart Sass 2 divides with no
 * slash.
 *
 * @param expression - The expression of an interpolation
 * @param textOf - Gives the text of an expression
 * @returns `math.div($a, 2)` for `$a / 2`, and the text of each other expression
 */
function withDiv(expression: AnyExpression, textOf: (part: AnyExpression) => string): string {
  if (expression.sassType !== 'binary-operation' || !isDivision(expression)) {
    return textOf(expression);
  }
  const sides = [expression.left, expression.right].map((side) =>
    withDiv(withoutParentheses(side), textOf),
  );
  return `math.div(${sides.join(', ')})`;
}

/**
 * Lists the values of a calculation, through its operations and its parentheses.
 *
 * @param expression - An argument of the calculation
 * @param operations - Takes each operation on the way
 * @param isDivisor - `true` for the right side of a division
 * @returns The values, in source order
 */
function operandsOf(
  expression: AnyExpression,
  operations: Set<AnyExpression>,
  isDivisor = false,
): Operand[] {
  if (expression.sassType === 'parenthesized') return operandsOf(expression.inParens, operations);
  if (expression.sassType !== 'binary-operation') return [{ expression, isDivisor }];
  operations.add(expression);
  return [
    ...operandsOf(expression.left, operations),
    ...operandsOf(expression.right, operations, expression.operator === '/'),
  ];
}

/**
 * Finds the expression of a text that is one interpolation and nothing else.
 *
 * @param expression - A value of a calculation
 * @returns The expression in `#{ }`, or `undefined` for `#{$n}px` and each other value
 */
function interpolated(expression: AnyExpression): AnyExpression | undefined {
  if (expression.sassType !== 'string') return undefined;
  const { nodes } = (expression as StringExpression).text;
  const [part] = nodes;
  return nodes.length === 1 && typeof part === 'object'
    ? withoutParentheses(part as AnyExpression)
    : undefined;
}

/**
 * Tells whether the file shows that a calculation cannot read a variable.
 *
 * @param node - The statement that reads the variable
 * @param expression - A value, in `#{ }` or in a calculation
 * @param assignments - Finds the values of a variable of the file
 * @returns `true` for a variable that holds a string in quotes, a list, a map, a color, a boolean
 * or `null`
 */
function holdsOther(
  node: Node,
  expression: AnyExpression,
  assignments: typeof assignmentsOf,
): boolean {
  if (!isVariable(expression) || expression.namespace) return false;
  return assignments(node, expression.variableName).some(({ expression: value }) => {
    const inner = withoutParentheses(value);
    return NO_OPERAND.has(inner.sassType) || Boolean((inner as StringExpression).quotes);
  });
}

/**
 * Tells whether a statement has no place above it for a variable: the default of a parameter can
 * read the parameter before it, `@while` reads its condition in each turn, and the condition after
 * `@else` can need the `@if` above it.
 *
 * @param node - A statement
 * @returns `true` for `@mixin`, `@function`, `@while` and `@else`
 */
function hasNoPlaceAbove(node: Node): boolean {
  return node.type === 'atrule' && /^(?:mixin|function|while|else)$/.test((node as AtRule).name);
}

/**
 * Prepares the question whether a call gives a list with a slash, which Sass stops at in a
 * calculation.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that gives `true` for `list.slash($a, 2)`
 */
function slashReader(root: Root): (expression: AnyExpression) => boolean {
  const { namespaces } = loadedModules(root);
  return (expression) => {
    if (expression.sassType !== 'function-call') return false;
    const { name, namespace } = expression as FunctionExpression;
    return name === 'slash' && namespaces.get(namespace ?? '') === 'sass:list';
  };
}

/**
 * Prepares the question whether Sass computes a call as a calculation.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that reads one call
 */
function calculationReader(root: Root): (call: FunctionExpression) => boolean {
  const own = ownFunctions(root);
  const foreign = hasForeignMembers(root, loadedModules(root));
  return ({ name, namespace, arguments: args }) => {
    if (namespace || own.has(name)) return false;
    const lower = name.toLowerCase();
    if (COMMON.has(lower)) return true;
    if (foreign || !MATH.has(lower)) return false;
    return lower !== 'round' || SAFE_STRATEGY.test(String(args.nodes[0]?.value ?? ''));
  };
}

/**
 * Stylelint rule function for `sass/function-calculation-no-interpolation`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each calculation of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [true],
    });
    if (!validOptions) return;

    const isCalculation = calculationReader(root);
    const isSlashList = slashReader(root);
    const assignments = assignmentReader(root);

    root.walk((node) => {
      if (!node.source?.start) return;
      // A condition of `@supports` asks for the calculation itself.
      if (node.type === 'atrule' && node.name === 'supports') return;
      const text = nodeText(node);
      const start = startOffset(node);
      // sass-parser gives the old `if($a, $b, $c)` no place.
      const textOf = (part: AnyExpression): string => {
        const { start: from, end } = part.source ?? {};
        const written =
          from && end ? text.slice(from.offset - start, end.offset - start) : `${part}`;
        return written.replace(/\s+/g, ' ');
      };
      const calculated = new Set<AnyExpression>();

      walkExpressions(node, (expression) => {
        if (readsText(expression) && !calculated.has(expression)) return false;
        if (expression.sassType !== 'function-call') return undefined;
        const call = expression as FunctionExpression;
        if (!isCalculation(call)) return undefined;

        const values = call.arguments.nodes.flatMap(({ value }) =>
          value ? operandsOf(value, calculated) : [],
        );
        for (const { expression: value, isDivisor } of values) {
          const inner = interpolated(value);
          if (!inner || NO_OPERAND.has(inner.sassType) || inner.sassType === 'string') continue;
          if (holdsOther(node, inner, assignments) || isSlashList(inner)) continue;
          const isQuotient = isDivision(inner);
          if (isDivisor && isQuotient) continue;
          const isOperation = OPERATIONS.has(inner.sassType) && !isQuotient;
          if (isOperation && hasNoPlaceAbove(node)) continue;

          const index = value.source!.start!.offset - start;
          const endIndex = value.source!.end!.offset - start;
          utils.report({
            message: isOperation ? messages.operation : messages.rejected,
            messageArgs: [call.name, withDiv(inner, textOf)],
            node,
            ...rangeInNode(node, index, endIndex),
            result,
            ruleName,
          });
        }
        return undefined;
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
