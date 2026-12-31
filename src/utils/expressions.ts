/**
 * The Sass expressions of a statement.
 *
 * sass-parser gives each statement its own properties for its expressions: `expression`,
 * `ifCondition`, `returnExpression`, `arguments`, `paramsInterpolation` and more. The walk below
 * reaches all of them, in source order:
 *
 * - the value of a declaration and of a Sass variable;
 * - the condition, the list or the value of `@if`, `@else if`, `@while`, `@each`, `@for`,
 *   `@return`, `@debug`, `@warn` and `@error`;
 * - the arguments of `@include` and `@content`, and the defaults of `@mixin` and `@function`;
 * - the values of `with ( )` in `@use` and `@forward`;
 * - each interpolation in a selector, a property name, a value, a string or an at-rule, and the
 *   values that Sass reads in `@media` and `@supports`.
 */
import type { Node } from 'postcss';
import { Expression, type AnyExpression, type VariableExpression } from 'sass-parser';

/** What sass-parser gives to each node, beside the PostCSS fields. */
interface SassNode extends Node {
  /** The kind of the node, such as `variable` or `argument-list`. */
  sassType?: string;
  /** The parts of the node that are no statement. */
  nonStatementChildren?: Iterable<object>;
}

/**
 * Lists the direct parts of a node.
 *
 * @param node - A statement, an expression or a part of one
 * @returns The parts, in source order
 */
function partsOf(node: SassNode): Iterable<object> {
  return node.nonStatementChildren ?? [];
}

/**
 * Walks the Sass expressions of one statement, the outer expression before its parts. The
 * statements inside its block stay out.
 *
 * @param statement - A declaration, a Sass variable, a rule or an at-rule of the sass-parser tree
 * @param callback - Called with each expression. `false` skips the parts of the expression
 *
 * @example
 * ```ts
 * // width: math.div($a, 2)
 * walkExpressions(decl, (expression) => {
 *   expression.sassType; // 'function-call', then 'variable', then 'number'
 * });
 * ```
 */
export function walkExpressions(
  statement: Node,
  callback: (expression: AnyExpression) => false | void,
): void {
  for (const part of partsOf(statement as SassNode)) {
    if (part instanceof Expression && callback(part as object as AnyExpression) === false) continue;
    walkExpressions(part as Node, callback);
  }
}

/**
 * Narrows an expression to a variable, such as `$a` or `config.$a`.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns `true` for a variable
 *
 * @example
 * ```ts
 * if (isVariable(expression)) expression.variableName; // 'a'
 * ```
 */
export function isVariable(expression: AnyExpression): expression is VariableExpression {
  return expression.sassType === 'variable';
}

/**
 * Takes the parentheses around an expression away.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns The expression inside
 *
 * @example
 * ```ts
 * // ((8px))
 * withoutParentheses(expression).sassType; // 'number'
 * ```
 */
export function withoutParentheses(expression: AnyExpression): AnyExpression {
  let inner = expression;
  while (inner.sassType === 'parenthesized') inner = inner.inParens;
  return inner;
}
