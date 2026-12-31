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
import type { AtRule, Node } from 'postcss';
import type { AnyExpression, ForwardRule, IncludeRule, UseRule } from 'sass-parser';
import stylelint from 'stylelint';
import { argumentOf, callReader } from '../../utils/calls.js';
import { withoutParentheses, walkExpressions } from '../../utils/expressions.js';
import { isLoadCss } from '../../utils/loads.js';
import { loadedModules } from '../../utils/modules.js';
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

    const modules = loadedModules(root);
    const readCall = callReader(root);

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

    /**
     * Reads the keys of the map that `load-css()` or `load()` gives to a module.
     *
     * @param node - The statement that holds the map
     * @param argument - The argument `$with`
     */
    const checkMap = (node: Node, argument: AnyExpression | undefined): void => {
      const map = argument && withoutParentheses(argument);
      if (map?.sassType !== 'map') return;
      const from = node.source!.start!.offset;
      for (const entry of map.nodes) {
        const key = withoutParentheses(entry.key);
        const name = key.sassType === 'string' ? key.text.asPlain : null;
        if (name === null) continue;
        const { start, end } = key.source!;
        const index = start!.offset - from;
        check(node, index, nodeText(node).slice(index, end!.offset - from), name);
      }
    };

    root.walk((node) => {
      const { configuration } = node as object as Partial<UseRule | ForwardRule>;
      for (const { source } of configuration?.variables() ?? []) {
        const index = source!.start!.offset - node.source!.start!.offset;
        check(node, index, /^\$[^\s:/]+/.exec(nodeText(node).slice(index))![0]);
      }
      if (node.type === 'atrule' && isLoadCss(node as AtRule, modules)) {
        checkMap(node, argumentOf((node as object as IncludeRule).arguments, 'with', 1));
      }
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        if (call?.name !== 'load') return;
        checkMap(node, argumentOf(call.expression.arguments, 'with', 1));
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
