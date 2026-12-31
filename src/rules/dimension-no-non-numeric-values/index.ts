/**
 * Rule: `sass/dimension-no-non-numeric-values`
 *
 * Disallow constructing dimension values by concatenating a number with a
 * unit string (e.g., `$n + "px"`). Use multiplication by a unit literal
 * (`$n * 1px`) instead, which preserves type safety and avoids producing
 * unquoted strings that only look like dimensions.
 *
 * @example
 * ```sass
 * // BAD — string concatenation to build a dimension
 * .box
 *   width: $n + "px"
 *
 * // BAD — interpolation followed by a unit
 * .container
 *   max-width: #{$column-count * 80}px
 *
 * // GOOD — multiply by a unit literal
 * .box
 *   width: $n * 1px
 * ```
 */
import type { Declaration, Node } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { walkExpressions } from '../../utils/expressions.js';
import { isOperation } from '../../utils/operators.js';
import { rawText } from '../../utils/raw-text.js';
import { nodeText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dimension-no-non-numeric-values';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dimension-no-non-numeric-values.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @example
 * ```ts
 * messages.rejectedConcat  // 'Unexpected dimension built via string concatenation. Use multiplication …'
 * messages.rejectedInterp  // 'Unexpected dimension built via interpolation. Use multiplication …'
 * ```
 */
const messages = utils.ruleMessages(ruleName, {
  rejectedConcat:
    'Unexpected dimension built via string concatenation. Use multiplication by a unit literal (e.g., $n * 1px) instead',
  rejectedInterp:
    'Unexpected dimension built via interpolation. Use multiplication by a unit literal (e.g., $n * 1px) instead',
});

/** The CSS units, as a pattern. */
const UNITS = [
  'px|cm|mm|q|in|pt|pc|%',
  'r?(?:em|ex|cap|ch|ic|lh)',
  '[sld]?v(?:w|h|i|b|min|max)',
  'cq(?:w|h|i|b|min|max)',
  'deg|rad|grad|turn|ms|s|hz|khz|dpi|dpcm|dppx|x|fr',
].join('|');

/** The text of a string that is a unit alone. `"x"` is a letter of many names, so it stays out. */
const UNIT = new RegExp(`^(?!x$)(?:${UNITS})$`, 'i');

/**
 * An interpolation with a unit after it, in the output of `rawText`. A minus sign can stand before it.
 * Any other text around it makes a name, such as `slide-#{$n}s`.
 */
const INTERPOLATED_DIMENSION = new RegExp(`^-?\\u3400+(?:${UNITS})$`, 'i');

/** `%` after an interpolation: sass-parser gives it as an expression of its own. */
const PERCENT = /^%(?![\w$#(.-])/;

/** What sass-parser gives to a statement. */
type Statement = Node & { sassType?: string };

/**
 * Tells whether Sass computes the values of a statement. A selector, the query of `@media` and
 * the message of `@debug`, `@warn` and `@error` are text.
 *
 * @param statement - A statement of the sass-parser tree
 * @returns `true` for a declaration, a variable and an at-rule of Sass such as `@include`
 */
function holdsValues({ type, sassType }: Statement): boolean {
  return (
    type === 'decl' ||
    (type === 'atrule' && !/^(?:atrule|(?:debug|warn|error)-rule)$/.test(sassType ?? ''))
  );
}

/**
 * Tells whether a unit after `+` follows a value. In `"fade-" + "in"` it follows a text.
 * An empty text changes nothing, so the operand before it decides.
 *
 * @param left - The operand before `+ "px"`
 * @returns `false` for a string that ends with neither a digit nor an interpolation
 */
function endsWithValue(left: AnyExpression): boolean {
  if (isOperation(left)) {
    const { right } = left;
    const isEmpty = right.sassType === 'string' && right.text.toString() === '';
    return endsWithValue(isEmpty ? left.left : right);
  }
  return left.sassType !== 'string' || /[\d}]$/.test(left.text.toString());
}

/**
 * Tells whether an expression is the raw value of a custom property, where `#{}` is the one way
 * to write a Sass value.
 *
 * @param statement - The statement that holds the expression
 * @param expression - An expression of the statement
 * @returns `true` for the text after `--name:`
 */
function isCustomPropertyValue(statement: Node, expression: AnyExpression): boolean {
  return (
    statement.type === 'decl' &&
    (statement as Declaration).prop.startsWith('--') &&
    (expression.parent as object) === statement
  );
}

/**
 * Stylelint rule function for `sass/dimension-no-non-numeric-values`.
 *
 * Reads each expression of a declaration, a variable and a Sass at-rule, and finds two forms:
 *
 * 1. String concatenation: `+ "px"`, `+ "em"`, etc.
 * 2. Interpolation + unit: `#{...}px`, `#{...}%`, etc.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!validOptions) return;

    root.walk((node) => {
      if (!holdsValues(node)) return;
      const text = nodeText(node);
      const from = node.source!.start!.offset;
      const report = (message: string, index: number, endIndex: number): void => {
        utils.report({
          message,
          node,
          ...rangeInNode(node, index, endIndex),
          result,
          ruleName,
        });
      };

      walkExpressions(node, (expression) => {
        const { source } = expression;
        if (!source) return;
        const index = source.start!.offset - from;
        const endIndex = source.end!.offset - from;
        if (isOperation(expression)) {
          const { left, operator, right } = expression;
          if (operator !== '+' || right.sassType !== 'string' || !endsWithValue(left)) return;
          if (UNIT.test(right.text.toString())) report(messages.rejectedConcat, index, endIndex);
          return;
        }
        if (expression.sassType !== 'string' || isCustomPropertyValue(node, expression)) return;
        const unit = PERCENT.test(text.slice(endIndex, endIndex + 2)) ? 1 : 0;
        if (INTERPOLATED_DIMENSION.test(rawText(text.slice(index, endIndex + unit)))) {
          report(messages.rejectedInterp, index, endIndex + unit);
        }
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
