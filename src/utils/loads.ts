/**
 * The files that a stylesheet loads: `@use`, `@forward`, `@import` of a Sass file, and
 * `meta.load-css()`.
 */
import type { AtRule, Node, Root } from 'postcss';
import type { AnyExpression, StringExpression } from 'sass-parser';
import { argumentOf, callReader, type Arguments } from './calls.js';
import { walkExpressions, withoutParentheses } from './expressions.js';
import { loadedModules, type LoadedModules } from './modules.js';
import { nodeText, withoutCommentText } from './source.js';

/** One URL that a stylesheet loads. */
export interface Load {
  /** The construct that loads the file. */
  kind: 'use' | 'forward' | 'import' | 'load-css';
  /** The at-rule that holds the URL. */
  node: AtRule;
  /** The URL as the author wrote it, without quotes. */
  url: string;
  /** The index of the URL in the text of the at-rule. */
  index: number;
  /** The index after the URL. */
  endIndex: number;
}

/** A string in quotes. */
const STRING = /(["'])(?:\\.|(?!\1)[^\\])*\1/s;

/** What sass-parser gives to an at-rule that loads files. */
export interface LoadRule extends AtRule {
  sassType?: string;
  imports?: { nodes: { sassType: string; source?: AtRule['source'] }[] };
  includeName?: string;
  namespace?: string;
  arguments?: Arguments;
}

/**
 * Finds the URL argument of a mixin call when it is a plain string.
 *
 * @param rule - An include of `meta.load-css()`
 * @returns The string, or `undefined` when Sass computes the URL
 */
function urlArgument(rule: LoadRule): StringExpression | undefined {
  const value = argumentOf(rule.arguments, 'url', 0);
  return value?.sassType === 'string' ? value : undefined;
}

/**
 * Tells whether an include calls `load-css()` of `sass:meta`.
 *
 * @param rule - An at-rule of the sass-parser tree
 * @param modules - The modules of the file
 * @returns `true` for `meta.load-css()`, also under an alias
 *
 * @example
 * ```ts
 * // +meta.load-css("card")
 * isLoadCss(rule, loadedModules(root)); // true
 * ```
 */
export function isLoadCss(rule: LoadRule, modules: LoadedModules): boolean {
  if (rule.includeName !== 'load-css') return false;
  return rule.namespace
    ? modules.namespaces.get(rule.namespace) === 'sass:meta'
    : modules.unnamespaced.includes('sass:meta');
}

/**
 * Lists the URLs that a file loads. A CSS `@import`, such as `@import "a.css"` or `url(a)`, loads
 * nothing at compile time. A URL that Sass computes stays out.
 *
 * @param root - The root of the sass-parser tree
 * @param escapes - `true` to list a URL with an escape too, as the author wrote it
 * @returns The loads in source order
 *
 * @example
 * ```ts
 * // @use "ui/_card" as c
 * loadsOf(root); // [{ kind: 'use', url: 'ui/_card', index: 6, endIndex: 14, node }]
 * ```
 */
export function loadsOf(root: Root, escapes = false): Load[] {
  const modules = loadedModules(root);
  const loads: Load[] = [];
  root.walkAtRules((node) => {
    const rule = node as LoadRule;
    const text = nodeText(node);
    const from = node.source?.start?.offset ?? 0;

    /**
     * Adds a URL. An escape can stand for any character, so it needs a caller that decodes it.
     *
     * @param kind - The construct
     * @param index - The index of the URL, or of the quote before it
     * @param endIndex - The index after the URL, or after the quote
     */
    const add = (kind: Load['kind'], index: number, endIndex: number): void => {
      const quote = /["']/.test(text[index] ?? '') ? 1 : 0;
      const url = text.slice(index + quote, endIndex - quote);
      if (url.includes('#{') || (!escapes && url.includes('\\'))) return;
      loads.push({ kind, node, url, index: index + quote, endIndex: endIndex - quote });
    };

    if (rule.sassType === 'use-rule' || rule.sassType === 'forward-rule') {
      // Sass accepts `@use` and `@forward` with a URL in quotes alone.
      const { 0: string, index } = STRING.exec(withoutCommentText(text))!;
      add(rule.sassType === 'use-rule' ? 'use' : 'forward', index, index + string.length);
    } else if (rule.sassType === 'import-rule') {
      for (const { sassType, source } of rule.imports?.nodes ?? []) {
        if (sassType !== 'dynamic-import') continue;
        add('import', source!.start!.offset - from, source!.end!.offset - from);
      }
    } else if (isLoadCss(rule, modules)) {
      const source = urlArgument(rule)?.source;
      if (source) add('load-css', source.start!.offset - from, source.end!.offset - from);
    }
  });
  return loads;
}

/** A key of the map that configures a module. */
export interface ConfigurationKey {
  /** The mixin or the function that loads the module, as the author wrote it: `meta.load-css`. */
  caller: string;
  /** The key, without the parentheses around it. */
  key: AnyExpression;
}

/**
 * Prepares the reading of the maps that configure a module: the argument `$with` of
 * `meta.load-css()` and of `meta.load()`. A map in a variable stays out.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that lists the keys in one statement
 *
 * @example
 * ```ts
 * // +meta.load-css("card", $with: ("gap": 8px))
 * configurationReader(root)(rule); // [{ caller: 'meta.load-css', key }]
 * ```
 */
export function configurationReader(root: Root): (node: Node) => ConfigurationKey[] {
  const modules = loadedModules(root);
  const readCall = callReader(root);
  return (node) => {
    const keys: ConfigurationKey[] = [];
    const add = (caller: string, args: Arguments | undefined): void => {
      const argument = argumentOf(args, 'with', 1);
      const map = argument && withoutParentheses(argument);
      if (map?.sassType !== 'map') return;
      keys.push(...map.nodes.map(({ key }) => ({ caller, key: withoutParentheses(key) })));
    };
    const rule = node as LoadRule;
    if (node.type === 'atrule' && isLoadCss(rule, modules)) {
      add(rule.namespace ? `${rule.namespace}.load-css` : 'load-css', rule.arguments);
    }
    walkExpressions(node, (expression) => {
      const call = readCall(expression);
      if (call?.name === 'load') add(call.fullName, call.expression.arguments);
    });
    return keys;
  };
}

/**
 * Names the construct of a load for a message.
 *
 * @param kind - The construct that loads the file
 * @returns The spelling in a stylesheet, such as `@use` or `meta.load-css()`
 *
 * @example
 * ```ts
 * loadName('load-css'); // 'meta.load-css()'
 * ```
 */
export const loadName = (kind: Load['kind']): string =>
  kind === 'load-css' ? 'meta.load-css()' : `@${kind}`;

/**
 * Reads the part of a URL that is the path of a file.
 *
 * @param url - A URL of a load
 * @returns The whole URL when it has no scheme, the path inside the package for `pkg:`, and
 * `null` for another scheme and for a package with no path
 *
 * @example
 * ```ts
 * filePartOf('pkg:lib/ui/_card'); // 'ui/_card'
 * filePartOf('sass:math'); // null
 * ```
 */
export function filePartOf(url: string): string | null {
  const inPackage = /^pkg:(?:@[^/]+\/)?[^/@][^/]*\/(.+)$/.exec(url);
  if (inPackage) return inPackage[1]!;
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url) ? null : url;
}
