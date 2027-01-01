/**
 * The parts of a selector, for rules about the way a selector is written and nested.
 *
 * The reader takes the text of the author, so each index is one of the source. It reads names,
 * combinators and lists, and it leaves the argument of a pseudo-class whole.
 */
import type { AtRule, Document, Node, Rule } from 'postcss';
import { leavesRules } from './at-root.js';
import { hideQuoted, hideRanges, INTERPOLATED } from './raw-text.js';

/** A simple selector, such as `.a`, `:hover` or `&-b`. */
export interface SelectorPart {
  /** What the part selects. `parent` is `&`, with the suffix after it. */
  kind: 'attribute' | 'class' | 'id' | 'parent' | 'placeholder' | 'pseudo' | 'type';
  /** The index of the first character. */
  start: number;
  /** The index after the last character. */
  end: number;
  /** The part as the author wrote it. */
  text: string;
  /**
   * What joins the part to the one before it: `>`, `+`, `~`, a space for a descendant, or nothing
   * inside a compound selector and at the start. A selector can start with a sign, as `> .a` does.
   */
  combinator: string;
  /** `true` when the part holds the parent selector, also in an argument, as `:not(&)` does. */
  holdsParent: boolean;
  /**
   * `true` for an interpolation that stands alone, as in `.a #{$list}`. It can hold a list of
   * selectors. One inside a name, as in `.a-#{$i}`, is a part of the name.
   */
  isUnknown: boolean;
}

/** An escape of CSS: a character, or its hexadecimal number with one space after it. */
const ESCAPE = /\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])/gi;

/** A name after {@link hideNames}, where an escape and an interpolation are letters. */
const NAME = '(?:[\\w-]|[^\\0-\\x7F])+';

/** The simple selectors that the reader knows, up to the argument of a pseudo-class. */
const PART = new RegExp(
  `(?<class>\\.${NAME})|(?<id>#${NAME})|(?<placeholder>%${NAME})|(?<parent>&(?:${NAME})?)|` +
    `(?<pseudo>::?${NAME})|(?<attribute>\\[)|(?<type>(?:${NAME}|\\*)(?:\\|(?:${NAME}|\\*))?)`,
  'y',
);

/** The space and the signs between two compound selectors. */
const GAP = /[\s>+~]*/y;

/** The at-rules where a rule of another place can stand around a statement. */
const CALLER = /^(?:mixin|include)$/;

/** The parent selector in an interpolation, as in `#{&}`. */
const INTERPOLATED_PARENT = /#\{[^}]*&/;

/**
 * Hides the parts of a selector that hold signs of their own. Every index stays the same.
 *
 * @param selector - A selector with no comment
 * @returns The selector, with letters for each escape, each string and each interpolation
 */
function hideNames(selector: string): string {
  const letters = selector.replace(ESCAPE, (escape) => 'x'.repeat(escape.length));
  return hideQuoted(letters, 'x');
}

/**
 * Finds the end of a part in brackets.
 *
 * @param hidden - The selector, as {@link hideNames} gives it
 * @param start - The index of the open bracket
 * @returns The index after the bracket that closes it, or the end of the text
 */
function closingIndex(hidden: string, start: number): number {
  let depth = 0;
  for (let i = start; i < hidden.length; i++) {
    if (hidden[i] === '(' || hidden[i] === '[') depth++;
    else if ((hidden[i] === ')' || hidden[i] === ']') && --depth === 0) return i + 1;
  }
  return hidden.length;
}

/**
 * Reads a list of selectors into its simple selectors.
 *
 * @param selector - The selector of a rule, with comments as spaces. See `selectorText`.
 * @returns The parts of each selector of the list, or `null` for a text that is no list of
 * selectors, such as `50%` of a keyframe
 *
 * @example
 * ```ts
 * const [[, second]] = readSelectorParts('.a > .b')!;
 * second; // { kind: 'class', text: '.b', combinator: '>', start: 5, … }
 * ```
 */
export function readSelectorParts(selector: string): SelectorPart[][] | null {
  const hidden = hideNames(selector);
  let parts: SelectorPart[] = [];
  const list = [parts];
  let i = 0;
  while (i < hidden.length) {
    if (hidden[i] === ',') {
      list.push((parts = []));
      i++;
    }
    GAP.lastIndex = i;
    const gap = GAP.exec(hidden)![0];
    i += gap.length;
    if (i >= hidden.length || hidden[i] === ',') continue;
    const sign = gap.replace(/\s/g, '');
    if (sign.length > 1) return null;
    PART.lastIndex = i;
    const match = PART.exec(hidden);
    if (!match) return null;
    const start = i;
    i += match[0].length;
    const { groups } = match;
    if (groups!.attribute || (groups!.pseudo && hidden[i] === '(')) {
      i = closingIndex(hidden, groups!.attribute ? start : i);
    }
    const text = selector.slice(start, i);
    parts.push({
      kind: Object.keys(groups!).find((kind) => groups![kind]) as SelectorPart['kind'],
      start,
      end: i,
      text,
      combinator: sign || (gap && parts.length > 0 ? ' ' : ''),
      holdsParent: hidden.slice(start, i).includes('&'),
      isUnknown: hidden[start] === INTERPOLATED || INTERPOLATED_PARENT.test(text),
    });
  }
  return list.filter(({ length }) => length > 0);
}

/**
 * Finds the last part that holds the parent selector.
 *
 * @param parts - The parts of one selector
 * @returns The index of the part, or -1 for a selector that Sass puts after its parent
 *
 * @example
 * ```ts
 * lastParentIndex(readSelectorParts('.a &:hover .b')![0]!); // 1
 * ```
 */
export function lastParentIndex(parts: readonly SelectorPart[]): number {
  return parts.reduce((last, { holdsParent }, index) => (holdsParent ? index : last), -1);
}

/**
 * Tells whether a selector holds `&` past its start, or in an argument. The selector then says
 * where each rule around it goes, and one selector can not say the same in each place.
 *
 * @param parts - The parts of one selector
 * @returns `true` for `.a &` and `&:not(.a &)`, and `false` for `&:hover` and `.a`
 *
 * @example
 * ```ts
 * placesParent(readSelectorParts('.a &')![0]!); // true
 * ```
 */
export function placesParent(parts: readonly SelectorPart[]): boolean {
  return parts.some(
    ({ holdsParent, kind }, index) => holdsParent && (index > 0 || kind !== 'parent'),
  );
}

/**
 * Counts the parent selectors of a selector, also in an argument.
 *
 * @param parts - The parts of one selector
 * @returns The number of `&`
 *
 * @example
 * ```ts
 * countParents(readSelectorParts('& + &:not(.a &)')![0]!); // 3
 * ```
 */
export function countParents(parts: readonly SelectorPart[]): number {
  return parts
    .filter(({ holdsParent }) => holdsParent)
    .reduce((count, { text }) => count + hideNames(text).split('&').length - 1, 0);
}

/** A class, or a parent selector with a suffix. */
export interface ClassName {
  /** The name after the dot, or the suffix after `&`, as the author wrote it. */
  name: string;
  /** `true` for a suffix, as in `&__item`. */
  isSuffix: boolean;
  /** The index of the dot, or of the `&`. */
  start: number;
  /** The index after the name. */
  end: number;
}

/** A class with its name, and a parent selector with its suffix. */
const CLASS_NAME = new RegExp(`([.&])((?!\\d)${NAME})`, 'g');

/**
 * Finds each class of a selector, also in the argument of a pseudo-class, and each suffix of `&`.
 *
 * @param selector - The selector of a rule, with comments as spaces. See `selectorText`.
 * @returns The names, in source order
 *
 * @example
 * ```ts
 * classNames('.a:not(.b) &-c').map(({ name }) => name); // ['a', 'b', '-c']
 * ```
 */
export function classNames(selector: string): ClassName[] {
  const text = hideNames(selector);
  const attributes: [number, number][] = [];
  let open = text.indexOf('[');
  while (open !== -1) {
    const close = closingIndex(text, open);
    attributes.push([open, close]);
    open = text.indexOf('[', close);
  }
  return [...hideRanges(text, attributes).matchAll(CLASS_NAME)].map(
    ({ 0: found, 1: mark, index: start }) => ({
      name: selector.slice(start + 1, start + found.length),
      isSuffix: mark === '&',
      start,
      end: start + found.length,
    }),
  );
}

/**
 * Finds the rule that gives `&` its value.
 *
 * @param node - A statement of a stylesheet
 * @returns The rule, `null` at the top of the file, and `undefined` in a mixin and in the content
 * of an `@include`, where another rule can stand around the statement
 *
 * @example
 * ```ts
 * // .a
 * //   @media print
 * //     &-b
 * enclosingRule(rule)?.selector; // '.a'
 * ```
 */
export function enclosingRule(node: Node): Rule | null | undefined {
  let parent = node.parent as Node | Document | undefined;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'rule') return parent as Rule;
    if (parent.type === 'atrule' && CALLER.test((parent as AtRule).name)) {
      return undefined;
    }
    parent = parent.parent as typeof parent;
  }
  return null;
}

/**
 * Tells whether a rule stands in `@keyframes`, where a selector is a time. An `@each` or an `@if`
 * can stand between the two.
 *
 * @param rule - A rule of a stylesheet
 * @returns `true` for `from` and `50%`
 *
 * @example
 * ```ts
 * isKeyframe(rule); // true for the rule `from` of `@keyframes a`
 * ```
 */
export function isKeyframe(rule: Rule): boolean {
  let parent = rule.parent as Node | undefined;
  while (parent?.type === 'atrule') {
    if (/keyframes$/i.test((parent as AtRule).name)) return true;
    parent = parent.parent;
  }
  return false;
}

/**
 * Tells whether `@at-root` takes a rule out of the rule around it. In the content of an `@include`,
 * a rule of the mixin can stand around the rule again.
 *
 * @param rule - A rule of a stylesheet
 * @returns `true` when an `@at-root` stands between the two
 *
 * @example
 * ```ts
 * isAtRoot(rule); // true for the rule `.b` of `@at-root .b`
 * ```
 */
export function isAtRoot(rule: Rule): boolean {
  let parent = rule.parent as Node | undefined;
  while (parent?.type === 'atrule' && !CALLER.test((parent as AtRule).name)) {
    if (leavesRules(parent as AtRule)) return true;
    parent = parent.parent;
  }
  return false;
}
