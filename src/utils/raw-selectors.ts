/**
 * The source text of each selector, where Stylelint looks for it.
 *
 * sass-parser writes a selector anew: it drops the comments, and it joins the lines and the spaces.
 * A core rule counts characters in the selector, and Stylelint finds the place in the source text,
 * so the count has to be one of the source text. Stylelint reads `raws.selector.raw` before
 * `selector`, and PostCSS fills it when the two differ. sass-parser leaves it out.
 */
import type { Rule } from 'postcss';
import type { Root } from 'sass-parser';
import { COMMAND } from './disable-comments.js';
import { hideQuoted } from './raw-text.js';
import { commentRanges, selectorText, textBeforeChildren } from './source.js';

/**
 * Finds the comma of each empty item in a list of selectors. Sass drops the item.
 *
 * @param text - The text of the list, with each comment hidden
 * @returns The index of each comma with no selector after it
 */
function emptyItems(text: string): number[] {
  const found: number[] = [];
  let depth = 0;
  let comma = -1;
  for (const { 0: char, index } of hideQuoted(text, '"').matchAll(/\S/g)) {
    if (char === ',' && depth === 0) {
      if (comma !== -1) found.push(comma);
      comma = index;
    } else {
      comma = -1;
      if (char === '(') depth++;
      else if (char === ')') depth--;
    }
  }
  return found;
}

/**
 * Reads the selector of a rule as PostCSS hands it to Stylelint. Each index is one of the source
 * text, and three parts are spaces:
 *
 * - a `//` comment, which the selector parser of Stylelint reads as a part of the selector
 * - a disable comment, which Stylelint finds in the tree and would count twice
 * - the comma of an empty item, which Sass drops
 *
 * @param rule - A rule of the tree
 * @returns The selector, with each block comment in it
 */
function rawSelector(rule: Rule): string {
  const source = textBeforeChildren(rule);
  // The space of an escape, as in `.a\ `, is a part of the name.
  const text = selectorText(rule) + (rule.selector.endsWith('\\ ') ? ' ' : '');
  const letters = text.split('');
  for (const index of emptyItems(text)) letters[index] = ' ';
  for (const [start, end] of commentRanges(source)) {
    if (start >= text.length) break;
    if (source.startsWith('//', start)) continue;
    if (COMMAND.test(source.slice(start + 2, end - 2).trim())) continue;
    for (let i = start; i < end; i++) letters[i] = source[i]!;
  }
  return letters.join('');
}

/**
 * Gives each rule of a tree the source text of its selector, as PostCSS does.
 *
 * @param root - A tree of sass-parser
 * @returns The same tree
 *
 * @example
 * ```ts
 * const root = withRawSelectors(sass.parse('.a   .b\n  top: 0'));
 * root.first.selector; // '.a .b'
 * root.first.raws.selector; // { value: '.a .b', raw: '.a   .b' }
 * ```
 */
export function withRawSelectors(root: Root): Root {
  root.walkRules((rule) => {
    const raw = rawSelector(rule as unknown as Rule);
    const value = rule.selector;
    if (raw !== value) Object.assign(rule.raws, { selector: { value, raw } });
  });
  return root;
}
