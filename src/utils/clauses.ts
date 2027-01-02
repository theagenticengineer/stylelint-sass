/**
 * The clauses of an `@if` chain: `@if`, `@else if` and `@else`.
 *
 * sass-parser gives each `@else` the source range of its whole chain, so a report on the node
 * names the line of the `@if`. The helper below finds the clause itself.
 */
import type { AtRule, ChildNode } from 'postcss';
import { headerText, nodeText, withoutCommentText } from './source.js';

/**
 * Finds the header of a clause: `@if $a`, `@else if $b` or `@else`.
 *
 * @param clause - An `@if` or an `@else` of the sass-parser tree
 * @returns The indexes of the header inside the text of the node, which is the whole chain
 *
 * @example
 * ```ts
 * // @if $a
 * //   top: 0
 * // @else if $b
 * //   top: 1px
 * clauseRange(elseRule); // { index: 16, endIndex: 27 }
 * ```
 */
export function clauseRange(clause: AtRule): { index: number; endIndex: number } {
  const from = clause.source!.start!.offset;
  const text = nodeText(clause);
  const before: AtRule[] = [];
  let previous: ChildNode | undefined = clause.prev();
  while (previous?.type === 'atrule' && previous.source?.start?.offset === from) {
    before.unshift(previous);
    previous = previous.prev();
  }
  let index = 0;
  // Each `@else` follows the last statement of the clause before it, or the header of an empty one.
  for (const rule of before) {
    const last = rule.nodes?.at(-1)?.source?.end?.offset;
    const end = last === undefined ? index + headerText(rule, index).length : last - from;
    index = end + withoutCommentText(text.slice(end)).search(/@else/i);
  }
  return { index, endIndex: index + headerText(clause, index).length };
}
