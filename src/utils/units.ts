/**
 * The units of numbers that Sass computes.
 */
import type { Node } from 'postcss';
import type { AnyExpression, VariableDeclaration } from 'sass-parser';
import type { callReader } from './calls.js';
import { isVariable } from './expressions.js';
import { assignmentsOf } from './variable-values.js';

/** Finds the unit of an expression at a statement of the file. */
export type UnitReader = (expression: AnyExpression, place: Node) => string | undefined;

/**
 * Prepares the reading of the units of a file. The answer is the unit that the result has for sure,
 * such as `px`, an empty text for a number with no unit, and `undefined` for any other value.
 *
 * @param readCall - Reads a call of the file. See `callReader`
 * @returns A function that finds the unit of one expression
 *
 * @example
 * ```ts
 * // $gap: 8px
 * // top: $gap * 1.5
 * unitReader(callReader(root))(expression, decl); // 'px'
 * ```
 */
export function unitReader(readCall: ReturnType<typeof callReader>): UnitReader {
  const known = new Map<VariableDeclaration, string | undefined>();

  /**
   * Finds the unit of a variable from its assignments.
   *
   * @param assignment - An assignment of the variable
   * @returns The unit, or `undefined` when the value depends on the variable itself
   */
  const ofAssignment = (assignment: VariableDeclaration): string | undefined => {
    if (!known.has(assignment)) {
      known.set(assignment, undefined);
      known.set(assignment, unitOf(assignment.expression, assignment as object as Node));
    }
    return known.get(assignment);
  };

  const unitOf: UnitReader = (expression, place) => {
    switch (expression.sassType) {
      case 'number':
        return expression.unit ?? '';
      case 'parenthesized':
        return unitOf(expression.inParens, place);
      case 'unary-operation':
        return unitOf(expression.operand, place);
      case 'binary-operation':
        return unitOfOperation(
          expression.operator,
          unitOf(expression.left, place),
          unitOf(expression.right, place),
        );
      case 'function-call': {
        const call = readCall(expression);
        const [left, right] = expression.arguments.nodes;
        if (call?.name === 'percentage') return '%';
        if (call?.module !== 'math' || call.name !== 'div' || !left || !right) return undefined;
        return unitOfOperation('/', unitOf(left.value, place), unitOf(right.value, place));
      }
      default: {
        if (!isVariable(expression) || expression.namespace) return undefined;
        const units = assignmentsOf(place, expression.variableName).map(ofAssignment);
        return units.every((unit) => unit === units[0]) ? units[0] : undefined;
      }
    }
  };
  return unitOf;
}

/**
 * Finds the unit of the result of an operation.
 *
 * @param operator - `+`, `-`, `*`, `/`, `%` or another sign of Sass
 * @param left - The unit of the left side
 * @param right - The unit of the right side
 * @returns The unit, one of the two units of a product, or `undefined` when Sass has to compare two
 * units
 */
function unitOfOperation(
  operator: string,
  left: string | undefined,
  right: string | undefined,
): string | undefined {
  if (left === undefined || right === undefined) return undefined;
  switch (operator) {
    case '+':
    case '-':
    case '%':
      if (left === right || right === '') return left;
      return left === '' ? right : undefined;
    case '*':
      return left || right;
    case '/':
      if (right === '') return left;
      return left === right ? '' : undefined;
    default:
      return undefined;
  }
}
