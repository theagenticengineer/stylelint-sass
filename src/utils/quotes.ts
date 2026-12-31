/**
 * The calls of `quote()` and `unquote()`, and the strings that they receive.
 */
import type { Node, Root } from 'postcss';
import type { AnyExpression, FunctionExpression } from 'sass-parser';
import { callReader } from './calls.js';
import { isVariable, walkExpressions } from './expressions.js';
import { startOffset } from './source.js';
import { assignmentsOf } from './variable-values.js';

/** The name of one of the two functions. */
type QuoteFunction = 'quote' | 'unquote';

/** A string with quotes or a string without quotes. */
type StringForm = 'quoted' | 'unquoted';

/** The form of the string that each function returns. */
const RESULT: ReadonlyMap<string, StringForm> = new Map([
  ['quote', 'quoted'],
  ['unquote', 'unquoted'],
]);

/** A call whose argument already has the form that the function returns. */
export interface RedundantCall {
  /** The statement that holds the call. */
  node: Node;
  /** The name as the author wrote it, with its namespace: `string.quote`. */
  name: string;
  /** The index of the name in the text of the statement. */
  index: number;
}

/**
 * Walks the calls of `quote()` with a quoted string, or of `unquote()` with an unquoted one. Sass
 * returns such a string as it is.
 *
 * The form of an argument is known for a string, a sum that starts with a known string, a call of
 * the two functions, and a variable whose assignments all have one form. A call that a function of
 * the file answers stays out.
 *
 * @param root - The root of the sass-parser tree
 * @param wanted - The function to look for: `quote` or `unquote`
 * @param callback - Called with each call
 *
 * @example
 * ```ts
 * // $family: string.quote("Open Sans")
 * walkRedundantCalls(root, 'quote', ({ name }) => {
 *   name; // 'string.quote'
 * });
 * ```
 */
export function walkRedundantCalls(
  root: Root,
  wanted: QuoteFunction,
  callback: (call: RedundantCall) => void,
): void {
  const readCall = callReader(root);

  /**
   * Tells which form the string of an expression has.
   *
   * @param expression - The expression that gives the string
   * @param place - The statement that reads a variable, or `undefined` to leave variables unknown
   * @returns The form, or `undefined` when Sass knows it at run time alone
   */
  const formOf = (expression: AnyExpression, place?: Node): StringForm | undefined => {
    if (expression.sassType === 'string') return expression.quotes ? 'quoted' : 'unquoted';
    if (expression.sassType === 'parenthesized') return formOf(expression.inParens, place);
    // The left string decides on the quotes of a sum.
    if (expression.sassType === 'binary-operation') {
      return expression.operator === '+' ? formOf(expression.left, place) : undefined;
    }
    if (isVariable(expression)) {
      if (!place || expression.namespace) return undefined;
      const forms = assignmentsOf(place, expression.variableName).map((assignment) =>
        // A configuration can replace a value with `!default`.
        assignment.guarded ? undefined : formOf(assignment.expression),
      );
      return forms.every((form) => form === forms[0]) ? forms[0] : undefined;
    }
    return RESULT.get(readCall(expression)?.name ?? '');
  };

  root.walk((node) => {
    walkExpressions(node, (expression) => {
      if (readCall(expression)?.name !== wanted) return;
      const { name, namespace, arguments: list } = expression as FunctionExpression;
      const argument = list.nodes[0]?.value;
      if (!argument || formOf(argument, node) !== RESULT.get(wanted)) return;
      callback({
        node,
        name: namespace ? `${namespace}.${name}` : name,
        index: expression.source!.start!.offset - startOffset(node),
      });
    });
  });
}
