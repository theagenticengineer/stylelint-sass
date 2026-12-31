/**
 * Rule: `sass/selector-no-bogus-combinators`
 *
 * Disallow a combinator with no selector on one of its sides. Dart Sass 2 stops there.
 *
 * @example
 * ```sass
 * // BAD
 * > .title
 *   color: red
 *
 * // GOOD
 * .card
 *   > .title
 *     color: red
 * ```
 */
import type { AtRule, ChildNode, Comment, Container, Rule } from 'postcss';
import stylelint from 'stylelint';
import { holdsSelector, leavesRules } from '../../utils/at-root.js';
import {
  holdsParent,
  isCombinator,
  readCombinators,
  type Combinator,
  type ComplexSelector,
  type SelectorCombinators,
  type Side,
} from '../../utils/combinators.js';
import { isPlainCss, rangeInNode, selectorText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/selector-no-bogus-combinators';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-no-bogus-combinators.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (sign: string, side: Side) =>
    `Unexpected combinator "${sign}". Write a selector ${side} it`,
});

/** A statement with a selector: a rule, or the `@at-root .a` of postcss-scss. */
type StyleRule = Rule | AtRule;

/** A combinator with an empty side, in the rule that holds it. */
interface Fault {
  /** The rule whose selector holds the combinator. */
  rule: StyleRule;
  /** The combinator. */
  combinator: Combinator;
  /** The empty side. */
  side: Side;
}

/** The ends of a selector that Sass has joined with the selectors around it. */
interface Joined {
  /** The combinator that starts the selector. */
  start?: Fault | undefined;
  /** The combinator that ends the selector. */
  end?: Fault | undefined;
  /** `true` when it holds a placeholder. */
  placeholder?: boolean;
}

/** The selectors around a rule. */
interface Scope {
  /** The selectors that Sass puts before a selector with no `&`. The root has none. */
  outer: Joined[];
  /** The selectors that `&` stands for. */
  parent: Joined[];
}

/** The scope of the root. */
const ROOT: Scope = { outer: [], parent: [] };

/** The scope of a mixin, and of a block that the root gives to one: a rule can stand around it. */
const UNKNOWN: Scope = { outer: [{}], parent: [{}] };

/**
 * Reads the scope of the block of an `@include`. The mixin can put a rule around the block, after
 * the selectors around the `@include`. So their start stays, and their end is not known.
 *
 * @param scope - The selectors around the `@include`
 * @returns The selectors around the statements of the block
 */
function insideMixin({ outer }: Scope): Scope {
  if (outer.length === 0) return UNKNOWN;
  const inner = outer.map(({ start, placeholder }) => ({ start, placeholder }));
  return { outer: inner, parent: inner };
}

/** What a rule writes with its own selector. */
enum Writes {
  /** The rule writes no selector. */
  Nothing,
  /** A mixin or a content block can write declarations, and it can write nested rules alone. */
  Unknown,
  /** The rule writes its selector. */
  Selector,
}

/** The at-rules that write no selector: a message, a definition, and a block with no selector. */
const WRITES_NOTHING = /^(?:debug|warn|error|mixin|function|font-face)$/;

/**
 * Tells whether a comment stays out of the CSS.
 *
 * @param node - A comment
 * @returns `true` for a `//` comment of sass-parser and of postcss-scss
 */
function isSilent(node: Comment): boolean {
  const { sassType, raws } = node as Comment & { sassType?: string };
  return sassType === 'sass-comment' || Boolean((raws as { inline?: boolean }).inline);
}

/**
 * Tells what a statement writes with the selector around it.
 *
 * @param node - A statement of a rule, or of an at-rule in it
 * @returns The effect of the statement
 */
function effectOf(node: ChildNode): Writes {
  switch (node.type) {
    case 'decl':
      return /^(?:[\w-]+\.)?\$/.test(node.prop) ? Writes.Nothing : Writes.Selector;
    case 'comment':
      return isSilent(node) ? Writes.Nothing : Writes.Selector;
    case 'atrule':
      if (WRITES_NOTHING.test(node.name) || holdsSelector(node)) return Writes.Nothing;
      if (/^(?:include|content|import)$/.test(node.name)) {
        // With a block, the mixin writes what the block writes.
        return node.nodes ? Math.min(Writes.Unknown, effectOfAll(node)) : Writes.Unknown;
      }
      return node.nodes ? effectOfAll(node) : Writes.Selector;
    default:
      return Writes.Nothing;
  }
}

/**
 * Tells what the statements of a block write with the selector around them.
 *
 * @param block - A rule, or an at-rule such as `@media` and `@if`
 * @returns `Selector` when one of them writes it
 */
function effectOfAll(block: Container): Writes {
  let effect = Writes.Nothing;
  for (const node of block.nodes ?? []) effect = Math.max(effect, effectOf(node));
  return effect;
}

/** What a selector stands beside when `&` takes the place of one selector around it. */
interface Filled {
  /** The empty side at the start of the selector. */
  start?: Fault | undefined;
  /** The empty side at the end of the selector. */
  end?: Fault | undefined;
}

/**
 * Puts a selector around a rule in the place of each `&`.
 *
 * @param rule - The rule that holds the selector
 * @param parts - The compound selectors and the combinators
 * @param around - The selector that `&` stands for
 * @param report - Called with a combinator that stands beside another one
 * @returns The combinators at the two ends
 */
function fillParent(
  rule: StyleRule,
  parts: ComplexSelector['parts'],
  around: Joined,
  report: (fault: Fault) => void,
): Filled {
  const faultOf = (part: ComplexSelector['parts'][number] | undefined, side: Side) =>
    isCombinator(part) ? { rule, combinator: part, side } : undefined;
  const first = parts[0];
  const last = parts.at(-1);
  parts.forEach((part, index) => {
    if (isCombinator(part) || !part.parent) return;
    const before = faultOf(parts[index - 1], 'after');
    const after = faultOf(parts[index + 1], 'before');
    if (before && around.start) report(before);
    if (after && around.end) report(after);
  });
  return {
    start: !isCombinator(first) && first?.parent ? around.start : faultOf(first, 'before'),
    end: !isCombinator(last) && last?.parent ? around.end : faultOf(last, 'after'),
  };
}

/**
 * Joins one selector of a rule with the selectors around the rule, as Sass does.
 *
 * @param rule - The rule that holds the selector
 * @param selector - One selector of its list
 * @param scope - The selectors around the rule
 * @param report - Called with a combinator that stands beside another one
 * @returns One joined selector for each selector around the rule
 */
function join(
  rule: StyleRule,
  selector: ComplexSelector,
  { outer, parent }: Scope,
  report: (fault: Fault) => void,
): Joined[] {
  const { parts, placeholder, inner } = selector;
  // Sass puts no other selector before a selector with `&`, also in a pseudo-class.
  if (!holdsParent(selector) && inner.length === 0) {
    const { start, end } = fillParent(rule, parts, {}, report);
    if (outer.length === 0) return [{ start, end, placeholder }];
    return outer.map((around) => {
      if (start && around.end) report(start);
      return { start: around.start, end, placeholder: placeholder || around.placeholder };
    });
  }

  return (parent.length > 0 ? parent : [{}]).map((around: Joined) => {
    for (const { parts: innerParts, relative } of inner) {
      const { start, end } = fillParent(rule, innerParts, around, report);
      if (start && !relative) report(start);
      if (end) report(end);
    }
    return {
      ...fillParent(rule, parts, around, report),
      placeholder: placeholder || around.placeholder,
    };
  });
}

/**
 * Drops the joined selectors that repeat another one, so deep lists stay short.
 *
 * @param joined - The selectors
 * @returns One selector for each pair of ends
 */
function distinct(joined: Joined[]): Joined[] {
  const seen = new Map<Combinator | undefined, Set<Combinator | undefined>>();
  return [true, false].flatMap((placeholder) => {
    seen.clear();
    return joined.filter((one) => {
      if (Boolean(one.placeholder) !== placeholder) return false;
      const ends = seen.get(one.start?.combinator) ?? new Set();
      if (ends.has(one.end?.combinator)) return false;
      seen.set(one.start?.combinator, ends.add(one.end?.combinator));
      return true;
    });
  });
}

/**
 * Reads the combinators of a rule.
 *
 * @param node - A rule, or an `@at-root` with a selector
 * @returns The combinators, each with its index in the text of the node
 */
function combinatorsOf(node: StyleRule): SelectorCombinators {
  const text = selectorText(node);
  return readCombinators(
    node.type === 'atrule' ? text.replace(/^@[\w-]+/, (name) => ' '.repeat(name.length)) : text,
  );
}

/**
 * Reads the rules of a block, and reports each combinator with an empty side.
 *
 * @param block - The root, a rule or an at-rule
 * @param scope - The selectors around the statements of the block
 * @param report - Called with each combinator
 */
function readBlock(block: Container, scope: Scope, report: (fault: Fault) => void): void {
  for (const node of block.nodes ?? []) {
    const isStyleRule = node.type === 'rule' || (node.type === 'atrule' && holdsSelector(node));
    if (isStyleRule) {
      const around = node.type === 'atrule' ? { ...scope, outer: [] } : scope;
      const { selectors, misplaced } = combinatorsOf(node);
      for (const fault of misplaced) report({ rule: node, ...fault });
      const joined = distinct(selectors.flatMap((one) => join(node, one, around, report)));
      // Sass writes no list of placeholders alone, and it checks each selector of another list.
      const effect = joined.every((one) => one.placeholder) ? Writes.Nothing : effectOfAll(node);
      for (const { start, end } of joined) {
        if (start && effect !== Writes.Nothing) report(start);
        if (end && effect === Writes.Selector) report(end);
      }
      readBlock(node, { outer: joined, parent: joined }, report);
    } else if (node.type === 'atrule') {
      let inner = scope;
      if (node.name === 'mixin') inner = UNKNOWN;
      else if (node.name === 'include') inner = insideMixin(scope);
      else if (leavesRules(node)) inner = { ...scope, outer: [] };
      readBlock(node, inner, report);
    }
  }
}

/**
 * Reads the rules of a block of plain CSS. CSS checks each selector alone, and a rule in another
 * rule or in `@scope` can start with a combinator.
 *
 * @param block - The root, a rule or an at-rule
 * @param isNested - `true` in a rule and in `@scope`
 * @param report - Called with each combinator
 */
function readPlainBlock(block: Container, isNested: boolean, report: (fault: Fault) => void): void {
  for (const node of block.nodes ?? []) {
    if (node.type === 'rule') {
      const { selectors, misplaced } = combinatorsOf(node);
      for (const fault of misplaced) report({ rule: node, ...fault });
      for (const { parts } of selectors) {
        const { start, end } = fillParent(node, parts, {}, report);
        if (start && !isNested) report(start);
        if (end) report(end);
      }
      readPlainBlock(node, true, report);
    } else if (node.type === 'atrule') {
      readPlainBlock(node, isNested || /^scope$/i.test(node.name), report);
    }
  }
}

/**
 * Stylelint rule function for `sass/selector-no-bogus-combinators`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each selector of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const reported = new Set<Combinator>();
    const report = ({ rule, combinator, side }: Fault): void => {
      if (reported.has(combinator)) return;
      reported.add(combinator);
      utils.report({
        message: messages.rejected(combinator.sign, side),
        node: rule,
        ...rangeInNode(rule, combinator.index, combinator.index + 1),
        result,
        ruleName,
      });
    };
    if (isPlainCss(root)) readPlainBlock(root, false, report);
    else readBlock(root, ROOT, report);
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
