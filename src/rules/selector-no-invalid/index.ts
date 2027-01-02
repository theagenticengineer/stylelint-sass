/**
 * Rule: `sass/selector-no-invalid`
 *
 * Disallow invalid selectors. Runs the core rule `selector-no-invalid` on the selector view of
 * the file, where a placeholder and a suffix of the parent selector are CSS of the same length.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a, %card::before span
 *   top: 0
 * ```
 */
import stylelint from 'stylelint';
import { runCoreRule } from '../../utils/css-view.js';
import { buildSelectorView, sourceQuotes } from '../../utils/selector-view.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/selector-no-invalid';

/**
 * The core rule that checks the selector view. Stylelint 17.10.0 added it.
 */
const CORE_RULE = 'selector-no-invalid';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-no-invalid.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (selector: string, reason: string) =>
    `Invalid selector "${selector}"${reason ? `, ${reason}` : ''}`,
});

/** The start of the message of the core rule, before the selector that it quotes. */
const CORE_MESSAGE_START = 'Invalid selector "';

/**
 * Stylelint rule function for `sass/selector-no-invalid`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that checks the selector view of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;
    // An older Stylelint has no core rule to run.
    if (!(CORE_RULE in stylelint.rules)) return;

    const view = buildSelectorView(root, result);
    const run = { root: view.root, coreRule: CORE_RULE, settings: true, result, ruleName };
    await runCoreRule(run, (warning) => {
      const origin = view.origin(warning.node);
      if (!origin) return;
      // The line of the view text starts with the selector, so a column is an index.
      const index = warning.column - 1;
      const sameLine = warning.endLine === warning.line && warning.endColumn !== undefined;
      const endIndex = Math.min(
        origin.text.length,
        Math.max(index + 1, sameLine ? warning.endColumn! - 1 : index + 1),
      );
      // The core rule quotes the whole selector for a syntax error, and the reported part of a
      // list for each other reason. The view selector is CSS, so each quote comes from the
      // source: the user reads `%card`, and the view holds `.card`.
      const plain = (warning.node as { selector: string }).selector;
      const rest = warning.text.replace(` (${CORE_RULE})`, '').slice(CORE_MESSAGE_START.length);
      const whole = rest.startsWith(`${plain}"`);
      const quoted = whole ? plain.length : endIndex - index;
      const selector = whole ? origin.text : origin.text.slice(index, endIndex);
      const reason = rest.slice(quoted + 1).replace(/^, /, '');
      utils.report({
        message: messages.rejected,
        messageArgs: [
          selector.replace(/\s+/g, ' ').trim(),
          sourceQuotes(reason, plain, origin.text),
        ],
        node: origin.rule,
        ...rangeInNode(origin.rule, index, endIndex),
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
