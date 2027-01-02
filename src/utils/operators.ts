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
  FunctionExpression,
  ListExpression,
  VariableExpression,
} from 'sass-parser';
import { isVariable, walkExpressions } from './expressions.js';
import {
  hasForeignMembers,
  isGlobalFunction,
  loadedModules,
  type LoadedModules,
} from './modules.js';
import { nodeText, withoutCommentText } from './source.js';
import type { UnitReader } from './units.js';
import { assignmentsOf } from './variable-values.js';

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

/** The math functions whose result is a plain number when Sass can compare the arguments. */
const COMPARED = /^(?:min|max)$/i;

/** The units with a fixed size. Sass converts the units of one kind, and `1IN` is no `1in`. */
const FIXED_UNIT = /^(?:|px|cm|mm|q|in|pt|pc|deg|grad|rad|turn|m?s|k?Hz|dpi|dpcm|dppx)$/;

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
 * Tells whether a calculation can hold an expression. A sign before a variable, `%` and a
 * comparison are Sass alone.
 *
 * @param expression - An argument of a math function, or a part of one
 * @returns `true` when CSS can write the expression in `calc()`
 */
function isCalculable(expression: AnyExpression): boolean {
  if (expression.sassType === 'parenthesized') return isCalculable(expression.inParens);
  if (isOperation(expression)) {
    const { left, right, operator } = expression;
    return '+-*/'.includes(operator) && isCalculable(left) && isCalculable(right);
  }
  return (expression.sassType as string) !== 'unary-operation';
}

/**
 * Tells whether a call with the name of a math function runs a function of Sass. Sass has `abs()`,
 * `max()`, `min()` and `round()` too, and runs them for an argument that a calculation cannot hold:
 * `max(-$a, 1px)`, and for an argument with a name. With any other name, a file that this one does
 * not load defines the function.
 *
 * @param call - A call of a math function
 * @returns `true` when the arguments are plain Sass
 *
 * @example
 * ```ts
 * // max(-$a, 1px)
 * takesSass(expression); // true
 * // max($a, 1px)
 * takesSass(expression); // false
 * ```
 */
export function takesSass(call: object): boolean {
  const { nodes } = (call as FunctionExpression).arguments;
  return nodes.some(({ name, rest, value }) => name || rest || !isCalculable(value));
}

/**
 * Collects the units that an expression of numbers holds.
 *
 * @param expression - An argument of a math function, or a part of one
 * @param units - Receives each unit, and `$` for a value that Sass knows at run time alone
 * @returns `false` when a part is text, such as `var()` or an interpolation
 */
function collectUnits(expression: AnyExpression, units: Set<string>): boolean {
  if (expression.sassType === 'parenthesized') return collectUnits(expression.inParens, units);
  if (isOperation(expression)) {
    return collectUnits(expression.left, units) && collectUnits(expression.right, units);
  }
  if (expression.sassType === 'number') {
    units.add(expression.unit ?? '');
    return true;
  }
  if (isCallOf(expression as Part, MATH_FUNCTION) && !takesSass(expression as Part)) {
    const { nodes } = (expression as FunctionExpression).arguments;
    return nodes.every(({ value }) => collectUnits(value, units));
  }
  units.add('$');
  if (expression.sassType === 'function-call') return runsInSass(expression as Part);
  return isVariable(expression);
}

/**
 * Tells whether a math function gives a plain number, so a slash beside it divides. `min()` and
 * `max()` give one when the units agree: `max($a, 3px)` and `max(1vw, 2vw)`. They stay in the CSS
 * for `max(1px, 1vw)`, and can stay for `max($a, 1vw)`.
 *
 * @param call - A call of a math function
 * @returns `true` for `abs()`, `round()`, and for `min()` and `max()` of such numbers
 */
function givesNumber(call: Part): boolean {
  if (isCallOf(call, ROUNDED) || takesSass(call)) return true;
  if (!isCallOf(call, COMPARED)) return false;
  const units = new Set<string>();
  if (!collectUnits(call as object as AnyExpression, units)) return false;
  return units.size === 1 || [...units].every((unit) => unit === '$' || FIXED_UNIT.test(unit));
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
  if (!isCallOf(call, MATH_FUNCTION) || givesNumber(call)) return false;
  return isCallOf(call, NEVER_A_HELPER) || !functionsAround(call).foreign;
}

/** The right side of a slash that leaves the unit of the left side: `/ (80 - 20)`. */
const PLAIN_NUMBERS = /^[\d\s.()+*/-]+$/;

/**
 * Tells whether Sass keeps a calculation for sure, so a slash beside it stays in the CSS. It keeps
 * `clamp(1rem, 2vw, 3rem)` and `calc(var(--a) * 2)`, and computes `calc(1px * 2)`.
 *
 * @param call - A value that a variable holds
 * @returns `true` for a calculation with `var()`, an interpolation, or two units that Sass cannot
 * compare
 */
function isKept(call: AnyExpression): boolean {
  if (!isCallOf(call as Part, NEVER_A_HELPER)) return false;
  const units = new Set<string>();
  let text = false;
  let cancels = false;
  const read = (expression: AnyExpression): void => {
    if (expression.sassType === 'parenthesized') read(expression.inParens);
    else if (isOperation(expression)) {
      const { left, right, operator } = expression;
      // `1rem / 1rem * 1vw` is `1vw`.
      if (operator === '/' && !PLAIN_NUMBERS.test(String(right))) cancels = true;
      read(left);
      read(right);
    } else if (expression.sassType === 'number') {
      if (expression.unit) units.add(expression.unit);
    } else if (isCallOf(expression as Part, NEVER_A_HELPER)) {
      (expression as FunctionExpression).arguments.nodes.forEach(({ value }) => read(value));
    } else if (
      isCallOf(expression as Part, CSS_VALUE_FUNCTION) ||
      (expression.sassType === 'string' && !expression.text.isPlain)
    ) {
      text = true;
    }
  };
  read(call);
  return text || (!cancels && units.size > 1 && [...units].some((unit) => !FIXED_UNIT.test(unit)));
}

/**
 * Tells whether a variable holds text, a list or a calculation that Sass keeps, in each assignment
 * of the file.
 *
 * @param variable - One side of a slash
 * @returns `true` when the file knows the value, and the value cannot be divided
 */
function holdsText(variable: VariableExpression): boolean {
  let statement = variable as object as Part;
  while (!statement.type) statement = statement.parent!;
  const assignments = assignmentsOf(statement as Node, variable.variableName);
  return (
    assignments.length > 0 &&
    assignments.every(({ guarded, expression }) => {
      let value = expression;
      while (value.sassType === 'parenthesized') value = value.inParens;
      // A configuration can replace a value with `!default`.
      return (
        !guarded &&
        (/^(?:string|list)$/.test(value.sassType) ||
          isCallOf(value as Part, CSS_VALUE_FUNCTION) ||
          isKept(value))
      );
    })
  );
}

/**
 * Tells whether an operand is text, so a slash beside it makes text.
 *
 * @param operand - One side of a slash
 * @returns `true` for a name, an interpolation, a color, a list, a CSS function such as `var()`, and
 * a variable that holds text
 */
function isText(operand: AnyExpression): boolean {
  if (isOperation(operand)) {
    return isText(operand.left) || isText(operand.right);
  }
  if (isVariable(operand)) return !operand.namespace && holdsText(operand);
  const part = operand as Part;
  return (
    /^(?:string|color|list)$/.test(operand.sassType) ||
    part.inParens?.sassType === 'list' ||
    isCallOf(part, CSS_VALUE_FUNCTION)
  );
}

/** What a file shows of a value: text such as `var()`, a number with no unit, or any other value. */
type Shown = 'text' | 'number' | 'unit';

/**
 * Tells what a file shows of a value that a math function takes.
 *
 * @param expression - An argument of a math function, or a part of one
 * @param place - The statement that holds the expression
 * @param unitOf - Finds the unit of an expression. See `unitReader`
 * @returns `text` also for a sum of two units that Sass cannot add, and `unit` also for a value that
 * the file does not show
 */
function shownOf(expression: AnyExpression, place: Node, unitOf: UnitReader): Shown {
  const unit = unitOf(expression, place);
  if (unit !== undefined) return unit ? 'unit' : 'number';
  const call = expression as Part;
  let parts: AnyExpression[];
  if (expression.sassType === 'parenthesized') parts = [expression.inParens];
  else if (expression.sassType === 'unary-operation') parts = [expression.operand];
  else if (isOperation(expression)) parts = [expression.left, expression.right];
  else if (isCallOf(call, MATH_FUNCTION)) {
    parts = (expression as FunctionExpression).arguments.nodes.map(({ value }) => value);
  } else if (expression.sassType === 'function-call') {
    if (isCallOf(call, CSS_VALUE_FUNCTION)) return 'text';
    return runsInSass(call) || functionsAround(call).foreign ? 'unit' : 'text';
  } else return isText(expression) ? 'text' : 'unit';

  const shown = parts.map((part) => shownOf(part, place, unitOf));
  if (shown.includes('text')) return 'text';
  const units = new Set(parts.map((part) => unitOf(part, place)).filter(Boolean));
  const divides = isOperation(expression) && expression.operator === '/';
  if (!divides && units.size > 1 && [...units].some((name) => !FIXED_UNIT.test(name!))) {
    return 'text';
  }
  return shown.includes('unit') ? 'unit' : 'number';
}

/**
 * Tells whether Sass can compute a number with a unit from an expression. The answer is `false` for
 * text such as `var()`, for a number with no unit, and for a sum of two units that Sass cannot add.
 *
 * @param expression - The argument of a math function
 * @param place - The statement that holds the expression
 * @param unitOf - Finds the unit of an expression. See `unitReader`
 * @returns `true` for a unit that the file shows, and for a value that the file does not show
 *
 * @example
 * ```ts
 * // =box($gap)
 * //   top: round($gap * 2)
 * canHaveUnit(expression, decl, unitOf); // true
 * ```
 */
export function canHaveUnit(expression: AnyExpression, place: Node, unitOf: UnitReader): boolean {
  return shownOf(expression, place, unitOf) === 'unit';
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
    // Sass writes a name with an interpolation to the CSS.
    if (call.sassType === 'interpolated-function-call') return true;
    return call.sassType === 'function-call' && !runsInSass(call);
  }
  if (part.type === 'decl') return !part.prop!.startsWith('$');
  return /^(?:interpolation|(?:debug|warn|error)-rule)$/.test(part.sassType ?? '');
}

/**
 * Tells whether an expression belongs to the calculation of `calc()` or a function like it. An
 * interpolation and the argument of another function are Sass again: `calc(#{$a/2})` and
 * `max(-$a/2, 1px)`.
 *
 * @param expression - An expression of a statement
 * @returns `true` when `/` divides there, also beside an interpolation
 */
function isInCalculation(expression: Part): boolean {
  let part = expression.parent;
  while (part && !/(?:interpolation|function-call)$/.test(part.sassType ?? '')) part = part.parent;
  return part !== undefined && isCallOf(part, MATH_FUNCTION) && !takesSass(part);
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

/**
 * Tells whether an operation is a slash that Sass divides, outside of a calculation. The slash of
 * `calc($a / 2)` is a division too, and CSS defines it.
 *
 * @param operation - An operation with two operands
 * @returns `true` when `math.div()` or `calc()` replaces the slash
 *
 * @example
 * ```ts
 * // width: $a/2
 * isDivision(operation); // true
 * // width: calc($a/2)
 * isDivision(operation); // false
 * ```
 */
export function isDivision(operation: BinaryOperationExpression): boolean {
  return (
    operation.operator === '/' &&
    !isInCalculation(operation as object as Part) &&
    !isSeparator(operation)
  );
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
