/**
 * Rule: `sass/double-slash-comment-empty-line-before`
 *
 * Require or disallow an empty line before a `//` comment.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * .card
 *   padding: 8px
 *   // the grid
 *   display: grid
 *
 * // GOOD with "always"
 * .card
 *   padding: 8px
 *
 *   // the grid
 *   display: grid
 * ```
 */
import stylelint from 'stylelint';
import { placeFinder } from '../../utils/comments.js';
import { hasEmptyLine, neighbour, ownLineOf, spaceBefore } from '../../utils/empty-lines.js';
import { nodeText, sourcePlace } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/double-slash-comment-empty-line-before';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/double-slash-comment-empty-line-before.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected empty line before comment',
  rejected: 'Unexpected empty line before comment',
});

/** The secondary options. */
interface Options {
  /** The places with a form of their own. */
  except?: string | string[];
  /** The comments that the rule leaves out. */
  ignore?: string | string[];
}

/** The slashes, and the start of a command of Stylelint. */
const COMMAND = /^\/\/\s*stylelint-/;

/**
 * Stylelint rule function for `sass/double-slash-comment-empty-line-before`.
 *
 * Reads the white space above each `//` comment from the source text. The `//` lines below each other
 * are one comment. The first line of the file passes, and so does a comment after code.
 *
 * @param primary - `"always"` or `"never"`
 * @param secondaryOptions - `except` names places with a form of their own, and `ignore` the comments
 * that pass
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
          except: ['first-nested', 'inside-block'],
          ignore: ['stylelint-commands', 'between-comments', 'inside-block'],
        },
        optional: true,
      },
    );
    if (!isValid) return;

    const { except = [], ignore = [] } = (secondaryOptions ?? {}) as Options;
    const place = placeFinder(root);
    root.walkComments((comment) => {
      const start = ownLineOf(comment);
      if (start === null || !nodeText(comment).startsWith('//')) return;
      const { css } = comment.source!.input;
      const space = spaceBefore(css, start);
      if (space === null) return;

      const hasLine = hasEmptyLine(space);
      const previous = neighbour(comment, 'prev');
      // postcss-scss has a node for each line of a group.
      if (!hasLine && previous && nodeText(previous).startsWith('//')) return;
      const text = css.slice(start, sourcePlace(comment).end).trimEnd();
      const isInside = comment.parent!.type !== 'root';
      if (ignore.includes('stylelint-commands') && COMMAND.test(text)) return;
      if (ignore.includes('inside-block') && isInside) return;
      if (ignore.includes('between-comments') && previous?.type === 'comment') return;

      let expectsLine = primary === 'always';
      if (isInside && except.includes('first-nested') && !previous) expectsLine = false;
      else if (isInside && except.includes('inside-block')) expectsLine = !expectsLine;
      if (hasLine === expectsLine) return;

      utils.report({
        message: expectsLine ? messages.expected : messages.rejected,
        node: comment,
        ...place(start, start + text.length),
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
