/**
 * The Sass function that a call runs.
 */
import type { AtRule, ChildNode, Root } from 'postcss';
import type { AnyExpression, FunctionExpression } from 'sass-parser';
import { walkExpressions } from './expressions.js';
import { builtInModuleOf, loadedModules } from './modules.js';
import { rawText } from './raw-text.js';
import { nodeText, startOffset } from './source.js';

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

/** The name of a call at the start of an expression, with its namespace. */
const CALL_NAME = /^[\p{L}\p{N}_.-]+(?=\()/u;

/** A call in a raw text. A name after a dot is a part of `progid:` in an old filter. */
const RAW_CALL = /(?<![\p{L}\p{N}_.-])[a-z_-][\w-]*(?=\()/giu;

/** The start of a `url()`. */
const URL_START = /(?<![\w-])url\(/gi;

/**
 * Hides the content of each `url()`, which is no CSS value. It can hold parentheses, at any depth.
 *
 * @param text - A raw text with its strings hidden
 * @returns The text with spaces in place of each content, and the same length
 *
 * @example
 * ```ts
 * withoutUrls('f(url(a[b), 2)'); // 'f(url(   ), 2)'
 * ```
 */
export function withoutUrls(text: string): string {
  let hidden = '';
  for (const { 0: start, index } of text.matchAll(URL_START)) {
    const from = index + start.length;
    if (from < hidden.length) continue;
    let end = from;
    for (let depth = 1; end < text.length; end++) {
      if (text[end] === '(') depth++;
      else if (text[end] === ')' && --depth === 0) break;
    }
    hidden += text.slice(hidden.length, from) + ' '.repeat(end - from);
  }
  return hidden + text.slice(hidden.length);
}

/** A function call as the author wrote it. */
export interface WrittenCall {
  /** The statement that holds the call. */
  node: ChildNode;
  /** The name as the author wrote it, with its namespace. */
  name: string;
  /** The index of the name in the text of the statement. */
  index: number;
  /** `true` in a text that Sass writes as it is, such as the value of a custom property. */
  isText: boolean;
  /** The call in the sass-parser tree, outside such a text. */
  expression?: FunctionExpression;
}

/**
 * Lists the function calls of a file, also in the interpolation of a `/* *\/` comment.
 *
 * @param root - The root of the sass-parser tree
 * @returns The calls, statement by statement
 *
 * @example
 * ```ts
 * // width: math.div($a, 2)
 * writtenCalls(root); // [{ node: decl, name: 'math.div', index: 7, isText: false }]
 * ```
 */
export function writtenCalls(root: Root): WrittenCall[] {
  const calls: WrittenCall[] = [];
  root.walk((node) => {
    if (!node.source?.start) return;
    const text = nodeText(node);
    const start = startOffset(node);
    walkExpressions(node, (expression) => {
      const { source, sassType } = expression;
      if (!source?.start || !source.end) return;
      const index = source.start.offset - start;
      const written = text.slice(index, source.end.offset - start);
      if (sassType === 'function-call') {
        const name = CALL_NAME.exec(written)?.[0];
        if (name) calls.push({ node, name, index, isText: false, expression });
      } else if (sassType === 'string') {
        // `rawText` hides a string in quotes. The value of a custom property, `element()` and
        // `-webkit-calc()` are one text.
        const hidden = withoutUrls(rawText(written));
        for (const { 0: name, index: place } of hidden.matchAll(RAW_CALL)) {
          calls.push({ node, name, index: index + place, isText: true });
        }
      }
    });
  });
  return calls;
}
