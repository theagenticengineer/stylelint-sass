/**
 * The operators of Sass expressions.
 *
 * sass-parser writes each operation with one space on both sides of its operator, so the place
 * and the spacing of an operator come from the source, between the two operands.
 */
import type { AtRule, Node, Root } from 'postcss';
import type {
  AnyExpression,
  BinaryOperationExpression,
  EachRule,
  ListExpression,
} from 'sass-parser';
import { walkExpressions } from './expressions.js';
import {
  hasForeignMembers,
  isGlobalFunction,
  loadedModules,
  type LoadedModules,
} from './modules.js';
import { nodeText, withoutCommentText } from './source.js';

/** The place of an operator in the text of its statement. */
export interface OperatorPlace {
  /** The index of the first character of the operator. */
  index: number;
  /** The index after the operator. */
  endIndex: number;
}

/**
 * Narrows an expression to an operation with two operands, such as `$a + 1`.
 *
 * @param expression - An expression of the sass-parser tree
 * @returns `true` for an operation with two operands
 *
 * @example
 * ```ts
 * if (isOperation(expression)) expression.operator; // '+'
 * ```
 */
export function isOperation(expression: AnyExpression): expression is BinaryOperationExpression {
  return expression.sassType === 'binary-operation';
}

/**
 * Finds the operator of an operation in the source, past the comments beside it.
 *
 * @param statement - The statement that holds the operation
 * @param operation - An operation with two operands
 * @returns The place inside the text of the statement, or `null` when an operand has no source,
 * as the `if()` function
 *
 * @example
 * ```ts
 * // top: $a+ 1
 * operatorPlace(decl, operation); // { index: 7, endIndex: 8 }
 * ```
 */
export function operatorPlace(
  statement: Node,
  { left, right, operator }: BinaryOperationExpression,
): OperatorPlace | null {
  const leftEnd = left.source?.end?.offset;
  const rightStart = right.source?.start?.offset;
  if (leftEnd === undefined || rightStart === undefined) return null;
  const from = statement.source?.start?.offset ?? 0;
  const between = withoutCommentText(nodeText(statement).slice(leftEnd - from, rightStart - from));
  const index = leftEnd - from + between.indexOf(operator);
  return { index, endIndex: index + operator.length };
}

/** The math functions of CSS, where Sass computes `/` too. */
const MATH_FUNCTION =
  /^(?:calc(?:-size)?|min|max|clamp|hypot|sqrt|a?(?:sin|cos|tan)|atan2|pow|log|exp|sign|mod|rem|abs|round)$/i;

/** The math functions whose result is a plain number, so a slash beside them divides. */
const ROUNDED = /^(?:abs|round)$/i;

/**
 * The math functions that keep their CSS meaning in a file with `@import` or `as *`. A project
 * often has a helper with another name of CSS, such as `rem()` or `pow()`.
 */
const NEVER_A_HELPER = /^(?:calc(?:-size)?|min|max|clamp)$/i;

/** The CSS functions that Sass writes as they are, so a slash beside them stays too. */
const CSS_VALUE_FUNCTION = /^(?:var|env|attr|repeat|minmax|fit-content)$/i;

/** What sass-parser gives to an expression and to the parts around it. */
interface Part {
  /** The kind of the part. */
  sassType?: string;
  /** The PostCSS kind of a statement. */
  type?: string;
  /** The name of a function or of an at-rule. */
  name?: string;
  /** The namespace of a call. */
  namespace?: string;
  /** The property of a declaration, or the name of a variable with its `$`. */
  prop?: string;
  /** The expression in parentheses. */
  inParens?: AnyExpression;
  /** The part around this one. */
  parent?: Part;
}

/** What a file tells about the names of its functions. */
interface FileFunctions {
  /** The names that `@function` defines, with hyphens. */
  own: ReadonlySet<string>;
  /** The modules that the file loads. */
  modules: LoadedModules;
  /** `true` when `@import` or `as *` can bring a function with any name. */
  foreign: boolean;
}

/** The functions of each file. */
const filesFunctions = new WeakMap<Root, FileFunctions>();

/**
 * Reads the functions of the file around an expression, once for each file.
 *
 * @param part - An expression of the file
 * @returns The names, the modules, and whether a loaded file can add names
 */
function functionsAround(part: Part): FileFunctions {
  const root = (part as Node).root() as Root;
  let functions = filesFunctions.get(root);
  if (!functions) {
    const own = new Set<string>();
    root.walkAtRules('function', (rule) => {
      own.add((rule as AtRule & { functionName: string }).functionName);
    });
    const modules = loadedModules(root);
    functions = { own, modules, foreign: hasForeignMembers(root, modules) };
    filesFunctions.set(root, functions);
  }
  return functions;
}

/**
 * Tells whether a call runs a function of Sass or of the file. Sass writes any other call to the
 * CSS with its arguments.
 *
 * @param call - A function call
 * @returns `true` for a name with a namespace, a global function of Sass and an `@function`
 */
function runsInSass(call: Part): boolean {
  const { own, modules } = functionsAround(call);
  const name = call.name!;
  return Boolean(call.namespace) || own.has(name) || isGlobalFunction(name, modules);
}

/**
 * Tells whether an expression is a call of a CSS function that a pattern names.
 *
 * @param part - An expression, or a part around one
 * @param names - The pattern of the names
 * @returns `true` for a call with one of the names, no namespace and no `@function` in the file
 */
function isCallOf(part: Part, names: RegExp): boolean {
  return (
    part.sassType === 'function-call' &&
    !part.namespace &&
    names.test(part.name!) &&
    !functionsAround(part).own.has(part.name!)
  );
}

/**
 * Tells whether Sass can keep a slash beside an operand.
 *
 * @param operand - One side of a slash
 * @returns `true` for a number, a calculation, and a slash of such operands
 */
function keepsSlash(operand: AnyExpression): boolean {
  if (isOperation(operand)) {
    return operand.operator === '/' && keepsSlash(operand.left) && keepsSlash(operand.right);
  }
  if (operand.sassType === 'number') return true;
  const call = operand as Part;
  if (!isCallOf(call, MATH_FUNCTION) || isCallOf(call, ROUNDED)) return false;
  return isCallOf(call, NEVER_A_HELPER) || !functionsAround(call).foreign;
}

/**
 * Tells whether an operand is text, so a slash beside it makes text.
 *
 * @param operand - One side of a slash
 * @returns `true` for a name, an interpolation, a color, a list and a CSS function such as `var()`
 */
function isText(operand: AnyExpression): boolean {
  if (isOperation(operand)) {
    return isText(operand.left) || isText(operand.right);
  }
  const part = operand as Part;
  return (
    /^(?:string|color|list)$/.test(operand.sassType) ||
    part.inParens?.sassType === 'list' ||
    isCallOf(part, CSS_VALUE_FUNCTION)
  );
}

/**
 * Tells whether Sass reads an expression in parentheses or in a map, also through a call. A list
 * with spaces and a list in square brackets end that: Sass divides in `(f(1px/2))` and in
 * `(1, 1px/2)`, and keeps the slash in `(f(1px/2) 3)`.
 *
 * @param expression - An expression of a statement
 * @returns `true` when a slash of two numbers divides there
 */
function isInParentheses(expression: Part): boolean {
  for (let part = expression.parent; part; part = part.parent) {
    if (part.sassType === 'parenthesized' || part.sassType === 'map-entry') return true;
    if (part.sassType === 'list') {
      const { brackets, nodes, separator } = part as ListExpression;
      if (separator === ' ' || (brackets && nodes.length > 1)) return false;
    }
  }
  return false;
}

/**
 * Tells whether Sass keeps the slash of two numbers at a place. Sass drops it where it stores the
 * number: in a variable, a map, an argument, a default, a `@return` and each value of `@each`. It
 * keeps the slash of a number inside a list, also in a variable.
 *
 * @param slash - The outer operation of the slash
 * @returns `true` in a list, an interpolation, a CSS value, a message and an argument of CSS
 */
function keepsSlashAt(slash: Part): boolean {
  let part = slash.parent!;
  // The value of `if()` is the value of its place.
  while (/^if-e/.test(part.sassType ?? '')) part = part.parent!;
  if (part.sassType === 'list') {
    let depth = 0;
    for (; /^(?:list|parenthesized)$/.test(part.sassType ?? ''); part = part.parent!) {
      if (part.sassType === 'list') depth++;
    }
    // `@each $a, $b in 1 2px/3, 4 5` stores the values of the inner lists too.
    const stored = Math.min((part as EachRule).variables?.length ?? 0, 2);
    return depth > stored;
  }
  if (part.sassType === 'argument') {
    const call = part.parent!.parent!;
    return call.sassType === 'function-call' && !runsInSass(call);
  }
  if (part.type === 'decl') return !part.prop!.startsWith('$');
  return /^(?:interpolation|(?:debug|warn|error)-rule)$/.test(part.sassType ?? '');
}

/**
 * Tells whether an expression stands inside `calc()` or a function like it.
 *
 * @param expression - An expression of a statement
 * @returns `true` when `/` divides there, also beside an interpolation
 */
function isInCalculation(expression: Part): boolean {
  let part = expression.parent;
  while (part && !isCallOf(part, MATH_FUNCTION)) part = part.parent;
  return part !== undefined;
}

/**
 * Tells whether an operation is a slash that Sass writes to the CSS, such as `12px/1.5` in
 * `font`, `rgb(0 0 0/50%)` and `#{$a}/#{$b}`. A slash with a variable, in parentheses, in another
 * operation, or in a place that stores one number divides.
 *
 * @param operation - An operation with two operands
 * @returns `true` when the slash separates two values
 *
 * @example
 * ```ts
 * // font: 12px/1.5 serif
 * isSeparator(operation); // true
 * // width: $a/2
 * isSeparator(operation); // false
 * ```
 */
export function isSeparator(operation: BinaryOperationExpression): boolean {
  if (operation.operator !== '/' || isInCalculation(operation as object as Part)) return false;
  if (isText(operation)) return true;
  if (!keepsSlash(operation) || isInParentheses(operation as object as Part)) return false;
  let outer: AnyExpression = operation;
  let around = operation.parent as object as AnyExpression;
  // In `1px/2/b` the second slash decides for both.
  while (isOperation(around) && around.operator === '/') {
    if (isText(around)) return true;
    if (!keepsSlash(around)) return false;
    outer = around;
    around = around.parent as object as AnyExpression;
  }
  return keepsSlashAt(outer as object as Part);
}

/** One operator of a file, with the text around it. */
export interface WrittenOperator extends OperatorPlace {
  /** The statement that holds the operator. */
  node: Node;
  /** The operation in the sass-parser tree. */
  operation: BinaryOperationExpression;
  /** The text between the left operand and the operator: spaces, line breaks and comments. */
  before: string;
  /** The text between the operator and the right operand. */
  after: string;
}

/**
 * The operators of math and of comparisons. `and` and `or` are words, and `=` stands in the filter
 * syntax of Internet Explorer.
 */
const SYMBOLS: ReadonlySet<string> = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
]);

/**
 * Walks the operators of math and of comparisons that Sass runs in a file, in each expression of
 * each statement. A slash that Sass writes to the CSS stays out.
 *
 * @param root - The root of the sass-parser tree
 * @param callback - Called with each operator
 *
 * @example
 * ```ts
 * // width: ($a
 * //   + 1px)
 * walkOperators(root, ({ operation, before, after }) => {
 *   operation.operator; // '+'
 *   before; // a line break and two spaces
 *   after; // ' '
 * });
 * ```
 */
export function walkOperators(root: Root, callback: (operator: WrittenOperator) => void): void {
  root.walk((node) => {
    walkExpressions(node, (operation) => {
      if (!isOperation(operation)) return;
      if (!SYMBOLS.has(operation.operator) || isSeparator(operation)) return;
      const place = operatorPlace(node, operation);
      if (!place) return;
      const from = node.source!.start!.offset;
      const text = nodeText(node);
      callback({
        ...place,
        node,
        operation,
        before: text.slice(operation.left.source!.end!.offset - from, place.index),
        after: text.slice(place.endIndex, operation.right.source!.start!.offset - from),
      });
    });
  });
}
