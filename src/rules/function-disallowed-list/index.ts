/**
 * Rule: `sass/function-disallowed-list`
 *
 * Specify a list of disallowed Sass functions.
 *
 * @example
 * ```sass
 * // BAD, with ["my-fn"]
 * .a
 *   width: my-fn(1px)
 * ```
 */
import stylelint from 'stylelint';
import { ownFunctions, writtenCalls, type WrittenCall } from '../../utils/calls.js';
import { RECENT_CSS_FUNCTIONS, unknownToCss } from '../../utils/css-functions.js';
import { builtInModuleOf, loadedModules, sassName } from '../../utils/modules.js';
import { isNameOrPattern, matchesSassName } from '../../utils/patterns.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-disallowed-list';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-disallowed-list.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected function "${name}"`,
});

/** A name with the prefix of a browser, or the name of a function that CSS defines. */
const CSS_PREFIX = /^-(?:-|(?:apple|khtml|moz|ms|o|webkit)-)/i;

/**
 * Stylelint rule function for `sass/function-disallowed-list`.
 *
 * @param primary - The names and the patterns of the disallowed functions
 * @returns A PostCSS plugin callback that reads each function call of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [isNameOrPattern],
    });
    if (!validOptions) return;

    const modules = loadedModules(root);
    const own = ownFunctions(root);

    /**
     * Finds the `sass:` module of a call with no namespace, which `as *` loads.
     *
     * @param call - A call
     * @returns The name of the module, such as `math`
     */
    const moduleOf = ({ name, isText }: WrittenCall): string | undefined =>
      isText || own.has(sassName(name)) ? undefined : builtInModuleOf(sassName(name), modules);

    /**
     * Lists the names that an entry can have for a call.
     *
     * @param call - A call
     * @returns For `m.div()`: `m.div`, `div`, and `math.div` when `m` is `sass:math`
     */
    const namesOf = (call: WrittenCall): string[] => {
      const [member, namespace] = call.name.split('.').reverse() as [string, string?];
      const url = namespace ? modules.namespaces.get(namespace) : `sass:${moduleOf(call)}`;
      const names = [call.name, member];
      return url?.startsWith('sass:') ? [...names, `${url.slice(5)}.${member}`] : names;
    };
    const calls = writtenCalls(root).filter((call) => matchesSassName(primary, namesOf(call)));

    /**
     * Tells whether a call can name a function of CSS.
     *
     * @param call - A call
     * @returns `false` for a function of a module or of the file, and for the global `random(10)`
     */
    const canBeCss = (call: WrittenCall): boolean => {
      const { name, expression } = call;
      if (name.includes('.') || moduleOf(call)) return false;
      if (!expression) return true;
      // `random()` of CSS takes two values or more, and an argument with `...` can hold them.
      const { nodes } = expression.arguments;
      if (name === 'random' && nodes.length < 2 && !nodes[0]?.rest) return false;
      return !own.has(sassName(name));
    };
    const unknown = await unknownToCss(
      new Set(calls.filter(canBeCss).map(({ name }) => name)),
      result,
      ruleName,
    );

    for (const call of calls) {
      const { node, name, index } = call;
      // The core rule of Stylelint takes each name such as `-my-fn` for a prefixed one.
      const isCss = name.startsWith('-')
        ? CSS_PREFIX.test(name)
        : !unknown.has(name) || RECENT_CSS_FUNCTIONS.has(name.toLowerCase());
      if (canBeCss(call) && isCss) continue;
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
ruleFunction.primaryOptionArray = true;

export default createPlugin(ruleName, ruleFunction);
