/**
 * Rule: `sass/function-no-unknown`
 *
 * Disallow a call of a function that neither CSS nor Sass nor the file defines. The core rule
 * `function-no-unknown` answers for CSS, and this rule adds the names that Sass knows.
 *
 * @example
 * ```sass
 * // BAD: Sass writes `clac(1px)` to the CSS
 * .a
 *   width: clac(1px)
 * ```
 */
import stylelint from 'stylelint';
import { ownFunctions, writtenCalls } from '../../utils/calls.js';
import { RECENT_CSS_FUNCTIONS, unknownToCss } from '../../utils/css-functions.js';
import {
  hasForeignMembers,
  isGlobalFunction,
  loadedModules,
  sassName,
} from '../../utils/modules.js';
import { matchesOption } from '../../utils/patterns.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-no-unknown';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-no-unknown.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected unknown function "${name}"`,
});

/** The core rule of Stylelint 17 reports a prefixed name that its list lacks. */
const VENDOR_PREFIX = /^-\w+-/;

/**
 * Stylelint rule function for `sass/function-no-unknown`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary option of the core rule: `ignoreFunctions`
 * @returns A PostCSS plugin callback that reads each function call of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          ignoreFunctions: [
            (value: unknown) => typeof value === 'string' || value instanceof RegExp,
          ],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const modules = loadedModules(root);
    if (hasForeignMembers(root, modules)) return;

    const functions = ownFunctions(root);
    const { ignoreFunctions } = (secondaryOptions ?? {}) as { ignoreFunctions?: unknown };

    const calls = writtenCalls(root).filter(({ node, name }) => {
      if (node.type === 'comment') return false;
      // A condition of `@supports` asks for a value that a browser may not know.
      if (node.type === 'atrule' && /^(?:supports|import)$/i.test(node.name)) return false;
      if (matchesOption(ignoreFunctions, name)) return false;
      const [namespace, member] = name.split('.');
      // Sass itself stops at an unknown member of a loaded module.
      if (member !== undefined) return !modules.namespaces.has(namespace!);
      if (VENDOR_PREFIX.test(name) || RECENT_CSS_FUNCTIONS.has(name.toLowerCase())) return false;
      return !functions.has(sassName(name)) && !isGlobalFunction(name, modules);
    });
    const unknown = await unknownToCss(
      new Set(calls.map(({ name }) => name).filter((name) => !name.includes('.'))),
      result,
      ruleName,
    );

    for (const { node, name, index } of calls) {
      if (!name.includes('.') && !unknown.has(name)) continue;
      utils.report({
        message: messages.rejected,
        messageArgs: [name],
        node,
        ...rangeInNode(node, index, index + name.length),
        result,
        ruleName,
      });
    }
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
