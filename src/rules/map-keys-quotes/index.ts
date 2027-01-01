/**
 * Rule: `sass/map-keys-quotes`
 *
 * Require quotes around the keys of a map.
 *
 * @example
 * ```sass
 * // BAD
 * $fonts: (Helvetica: 14px, Arial: 25px)
 *
 * // GOOD
 * $fonts: ("Helvetica": 14px, "Arial": 25px)
 * ```
 */
import type { AnyExpression, MapExpression, StringExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { walkExpressions } from '../../utils/expressions.js';
import { nodeText, rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/map-keys-quotes';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/map-keys-quotes.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (key: string) => `Expected quotes around the map key "${key}"`,
});

/** A text that quotes leave as it is. An escape such as `a\.b` reads in another way in quotes. */
const PLAIN = /^[\w\u0080-\uFFFF-]*$/;

/** The name of a color, such as `red`. Sass reads `#fff` as a color too. */
const COLOR_NAME = /^[a-z]+$/i;

/** The keys that can hold a color which the file does not show. */
const CAN_BE_COLOR: ReadonlySet<string> = new Set(['variable', 'function-call']);

/**
 * Tells whether a key is a text with no quotes.
 *
 * @param key - The key of a map
 * @returns `true` for `a`, `a-#{$b}` and `#{$a}`
 */
function isUnquoted(key: AnyExpression): boolean {
  if (key.sassType !== 'string' || (key as StringExpression).quotes) return false;
  return (key as StringExpression).text.nodes.every(
    (part) => typeof part !== 'string' || PLAIN.test(part),
  );
}

/**
 * Stylelint rule function for `sass/map-keys-quotes`.
 *
 * @param primary - The primary option: `"always"`
 * @returns A PostCSS plugin callback that reads each map of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always'],
    });
    if (!validOptions) return;

    root.walk((node) => {
      if (!node.source?.start) return;
      const text = nodeText(node);
      const start = startOffset(node);

      walkExpressions(node, (expression) => {
        if (expression.sassType !== 'map') return;
        const keys = (expression as MapExpression).nodes.map(({ key }) => {
          // sass-parser gives the old `if($a, $b, $c)` no place.
          const index = (key.source?.start?.offset ?? start) - start;
          const endIndex = (key.source?.end?.offset ?? start) - start;
          const written = text.slice(index, endIndex);
          const isName = key.sassType === 'color' && COLOR_NAME.test(written);
          return { key, index, endIndex, written, isName };
        });
        // In a map of colors, `red` is a color like the other keys.
        const hasColors = keys.some(
          ({ key, isName }) =>
            CAN_BE_COLOR.has(key.sassType) || (key.sassType === 'color' && !isName),
        );

        for (const { key, index, endIndex, written, isName } of keys) {
          if (!(isName ? !hasColors : isUnquoted(key))) continue;
          utils.report({
            message: messages.expected,
            messageArgs: [written],
            node,
            ...rangeInNode(node, index, endIndex),
            result,
            ruleName,
          });
        }
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
