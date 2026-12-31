/**
 * Rule: `sass/no-global-function-names`
 *
 * Disallow the global Sass functions. Each one lives in a `sass:` module that a file loads with
 * `@use`, and Dart Sass deprecates the global name.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule
 * .btn
 *   background: darken($primary, 10%)
 * ```
 *
 * @example
 * ```sass
 * // GOOD — namespaced
 * @use "sass:color"
 *
 * .btn
 *   background: color.adjust($primary, $lightness: -10%)
 * ```
 */
import type { AtRule, Node } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { callReader, type FunctionCall } from '../../utils/calls.js';
import { CHANNEL_CALLS } from '../../utils/color-channels.js';
import { isVariable, walkExpressions } from '../../utils/expressions.js';
import { interpolationEnd } from '../../utils/interpolation.js';
import { canHaveUnit, takesSass } from '../../utils/operators.js';
import { nodeText, rangeInNode, withoutCommentText } from '../../utils/source.js';
import { unitReader, type UnitReader } from '../../utils/units.js';
import { assignmentsOf } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/** Fully qualified rule name including the plugin namespace. */
const ruleName = 'sass/no-global-function-names';

/** Rule metadata for documentation linking. */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-global-function-names.md',
};

/**
 * The replacements of each global function, the preferred one first. Dart Sass 2 runs each of them
 * with no warning. CSS has some of the names too, and `runsSass` tells the calls apart.
 */
const REPLACEMENTS: ReadonlyMap<string, readonly string[]> = new Map([
  // `whiteness()` and `blackness()` have no global form.
  ...['red', 'green', 'blue', 'hue', 'saturation', 'lightness', 'alpha', 'opacity'].map(
    (name): [string, string[]] => [name, [CHANNEL_CALLS.get(name)!]],
  ),
  // sass:color
  ['adjust-color', ['color.adjust']],
  ['adjust-hue', ['color.adjust']],
  ['change-color', ['color.change']],
  ['complement', ['color.complement']],
  ['darken', ['color.scale', 'color.adjust']],
  ['desaturate', ['color.scale', 'color.adjust']],
  ['fade-in', ['color.scale', 'color.adjust']],
  ['fade-out', ['color.scale', 'color.adjust']],
  ['grayscale', ['color.grayscale']],
  ['ie-hex-str', ['color.ie-hex-str']],
  ['invert', ['color.invert']],
  ['lighten', ['color.scale', 'color.adjust']],
  ['mix', ['color.mix']],
  ['opacify', ['color.scale', 'color.adjust']],
  ['saturate', ['color.scale', 'color.adjust']],
  ['scale-color', ['color.scale']],
  ['transparentize', ['color.scale', 'color.adjust']],
  // sass:list
  ['append', ['list.append']],
  ['index', ['list.index']],
  ['is-bracketed', ['list.is-bracketed']],
  ['join', ['list.join']],
  ['length', ['list.length']],
  ['list-separator', ['list.separator']],
  ['nth', ['list.nth']],
  ['set-nth', ['list.set-nth']],
  ['zip', ['list.zip']],
  // sass:map
  ['map-get', ['map.get']],
  ['map-has-key', ['map.has-key']],
  ['map-keys', ['map.keys']],
  ['map-merge', ['map.merge']],
  ['map-remove', ['map.remove']],
  ['map-values', ['map.values']],
  // sass:math
  ['abs', ['math.abs']],
  ['ceil', ['math.ceil']],
  ['comparable', ['math.compatible']],
  ['floor', ['math.floor']],
  ['max', ['math.max']],
  ['min', ['math.min']],
  ['percentage', ['math.percentage']],
  ['random', ['math.random']],
  ['round', ['math.round']],
  ['unit', ['math.unit']],
  ['unitless', ['math.is-unitless']],
  // sass:meta
  ['call', ['meta.call']],
  ['content-exists', ['meta.content-exists']],
  ['function-exists', ['meta.function-exists']],
  ['get-function', ['meta.get-function']],
  ['get-mixin', ['meta.get-mixin']],
  ['get-module', ['meta.get-module']],
  ['global-variable-exists', ['meta.global-variable-exists']],
  ['inspect', ['meta.inspect']],
  ['keywords', ['meta.keywords']],
  ['load', ['meta.load']],
  ['mixin-exists', ['meta.mixin-exists']],
  ['module-functions', ['meta.module-functions']],
  ['module-mixins', ['meta.module-mixins']],
  ['module-variables', ['meta.module-variables']],
  ['type-of', ['meta.type-of']],
  ['variable-exists', ['meta.variable-exists']],
  // sass:selector
  ['is-superselector', ['selector.is-superselector']],
  ['selector-append', ['selector.append']],
  ['selector-extend', ['selector.extend']],
  ['selector-nest', ['selector.nest']],
  ['selector-parse', ['selector.parse']],
  ['selector-replace', ['selector.replace']],
  ['selector-unify', ['selector.unify']],
  ['simple-selectors', ['selector.simple-selectors']],
  // sass:string
  ['quote', ['string.quote']],
  ['str-index', ['string.index']],
  ['str-insert', ['string.insert']],
  ['str-length', ['string.length']],
  ['str-slice', ['string.slice']],
  ['to-lower-case', ['string.to-lower-case']],
  ['to-upper-case', ['string.to-upper-case']],
  ['unique-id', ['string.unique-id']],
  ['unquote', ['string.unquote']],
]);

/** The function that Dart Sass 2 removed in each form, and that has no replacement. */
const REMOVED = 'feature-exists';

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, replacement: string) =>
    `Unexpected global function '${name}'. Use '${replacement}' instead`,
  removed: (name: string) => `Unexpected deprecated function '${name}'. Sass has no replacement`,
});

/** The functions that write a color. */
const COLOR_FUNCTION = /^(?:rgba?|hsla?|hwb)$/;

/** Reads the call of an expression. See `callReader`. */
type ReadCall = ReturnType<typeof callReader>;

/**
 * Tells whether an expression is a color: a name, a hex color, a call such as `hsl()`, or a
 * variable of the file that holds one in each assignment.
 *
 * @param expression - The argument of a call
 * @param readCall - Reads a call of the file
 * @param place - The statement that holds the call, or `undefined` to leave variables unknown
 * @returns `true` for a color
 */
function isColor(expression: AnyExpression | undefined, readCall: ReadCall, place?: Node): boolean {
  if (!expression) return false;
  if (expression.sassType === 'parenthesized') return isColor(expression.inParens, readCall, place);
  if (!isVariable(expression)) {
    return expression.sassType === 'color' || COLOR_FUNCTION.test(readCall(expression)?.name ?? '');
  }
  if (!place || expression.namespace) return false;
  const assignments = assignmentsOf(place, expression.variableName);
  return (
    assignments.length > 0 &&
    assignments.every((assignment) => isColor(assignment.expression, readCall))
  );
}

/**
 * Tells whether a call stands in the condition of `@supports`, outside `#{}`. Sass writes the
 * functions of CSS as they are there.
 *
 * @param expression - A call
 * @param place - The statement that holds the call
 * @returns `true` in `@supports (width: round(5.5px))`
 */
function isInSupports(expression: AnyExpression, place: Node): boolean {
  if ((place as AtRule).name !== 'supports') return false;
  const text = withoutCommentText(nodeText(place));
  const index = expression.source!.start!.offset - place.source!.start!.offset;
  let end = 0;
  for (let start = text.indexOf('#{'); start !== -1 && start < index; ) {
    end = interpolationEnd(text, start);
    start = text.indexOf('#{', end);
  }
  return end <= index;
}

/**
 * Tells whether a call runs the global Sass function. CSS has nine of the names too, and Sass
 * decides by the arguments: `invert(red)` is Sass, and `invert(50%)` is CSS.
 *
 * @param call - A call with no namespace
 * @param readCall - Reads a call of the file
 * @param unitOf - Finds the unit of an argument
 * @param place - The statement that holds the call
 * @param checkUnknownUnits - The option
 * @returns `true` for the Sass function
 */
function runsSass(
  { name, expression }: FunctionCall,
  readCall: ReadCall,
  unitOf: UnitReader,
  place: Node,
  checkUnknownUnits: boolean,
): boolean {
  const { nodes } = expression.arguments;
  const first = nodes[0]?.value;
  switch (name) {
    case 'alpha':
      // `alpha(opacity=50)` is a filter of Internet Explorer.
      return !(first?.sassType === 'binary-operation' && first.operator === '=');
    case 'saturate':
      return nodes.length > 1;
    case 'invert':
      return nodes.length > 1 || isColor(first, readCall, place);
    case 'grayscale':
    case 'opacity':
      return isColor(first, readCall, place);
    case 'max':
    case 'min':
      return takesSass(expression);
    case 'abs':
      // Dart Sass 2 writes `abs(-10%)` to the CSS, where it is a function too.
      return takesSass(expression) && unitOf(first!, place) !== '%';
    case 'round':
      // The function of Sass takes one argument.
      if (nodes.length !== 1) return false;
      if (takesSass(expression)) return true;
      if (isInSupports(expression, place)) return false;
      if (checkUnknownUnits) return canHaveUnit(first!, place, unitOf);
      return Boolean(unitOf(first!, place));
    default:
      return true;
  }
}

/**
 * Stylelint rule function for `sass/no-global-function-names`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - `checkUnknownUnits: true` reports `round()` of a value that the file
 * does not show
 * @returns A PostCSS plugin callback that reads each function call of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      { actual: secondaryOptions, possible: { checkUnknownUnits: [true, false] }, optional: true },
    );
    if (!validOptions) return;

    const { checkUnknownUnits = false } = (secondaryOptions ?? {}) as {
      checkUnknownUnits?: boolean;
    };
    const readCall = callReader(root);
    const unitOf = unitReader(readCall);

    /**
     * Writes the message for a call.
     *
     * @param call - A call of the file
     * @param node - The statement that holds the call
     * @returns The message, or `undefined` for a call that the rule accepts
     */
    const messageFor = (call: FunctionCall, node: Node): string | undefined => {
      const { name, fullName, module } = call;
      if (name === REMOVED) return messages.removed(fullName);
      const replacements = REPLACEMENTS.get(name);
      if (module || !replacements) return undefined;
      if (!runsSass(call, readCall, unitOf, node, checkUnknownUnits)) return undefined;
      return messages.rejected(fullName, replacements.join("' or '"));
    };

    root.walk((node) => {
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        const message = call && messageFor(call, node);
        if (!message) return;
        const index = expression.source!.start!.offset - node.source!.start!.offset;
        utils.report({
          message,
          node,
          ...rangeInNode(node, index, index + call.fullName.length),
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
