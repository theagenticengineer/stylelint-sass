/**
 * The names of the parameters that a call fills by position.
 */
import type { AtRule, Node, Root } from 'postcss';
import type { ParameterList } from 'sass-parser';
import { hasForeignMembers, loadedModules, sassImports } from './modules.js';

/**
 * The functions of Sass with the same parameters in Dart Sass 1 and 2. Each row: the name with its
 * module, the parameters before a rest parameter, and the old global name when Dart Sass 2 still
 * runs it and CSS has no function with that name.
 *
 * A function such as `math.max()` has a rest parameter alone, so it has no row. Neither has
 * `color.hwb()`, whose first argument can be `$channels` or `$hue`.
 */
const FUNCTIONS: readonly (readonly [name: string, parameters: string, global?: string])[] = [
  ['color.adjust', 'color', 'adjust-color'],
  ['color.alpha', 'color'],
  ['color.blackness', 'color'],
  ['color.blue', 'color'],
  ['color.change', 'color', 'change-color'],
  ['color.channel', 'color channel space'],
  ['color.complement', 'color space', 'complement'],
  ['color.grayscale', 'color'],
  ['color.green', 'color'],
  ['color.hue', 'color'],
  ['color.ie-hex-str', 'color', 'ie-hex-str'],
  ['color.invert', 'color weight space'],
  ['color.is-in-gamut', 'color space'],
  ['color.is-legacy', 'color'],
  ['color.is-missing', 'color channel'],
  ['color.is-powerless', 'color channel space'],
  ['color.lightness', 'color'],
  ['color.mix', 'color1 color2 weight method', 'mix'],
  ['color.opacity', 'color'],
  ['color.red', 'color'],
  ['color.same', 'color1 color2'],
  ['color.saturation', 'color'],
  ['color.scale', 'color', 'scale-color'],
  ['color.space', 'color'],
  ['color.to-gamut', 'color space method'],
  ['color.to-space', 'color space'],
  ['color.whiteness', 'color'],
  ['list.append', 'list val separator', 'append'],
  ['list.index', 'list value', 'index'],
  ['list.is-bracketed', 'list', 'is-bracketed'],
  ['list.join', 'list1 list2 separator bracketed', 'join'],
  ['list.length', 'list', 'length'],
  ['list.nth', 'list n', 'nth'],
  ['list.separator', 'list', 'list-separator'],
  ['list.set-nth', 'list n value', 'set-nth'],
  ['map.deep-merge', 'map1 map2'],
  ['map.deep-remove', 'map key'],
  ['map.get', 'map key', 'map-get'],
  ['map.has-key', 'map key', 'map-has-key'],
  ['map.keys', 'map', 'map-keys'],
  ['map.merge', 'map1 map2', 'map-merge'],
  ['map.remove', 'map key', 'map-remove'],
  ['map.set', 'map key value'],
  ['map.values', 'map', 'map-values'],
  ['math.abs', 'number'],
  ['math.acos', 'number'],
  ['math.asin', 'number'],
  ['math.atan', 'number'],
  ['math.atan2', 'y x'],
  ['math.ceil', 'number', 'ceil'],
  ['math.clamp', 'min number max'],
  ['math.compatible', 'number1 number2', 'comparable'],
  ['math.cos', 'number'],
  ['math.div', 'number1 number2'],
  ['math.floor', 'number', 'floor'],
  ['math.is-unitless', 'number', 'unitless'],
  ['math.log', 'number base'],
  ['math.percentage', 'number', 'percentage'],
  ['math.pow', 'base exponent'],
  ['math.random', 'limit'],
  ['math.round', 'number'],
  ['math.sin', 'number'],
  ['math.sqrt', 'number'],
  ['math.tan', 'number'],
  ['math.unit', 'number', 'unit'],
  ['meta.accepts-content', 'mixin'],
  ['meta.calc-args', 'calc'],
  ['meta.calc-name', 'calc'],
  ['meta.call', 'function', 'call'],
  ['meta.function-exists', 'name module', 'function-exists'],
  ['meta.get-function', 'name css module', 'get-function'],
  ['meta.get-mixin', 'name module', 'get-mixin'],
  ['meta.get-module', 'module', 'get-module'],
  ['meta.global-variable-exists', 'name module', 'global-variable-exists'],
  ['meta.inspect', 'value', 'inspect'],
  ['meta.keywords', 'args', 'keywords'],
  ['meta.load', 'url with', 'load'],
  ['meta.mixin-exists', 'name module', 'mixin-exists'],
  ['meta.module-functions', 'module', 'module-functions'],
  ['meta.module-mixins', 'module', 'module-mixins'],
  ['meta.module-variables', 'module', 'module-variables'],
  ['meta.type-of', 'value', 'type-of'],
  ['meta.variable-exists', 'name', 'variable-exists'],
  ['selector.extend', 'selector extendee extender', 'selector-extend'],
  ['selector.is-superselector', 'super sub', 'is-superselector'],
  ['selector.parse', 'selector', 'selector-parse'],
  ['selector.replace', 'selector original replacement', 'selector-replace'],
  ['selector.simple-selectors', 'selector', 'simple-selectors'],
  ['selector.unify', 'selector1 selector2', 'selector-unify'],
  ['string.index', 'string substring', 'str-index'],
  ['string.insert', 'string insert index', 'str-insert'],
  ['string.length', 'string', 'str-length'],
  ['string.quote', 'string', 'quote'],
  ['string.slice', 'string start-at end-at', 'str-slice'],
  ['string.split', 'string separator limit'],
  ['string.to-lower-case', 'string', 'to-lower-case'],
  ['string.to-upper-case', 'string', 'to-upper-case'],
  ['string.unquote', 'string', 'unquote'],
];

/**
 * The parameters of each function of Sass, without a rest parameter. A name with a module, such as
 * `math.div`, is a member of the module, and a name alone, such as `map-get`, is a global function.
 */
export const FUNCTION_PARAMETERS: ReadonlyMap<string, readonly string[]> = new Map(
  FUNCTIONS.flatMap(([name, parameters, global]) =>
    (global ? [name, global] : [name]).map((key): [string, string[]] => [
      key,
      parameters.split(' '),
    ]),
  ),
);

/** The parameters of each mixin of Sass, without a rest parameter. */
export const MIXIN_PARAMETERS: ReadonlyMap<string, readonly string[]> = new Map([
  ['meta.apply', ['mixin']],
  ['meta.load-css', ['url', 'with']],
]);

/** A call, as {@link parameterReader} needs it. */
export interface CalledName {
  /** The name with hyphens and without its namespace. */
  name: string;
  /** The namespace as the author writes it, when the call has one. */
  namespace?: string;
  /** The statement that holds the call. */
  node: Node;
}

/** What {@link parameterReader} knows about a call. */
export interface KnownMember {
  /** The names of the parameters before a rest parameter, in order. */
  parameters: readonly string[];
  /** The name with the module of Sass that answers the call, such as `math.div`. */
  builtIn?: string;
}

/** The definition of a mixin or of a function in the sass-parser tree. */
type Definition = AtRule & {
  /** The name of a function, with hyphens. */
  functionName?: string;
  /** The name of a mixin, with hyphens. */
  mixinName?: string;
  parameters?: ParameterList;
};

/**
 * Prepares the reading of the parameters of the mixins or the functions that a file calls.
 *
 * The answer is `undefined` where another definition can answer the call: one in another file, one
 * of two in this file, one in a block, one below the call, and one that an `@import` below the
 * definition brings.
 *
 * @param root - The root of the sass-parser tree
 * @param kind - The kind of the members
 * @returns A function that gives the parameters of a call
 *
 * @example
 * ```ts
 * // @function gap($n, $unit: 1px, $rest...)
 * // $a: gap(2)
 * parameterReader(root, 'function')({ name: 'gap', node }); // { parameters: ['n', 'unit'] }
 * ```
 */
export function parameterReader(
  root: Root,
  kind: 'function' | 'mixin',
): (call: CalledName) => KnownMember | undefined {
  const modules = loadedModules(root);
  const isForeign = hasForeignMembers(root, modules);
  const builtIn = kind === 'mixin' ? MIXIN_PARAMETERS : FUNCTION_PARAMETERS;
  const offsetOf = (node: Node): number => node.source?.start?.offset ?? 0;
  const lastImport = Math.max(...sassImports(root).map(offsetOf), -1);

  const definitions = new Map<string, Definition[]>();
  root.walkAtRules(kind, (rule: Definition) => {
    const name = rule.functionName ?? rule.mixinName ?? '';
    definitions.set(name, [...(definitions.get(name) ?? []), rule]);
  });

  /**
   * Reads the table of the built-in members.
   *
   * @param names - The names that the member can have, the first choice first
   * @returns The member of the first name in the table
   */
  const memberOf = (names: readonly string[]): KnownMember | undefined => {
    const known = names.find((name) => builtIn.has(name));
    return known ? { parameters: builtIn.get(known)!, builtIn: known } : undefined;
  };
  const inModule = (url: string, name: string): string => url.replace(/^sass:/, '') + `.${name}`;

  return ({ name, namespace, node }) => {
    if (namespace) {
      const url = modules.namespaces.get(namespace);
      return url?.startsWith('sass:') ? memberOf([inModule(url, name)]) : undefined;
    }
    const [definition, another] = definitions.get(name) ?? [];
    if (definition) {
      const offset = offsetOf(definition);
      if (another || definition.parent !== root) return undefined;
      if (offset >= offsetOf(node) || offset < lastImport) return undefined;
      const parameters = definition.parameters?.nodes ?? [];
      return {
        parameters: parameters.filter(({ rest }) => !rest).map((parameter) => parameter.name),
      };
    }
    // With `as *` of another file, that file can define the name.
    if (isForeign) return undefined;
    return memberOf([...modules.unnamespaced.map((url) => inModule(url, name)), name]);
  };
}
