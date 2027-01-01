/**
 * Rule: `sass/at-mixin-named-arguments`
 *
 * Require or disallow names for the arguments of an `@include`.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * .a
 *   +size(1px, 2px)
 *
 * // GOOD with "always"
 * .a
 *   +size($width: 1px, $height: 2px)
 * ```
 */
import type { ChildNode, Root } from 'postcss';
import type { IncludeRule } from 'sass-parser';
import stylelint from 'stylelint';
import { checkNamedArguments, type ArgumentCall } from '../../utils/named-arguments.js';
import { textBeforeChildren } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-mixin-named-arguments';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-mixin-named-arguments.md',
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
 * Lists each `@include` of a file that has an argument list.
 *
 * @param root - The root of the sass-parser tree
 * @returns The calls, in source order
 */
function callsOf(root: Root): ArgumentCall[] {
  const calls: ArgumentCall[] = [];
  root.walkAtRules('include', (rule) => {
    const include = rule as unknown as IncludeRule;
    // The tree of another parser has no arguments.
    if (!include.arguments) return;
    calls.push({
      node: rule as ChildNode,
      name: include.includeName,
      namespace: include.namespace,
      arguments: include.arguments.nodes,
      text: textBeforeChildren(rule),
      index: 0,
    });
  });
  return calls;
}

/**
 * Stylelint rule function for `sass/at-mixin-named-arguments`.
 *
 * @param primary - The primary option: `"always"` or `"never"`
 * @param secondaryOptions - `ignore: ["single-argument"]` and `ignoreMixins`
 * @returns A PostCSS plugin callback that reads each `@include` of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const rule = {
      ruleName,
      kind: 'mixin',
      ignoreOption: 'ignoreMixins',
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
