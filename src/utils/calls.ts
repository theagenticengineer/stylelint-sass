/**
 * The Sass function that a call runs.
 */
import type { AtRule, Root } from 'postcss';
import type { AnyExpression, FunctionExpression } from 'sass-parser';
import { builtInModuleOf, loadedModules } from './modules.js';

/** A call of a function that Sass defines, or of a CSS function. */
export interface FunctionCall {
  /** The name of the function, with hyphens and without its namespace. */
  name: string;
  /** The name with its namespace: `string.quote`. */
  fullName: string;
  /** The `sass:` module, such as `color`. A global function and a CSS function have none. */
  module: string | undefined;
  /** The call in the sass-parser tree. */
  expression: FunctionExpression;
}

/**
 * Lists the functions that a file defines.
 *
 * @param root - The root of the sass-parser tree
 * @returns The names, with hyphens
 *
 * @example
 * ```ts
 * // @function my_gap($n)
 * ownFunctions(root).has('my-gap'); // true
 * ```
 */
export function ownFunctions(root: Root): ReadonlySet<string> {
  const names = new Set<string>();
  root.walkAtRules('function', (rule) => {
    // sass-parser writes this name with `-` for each `_` too.
    names.add((rule as AtRule & { functionName: string }).functionName);
  });
  return names;
}

/**
 * Prepares the reading of the calls of a file. The answer for an expression is `undefined` when
 * it is no call, and when a function of the file or a module of the project answers the call.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that reads one expression
 *
 * @example
 * ```ts
 * // @use "sass:color" as c
 * // $a: c.red($b)
 * callReader(root)(expression); // { name: 'red', fullName: 'c.red', module: 'color', expression }
 * ```
 */
export function callReader(root: Root): (expression: AnyExpression) => FunctionCall | undefined {
  const modules = loadedModules(root);
  const own = ownFunctions(root);
  return (expression) => {
    if (expression.sassType !== 'function-call') return undefined;
    // sass-parser writes the name with `-` for each `_`.
    const { name, namespace } = expression;
    if (namespace) {
      const url = modules.namespaces.get(namespace);
      if (!url?.startsWith('sass:')) return undefined;
      return { name, fullName: `${namespace}.${name}`, module: url.slice(5), expression };
    }
    if (own.has(name)) return undefined;
    return { name, fullName: name, module: builtInModuleOf(name, modules), expression };
  };
}

/** The arguments of a call, or of an include. */
export interface Arguments {
  /** Each argument, in source order. */
  nodes: readonly { name?: string; value?: AnyExpression }[];
}

/**
 * Finds an argument by its name or by its position.
 *
 * @param args - The arguments of a call or of an include
 * @param name - The name of the parameter, without `$`
 * @param position - The position of the parameter, from 0
 * @returns The value, or `undefined` when the call leaves the argument out
 *
 * @example
 * ```ts
 * // meta.load-css("card", $with: (gap: 8px))
 * argumentOf(rule.arguments, 'with', 1); // the map
 * ```
 */
export function argumentOf(
  args: Arguments | undefined,
  name: string,
  position: number,
): AnyExpression | undefined {
  const nodes = args?.nodes ?? [];
  const named = nodes.find((argument) => argument.name === name);
  if (named) return named.value;
  const placed = nodes[position];
  return placed?.name ? undefined : placed?.value;
}
