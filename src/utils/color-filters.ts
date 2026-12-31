/**
 * The filters of CSS that share a name with a function of `sass:color`. With a number, or with
 * `name=value` for `alpha()`, the function of the module writes the filter. Dart Sass deprecates it
 * there.
 */
import type { Node, Root } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import { argumentOf, callReader, ownFunctions, type FunctionCall } from './calls.js';
import { isVariable } from './expressions.js';
import { hasForeignMembers, loadedModules } from './modules.js';
import { unitReader } from './units.js';
import { assignmentsOf } from './variable-values.js';

/** The functions that write a filter with a number. */
const NUMBER_FILTERS: ReadonlySet<string> = new Set(['grayscale', 'invert', 'opacity']);

/**
 * Prepares the reading of the filters that a file writes through `sass:color`.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that gives the advice for one call: the end of a message, after the name of
 * the call. The answer is `undefined` for a call that takes a color
 *
 * @example
 * ```ts
 * // filter: color.invert(50%)
 * filterReader(root)(call, decl); // "Use the CSS filter 'invert(<amount>)' instead"
 * ```
 */
export function filterReader(
  root: Root,
): (call: FunctionCall | undefined, place: Node) => string | undefined {
  const own = ownFunctions(root);
  const modules = loadedModules(root);
  const isAnswered =
    modules.unnamespaced.includes('sass:color') || hasForeignMembers(root, modules);
  const unitOf = unitReader(callReader(root));

  /**
   * Tells whether an expression is a number for sure.
   *
   * @param expression - The first argument of a call
   * @param place - The statement that holds the call
   * @returns `true` for a number, also from a variable that holds one in each assignment
   */
  const isNumber = (expression: AnyExpression, place: Node): boolean => {
    if (unitOf(expression, place) !== undefined) return true;
    if (!isVariable(expression) || expression.namespace) return false;
    const values = assignmentsOf(place, expression.variableName);
    return (
      values.length > 0 &&
      values.every((value) => unitOf(value.expression, value as object as Node) !== undefined)
    );
  };

  return (call, place) => {
    if (call?.module !== 'color') return undefined;
    const { name, expression } = call;
    const argument = argumentOf(expression.arguments, 'color', 0);
    if (!argument) return undefined;
    let form: string | undefined;
    if (name === 'alpha') {
      // `alpha(opacity=50)` is a filter of Internet Explorer.
      const isPair = argument.sassType === 'binary-operation' && argument.operator === '=';
      if (isPair) form = '<name>=<value>';
    } else if (NUMBER_FILTERS.has(name) && isNumber(argument, place)) {
      form = '<amount>';
    }
    if (!form) return undefined;
    // A function of Sass can answer the plain name. An interpolated name is always CSS.
    return isAnswered || own.has(name)
      ? `Write the CSS filter as '#{"${name}"}(${form})' instead`
      : `Use the CSS filter '${name}(${form})' instead`;
  };
}
