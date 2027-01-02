/**
 * Rule: `sass/no-color-literals`
 *
 * Disallow color literals (hex, named colors, rgb/hsl) used directly in
 * property declarations. Colors should be stored in variables.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule
 * .header
 *   background: #336699
 *
 * // GOOD — use a variable
 * $primary: #336699
 * .header
 *   background: $primary
 * ```
 */
import type { Declaration, Node, Root } from 'postcss';
import type { AnyExpression, FunctionExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { callReader, type FunctionCall } from '../../utils/calls.js';
import { walkExpressions, withoutParentheses } from '../../utils/expressions.js';
import { rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-color-literals';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-color-literals.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param color - The color literal that was found
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (color: string) => `Unexpected color literal "${color}". Use a variable instead`,
});

/**
 * Default colors that are exempt from the rule.
 * These are CSS keywords that are commonly used as non-design-token values.
 * Stored in lowercase for case-insensitive matching.
 */
const DEFAULT_ALLOWED_COLORS = ['transparent', 'currentcolor', 'inherit'];

/**
 * CSS color function names that produce color values.
 */
const COLOR_FUNCTION_NAMES = new Set(['rgb', 'rgba', 'hsl', 'hsla']);

/**
 * The calls of CSS and the global functions of Sass where a name such as `red` is a color. In
 * another call it can be a key: `palette(red, 500)`.
 */
const TAKES_COLOR =
  /^(?:(?:-[a-z]+-)?(?:repeating-)?(?:linear|radial|conic)-gradient|color-mix|light-dark|drop-shadow|cross-fade|rgba?|hsla?|(?:adjust|change|scale)-color|adjust-hue|complement|darken|desaturate|fade-in|fade-out|grayscale|invert|lighten|mix|opacify|saturate|transparentize)$/i;

/** The calls that return an argument, so the place of the call tells whether a name is a color. */
const HANDS_ON = /^(?:if|var)$/i;

/** The functions inside `-webkit-gradient()` that hold its colors. */
const GRADIENT_STOP = /^(?:from|to|color-stop)$/i;

/** The arguments of `rgb()` and its relatives that hold the first value, by name. */
const FIRST_ARGUMENT = new Set(['color', 'red', 'hue']);

/** A property that reads how opaque a gradient is, and draws none of its colors. */
const MASK = /^(?:-webkit-)?mask(?:-|$)/i;

/**
 * Tells whether a declaration sets a mask, also as `image` under a nested `mask:`.
 *
 * @param decl - A declaration
 * @returns `true` when no color of its functions is drawn
 */
function setsMask(decl: Declaration): boolean {
  for (let node: Node | undefined = decl; node; node = node.parent as Node | undefined) {
    if (node.type === 'decl' && MASK.test((node as Declaration).prop)) return true;
  }
  return false;
}

/**
 * Get the original source text of a color expression node.
 *
 * sass-parser normalizes named colors (e.g. `red` to `#ff0000`) and short hex
 * (e.g. `#036` to `#003366`). This function retrieves the original text from
 * the source span when available, falling back to the normalized string
 * representation.
 *
 * @param expr - A sass-parser expression node with sassType 'color'
 * @returns The original source text of the color, or the normalized string
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getOriginalColorText(expr: any): string {
  // Access the internal SassColor value's format span to get original source text
  const format = expr?._value?.format;
  if (format?._color0$_span?.text) {
    return format._color0$_span.text as string;
  }
  // Fall back to the normalized string representation
  return String(expr);
}

/**
 * Check if a color's original text is in the allowed colors list.
 *
 * @param originalText - The original source text of the color
 * @param allowedColors - Set of allowed color names (lowercase)
 * @returns `true` if the color is allowed
 */
function isAllowedColor(originalText: string, allowedColors: Set<string>): boolean {
  return allowedColors.has(originalText.toLowerCase());
}

/** A color literal of a value. */
interface ColorLiteral {
  /** The text of the color, for the message. */
  text: string;
  /** The color, or the call that makes it. */
  expression: AnyExpression;
}

/** What the search for color literals needs to know. */
interface Search {
  /** Reads a call of Sass or of CSS. */
  readCall: (expression: AnyExpression) => FunctionCall | undefined;
  /** `true` when the arguments of a function stay out. */
  skipsArguments: boolean;
  /** `true` to accept `rgb()` and its relatives too. */
  allowInFunctions: boolean;
  /** The accepted colors, in lowercase. */
  allowedColors: Set<string>;
}

/**
 * Finds the value that decides whether `rgb()` or a relative holds a color of its own: the color
 * after `from`, or the first value. The other channels and the alpha value decide nothing.
 *
 * @param call - A call of `rgb()`, `rgba()`, `hsl()` or `hsla()`
 * @returns The value, or `undefined` when the call is empty
 *
 * @example
 * ```ts
 * firstValue(call); // rgb(0 0 0 / $a): 0
 * firstValue(call); // rgb(from $b r g b): $b
 * ```
 */
function firstValue(call: FunctionExpression): AnyExpression | undefined {
  const { nodes } = call.arguments;
  const named = nodes.find(({ name }) => name && FIRST_ARGUMENT.has(name));
  let value: AnyExpression | undefined = (named ?? nodes[0])?.value;
  for (;;) {
    const list = value && withoutParentheses(value);
    if (list?.sassType === 'list') {
      const [first, second]: readonly AnyExpression[] = list.nodes;
      value = String(first).toLowerCase() === 'from' ? second : first;
    } else if (value?.sassType === 'binary-operation' && value.operator === '/') value = value.left;
    else return value;
  }
}

/**
 * Tells whether `rgb()` or a relative takes its color from a variable, a call, interpolation or an
 * allowed color, such as `rgba($primary, 0.5)` and `rgb(from var(--a) r g b)`.
 *
 * @param call - A call of `rgb()`, `rgba()`, `hsl()` or `hsla()`
 * @param allowedColors - The accepted colors, in lowercase
 * @returns `true` when the call holds no color of its own
 */
function readsColor(call: FunctionExpression, allowedColors: Set<string>): boolean {
  const value = firstValue(call);
  if (!value) return true;
  if (isAllowedColor(getOriginalColorText(value), allowedColors)) return true;
  const isRead = ({ sassType }: AnyExpression): boolean =>
    sassType === 'variable' || sassType === 'function-call';
  let found = isRead(value);
  walkExpressions(value as object as Node, (part) => {
    found ||= isRead(part);
  });
  return found;
}

/**
 * Collects the color literals of an expression, in source order. A map, an operation and a string
 * hold none for this rule.
 *
 * @param expr - An expression of a value
 * @param search - The options of the rule, and the calls of the file
 * @param isName - `true` where a name such as `red` can be a key and no color
 * @returns The color literals that violate the rule
 */
function collectColorLiterals(
  expr: AnyExpression | undefined,
  search: Search,
  isName = false,
): ColorLiteral[] {
  if (expr?.sassType === 'list') {
    return expr.nodes.flatMap((item) => collectColorLiterals(item, search, isName));
  }
  if (expr?.sassType === 'color') {
    const text = getOriginalColorText(expr);
    if (isAllowedColor(text, search.allowedColors) || (isName && !text.startsWith('#'))) return [];
    return [{ text, expression: expr }];
  }
  if (expr?.sassType !== 'function-call') return [];
  if (
    !expr.namespace &&
    COLOR_FUNCTION_NAMES.has(expr.name.toLowerCase()) &&
    !readsColor(expr, search.allowedColors)
  ) {
    return search.allowInFunctions ? [] : [{ text: String(expr), expression: expr }];
  }
  if (search.skipsArguments) return [];
  const call = search.readCall(expr);
  const name = call?.name ?? '';
  const isKey = HANDS_ON.test(name) ? isName : call?.module !== 'color' && !TAKES_COLOR.test(name);
  const isGradient = /^-webkit-gradient$/i.test(name);
  return expr.arguments.nodes.flatMap(({ value }) => {
    const stop = isGradient && value && search.readCall(value);
    return stop && GRADIENT_STOP.test(stop.name)
      ? stop.expression.arguments.nodes.flatMap((part) => collectColorLiterals(part.value, search))
      : collectColorLiterals(value, search, isKey);
  });
}

/** Secondary option schema for this rule. */
interface SecondaryOptions {
  allowInVariables?: boolean;
  allowInFunctions?: boolean;
  allowedColors?: string[];
}

/**
 * Stylelint rule function for `sass/no-color-literals`.
 *
 * Walks all declarations and reports color literals (hex, named colors,
 * rgb/hsl functions) used directly in property values. Colors should be
 * stored in variables instead.
 *
 * Uses the sass-parser AST expression types (`expression.sassType`) to
 * accurately detect color literals, even when the parser normalizes values
 * (e.g. named colors like `red` become `#ff0000`).
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - Optional configuration object
 * @returns A PostCSS plugin callback that walks declarations
 *
 * @example
 * ```json
 * { "sass/no-color-literals": [true, { "allowInVariables": true }] }
 * ```
 */
const ruleFunction: stylelint.Rule<true, SecondaryOptions> = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          allowInVariables: [true, false],
          allowInFunctions: [true, false],
          allowedColors: [(v: unknown) => typeof v === 'string'],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const allowInVariables = secondaryOptions?.allowInVariables !== false;
    const allowInFunctions = secondaryOptions?.allowInFunctions === true;
    const allowedColors = new Set(
      (secondaryOptions?.allowedColors ?? DEFAULT_ALLOWED_COLORS).map((c) => c.toLowerCase()),
    );

    const readCall = callReader(root as Root);

    root.walkDecls((decl) => {
      const prop = decl.prop;

      // Skip variable declarations when allowInVariables is true
      if (allowInVariables && prop.startsWith('$')) return;

      // Access the sass-parser expression tree for accurate type detection.
      const { expression: value } = decl as object as { expression?: AnyExpression };
      const colorLiterals = collectColorLiterals(value, {
        readCall,
        skipsArguments: allowInFunctions || setsMask(decl),
        allowInFunctions,
        allowedColors,
      });

      for (const { text, expression } of colorLiterals) {
        // An expression that a plugin made has no place, so its report names the declaration.
        const { start, end } = expression.source ?? {};
        const from = startOffset(decl);
        utils.report({
          message: messages.rejected(text),
          node: decl,
          ...(start && end && rangeInNode(decl, start.offset - from, end.offset - from)),
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
