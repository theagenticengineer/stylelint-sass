/**
 * Rule: `sass/dollar-variable-default`
 *
 * Require `!default` on a variable that gets its first value.
 *
 * @example
 * ```sass
 * // BAD
 * $gap: 1px
 *
 * // GOOD
 * $gap: 1px !default
 * ```
 */
import stylelint from 'stylelint';
import { rangeInNode } from '../../utils/source.js';
import { isOwnVariable } from '../../utils/variable-effects.js';
import { oldValueReader, writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-default';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-default.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (variable: string) => `Expected !default on '${variable}'`,
});

/**
 * Stylelint rule function for `sass/dollar-variable-default`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - `ignore: ["local"]` passes the variables outside the root
 * @returns A PostCSS plugin callback that reads each variable
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: [true] },
      { actual: secondaryOptions, possible: { ignore: ['local'] }, optional: true },
    );
    if (!validOptions) return;

    const { ignore } = (secondaryOptions ?? {}) as { ignore?: string | string[] };
    const ignoresLocal = [ignore].flat().includes('local');
    const canHaveValue = oldValueReader(root);

    root.walkDecls(/^\$/, (decl) => {
      if (!isOwnVariable(decl) || decl.guarded || decl.global) return;
      if (ignoresLocal && decl.parent !== root) return;
      const written = writtenName(decl);
      // Another file cannot set a private variable.
      if (/^\$[-_]/.test(written) || canHaveValue(decl)) return;
      utils.report({
        message: messages.expected,
        messageArgs: [written],
        node: decl,
        ...rangeInNode(decl, 0, written.length),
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
