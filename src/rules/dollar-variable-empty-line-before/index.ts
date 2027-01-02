/**
 * Rule: `sass/dollar-variable-empty-line-before`
 *
 * Require or disallow an empty line before a variable.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * .card
 *   color: inherit
 *   $gap: 8px
 *
 * // GOOD with "always"
 * .card
 *   color: inherit
 *
 *   $gap: 8px
 * ```
 */
import stylelint from 'stylelint';
import { placeFinder } from '../../utils/comments.js';
import {
  hasEmptyLine,
  inSingleLineBlock,
  neighbour,
  spaceBefore,
} from '../../utils/empty-lines.js';
import { classifyChild, VARIABLE } from '../../utils/ordering.js';
import { sourcePlace } from '../../utils/source.js';
import { writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-empty-line-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-empty-line-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected an empty line before $-variable',
  rejected: 'Unexpected empty line before $-variable',
});

/** The secondary options. */
interface Options {
  /** The places that turn the first option back. */
  except?: string | string[];
  /** The places that the rule leaves out. */
  ignore?: string | string[];
}

/**
 * Stylelint rule function for `sass/dollar-variable-empty-line-before`.
 *
 * Reads the white space above each variable from the source text. The first line of the file passes.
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
          except: ['first-nested', 'after-comment', 'after-dollar-variable'],
          ignore: ['after-comment', 'inside-single-line-block', 'after-dollar-variable'],
        },
        optional: true,
      },
    );
    if (!isValid) return;

    const { except = [], ignore = [] } = (secondaryOptions ?? {}) as Options;
    const place = placeFinder(root);
    root.walkDecls(VARIABLE, (decl) => {
      if (!decl.source?.start) return;
      const { start } = sourcePlace(decl);
      const space = spaceBefore(decl.source.input.css, start);
      if (space === null) return;

      const previous = neighbour(decl, 'prev');
      const isAfterComment = previous?.type === 'comment';
      const isAfterVariable = previous !== undefined && classifyChild(previous) === 'variable';
      if (ignore.includes('after-comment') && isAfterComment) return;
      if (ignore.includes('after-dollar-variable') && isAfterVariable) return;
      if (ignore.includes('inside-single-line-block') && inSingleLineBlock(decl)) return;

      // At most one of the three places fits a variable.
      const isException =
        (except.includes('first-nested') && !previous && decl.parent!.type !== 'root') ||
        (except.includes('after-comment') && isAfterComment) ||
        (except.includes('after-dollar-variable') && isAfterVariable);
      const expectsLine = (primary === 'always') !== isException;
      if (hasEmptyLine(space) === expectsLine) return;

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
