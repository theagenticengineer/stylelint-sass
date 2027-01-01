/**
 * Rule: `sass/selector-class-pattern`
 *
 * Enforce a naming pattern for class selectors. The default is `kebab-case`.
 *
 * @example
 * ```sass
 * // BAD
 * .siteNav
 *   top: 0
 *
 * // GOOD
 * .site-nav
 *   top: 0
 * ```
 */
import type { Rule } from 'postcss';
import stylelint from 'stylelint';
import {
  isPatternOption,
  matchesPattern,
  toRegExp,
  unescapeIdentifier,
} from '../../utils/patterns.js';
import { classNames, enclosingRule, readSelectorParts } from '../../utils/selector-parts.js';
import { rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/selector-class-pattern';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-class-pattern.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (selector: string, pattern: string | RegExp) =>
    `Expected "${selector}" to match pattern "${String(pattern)}"`,
});

/** The default pattern, which the option `true` selects: kebab-case. */
const DEFAULT_PATTERN = /^-?[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** The most classes that `&` can stand for. Lists inside lists multiply them. */
const MAX_NAMES = 1000;

/** Gives the classes that `&` can end with in the children of a rule, each as written. */
type NamesOf = (rule: Rule) => readonly string[];

/**
 * Makes a reader that resolves the end of the selector of a rule. In `.a, .b:hover`, a suffix can
 * join `.a` alone.
 *
 * @returns The reader, which keeps the names of each rule that it reads
 */
function nameReader(): NamesOf {
  const known = new WeakMap<Rule, readonly string[]>();
  const namesOf: NamesOf = (rule) => {
    let names = known.get(rule);
    if (!names) {
      const found = new Set<string>();
      for (const parts of readSelectorParts(selectorText(rule)) ?? []) {
        const { kind, text } = parts.at(-1)!;
        if (kind === 'class') found.add(text.slice(1));
        if (kind !== 'parent') continue;
        const parent = enclosingRule(rule);
        for (const name of parent ? namesOf(parent) : []) found.add(name + text.slice(1));
      }
      names = found.size > MAX_NAMES ? [] : [...found];
      known.set(rule, names);
    }
    return names;
  };
  return namesOf;
}

/**
 * Stylelint rule function for `sass/selector-class-pattern`.
 *
 * @param primary - `true` for the default pattern, or a regex pattern (string or RegExp) to match
 * class names against
 * @param secondaryOptions - `resolveNestedSelectors: true` also checks the class that `&-suffix`
 * builds
 * @returns A PostCSS plugin callback that walks rules
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: [isPatternOption] },
      {
        actual: secondaryOptions,
        possible: { resolveNestedSelectors: [true, false] },
        optional: true,
      },
    );
    if (!validOptions) return;

    const pattern = primary === true ? DEFAULT_PATTERN : toRegExp(primary)!;
    const { resolveNestedSelectors } = (secondaryOptions ?? {}) as {
      resolveNestedSelectors?: boolean;
    };
    const namesOf = nameReader();

    root.walkRules((rule) => {
      for (const { name, isSuffix, start, end } of classNames(selectorText(rule))) {
        let names = [name];
        if (isSuffix) {
          const parent = resolveNestedSelectors && enclosingRule(rule);
          names = parent ? namesOf(parent).map((parentName) => parentName + name) : [];
        }
        for (const written of names) {
          // An interpolated name is only known once Sass runs.
          if (written.includes('#{') || matchesPattern(unescapeIdentifier(written), pattern)) {
            continue;
          }
          utils.report({
            message: messages.expected,
            messageArgs: [`.${written}`, pattern],
            node: rule,
            ...rangeInNode(rule, start, end),
            result,
            ruleName,
          });
        }
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
