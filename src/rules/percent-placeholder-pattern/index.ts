/**
 * Rule: `sass/percent-placeholder-pattern`
 *
 * Enforce a naming pattern for `%placeholder` selectors.
 * Default enforces `kebab-case`.
 *
 * @example
 * ```sass
 * // BAD — triggers the rule (camelCase)
 * %visuallyHidden
 *   display: none
 * ```
 */
import type { Node } from 'postcss';
import stylelint from 'stylelint';
import {
  isPatternOption,
  matchesPattern,
  PRIVATE_OR_PUBLIC_KEBAB_CASE,
  toRegExp,
  unescapeIdentifier,
} from '../../utils/patterns.js';
import { rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/percent-placeholder-pattern';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/percent-placeholder-pattern.md',
};

/**
 * Diagnostic messages produced by this rule.
 *
 * @param name - The placeholder name that violated the pattern
 * @param pattern - The expected pattern as a string
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (name: string, pattern: string) => `Expected %${name} to match pattern "${pattern}"`,
});

/** The default pattern, which the option `true` selects. `recommended` sets the same one. */
const DEFAULT_PATTERN = PRIVATE_OR_PUBLIC_KEBAB_CASE;

/** What sass-parser gives to a rule and to the parts of its selector. */
interface SelectorPart extends Node {
  /** The kind of the part. */
  sassType?: string;
  /** The name of a placeholder, as an interpolation. */
  placeholder?: object;
  /** The parts inside this one. PostCSS gives none to the rules of a `.css` file. */
  nonStatementChildren?: Iterable<SelectorPart>;
}

/**
 * Finds each placeholder of a selector, also inside a pseudo-class such as `:not(%a)`.
 *
 * @param part - A rule, or a part of its selector
 * @returns The placeholders, in source order
 */
function placeholdersOf(part: SelectorPart): SelectorPart[] {
  if (part.sassType === 'placeholder') return [part];
  return [...(part.nonStatementChildren ?? [])].flatMap(placeholdersOf);
}

/**
 * Stylelint rule function for `sass/percent-placeholder-pattern`.
 *
 * Checks the name of each placeholder of a selector against the configured pattern. What follows
 * the name, such as `:hover`, is no part of it.
 *
 * @param primary - `true` for the default pattern, or a regex pattern (string or RegExp) to match
 *   placeholder names against
 * @returns A PostCSS plugin callback that walks rules
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [isPatternOption],
    });
    if (!validOptions) return;

    const pattern = primary === true ? DEFAULT_PATTERN : toRegExp(primary);
    if (!pattern) return;

    root.walkRules((rule) => {
      const from = startOffset(rule);
      for (const placeholder of placeholdersOf(rule)) {
        const written = String(placeholder.placeholder);
        // An interpolated name is only known once Sass runs.
        if (written.includes('#{')) continue;

        // sass-parser keeps CSS escapes in selectors as written, while Sass compares the decoded
        // name, so `%f\6Fo` is `%foo`.
        const name = unescapeIdentifier(written);
        if (matchesPattern(name, pattern)) continue;
        const { start, end } = placeholder.source!;
        utils.report({
          message: messages.expected(name, pattern.toString()),
          node: rule,
          ...rangeInNode(rule, start!.offset - from, end!.offset - from),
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
