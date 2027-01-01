/**
 * Rule: `sass/at-each-key-value-single-line`
 *
 * Require `@each $key, $value in $map` where a loop over the keys reads each value.
 *
 * @example
 * ```sass
 * // BAD
 * @each $key in map.keys($sizes)
 *   $value: map.get($sizes, $key)
 *   .w-#{$key}
 *     width: $value
 *
 * // GOOD
 * @each $key, $value in $sizes
 *   .w-#{$key}
 *     width: $value
 * ```
 */
import type { AtRule, Node, Root } from 'postcss';
import type { AnyExpression, EachRule, VariableDeclaration } from 'sass-parser';
import stylelint from 'stylelint';
import { argumentOf, callReader } from '../../utils/calls.js';
import { isVariable, walkExpressions, withoutParentheses } from '../../utils/expressions.js';
import { headerText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-each-key-value-single-line';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-each-key-value-single-line.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Use @each $key, $value in $map syntax instead of $value: map.get($map, $key)',
});

/** What sass-parser gives to a statement that declares names in its header. */
interface Header {
  /** The variables of `@each`. */
  variables?: string[];
  /** The variable of `@for`. */
  variable?: string;
  /** The parameters of `@mixin` and `@function`. */
  parameters?: { nodes: { name: string }[] };
  /** The parameters of the content of an `@include`. */
  using?: { nodes: { name: string }[] };
}

/**
 * Lists the variables that the header of a statement declares.
 *
 * @param node - A statement of the sass-parser tree
 * @returns The names, with no `$`
 */
function headerNames(node: Node): string[] {
  const { variables = [], variable, parameters, using } = node as Node & Header;
  const list = [...(parameters?.nodes ?? []), ...(using?.nodes ?? [])].map(({ name }) => name);
  return [...variables, ...(variable ? [variable] : []), ...list];
}

/**
 * Reads a node as a declaration of a Sass variable.
 *
 * @param node - A node of the tree
 * @returns The declaration, or `null` for another statement
 */
function asVariable(node: object): VariableDeclaration | null {
  const declaration = node as VariableDeclaration;
  return declaration.sassType === 'variable-declaration' ? declaration : null;
}

/**
 * Makes a reader of the calls `map.keys()` and `map.get()`.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that gives the arguments of a call, or `null` for another expression. An
 * argument is the text of an expression that gives the same value each time
 */
function mapReader(root: Root) {
  const readCall = callReader(root);
  // The function of `sass:map`, by its old global name too.
  const nameOf = (expression: AnyExpression): string | undefined => {
    const call = readCall(expression);
    if (call?.module === 'map') return call.name;
    return call?.name.startsWith('map-') ? call.name.slice(4) : undefined;
  };
  const isStable = (expression: AnyExpression): boolean => {
    let stable = true;
    const check = (part: AnyExpression) => {
      if (part.sassType === 'function-call' && !nameOf(part)) stable = false;
    };
    check(expression);
    walkExpressions(expression as object as Node, check);
    return stable;
  };
  return (source: AnyExpression, name: string, parameters: string[]): AnyExpression[] | null => {
    const expression = withoutParentheses(source);
    if (expression.sassType !== 'function-call' || nameOf(expression) !== name) return null;
    const { nodes } = expression.arguments;
    if (nodes.length !== parameters.length || nodes.some(({ rest }) => rest)) return null;
    const values = parameters.map((parameter, i) => argumentOf(expression.arguments, parameter, i));
    return values.every((value) => value && isStable(value))
      ? values.map((value) => withoutParentheses(value!))
      : null;
  };
}

/**
 * Lists the variables that an expression reads.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns The names, with no `$`
 */
function variablesIn(expression: AnyExpression): string[] {
  const names: string[] = [];
  const add = (part: AnyExpression) => {
    if (isVariable(part)) names.push(part.variableName);
  };
  add(expression);
  walkExpressions(expression as object as Node, add);
  return names;
}

/**
 * Tells whether a scope around a loop has a variable. A loop can change it, and the header of
 * `@each` makes a new one.
 *
 * @param loop - An `@each`
 * @param name - The name of the variable
 * @returns `true` for a variable or a parameter of a block around the loop
 */
function isDeclaredAround(loop: Node, name: string): boolean {
  for (let { parent } = loop; parent; { parent } = parent as Node) {
    if (headerNames(parent).includes(name)) return true;
    for (const node of (parent as { nodes?: Node[] }).nodes ?? []) {
      if (asVariable(node)?.variableName === name) return true;
    }
  }
  return false;
}

/**
 * Tells whether the variables of a loop change in it, apart from one declaration.
 *
 * @param loop - An `@each`
 * @param value - The declaration that the header can replace
 * @param names - The value, the key and the variables of the map
 * @returns `true` for a second declaration, and for a header or a parameter with one of the names
 */
function isChangedIn(loop: AtRule, value: VariableDeclaration, names: string[]): boolean {
  let isChanged = false;
  loop.walk((node) => {
    if (headerNames(node).some((name) => names.includes(name))) isChanged = true;
    const declaration = asVariable(node);
    if (!declaration || declaration === value) return;
    if (names.includes(declaration.variableName)) isChanged = true;
  });
  return isChanged;
}

/**
 * Stylelint rule function for `sass/at-each-key-value-single-line`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that walks the stylesheet
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [true],
    });
    if (!validOptions) return;

    const read = mapReader(root);
    const globals = new Set<string>();
    root.walkDecls((decl) => {
      const declaration = asVariable(decl);
      if (declaration?.global) globals.add(declaration.variableName);
    });

    root.walkAtRules('each', (atRule) => {
      const loop = atRule as object as EachRule;
      // postcss-scss has no expressions.
      if (loop.sassType !== 'each-rule' || loop.variables.length !== 1) return;
      const [map] = read(loop.eachExpression, 'keys', ['map']) ?? [];
      if (!map) return;
      const [key] = loop.variables;
      const fixed = [key!, ...variablesIn(map)];
      const isValue = (node: Node): boolean => {
        const decl = asVariable(node);
        // A loop has one scope for all its turns, so `!default` in it keeps the first value.
        if (!decl || decl.namespace || (decl.guarded && node.parent === atRule)) return false;
        const [source, item] = read(decl.expression, 'get', ['map', 'key']) ?? [];
        if (!source || String(source) !== String(map) || !isVariable(item!)) return false;
        const names = [decl.variableName, ...fixed];
        return (
          item.variableName === key &&
          !item.namespace &&
          !fixed.includes(decl.variableName) &&
          !names.some((name) => globals.has(name)) &&
          !isDeclaredAround(atRule, decl.variableName) &&
          !isChangedIn(atRule, decl, names)
        );
      };
      let hasValue = false;
      atRule.walkDecls((decl) => {
        hasValue ||= isValue(decl);
      });
      if (!hasValue) return;
      utils.report({
        message: messages.expected,
        node: atRule,
        ...rangeInNode(atRule, 0, headerText(atRule).length),
        result,
        ruleName,
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
