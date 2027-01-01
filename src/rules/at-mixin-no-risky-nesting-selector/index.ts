/**
 * Rule: `sass/at-mixin-no-risky-nesting-selector`
 *
 * Disallow `&` past the start of a selector in a nested rule of a mixin.
 *
 * @example
 * ```sass
 * // BAD
 * =dark-title
 *   .title
 *     .dark &
 *       color: white
 *
 * // GOOD
 * =dark-title
 *   .dark & .title
 *     color: white
 * ```
 */
import type { AtRule, Container, Declaration, Node, Rule } from 'postcss';
import stylelint from 'stylelint';
import { leavesRules } from '../../utils/at-root.js';
import { sassName } from '../../utils/modules.js';
import {
  countParents,
  enclosingRule,
  isAtRoot,
  placesParent,
  readSelectorParts,
  type SelectorPart,
} from '../../utils/selector-parts.js';
import { rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/at-mixin-no-risky-nesting-selector';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/at-mixin-no-risky-nesting-selector.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: 'Unexpected nested parent selector in @mixin rule',
});

/**
 * Tells whether a selector of a rule names the parent selector, as `&` or in an interpolation.
 *
 * @param rule - A rule
 * @returns `true` for `.a &` and `.a#{&}`, and `false` for `&` in a string or a comment
 */
function namesParent(rule: Rule): boolean {
  const text = selectorText(rule);
  const list = readSelectorParts(text);
  return /#\{[^}]*&/.test(text) || Boolean(list?.flat().some(({ holdsParent }) => holdsParent));
}

/**
 * Tells whether a list has an interpolation that can hold a list or `&`. One selector can then give
 * other CSS.
 *
 * @param list - The parts of each selector
 * @returns `true` for `.a #{$list}`, and `false` for `.a-#{$i}`
 */
function hasUnknown(list: SelectorPart[][]): boolean {
  return list.flat().some(({ isUnknown }) => isUnknown);
}

/**
 * Tells whether `&` in a rule holds the selector of the rule that calls a mixin, with a rule of the
 * mixin after it.
 *
 * @param rule - A rule
 * @returns `false` outside a rule of a mixin, below an `@at-root` that leaves the caller out, and
 * in a rule with an interpolation that can hold a list
 */
function holdsCaller(rule: Rule): boolean {
  let outer = enclosingRule(rule);
  if (!outer || hasUnknown(readSelectorParts(selectorText(outer)) ?? [])) return false;
  let last: Rule = rule;
  while (outer) {
    if (isAtRoot(outer) && !namesParent(outer)) return false;
    last = outer;
    outer = enclosingRule(outer);
  }
  let parent = last.parent as Node | undefined;
  while (parent?.type === 'atrule' && !/^(?:mixin|include)$/.test((parent as AtRule).name)) {
    parent = parent.parent;
  }
  return parent?.type === 'atrule' && (parent as AtRule).name === 'mixin';
}

/**
 * Lists the variables that a statement makes for the statements below it.
 *
 * @param node - A statement of a block
 * @returns The name of a declaration, such as `$a`, and nothing for `!global` or another statement
 */
function variableOf(node: Node): string[] {
  const { type, prop, value, global } = node as Declaration & { global?: boolean };
  if (type !== 'decl' || global || /!global\b/.test(value)) return [];
  return [sassName(prop)];
}

/**
 * Lists the variables that a text names.
 *
 * @param text - The text of a statement
 * @returns The names, with `$`
 */
function variablesIn(text: string): string[] {
  return (text.match(/\$[\w\u0080-\uFFFF-]+/g) ?? []).map(sassName);
}

/** The names of each statement that {@link readsOf} has read. */
const READS = new WeakMap<Node, string[]>();

/**
 * Lists the variables that a statement and its block name.
 *
 * @param node - A statement
 * @returns The names, with `$`
 */
function readsOf(node: Node): string[] {
  const names = READS.get(node) ?? [...new Set(variablesIn(String(node)))];
  READS.set(node, names);
  return names;
}

/**
 * Tells whether a statement of a loop can read a variable of the turn before.
 *
 * @param above - The statements of the loop above the rule that moves out of it
 * @param made - The variables that the loop makes
 * @returns `true` for a reader of `$a: 1 !default`, and for a reader above `$a: 1`
 */
function readsTurnBefore(above: Node[], made: ReadonlySet<string>): boolean {
  const kept = new Set(made);
  return above.some((node) => {
    const [name] = variableOf(node);
    const { value, guarded } = node as Declaration & { guarded?: boolean };
    const reads = name ? variablesIn(value) : readsOf(node);
    const isRead = reads.some((variable) => kept.has(variable));
    if (name && !guarded && !/!default\b/.test(value)) kept.delete(name);
    return isRead;
  });
}

/**
 * Tells whether a rule sets a variable of its own selector. A copy of the selector then has another
 * name.
 *
 * @param outer - A rule
 * @returns `true` for `.a-#{$i}` with a loop over `$i` in it
 */
function changesSelector(outer: Rule): boolean {
  const names = new Set(variablesIn(selectorText(outer)));
  let isChanged = false;
  if (names.size === 0) return isChanged;
  outer.walk((node) => {
    const { name = '', params = '', prop = '' } = node as Partial<AtRule & Declaration>;
    const isLoop = /^(?:each|for)$/.test(name);
    const set = isLoop ? params.split(/\s(?:in|from)\s/)[0]! : prop.startsWith('$') ? prop : '';
    if (variablesIn(set).some((variable) => names.has(variable))) isChanged = true;
  });
  return isChanged;
}

/** The answer of {@link changesSelector} for each rule. */
const CHANGES = new WeakMap<Rule, boolean>();

/**
 * Tells whether the statements around a rule can move out of its outer rule with it, and give the
 * same CSS.
 *
 * @param rule - A rule inside another rule
 * @param outer - The rule around it
 * @returns `false` when the rule or a statement below it reads a variable that stays behind, and
 * for a block of `@at-root` with a second statement
 */
function canMove(rule: Rule, outer: Rule): boolean {
  if (!CHANGES.has(outer)) CHANGES.set(outer, changesSelector(outer));
  if (CHANGES.get(outer)) return false;
  let child: Node = rule;
  let isAlone = true;
  while (child !== outer) {
    const parent = child.parent as Container;
    const { name = '' } = parent as AtRule;
    const nodes = parent.nodes!.filter(({ type }) => type !== 'comment');
    let index = nodes.indexOf(child as (typeof nodes)[number]);
    // `@else` moves with each branch before it.
    while (index > 0 && (nodes[index] as AtRule).name === 'else') index--;
    // A loop has one scope for all its turns.
    const isLoop = /^(?:each|for|while)$/.test(name);
    const above = nodes.slice(0, index);
    const made = new Set((isLoop ? nodes : above).flatMap(variableOf));
    if (made.size > 0) {
      const isRead = (node: Node) => readsOf(node).some((variable) => made.has(variable));
      if (nodes.slice(index).some(isRead)) return false;
      if (isLoop && readsTurnBefore(above, made)) return false;
    }
    isAlone &&= nodes.length === 1;
    if (!isAlone && parent.type === 'atrule' && leavesRules(parent as AtRule)) return false;
    child = parent;
  }
  return true;
}

/**
 * Tells whether Sass takes each pair of an outer list, as it does for `& + &` in `.a, .b`.
 *
 * @param list - The parts of each selector of a rule
 * @param outer - The rule around it
 * @returns `true` for two `&` in one selector, in a rule with more than one selector
 */
function takesPairs(list: SelectorPart[][], outer: Rule): boolean {
  const isList = (readSelectorParts(selectorText(outer)) ?? []).length > 1;
  return isList && list.some((parts) => countParents(parts) > 1);
}

/**
 * Stylelint rule function for `sass/at-mixin-no-risky-nesting-selector`.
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

    root.walkRules((rule) => {
      const list = readSelectorParts(selectorText(rule)) ?? [];
      const risky = list.filter(placesParent);
      if (risky.length === 0 || hasUnknown(list) || !holdsCaller(rule)) return;
      const outer = enclosingRule(rule)!;
      if (takesPairs(list, outer) || !canMove(rule, outer)) return;
      for (const parts of risky) {
        utils.report({
          message: messages.rejected,
          node: rule,
          ...rangeInNode(rule, parts[0]!.start, parts.at(-1)!.end),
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
