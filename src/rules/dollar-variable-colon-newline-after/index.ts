/**
 * Rule: `sass/dollar-variable-colon-newline-after`
 *
 * Require a line break after the colon of a variable.
 *
 * @example
 * ```sass
 * // BAD with "always-multi-line"
 * $width: max(10px,
 *   20px)
 *
 * // GOOD with "always-multi-line"
 * $width:
 *   max(10px,
 *     20px)
 * ```
 */
import stylelint from 'stylelint';
import { hasLineBreak, variableColon } from '../../utils/lines.js';
import { hideQuoted } from '../../utils/raw-text.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-colon-newline-after';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-colon-newline-after.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: 'Expected a line break after ":"',
  expectedMultiLine: 'Expected a line break after ":" with a value on several lines',
});

/**
 * Tells whether one pair of parentheses holds the whole value, as in a map.
 *
 * @param value - The value of a variable, with its flags and with no comment
 * @returns `false` for `(1px + 2px) * (3)`, which starts and ends with a parenthesis
 */
function isInParentheses(value: string): boolean {
  if (!value.startsWith('(')) return false;
  const code = hideQuoted(value);
  let depth = 0;
  for (const { 0: bracket, index } of code.matchAll(/[()]/g)) {
    depth += bracket === '(' ? 1 : -1;
    if (depth === 0) return /^(?:\s*!\s*(?:default|global))*$/i.test(code.slice(index + 1));
  }
  return false;
}

/**
 * Stylelint rule function for `sass/dollar-variable-colon-newline-after`.
 *
 * @param primary - `"always"` or `"always-multi-line"`
 * @returns A PostCSS plugin callback that reads each variable declaration
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const isValid = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'always-multi-line'],
    });
    if (!isValid) return;

    root.walkDecls(/^(?:[^$.#]+\.)?\$/, (decl) => {
      const colon = variableColon(decl);
      if (!colon || hasLineBreak(colon.gap)) return;
      const isMultiLine = hasLineBreak(colon.value);
      if (isMultiLine ? isInParentheses(colon.value) : primary !== 'always') return;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.expectedMultiLine,
        node: decl,
        ...rangeInNode(decl, colon.index, colon.index + 1),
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
