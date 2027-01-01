/**
 * Rule: `sass/selector-nest-combinators`
 *
 * Require or disallow a nested rule for each step of a selector.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * .card .title:hover
 *   top: 0
 *
 * // GOOD with "always"
 * .card
 *   .title
 *     &:hover
 *       top: 0
 * ```
 */
import type { AtRule, Container, Declaration, Node, Rule } from 'postcss';
import stylelint from 'stylelint';
import {
  enclosingRule,
  isAtRoot,
  isKeyframe,
  lastParentIndex,
  placesParent,
  readSelectorParts,
  type SelectorPart,
} from '../../utils/selector-parts.js';
import {
  nodeText,
  rangeInNode,
  selectorText,
  textBeforeChildren,
  withoutCommentText,
} from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/selector-nest-combinators';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/selector-nest-combinators.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (selector: string) => `Expected "${selector}" to be in a nested rule`,
  rejected: 'Unexpected nested selector',
});

/**
 * Writes a part as the start of a nested rule.
 *
 * @param part - A part of a selector, past the first one
 * @returns The part with its sign, or with `&` in a compound selector
 */
function nestedForm({ combinator, text }: SelectorPart): string {
  if (combinator === ' ') return text;
  return combinator ? `${combinator} ${text}` : `&${text}`;
}

/**
 * Finds the parts of a list of selectors that can move to a nested rule, where the CSS stays the
 * same:
 *
 * - The part stands after each `&` of its selector, and a lone `&` is no rule of its own.
 * - Each selector of the list has the same parts before it, as in `.a:hover, .a:focus`. Another
 *   list needs two blocks.
 * - No part is an interpolation that can hold a list.
 *
 * @param list - The parts of each selector
 * @returns The parts, in source order
 */
function nestableParts(list: SelectorPart[][]): SelectorPart[] {
  if (list.length === 0 || list.flat().some(({ isUnknown }) => isUnknown)) return [];
  const [first] = list;
  let shared = 0;
  while (
    list.every((parts) => {
      const part = parts[shared];
      const other = first![shared];
      return other && part?.text === other.text && part.combinator === other.combinator;
    })
  ) {
    shared++;
  }
  // In a list, the part after the shared ones moves too, when each selector has one.
  const end = list.every(({ length }) => length > shared) ? shared : shared - 1;
  const from = list.reduce(
    (last, parts) => Math.max(last, lastParentIndex(parts)),
    first![0]!.text === '&' ? 1 : 0,
  );
  return list.flatMap((parts) => parts.slice(from + 1, end + 1));
}

/** A string with no interpolation. */
const PLAIN_STRING = /"(?:[^"\\#]|\\[^]|#(?!\{))*"|'(?:[^'\\#]|\\[^]|#(?!\{))*'/g;

/** The name of a Sass variable, with its `$`. */
const VARIABLE = /\$(?:[\w-]|[^\0-\x7F])+/g;

/**
 * Lists the variables that a text names.
 *
 * @param text - A source text
 * @returns The names, with `-` for each `_`, as Sass reads them
 */
function variablesIn(text: string): string[] {
  return (text.match(VARIABLE) ?? []).map((name) => name.replaceAll('_', '-'));
}

/**
 * Takes the comments and the plain strings out of a text, so that each `&` left is the parent
 * selector.
 *
 * @param text - The source text of an expression
 * @returns The rest of the text
 */
function codeIn(text: string): string {
  return withoutCommentText(text).replace(PLAIN_STRING, '');
}

/**
 * Finds the variables of a block that hold the parent selector as a value, as `$root: &` does. An
 * `@if` or a rule in the block can set a variable of the block too.
 *
 * @param statements - The statements of the block
 * @param names - The names found so far
 * @returns The names of the variables, also of one that copies another one
 */
function parentVariables(statements: readonly Node[], names = new Set<string>()): Set<string> {
  for (const node of statements) {
    if (node.type === 'decl' && (node as Declaration).prop.startsWith('$')) {
      const text = codeIn(nodeText(node));
      const [name, ...used] = variablesIn(text);
      if (name && (text.includes('&') || used.some((other) => names.has(other)))) names.add(name);
    } else if (enclosingRule(node) !== null) {
      // With no rule around the block, `&` is empty in it, and another rule has its own variables.
      parentVariables((node as Container).nodes ?? [], names);
    }
  }
  return names;
}

/**
 * Lists the headers that move out of a rule with an at-rule: its own one, and for an `@if` or an
 * `@else` the one of each other branch.
 *
 * @param atRule - An at-rule between two rules
 * @returns The source text of each header
 */
function movedHeaders(atRule: AtRule): string[] {
  const isElse = (node: Node | undefined): boolean => (node as AtRule | undefined)?.name === 'else';
  // In sass-parser, the source of an `@else` starts at its `@if`.
  const header = (node: Node): string =>
    textBeforeChildren(node as AtRule).replace(/^.*@else/s, '');
  const headers = [header(atRule)];
  for (let node: Node = atRule; isElse(node) && node.prev(); ) {
    node = node.prev()!;
    headers.push(header(node));
  }
  for (let node = atRule.next(); isElse(node); node = node!.next()) {
    headers.push(header(node!));
  }
  return headers;
}

/** A rule, as `"never"` reads it. */
interface Step {
  /** Whether this rule and each rule around it have a selector that the source shows. */
  isKnown: boolean;
  /** Whether this rule or a rule around it is a list. */
  isList: boolean;
  /** Whether another rule stands around it, in a place that no `&` of a full selector shows. */
  isOpen: boolean;
  /** Whether it has a full selector with the same CSS. */
  isFull: boolean;
}

/**
 * Tells whether a selector with `&` past its start holds one `&`, outside an argument.
 *
 * @param parts - The parts of one selector
 * @returns `true` for `.a &`, and `false` for `& + &` and `:not(&)`
 */
function holdsOneParent(parts: readonly SelectorPart[]): boolean {
  const last = lastParentIndex(parts);
  return (
    parts.findIndex(({ holdsParent }) => holdsParent) === last && !placesParent([parts[last]!])
  );
}

/**
 * Makes the function that tells whether a nested rule has a full selector with the same CSS.
 *
 * @returns A function that is `false` in these places:
 *
 * - The rule, or a rule around it, is an interpolation that can hold a list.
 * - `.b &` stands in a mixin, where `&` also holds the selector of the caller, or in a nested rule
 *   that has no full selector.
 * - Two `&`, or one in an argument, stand below a list. Sass takes each pair, or the whole list.
 * - The rule reads a variable of a rule around it that holds `&`. In another rule, `&` is another
 *   selector. An at-rule between the two rules, such as `@if &`, can read `&` too.
 */
function fullSelectorTest(): (rule: Rule) => boolean {
  const steps = new Map<Rule, Step>();
  const variables = new Map<Node, Set<string>>();
  const readsParent = (rule: Rule): boolean => {
    const names = new Set<string>();
    for (let { parent } = rule as Node; parent; { parent } = parent as Node) {
      if (!variables.has(parent)) variables.set(parent, parentVariables((parent as Rule).nodes));
      for (const name of variables.get(parent)!) names.add(name);
    }
    const readsOne = (code: string) => variablesIn(code).some((name) => names.has(name));
    for (let { parent } = rule as Node; parent?.type === 'atrule'; { parent } = parent as Node) {
      const headers = movedHeaders(parent as AtRule).map(codeIn);
      if (headers.some((header) => header.includes('&') || readsOne(header))) return true;
    }
    return names.size > 0 && readsOne(nodeText(rule));
  };
  const read = (rule: Rule): Step => {
    const known = steps.get(rule);
    if (known) return known;
    const list = readSelectorParts(selectorText(rule)) ?? [];
    const outer = isAtRoot(rule) ? null : enclosingRule(rule);
    const hasImplicitParent = list.some((parts) => lastParentIndex(parts) === -1);
    // `@at-root .b &` keeps its `&` in a full selector, so the rules around it change nothing.
    const around = outer && read(outer);
    const placed = list.filter(placesParent);
    const isKnown = !list.flat().some(({ isUnknown }) => isUnknown) && (!around || around.isKnown);
    const isFull =
      isKnown &&
      !readsParent(rule) &&
      (placed.length === 0 ||
        !around ||
        (!around.isOpen && (!around.isList || placed.every(holdsOneParent))));
    const step = {
      isKnown,
      isFull,
      isList: list.length > 1 || Boolean(around?.isList),
      isOpen: around && isFull ? around.isOpen : outer !== null && hasImplicitParent,
    };
    steps.set(rule, step);
    return step;
  };
  return (rule) => read(rule).isFull;
}

/**
 * Stylelint rule function for `sass/selector-nest-combinators`.
 *
 * @param primary - `"always"` or `"never"`
 * @returns A PostCSS plugin callback that walks rules
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: ['always', 'never'],
    });
    if (!validOptions) return;

    const hasFullSelector = fullSelectorTest();
    root.walkRules((rule) => {
      if (isKeyframe(rule)) return;
      const selector = selectorText(rule);
      // The `font: { … }` of postcss-scss is a rule, and no selector.
      const list = readSelectorParts(selector);
      if (!list) return;
      if (primary === 'never') {
        if (!enclosingRule(rule) || isAtRoot(rule) || !hasFullSelector(rule)) return;
        utils.report({
          message: messages.rejected,
          node: rule,
          ...rangeInNode(rule, 0, selector.length),
          result,
          ruleName,
        });
        return;
      }
      for (const part of nestableParts(list)) {
        utils.report({
          message: messages.expected,
          messageArgs: [nestedForm(part)],
          node: rule,
          ...rangeInNode(rule, part.start, part.end),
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
