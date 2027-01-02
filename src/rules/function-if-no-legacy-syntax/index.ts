/**
 * Rule: `sass/function-if-no-legacy-syntax`
 *
 * Disallow the old syntax of `if()`, with commas between the arguments. Dart Sass 1.95 and later
 * deprecate it, and read the syntax of CSS.
 *
 * @example
 * ```sass
 * // BAD
 * padding: if($wide, 8px, 4px)
 *
 * // GOOD
 * padding: if(sass($wide): 8px; else: 4px)
 * ```
 */
import stylelint from 'stylelint';
import { walkExpressions } from '../../utils/expressions.js';
import { nodeText, rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-if-no-legacy-syntax';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-if-no-legacy-syntax.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected:
    "Unexpected legacy syntax of 'if()'. " +
    "Use 'if(sass(<condition>): <value>; else: <value>)' instead",
});

/**
 * The name `if` before the arguments. Each letter can be an escape, and a white space can end one:
 * `i\66 `.
 */
const NAME = /(?:\\?i|\\0{0,4}69\s?)(?:f|\\0{0,4}66\s?)$/;

/**
 * Stylelint rule function for `sass/function-if-no-legacy-syntax`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of `if()`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walk((node) => {
      walkExpressions(node, (expression) => {
        // sass-parser gives the syntax of CSS as `if-expr`. Sass runs its own `if()` for the old
        // syntax, also in a file with another function `if`.
        if (expression.sassType !== 'function-call') return;
        if (expression.name !== 'if' || expression.namespace) return;
        // sass-parser gives no source to the call itself. sass-parser 0.4.36 and older versions give
        // the syntax of CSS as a call too, and its arguments have no source.
        const { source } = expression.arguments;
        if (!source) return;
        const endIndex = source.start!.offset - startOffset(node);
        const [name] = NAME.exec(nodeText(node).slice(0, endIndex)) ?? ['if'];
        utils.report({
          message: messages.rejected,
          node,
          ...rangeInNode(node, endIndex - name.length, endIndex),
          result,
          ruleName,
        });
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
