/**
 * Rule: `sass/at-root-no-redundant`
 *
 * Disallow an `@at-root` that changes nothing.
 *
 * @example
 * ```sass
 * // BAD
 * .card
 *   @at-root .dark &
 *     top: 0
 *
 * // GOOD
 * .card
 *   .dark &
 *     top: 0
 * ```
 */
import type { AtRule, Declaration, Node, Rule } from 'postcss';
import stylelint from 'stylelint';
import { holdsSelector } from '../../utils/at-root.js';
import { readSelectorParts } from '../../utils/selector-parts.js';
import { nodeText, rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-root-no-redundant';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-root-no-redundant.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected @at-root rule',
});

/** The at-rules that run in Sass and write nothing around their content. */
const CONTROL = /^(?:at-root|each|else|for|if|while)$/;

/** The statements that make a member, which a block of `@at-root` keeps to itself. */
const MEMBERS = /^(?:function|import|mixin)$/;

/** The query of `@at-root`: its word, and the names that it takes away or keeps. */
const QUERY = /^\(\s*(with|without)\s*:([\w\s-]+)\)$/i;

/** What a query takes out of the rules around an `@at-root`. */
interface Query {
  /** Tells whether it takes a rule away, by the name of its at-rule or `rule` for a style rule. */
  takes: (name: string) => boolean;
  /** Whether it keeps each at-rule. */
  keepsAtRules: boolean;
}

/** The rules around a statement. */
interface Surroundings {
  /** `rule` for each style rule, and the name of each at-rule of CSS. */
  names: string[];
  /** Whether other rules can stand around the statement, as in a mixin. */
  isOpen: boolean;
  /** Whether the statement stands in `@keyframes`, which Sass takes out of each style rule. */
  isInKeyframes: boolean;
}

/**
 * Reads the query of `@at-root`.
 *
 * @param query - The text in parentheses, or an empty text for the query `(without: rule)`
 * @returns The query, or `null` for one that only Sass can read
 */
function readQuery(query: string): Query | null {
  // sass-parser writes `(without: #{media supports})` for two names.
  const text = (query || '(without: rule)').replace(/#\{([\w\s-]+)\}/, '$1');
  const [, word, list] = QUERY.exec(text) ?? [];
  if (!word) return null;
  const names = list!.toLowerCase().trim().split(/\s+/);
  const takesNamed = word.toLowerCase() === 'without';
  return {
    takes: (name) => (names.includes('all') || names.includes(name)) === takesNamed,
    keepsAtRules: takesNamed ? names.every((name) => name === 'rule') : names.includes('all'),
  };
}

/**
 * Lists the rules around a node that the CSS has around it too.
 *
 * @param node - A statement of a stylesheet
 * @returns The names of the rules, and what can stand around them
 */
function surroundings(node: Node): Surroundings {
  const names: string[] = [];
  let isInKeyframes = false;
  for (let { parent } = node; parent && parent.type !== 'root'; { parent } = parent as Node) {
    const name = parent.type === 'atrule' ? (parent as AtRule).name.toLowerCase() : 'rule';
    if (/^(?:mixin|include)$|#\{/.test(name)) return { names, isOpen: true, isInKeyframes };
    if (!CONTROL.test(name)) names.push(name);
    if (name.endsWith('keyframes')) isInKeyframes = true;
  }
  return { names, isOpen: false, isInKeyframes };
}

/**
 * Tells whether a statement makes a variable or another member. A block of `@at-root` keeps it, and
 * the block around `@at-root` does not see it.
 *
 * @param node - A statement of a block
 * @returns `true` for `$a: 1`, also in an `@if` or a loop
 */
function makesMember(node: Node): boolean {
  if (node.type === 'decl') return (node as Declaration).prop.startsWith('$');
  if (node.type !== 'atrule') return false;
  const { name, nodes = [] } = node as AtRule;
  return MEMBERS.test(name) || (CONTROL.test(name) && nodes.some(makesMember));
}

/**
 * Tells whether each selector of a list holds `&`. Sass then puts no parent in front of it.
 *
 * @param selector - The list of selectors
 * @returns `false` for a list with an interpolation that can hold another selector, too
 */
function holdsParents(selector: string): boolean {
  const list = readSelectorParts(selector) ?? [[]];
  return list.every(
    (parts) =>
      parts.some(({ holdsParent }) => holdsParent) && !parts.some(({ isUnknown }) => isUnknown),
  );
}

/**
 * Tells whether the CSS is the same with no `@at-root`.
 *
 * @param atRule - An `@at-root`
 * @returns `true` when the query takes nothing away, or when it takes away only the style rules,
 * and each selector names its parent
 */
function isRedundant(atRule: AtRule): boolean {
  // postcss-scss gives `@at-root .a { … }` with no rule in it.
  const isInline = holdsSelector(atRule);
  const query = readQuery(isInline ? '' : atRule.params.trim());
  // Sass drops a `//` comment.
  const statements = (atRule.nodes ?? []).filter(
    (node) => node.type !== 'comment' || nodeText(node).startsWith('/*'),
  );
  if (!query || statements.length === 0 || (!isInline && statements.some(makesMember)))
    return false;
  const { names, isOpen, isInKeyframes } = surroundings(atRule);
  if (isOpen && !query.keepsAtRules) return false;
  if (names.some((name) => name !== 'rule' && query.takes(name))) return false;
  const hasRule = !isInKeyframes && (isOpen || names.includes('rule'));
  if (!hasRule || !query.takes('rule')) return true;
  if (isInline) return holdsParents(atRule.params);
  return statements.every(
    (node) => node.type === 'rule' && holdsParents(selectorText(node as Rule)),
  );
}

/**
 * Stylelint rule function for `sass/at-root-no-redundant`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that walks the stylesheet
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [true],
    });
    if (!validOptions) return;

    root.walkAtRules('at-root', (atRule) => {
      if (!isRedundant(atRule)) return;
      utils.report({
        message: messages.rejected,
        node: atRule,
        ...rangeInNode(atRule, 0, '@at-root'.length),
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
