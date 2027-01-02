/**
 * Rule: `sass/selector-no-adjacent-compounds`
 *
 * Disallow two compound selectors written next to each other without whitespace or a
 * combinator, such as `[class]a`. CSS never allowed it, and it is deprecated since
 * Dart Sass 1.100 and an error since 2.3.
 *
 * @example
 * ```sass
 * // BAD: a type selector follows an attribute selector
 * [class]a
 *   color: red
 *
 * // GOOD: the type selector comes first
 * a[class]
 *   color: red
 * ```
 */
import stylelint from 'stylelint';
import { holdsSelector } from '../../utils/at-root.js';
import { interpolationEnd } from '../../utils/interpolation.js';
import { isNestedProperty, rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/** Fully qualified rule name including the plugin namespace. */
const ruleName = 'sass/selector-no-adjacent-compounds';

/** Rule metadata for documentation linking. */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-no-adjacent-compounds.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param before - The simple selector that ends the first compound, such as `[class]`
 * @param after - The selector that starts the second compound, such as `a`
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (before: string, after: string) =>
    `Expected whitespace or a combinator between "${before}" and "${after}"`,
});

/**
 * A character that starts a type selector or its namespace prefix (`|`). Dart Sass
 * accepts a universal selector right after a compound, such as `[x]*`, so `*` is left out.
 */
const TYPE_START = /[a-zA-Z_\-\\|]|[^\p{ASCII}]/u;

/** A character that continues an identifier. */
const IDENT_CHAR = /[a-zA-Z0-9_\-\\]|[^\p{ASCII}]/u;

/** One adjacent pair found in a selector's source. */
interface Adjacency {
  /** Offset in the selector source where the second compound starts. */
  start: number;
  /** Offset in the selector source just after the second compound's first selector. */
  end: number;
  /** The simple selector that ends the first compound. */
  before: string;
  /** The selector that starts the second compound. */
  after: string;
}

/**
 * Finds every place in a selector where a compound ends with `]`, `)` or `*` and the next compound
 * starts right after it with a type selector.
 *
 * @param selector - The selector as written
 * @returns The adjacent pairs, in source order
 */
function findAdjacencies(selector: string): Adjacency[] {
  const found: Adjacency[] = [];
  const openers: number[] = [];
  let quote = '';
  // Adds the pair of a simple selector and the text after it, when a type selector starts there.
  const add = (begin: number, start: number): void => {
    if (!TYPE_START.test(selector[start] ?? '')) return;
    let end = start + 1;
    while (end < selector.length && IDENT_CHAR.test(selector[end]!)) end++;
    const before = selector.slice(begin, start);
    found.push({ start, end, before, after: selector.slice(start, end) });
  };
  for (let i = 0; i < selector.length; i++) {
    const char = selector[i]!;
    if (char === '\\') {
      i++;
      continue;
    }
    if (selector.startsWith('#{', i)) {
      // The interpolation can hold strings of its own, also inside a string.
      i = interpolationEnd(selector, i) - 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '[' || char === '(') openers.push(i);
    else if (char === ']' || char === ')') {
      const open = openers.pop() ?? 0;
      // A functional pseudo-class owns the name before its parenthesis, such as `:not`.
      let begin = open;
      if (char === ')') {
        while (begin > 0 && IDENT_CHAR.test(selector[begin - 1]!)) begin--;
        while (begin > 0 && selector[begin - 1] === ':') begin--;
      }
      add(begin, i + 1);
    } else if (char === '*' && openers.length === 0 && selector[i + 1] !== '|') {
      // In brackets, `*` can be a part of `*=` or of a language range such as `*-CH`.
      add(i, i + 1);
    }
  }
  return found;
}

/**
 * Stylelint rule function for `sass/selector-no-adjacent-compounds`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each selector of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    root.walk((node) => {
      if (node.type !== 'rule' && !(node.type === 'atrule' && holdsSelector(node))) return;
      if (isNestedProperty(node)) return;
      // sass-parser gives `[class]a` as `[class] a`, so only the source shows the missing space.
      for (const { before, after, start, end } of findAdjacencies(selectorText(node))) {
        utils.report({
          message: messages.rejected(before, after),
          node,
          ...rangeInNode(node, start, end),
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
