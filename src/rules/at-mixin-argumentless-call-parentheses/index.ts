/**
 * Rule: `sass/at-mixin-argumentless-call-parentheses`
 *
 * Require or disallow the parentheses of an `@include` with no argument.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * .card
 *   +box()
 *
 * // GOOD with "never"
 * .card
 *   +box
 * ```
 */
import stylelint from 'stylelint';
import { NAME } from '../../utils/parentheses.js';
import { rangeInNode, textBeforeChildren, withoutCommentText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-mixin-argumentless-call-parentheses';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-mixin-argumentless-call-parentheses.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (name: string) => `Expected "()" in the call of "${name}"`,
  rejected: (name: string) => `Unexpected "()" in the call of "${name}"`,
});

/** The start of a call, up to the end of the name of the mixin. */
const CALL = new RegExp(String.raw`^(?:\+|@include(?![\w-]))\s*(${NAME})`, 'i');

/** A name that ends in an escape such as `\28`. It takes one space after it into the name. */
const ENDS_IN_ESCAPE = /\\[\da-f]{1,6}$/i;

/**
 * Stylelint rule function for `sass/at-mixin-argumentless-call-parentheses`.
 *
 * Accepts a comment inside the parentheses, and it reads no `using ($value)` of a content block.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that reads each `@include`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!isValid) return;

    root.walkAtRules('include', (atRule) => {
      const text = textBeforeChildren(atRule);
      const code = withoutCommentText(text);
      const call = CALL.exec(code);
      if (!call) return;
      const name = call[1]!;
      let endIndex = call[0].length;
      let index = endIndex - name.length;
      const open = endIndex + /^\s*/.exec(code.slice(endIndex))![0].length;
      const hasArguments = code[open] === '(';

      if (primary === 'always' && hasArguments) return;
      if (primary === 'never') {
        const pair = /^\(\s*\)/.exec(text.slice(open));
        if (!pair || ENDS_IN_ESCAPE.test(name)) return;
        index = open;
        endIndex = open + pair[0].length;
      }
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        messageArgs: [name],
        node: atRule,
        ...rangeInNode(atRule, index, endIndex),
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
