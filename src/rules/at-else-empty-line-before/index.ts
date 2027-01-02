/**
 * Rule: `sass/at-else-empty-line-before`
 *
 * Disallow an empty line before `@else`.
 *
 * @example
 * ```sass
 * // BAD
 * @if $wide
 *   width: 100%
 *
 * @else
 *   width: 50%
 *
 * // GOOD
 * @if $wide
 *   width: 100%
 * @else
 *   width: 50%
 * ```
 */
import stylelint from 'stylelint';
import { clauseRange } from '../../utils/clauses.js';
import { placeFinder } from '../../utils/comments.js';
import { hasEmptyLine, spaceBefore } from '../../utils/empty-lines.js';
import { sourcePlace } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-else-empty-line-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-else-empty-line-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected empty line before @else',
});

/** The name of a clause. */
const NAME = '@else';

/**
 * Stylelint rule function for `sass/at-else-empty-line-before`.
 *
 * Reads the white space above each `@else` from the source text. `@elseif` passes, because Dart Sass
 * 2 writes it to the CSS.
 *
 * @param primary - `"never"`
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['never'],
    });
    if (!isValid) return;

    const place = placeFinder(root);
    root.walkAtRules('else', (clause) => {
      if (!clause.source?.start) return;
      const start = sourcePlace(clause).start + clauseRange(clause).index;
      if (!hasEmptyLine(spaceBefore(clause.source.input.css, start) ?? '')) return;
      utils.report({
        message: messages.rejected,
        node: clause,
        ...place(start, start + NAME.length),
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
