/**
 * Rule: `sass/dollar-variable-empty-line-after`
 *
 * Require or disallow an empty line after a variable.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * .card
 *   $gap: 8px
 *   padding: $gap
 *
 * // GOOD with "always"
 * .card
 *   $gap: 8px
 *
 *   padding: $gap
 * ```
 */
import stylelint from 'stylelint';
import { placeFinder } from '../../utils/comments.js';
import { hasEmptyLine, inSingleLineBlock, neighbour, spaceAfter } from '../../utils/empty-lines.js';
import { classifyChild, VARIABLE } from '../../utils/ordering.js';
import { sourcePlace } from '../../utils/source.js';
import { writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-empty-line-after';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-empty-line-after.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected an empty line after $-variable',
  rejected: 'Unexpected empty line after $-variable',
});

/** The secondary options. */
interface Options {
  /** The places that turn the first option back. */
  except?: string | string[];
  /** The places that the rule leaves out. */
  ignore?: string | string[];
}

/** The next clause of an `@if`. */
const ELSE = /@else(?![\w-])/iy;

/**
 * Stylelint rule function for `sass/dollar-variable-empty-line-after`.
 *
 * Reads the white space below each variable from the source text. The last line of the file passes.
 * In the indented syntax, the empty line after a block stands after its last variable too, so the
 * rule never asks to take it out.
 *
 * @param primary - `"always"` or `"never"`
 * @param secondaryOptions - The places of `except` and of `ignore`
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const isValid = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: ['always', 'never'] },
      {
        actual: secondaryOptions,
        possible: {
          except: ['last-nested', 'before-comment', 'before-dollar-variable'],
          ignore: ['before-comment', 'inside-single-line-block'],
        },
        optional: true,
      },
    );
    if (!isValid) return;

    const { except = [], ignore = [] } = (secondaryOptions ?? {}) as Options;
    const place = placeFinder(root);
    root.walkDecls(VARIABLE, (decl) => {
      if (!decl.source?.start) return;
      const { css } = decl.source.input;
      const { start, end } = sourcePlace(decl);
      const { space, next: offset } = spaceAfter(css, end);
      if (offset === css.length) return;

      const next = neighbour(decl, 'next');
      const isBeforeComment = next?.type === 'comment';
      const isBeforeVariable = next !== undefined && classifyChild(next) === 'variable';
      if (ignore.includes('before-comment') && isBeforeComment) return;
      if (ignore.includes('inside-single-line-block') && inSingleLineBlock(decl)) return;

      const hasLine = hasEmptyLine(space);
      const isLast = !next && decl.parent!.type !== 'root';
      // No brace closes the block of a `.sass` file.
      if (isLast && css[offset] !== '}') {
        ELSE.lastIndex = offset;
        if (hasLine || ELSE.test(css)) return;
      }

      const isException =
        (except.includes('last-nested') && isLast) ||
        (except.includes('before-comment') && isBeforeComment) ||
        (except.includes('before-dollar-variable') && isBeforeVariable);
      const expectsLine = (primary === 'always') !== isException;
      if (hasLine === expectsLine) return;
      // `sass/dollar-variable-empty-line-before` reads the empty line between two variables.
      if (primary === 'always' && isBeforeVariable && hasLine) return;

      utils.report({
        message: expectsLine ? messages.expected : messages.rejected,
        node: decl,
        ...place(start, start + writtenName(decl).length),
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
