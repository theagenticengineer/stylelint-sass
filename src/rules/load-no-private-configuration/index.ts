/**
 * Rule: `sass/load-no-private-configuration`
 *
 * Disallow a private variable in the configuration of a module. Dart Sass 2 stops there.
 *
 * @example
 * ```sass
 * // BAD
 * @use "theme" with ($-gap: 8px)
 *
 * // GOOD
 * @use "theme" with ($gap: 8px)
 * ```
 */
import type { Node } from 'postcss';
import type { ForwardRule, UseRule } from 'sass-parser';
import stylelint from 'stylelint';
import { configurationReader } from '../../utils/loads.js';
import { nodeText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/load-no-private-configuration';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/load-no-private-configuration.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string) => `Unexpected configuration of the private variable '${variable}'`,
});

/** A name that starts with `-` or `_` is private to its file. */
const PRIVATE = /^[-_]/;

/**
 * Stylelint rule function for `sass/load-no-private-configuration`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each configuration of a module
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    /**
     * Reports a private name.
     *
     * @param node - The statement that loads the module
     * @param index - The index of the name in the text of the statement
     * @param written - The name in the source
     * @param name - The name of the variable, without `$`
     */
    const check = (node: Node, index: number, written: string, name = written.slice(1)): void => {
      if (!PRIVATE.test(name)) return;
      utils.report({
        message: messages.rejected(`$${name}`),
        node,
        ...rangeInNode(node, index, index + written.length),
        result,
        ruleName,
      });
    };

    const readConfiguration = configurationReader(root);
    root.walk((node) => {
      const { configuration } = node as object as Partial<UseRule | ForwardRule>;
      for (const { source } of configuration?.variables() ?? []) {
        const index = source!.start!.offset - node.source!.start!.offset;
        check(node, index, /^\$[^\s:/]+/.exec(nodeText(node).slice(index))![0]);
      }
      for (const { key } of readConfiguration(node)) {
        const name = key.sassType === 'string' ? key.text.asPlain : null;
        if (name === null) continue;
        const from = node.source!.start!.offset;
        const index = key.source!.start!.offset - from;
        check(node, index, nodeText(node).slice(index, key.source!.end!.offset - from), name);
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
