/**
 * The clauses of an `@if` chain: `@if`, `@else if` and `@else`.
 *
 * sass-parser gives each `@else` the source range of its whole chain, so a report on the node
 * names the line of the `@if`. The helper below finds the clause itself.
 */
import type { AtRule, ChildNode } from 'postcss';
import { headerText, nodeText } from './source.js';

/** The indexes of the header of a clause inside the text of its node, which is the whole chain. */
interface ClauseRange {
  /** The index of the `@`. */
  index: number;
  /** The index after the last character of the header. */
  endIndex: number;
}

/** The text between the end of a clause and the `@` of the next one, past its comments. */
const BEFORE_ELSE = /(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/|[\s\S])*?(?=@else)/iy;

/** The range of each clause of the chains that were read, so a long chain is read once. */
const ranges = new WeakMap<ChildNode, ClauseRange>();

/**
 * Finds the header of each clause of a chain.
 *
 * @param first - The `@if`, which opens the chain
 */
function readChain(first: AtRule): void {
  const from = first.source!.start!.offset;
  const siblings = first.parent!.nodes as ChildNode[];
  // The text of an `@else` is the whole chain, and the text of the `@if` can be its own clause.
  let end = 0;
  for (let i = siblings.indexOf(first); i < siblings.length; i++) {
    const clause = siblings[i]!;
    if (clause.type !== 'atrule' || clause.source?.start?.offset !== from) return;
    BEFORE_ELSE.lastIndex = end;
    const between = clause === first ? 0 : (BEFORE_ELSE.exec(nodeText(clause))?.[0].length ?? 0);
    const index = end + between;
    const endIndex = index + headerText(clause, index).length;
    ranges.set(clause, { index, endIndex });
    // The next `@else` follows the last statement of the clause, or the header of an empty one.
    const last = clause.nodes?.at(-1)?.source?.end?.offset;
    end = last === undefined ? endIndex : last - from;
  }
}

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
export function clauseRange(clause: AtRule): ClauseRange {
  if (!ranges.has(clause)) {
    const from = clause.source!.start!.offset;
    let first = clause;
    for (let node = clause.prev(); node?.type === 'atrule'; node = node.prev()) {
      if (node.source?.start?.offset !== from) break;
      first = node;
    }
    readChain(first);
  }
  return ranges.get(clause)!;
}
