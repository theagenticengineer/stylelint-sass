/**
 * The selector view: a plain PostCSS tree with one rule for each rule of a sass-parser tree,
 * for rules that check selectors with the core Stylelint rules.
 *
 * - The selector is the text of the author, with each Sass-only part replaced by a CSS part of
 *   the same length. So an index in a core report is an index in the source of the rule.
 * - A selector with interpolation and a selector of `@keyframes` stay out.
 * - The view has a source text of its own, one line for each rule. So the columns of a core
 *   report are the indexes of the reported part.
 */
import type { Input, Result, Root, Rule } from 'postcss';
import { selectorText } from './source.js';

/** A selector of the view, and where it comes from. */
export interface SelectorOrigin {
  /** The rule in the sass-parser tree. */
  rule: Rule;
  /** The selector as the author wrote it, with comments as spaces. See `selectorText`. */
  text: string;
}

/** A selector view of a `.sass` file. */
export interface SelectorView {
  /** The plain PostCSS tree. */
  root: Root;
  /**
   * Finds the source of a rule of the view.
   *
   * @param node - A node that a core rule reported
   * @returns The origin, or `undefined` for a node that is no rule of this view
   */
  origin(node: unknown): SelectorOrigin | undefined;
}

/**
 * The parts that the rewrite reads: an escape, a string, a placeholder mark, a parent selector
 * with its suffix, and a run of commas. An escape and a string keep their text.
 */
const SASS_PARTS =
  /\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|%(?=[\w\\-]|[^\0-\x7F])|&(?:[\w-]|[^\0-\x7F])*|,(?:\s*,)+/g;

/**
 * The parts that tell where an item of a selector list ends, and the pseudo-elements that a
 * framework compiles away: `::ng-deep` of Angular, `::v-deep` of Vue and `::deep` of Blazor.
 */
const DEEP_PARTS =
  /\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[()[\],&]|::(?:ng-|v-)?deep(?![\w-]|[^\0-\x7F])/g;

/**
 * Rewrites `::ng-deep`, `::v-deep` and `::deep` as a pseudo-class in each item of a list that holds
 * `&`. The core rule leaves such an item alone, and so does stylelint-scss. A pseudo-class takes a
 * combinator after it, and each other pseudo-element of the item keeps its check.
 *
 * @param selector - The selector as the author wrote it
 * @returns The selector, with every index in its place
 */
function withoutDeep(selector: string): string {
  let text = selector;
  let depth = 0;
  let hasParent = false;
  let deep: { index: number; length: number }[] = [];
  const endItem = (): void => {
    for (const { index, length } of hasParent ? deep : []) {
      text = `${text.slice(0, index)}:${'x'.repeat(length - 1)}${text.slice(index + length)}`;
    }
    hasParent = false;
    deep = [];
  };
  for (const { 0: part, index } of selector.matchAll(DEEP_PARTS)) {
    if (part === '(' || part === '[') depth++;
    else if (part === ')' || part === ']') depth--;
    else if (depth > 0) continue;
    else if (part === ',') endItem();
    else if (part === '&') hasParent = true;
    else if (part.startsWith('::')) deep.push({ index, length: part.length });
  }
  endItem();
  return text;
}

/**
 * Rewrites the Sass-only parts of a selector as CSS of the same length.
 *
 * - A placeholder becomes a class: `%name` gives `.name`.
 * - A parent selector with a suffix becomes a class: `&-1` gives `.xx`. Sass joins the suffix to
 *   the last name of the parent, and CSS reads `-1` as a number.
 * - A parent selector alone becomes `*`. The core rule checks the order of pseudo-elements only
 *   in a selector with no `&`. Beside a `&`, `::ng-deep`, `::v-deep` and `::deep` become a
 *   pseudo-class.
 * - An empty item of a list goes: `a,, b` gives `a,  b`, as Sass drops it.
 * - A line break becomes a space.
 *
 * @param selector - The selector as the author wrote it
 * @returns The CSS selector, with every index in its place
 *
 * @example
 * ```ts
 * standardSelector('.a, %foo-bar'); // '.a, .foo-bar'
 * standardSelector('&-1:hover'); // '.xx:hover'
 * ```
 */
export function standardSelector(selector: string): string {
  return withoutDeep(selector)
    .replace(SASS_PARTS, (part) => {
      if (part === '%') return '.';
      if (part === '&') return '*';
      if (part.startsWith('&')) return `.${'x'.repeat(part.length - 1)}`;
      if (part.startsWith(',')) return `,${part.slice(1).replace(/,/g, ' ')}`;
      return part;
    })
    .replace(/[\r\n]/g, ' ');
}

/**
 * Rewrites each quote of a message of the core rule to the text of the source. The core rule
 * reads the view selector, where `%card` is `.card`, and the user reads `%card`.
 *
 * A quote changes when the view selector holds it only at places where the source differs. A
 * quote that the view selector does not hold, such as `":not()"`, stays.
 *
 * @param reason - The reason of the core rule, with its quotes
 * @param plain - The view selector, as {@link standardSelector} gives it
 * @param source - The selector of the source, of the same length
 * @returns The reason with each quote as the source writes it
 *
 * @example
 * ```ts
 * sourceQuotes('".card" is invalid', '.a .card', '.a %card'); // '"%card" is invalid'
 * ```
 */
export function sourceQuotes(reason: string, plain: string, source: string): string {
  if (plain.length !== source.length) return reason;
  return reason.replace(/"([^"]+)"/g, (whole, quoted: string) => {
    let written: string | undefined;
    for (let at = plain.indexOf(quoted); at !== -1; at = plain.indexOf(quoted, at + 1)) {
      const text = source.slice(at, at + quoted.length).replace(/\s/g, ' ');
      if (text === quoted) return whole;
      written ??= text;
    }
    return written === undefined ? whole : `"${written}"`;
  });
}

/**
 * Builds the selector view of a sass-parser tree.
 *
 * The nodes are made with the PostCSS copy that Stylelint runs on, taken from the result. A
 * consumer can hold two copies of PostCSS, and a core rule reads nodes of its own copy.
 *
 * @param root - The root of the sass-parser tree
 * @param result - The PostCSS result of the Stylelint run
 * @returns The view, with a way back from each of its rules to the source
 *
 * @example
 * ```ts
 * const view = buildSelectorView(root, result);
 * view.root.first; // the plain PostCSS rule of the first Sass rule
 * ```
 */
export function buildSelectorView(root: Root, result: Result): SelectorView {
  // A new processor of the same PostCSS copy, with no plugin: the processor of the result can
  // hold Stylelint itself, when Stylelint runs as a PostCSS plugin.
  const Processor = result.processor.constructor as new () => Result['processor'];
  const template = new Processor().process('a{}', { from: undefined }).root;
  const ruleTemplate = template.first as Rule;
  const origins = new WeakMap<object, SelectorOrigin>();
  const rules: Rule[] = [];
  const view = template.clone({ nodes: [] });

  root.walkRules((rule) => {
    const { parent } = rule;
    if (parent?.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
    const text = selectorText(rule);
    if (!text || text.includes('#{')) return;
    const plain = ruleTemplate.clone({ selector: standardSelector(text), nodes: [] });
    origins.set(plain, { rule, text });
    rules.push(plain);
    view.append(plain);
  });

  // The view text: one line for each rule, which starts with its selector.
  const lines = rules.map((rule) => `${rule.selector}{}`);
  const InputClass = template.source!.input.constructor as new (css: string) => Input;
  const input = new InputClass(lines.join('\n'));
  let offset = 0;
  rules.forEach((rule, index) => {
    const { length } = lines[index]!;
    rule.source = {
      input,
      start: { offset, line: index + 1, column: 1 },
      // PostCSS counts the end offset past the last character, and the end column on it.
      end: { offset: offset + length, line: index + 1, column: length },
    };
    offset += length + 1;
  });
  view.source = { input, start: { offset: 0, line: 1, column: 1 } };

  return { root: view, origin: (node) => origins.get(node as object) };
}
