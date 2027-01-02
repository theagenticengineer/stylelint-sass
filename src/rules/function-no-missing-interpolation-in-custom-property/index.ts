/**
 * Rule: `sass/function-no-missing-interpolation-in-custom-property`
 *
 * Disallow a Sass function call outside `#{}` in a custom property. A custom property holds raw
 * text, so Sass writes the call to the CSS as it is.
 *
 * @example
 * ```sass
 * // BAD: the CSS holds the text `math.div(16px, 2)`
 * .a
 *   --size: math.div(16px, 2)
 *
 * // GOOD: the CSS holds `8px`
 * .a
 *   --size: #{math.div(16px, 2)}
 * ```
 */
import stylelint from 'stylelint';
import { isSassFunction, loadedModules, sassName } from '../../utils/modules.js';
import { customPropertyText } from '../../utils/raw-text.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-no-missing-interpolation-in-custom-property';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-no-missing-interpolation-in-custom-property.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, property: string) =>
    `Expected function "${name}" to be interpolated when using it with ${property}`,
});

/** A function call: a name, with or without a namespace, and `(`. */
const CALL = /(?<![\p{L}\p{N}_.$-])((?:[\p{L}_-][\p{L}\p{N}_-]*\.)?[\p{L}_-][\p{L}\p{N}_-]*)\(/gu;

/**
 * Finds the end of a call.
 *
 * @param text - The text, with strings and interpolations hidden
 * @param open - The index of the opening parenthesis
 * @returns The index after the closing parenthesis, or the length of the text
 */
function callEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i + 1;
  }
  return text.length;
}

/**
 * Stylelint rule function for `sass/function-no-missing-interpolation-in-custom-property`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each custom property of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const modules = loadedModules(root);
    // The name of a plain CSS function starts with `--`, and a call of it is CSS.
    const functions = new Set<string>();
    root.walkAtRules('function', ({ params }) => {
      const name = /^[^\s(]+/.exec(params)?.[0];
      if (name && !name.startsWith('--')) functions.add(sassName(name));
    });

    root.walkDecls((decl) => {
      const text = customPropertyText(decl);
      if (text === null) return;
      // `#{}` around the outer call covers the calls inside it.
      let end = 0;
      for (const { 0: call, 1: name = '', index } of text.matchAll(CALL)) {
        if (index < end) continue;
        if (!functions.has(sassName(name)) && !isSassFunction(name, modules)) continue;
        end = callEnd(text, index + call.length - 1);
        utils.report({
          message: messages.rejected(name, decl.prop),
          node: decl,
          ...rangeInNode(decl, index, index + name.length),
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
