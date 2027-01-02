/**
 * The modules that a file loads with `@use`, and the functions that Sass defines.
 */
import type { AtRule, Root } from 'postcss';
import type { UseRule } from 'sass-parser';

/** The functions of each `sass:` module, by the name of the module. */
const MODULE_FUNCTIONS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries({
    color:
      'adjust adjust-hue alpha blackness blue change channel complement darken desaturate ' +
      'fade-in fade-out grayscale green hue hwb ie-hex-str invert is-in-gamut is-legacy ' +
      'is-missing is-powerless lighten lightness mix opacify opacity red same saturate ' +
      'saturation scale space to-gamut to-space transparentize whiteness',
    list: 'append index is-bracketed join length nth separator set-nth slash zip',
    map: 'deep-merge deep-remove get has-key keys merge remove set values',
    math:
      'abs acos asin atan atan2 ceil clamp compatible cos div floor hypot is-unitless log max ' +
      'min percentage pow random round sin sqrt tan unit',
    meta:
      'accepts-content calc-args calc-name call content-exists feature-exists function-exists ' +
      'get-function get-mixin get-module global-variable-exists inspect keywords load ' +
      'mixin-exists module-functions module-mixins module-variables type-of variable-exists',
    selector: 'append extend is-superselector nest parse replace simple-selectors unify',
    string: 'index insert length quote slice split to-lower-case to-upper-case unique-id unquote',
  }).map(([name, functions]) => [name, new Set(functions.split(' '))]),
);

/**
 * The Sass functions that need no module, without the names that CSS defines too. Dart Sass 1 has them
 * all. Dart Sass 2 removed `feature-exists()` and the functions for one channel of a color, such as
 * `darken()`, and `sass/no-global-function-names` reports a call of them. CSS reads
 * `abs`, `alpha`, `grayscale`, `hsl`, `if`, `invert`, `max`, `min`, `opacity`, `random`, `rgb`,
 * `round` and `saturate`.
 */
const GLOBAL_FUNCTIONS: ReadonlySet<string> = new Set(
  (
    'adjust-color adjust-hue blue change-color complement darken desaturate fade-in fade-out ' +
    'green hue ie-hex-str lighten lightness mix opacify red saturation scale-color ' +
    'transparentize ' +
    'append index is-bracketed join length list-separator nth set-nth zip ' +
    'map-get map-has-key map-keys map-merge map-remove map-values ' +
    'ceil comparable floor percentage unit unitless ' +
    'call content-exists feature-exists function-exists get-function get-mixin get-module ' +
    'global-variable-exists inspect keywords load mixin-exists module-functions module-mixins ' +
    'module-variables type-of variable-exists ' +
    'is-superselector selector-append selector-extend selector-nest selector-parse ' +
    'selector-replace selector-unify simple-selectors ' +
    'quote str-index str-insert str-length str-slice to-lower-case to-upper-case unique-id ' +
    'unquote'
  ).split(' '),
);

/**
 * CSS functions that share their name with a function of a `sass:` module. A call with no
 * namespace is CSS.
 */
const ALSO_CSS: ReadonlySet<string> = new Set(
  (
    'abs acos alpha asin atan atan2 clamp cos grayscale hwb hypot invert log max min opacity ' +
    'pow random round saturate scale sin sqrt tan'
  ).split(' '),
);

/**
 * Writes a Sass name with `-` for each `_`. Sass reads both as one character.
 *
 * @param name - The name of a function, a variable or a module
 * @returns The name with hyphens alone
 *
 * @example
 * ```ts
 * sassName('map_get'); // 'map-get'
 * ```
 */
export const sassName = (name: string): string => name.replaceAll('_', '-');

/** The modules that a file loads with `@use`. */
export interface LoadedModules {
  /**
   * The URL of each module with a namespace, by the namespace as the author writes it. Sass keeps
   * `_` and `-` apart there: `@use "a" as b_c` gives no module `b-c`.
   */
  namespaces: ReadonlyMap<string, string>;
  /** The URL of each module that `as *` loads. */
  unnamespaced: readonly string[];
}

/**
 * Reads the `@use` rules of a file. The namespace is the alias after `as`, or the last part of
 * the URL: `math` for `sass:math`, `card` for `ui/_card.sass`.
 *
 * @param root - The root of the sass-parser tree
 * @returns The namespaces, and the modules that `as *` loads
 *
 * @example
 * ```ts
 * // @use "sass:math" as m
 * loadedModules(root).namespaces.get('m'); // 'sass:math'
 * ```
 */
export function loadedModules(root: Root): LoadedModules {
  const namespaces = new Map<string, string>();
  const unnamespaced: string[] = [];
  for (const node of root.nodes) {
    const { sassType, namespace, useUrl } = node as unknown as UseRule;
    if (sassType !== 'use-rule') continue;
    if (namespace === null) unnamespaced.push(useUrl);
    else namespaces.set(namespace, useUrl);
  }
  return { namespaces, unnamespaced };
}

/**
 * Finds the `sass:` module that gives a function to a file with `as *`.
 *
 * @param name - The name of the function, with hyphens
 * @param modules - The modules of the file
 * @returns The name of the module, such as `color`, or `undefined` when no module has the function
 *
 * @example
 * ```ts
 * // @use "sass:color" as *
 * builtInModuleOf('red', modules); // 'color'
 * ```
 */
export function builtInModuleOf(name: string, modules: LoadedModules): string | undefined {
  return modules.unnamespaced
    .filter((url) => url.startsWith('sass:'))
    .map((url) => url.slice(5))
    .find((module) => MODULE_FUNCTIONS.get(module)?.has(name));
}

/**
 * Tells whether a call in a text names a Sass function. The answer is `true` for:
 *
 * - a call with the namespace of a loaded module: `config.gap()`;
 * - a function of a `sass:` module under the name of the module, also with no `@use`:
 *   `math.div()`;
 * - a global Sass function that CSS does not define: `darken()`;
 * - a function of a `sass:` module that `as *` loads, when CSS does not define it: `div()`.
 *
 * @param name - The name before the `(`, with its namespace
 * @param modules - The modules of the file
 * @returns `true` for a Sass function
 *
 * @example
 * ```ts
 * isSassFunction('math.div', modules); // true
 * isSassFunction('min', modules); // false: CSS has `min()`
 * ```
 */
export function isSassFunction(name: string, modules: LoadedModules): boolean {
  const written = sassName(name);
  const dot = written.indexOf('.');
  if (dot !== -1) {
    const namespace = name.slice(0, dot);
    if (modules.namespaces.has(namespace)) return true;
    return MODULE_FUNCTIONS.get(namespace)?.has(written.slice(dot + 1)) ?? false;
  }
  if (GLOBAL_FUNCTIONS.has(written)) return true;
  if (ALSO_CSS.has(written)) return false;
  return builtInModuleOf(written, modules) !== undefined;
}

/** The global Sass functions whose name CSS has too. */
const GLOBAL_AND_CSS: ReadonlySet<string> = new Set(
  'abs alpha grayscale hsl hsla hwb if invert max min opacity random rgb rgba round saturate'.split(
    ' ',
  ),
);

/**
 * Tells whether Sass defines a function that a file calls with no namespace: a global function,
 * or a function of a `sass:` module that `as *` loads. A name that CSS has too counts, so this is
 * the question "does Sass know this name", and {@link isSassFunction} is the question "is this
 * text a Sass call for sure".
 *
 * @param name - The name before the `(`
 * @param modules - The modules of the file
 * @returns `true` for a function of Sass
 *
 * @example
 * ```ts
 * isGlobalFunction('min', modules); // true
 * isGlobalFunction('clac', modules); // false
 * ```
 */
export function isGlobalFunction(name: string, modules: LoadedModules): boolean {
  const written = sassName(name);
  return (
    GLOBAL_FUNCTIONS.has(written) ||
    GLOBAL_AND_CSS.has(written) ||
    builtInModuleOf(written, modules) !== undefined
  );
}

/**
 * Lists each `@import` of a Sass file, at any depth. `@import "a.css"` and `@import url(a)` belong
 * to CSS.
 * A tree of another parser does not tell the two apart, so each `@import` counts there.
 *
 * @param root - The root of the tree
 * @returns The at-rules, in source order
 *
 * @example
 * ```ts
 * // @import "card"
 * // @import "card.css"
 * sassImports(root).length; // 1
 * ```
 */
export function sassImports(root: Root): AtRule[] {
  const found: AtRule[] = [];
  root.walkAtRules('import', (atRule) => {
    const { imports } = atRule as AtRule & { imports?: { nodes: { sassType: string }[] } };
    if (!imports || imports.nodes.some(({ sassType }) => sassType === 'dynamic-import'))
      found.push(atRule);
  });
  return found;
}

/**
 * Tells whether a file loads a Sass file with `@import`. See {@link sassImports}.
 *
 * @param root - The root of the tree
 * @returns `true` for an `@import` of a Sass file
 *
 * @example
 * ```ts
 * // @import "card"
 * hasSassImport(root); // true
 * ```
 */
export function hasSassImport(root: Root): boolean {
  return sassImports(root).length > 0;
}

/**
 * Tells whether a file loads members with no namespace from a file that a rule cannot read.
 *
 * @param root - The root of the sass-parser tree
 * @param modules - The modules of the file
 * @returns `true` for `as *` on a module of a project, and for `@import` of a Sass file
 *
 * @example
 * ```ts
 * // @use "helpers" as *
 * hasForeignMembers(root, loadedModules(root)); // true
 * ```
 */
export function hasForeignMembers(root: Root, { unnamespaced }: LoadedModules): boolean {
  if (unnamespaced.some((url) => !url.startsWith('sass:'))) return true;
  return hasSassImport(root);
}
