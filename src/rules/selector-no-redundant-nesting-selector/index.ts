/**
 * Rule: `sass/selector-no-redundant-nesting-selector`
 *
 * Disallow redundant nesting selectors (`&`) that don't add meaning.
 * A lone `&` at the start of a selector that doesn't concatenate or use
 * pseudo-classes/elements produces the same output as omitting it.
 *
 * @example
 * ```sass
 * // BAD — redundant &
 * .parent
 *   & .child
 *     color: red
 *
 * // GOOD — & omitted
 * .parent
 *   .child
 *     color: red
 * ```
 */
import type { ChildNode, Document, Rule } from 'postcss';
import stylelint from 'stylelint';
import { rawText } from '../../utils/raw-text.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/selector-no-redundant-nesting-selector';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-no-redundant-nesting-selector.md',
  fixable: true,
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected redundant nesting selector (&)',
});

/**
 * Pattern that matches a redundant `&` at the start of a single selector.
 *
 * A nesting selector is redundant when it appears at the very beginning
 * followed by whitespace (optionally with a combinator like `>`, `+`, `~`).
 * This means it simply re-states the parent context without concatenation,
 * pseudo-classes, pseudo-elements, or compound selectors.
 *
 * Examples that match (redundant):
 * - `& .child`
 * - `& > .child`
 * - `& + .sibling`
 * - `& ~ .general`
 *
 * Examples that do NOT match (meaningful):
 * - `&--modifier` (BEM concatenation)
 * - `&:hover` (pseudo-class)
 * - `&::before` (pseudo-element)
 * - `&.class` (compound)
 * - `.parent &` (non-first position)
 * - `&` (lone ampersand)
 */
const REDUNDANT_NESTING_RE = /^&\s+/;

/**
 * Check whether a single selector has a redundant leading `&`.
 *
 * Sass adds the parent alone to a selector with no `&`. With a second `&`, as in
 * `& .b:not(&--c)`, the first one is needed.
 *
 * @param selector - A single selector of a list, trimmed
 * @returns `true` when the selector starts with a redundant `&`
 */
function isRedundant(selector: string): boolean {
  return REDUNDANT_NESTING_RE.test(selector) && !rawText(selector).includes('&', 1);
}

/**
 * Split a selector list at its commas. A comma inside `( )`, `[ ]`, a string or an interpolation
 * stays in its selector.
 *
 * @param list - The selector of a rule
 * @returns The selectors, with the spaces around them
 */
function selectorsOf(list: string): string[] {
  const code = rawText(list);
  const selectors: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')') depth--;
    else if (code[i] === ',' && depth === 0) {
      selectors.push(list.slice(start, i));
      start = i + 1;
    }
  }
  return [...selectors, list.slice(start)];
}

/** The query of an `@at-root` that keeps the rules around it, such as `(without: media)`. */
const KEEPS_RULES = /^\((?:without:(?!.*\b(?:all|rule)\b)|with:.*\b(?:all|rule)\b)/i;

/**
 * Check whether a rule sits inside another style rule, through any at-rules in between.
 *
 * @param rule - The rule to check
 * @returns `true` when an ancestor is a style rule that Sass adds to the selector
 */
function hasParentRule(rule: Rule): boolean {
  let ancestor = rule.parent as ChildNode | Document | undefined;
  while (ancestor) {
    if (ancestor.type === 'rule') return true;
    if (ancestor.type === 'atrule') {
      if (ancestor.name === 'mixin') return false;
      if (ancestor.name === 'at-root' && !KEEPS_RULES.test(ancestor.params)) return false;
    }
    ancestor = ancestor.parent as typeof ancestor;
  }
  return false;
}

/**
 * Stylelint rule function for `sass/selector-no-redundant-nesting-selector`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that walks rule nodes
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!validOptions) return;

    root.walkRules((rule) => {
      // Without a parent rule, `&` is the scoping root (Dart Sass 1.99) or, in a `@mixin`, the
      // rule that includes it, so `& .x` differs from `.x` and stays. In `@at-root`, Sass adds no
      // parent to `.x`.
      if (!hasParentRule(rule)) return;

      const parts = selectorsOf(rule.selector);

      for (const part of parts) {
        const trimmed = part.trim();

        if (isRedundant(trimmed)) {
          utils.report({
            message: messages.rejected,
            node: rule,
            result,
            ruleName,
            word: '&',
            fix: {
              apply: () => {
                // Remove the redundant "& " from each matching part
                rule.selector = parts
                  .map((p) => {
                    const t = p.trim();
                    if (isRedundant(t)) {
                      return p.replace(/&\s+/, '');
                    }
                    return p;
                  })
                  .join(',');
              },
              node: rule,
            },
          });
          // Report once per rule node, even if multiple parts are redundant
          break;
        }
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
