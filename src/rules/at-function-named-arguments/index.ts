/**
 * Rule: `sass/at-function-named-arguments`
 *
 * Require or disallow names for the arguments of a call of a Sass function.
 *
 * @example
 * ```sass
 * // BAD with "never"
 * .a
 *   width: column($count: 2)
 *
 * // GOOD with "never"
 * .a
 *   width: column(2)
 * ```
 */
import type { Root } from 'postcss';
import stylelint from 'stylelint';
import { walkExpressions } from '../../utils/expressions.js';
import { checkNamedArguments, type ArgumentCall } from '../../utils/named-arguments.js';
import { nodeText, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-function-named-arguments';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-function-named-arguments.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (argument: string, name: string) =>
    `Expected the argument name "$${argument}" in the call of "${name}"`,
  rejected: (argument: string, name: string) =>
    `Unexpected argument name "$${argument}" in the call of "${name}"`,
});

/**
 * Lists each function call that Sass evaluates.
 *
 * @param root - The root of the sass-parser tree
 * @returns The calls, in source order
 */
function callsOf(root: Root): ArgumentCall[] {
  const calls: ArgumentCall[] = [];
  root.walk((node) => {
    if (!node.source?.start || node.type === 'comment') return;
    const text = nodeText(node);
    const start = startOffset(node);
    walkExpressions(node, (expression) => {
      // sass-parser gives no place to the old form `if($a, $b, $c)`.
      if (expression.sassType !== 'function-call' || !expression.source?.start) return;
      const index = expression.source.start.offset - start;
      calls.push({
        node,
        name: expression.name,
        namespace: expression.namespace,
        arguments: expression.arguments.nodes,
        text: text.slice(index, expression.source.end!.offset - start),
        index,
      });
    });
  });
  return calls;
}

/**
 * Stylelint rule function for `sass/at-function-named-arguments`.
 *
 * @param primary - The primary option: `"always"` or `"never"`
 * @param secondaryOptions - `ignore: ["single-argument"]` and `ignoreFunctions`
 * @returns A PostCSS plugin callback that reads each function call of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const rule = {
      ruleName,
      kind: 'function',
      ignoreOption: 'ignoreFunctions',
      messages,
      callsOf,
    } as const;
    checkNamedArguments(rule, primary, secondaryOptions, root, result);
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
