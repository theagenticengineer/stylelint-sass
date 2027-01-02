/**
 * The place of a report in a value or in the parameters of an at-rule, for the core rules.
 *
 * sass-parser writes a value anew: it drops the comments, joins the lines and the spaces, and gives
 * a color name as a hex color. A core rule counts characters in that text, and Stylelint asks the
 * node for the line and the column of the count. PostCSS counts in the source text, where a
 * character stands at another index.
 *
 * So each declaration and each at-rule translates the index here. The value stays as it is, so each
 * rule reads the same text as before and gives the same reports.
 */
import type { AtRule, Declaration, Node } from 'postcss';
import type { Root } from 'sass-parser';
import { clauseRange } from './clauses.js';
import { hideRanges } from './raw-text.js';
import { commentRanges, headerText, lastUpTo, ownText, placeInNode } from './source.js';

/** The index of a word or a sign in a text, and the index after it. */
interface Token {
  /** The index of its first character. */
  start: number;
  /** One more than the index of its last character. */
  end: number;
  /** The text, as {@link tokensOf} compares it. */
  text: string;
}

/** A hex color, a word, a number with its unit, or one other character. */
const TOKEN = /#[\da-f]{3,8}|(?:[a-z\d$.]|(?<=\de)[-+](?=\d)|[^\0-\x7F\s])+|\S/gi;

/** A token that Sass can write in another way, such as `red` as `#ff0000` and `.50` as `0.5`. */
const WORD = /^(?:#?[a-z\d$.]|[^\0-\x7F])/i;

/** How many tokens the two texts can differ by at one place. */
const REACH = 8;

/**
 * Splits a text at its spaces and its signs, past its comments.
 *
 * @param text - A name with its value, or a part of it
 * @param from - The index of the text in a longer one
 * @returns The tokens. Two spellings that Sass reads as one have the same text: `a_b` and `a-b`, and
 * a single and a double quote
 */
function tokensOf(text: string, from = 0): Token[] {
  const code = hideRanges(text, commentRanges(text));
  return [...code.matchAll(TOKEN)].map(({ 0: token, index }) => ({
    start: from + index,
    end: from + index + token.length,
    text: token === '_' ? '-' : token === "'" ? '"' : token,
  }));
}

/**
 * Finds the token of the source that each token of the written text comes from.
 *
 * @param written - The tokens of the text that a rule reads
 * @param source - The tokens of the source text, at least one
 * @returns A token of the source for each written token. A sign that sass-parser adds takes the
 * token at its place
 */
function pairTokens(written: readonly Token[], source: readonly Token[]): Token[] {
  const pairs: Token[] = [];
  let j = 0;
  while (pairs.length < written.length) {
    const i = pairs.length;
    const [count, sourceCount] = differingPart(written, source, i, j);
    const token = source[Math.min(j, source.length - 1)]!;
    for (let k = 0; k < count; k++) pairs.push(token);
    j += sourceCount;
  }
  return pairs;
}

/**
 * Finds how many tokens stand before the next place where two texts are the same.
 *
 * @param written - The tokens of the text that a rule reads
 * @param source - The tokens of the source text
 * @param i - The index of the next written token
 * @param j - The index of the next token of the source
 * @returns The count for each text. It is one and one for two tokens that stand for each other, and
 * when no such place is near
 */
function differingPart(
  written: readonly Token[],
  source: readonly Token[],
  i: number,
  j: number,
): [number, number] {
  const text = written[i]!.text;
  if (text === source[j]?.text || WORD.test(text)) return [1, 1];
  for (let total = 1; total <= REACH; total++) {
    for (let a = 0; a <= total; a++) {
      // Past the end of both texts nothing differs.
      if (written[i + a]?.text === source[j + total - a]?.text) return [a, total - a];
    }
  }
  return [1, 1];
}

/** Two texts of one statement, with their tokens in pairs. */
interface Pairing {
  /** What the pairing belongs to, as {@link keyOf} gives it. */
  key: unknown;
  /** The text before the value, which a rule counts too. */
  prefix: string;
  /** The text that a rule reads. */
  value: string;
  /** The tokens of the text that a rule reads. */
  written: Token[];
  /** The token of the source for each written token. */
  source: Token[];
}

/** The pairing of each node with a report. A `fix` of Stylelint writes a new value, so it ends. */
const pairings = new WeakMap<Node, Pairing>();

/**
 * Gives a mark that changes with the value of a statement. sass-parser builds the text at each
 * read, which is slow for a long one, so the mark is the object behind the text where the node
 * shows it.
 *
 * @param node - A declaration or an at-rule
 * @returns The expression of a value, the arguments of an include, or the text
 */
function keyOf(node: AtRule | Declaration): unknown {
  const { expression, arguments: args } = node as { expression?: object; arguments?: object };
  return expression ?? args ?? textOf(node);
}

/**
 * Gives the text that a core rule reads.
 *
 * @param node - A declaration or an at-rule
 * @returns The value, or the parameters
 */
function textOf(node: AtRule | Declaration): string {
  return node.type === 'decl' ? node.value : node.params;
}

/**
 * Pairs the text that a rule reads with the source text of its statement.
 *
 * @param node - A declaration or an at-rule
 * @returns Their tokens in pairs, from the last report of the node when its text is the same
 */
function pairingOf(node: AtRule | Declaration): Pairing {
  const isDecl = node.type === 'decl';
  // The same sums as `declarationValueIndex` and `atRuleParamIndex` of Stylelint.
  const prefix = isDecl
    ? node.prop + (node.raws.between ?? ':')
    : `@${node.name}${node.raws.afterName ?? ''}`;
  const key = keyOf(node);
  const known = pairings.get(node);
  if (known && known.key === key && known.prefix === prefix) return known;

  // sass-parser gives an `@else` the range of its whole chain.
  const from = !isDecl && node.name === 'else' ? clauseRange(node).index : 0;
  const own = isDecl ? ownText(node) : ' '.repeat(from) + headerText(node, from);
  const value = textOf(node);
  const source = tokensOf(own);
  const written = [...tokensOf(prefix), ...tokensOf(value, prefix.length)];
  const pairing = { key, prefix, value, written, source: pairTokens(written, source) };
  pairings.set(node, pairing);
  return pairing;
}

/**
 * Finds the place of a character in the source text.
 *
 * @param pairing - The two texts
 * @param index - The index in the text that a rule reads
 * @param isLast - `true` for the last character of a report, `false` for its first one
 * @returns The index in the source text
 */
function sourceIndex({ written, source }: Pairing, index: number, isLast: boolean): number {
  const entry = lastUpTo(written.length, (i) => written[i]!.start, index);
  const from = written[entry]!;
  const to = source[entry]!;
  // Sass adds quotes to `@import a`. A report ends before a quote that the source does not have.
  if (isLast && from.text === '"' && to.text !== '"') return source[entry - 1]!.end - 1;
  // A space of a string stands between two tokens.
  if (index >= from.end) return to.end + index - from.end;
  // Sass writes `.50px` as `0.5px`, so the unit counts from the end of the number. A report that ends
  // before the unit ends there in both texts.
  const rest = from.text.slice(index - from.start + (isLast ? 1 : 0));
  if (to.text.endsWith(rest)) return to.end - rest.length - (isLast ? 1 : 0);
  return to.start + index - from.start;
}

/**
 * Finds the index of a report in the text of a pairing. A rule such as
 * `function-url-scheme-disallowed-list` reads `toString()` in place of the value. sass-parser
 * writes a space before the value there, which `declarationValueIndex` of Stylelint leaves out.
 * Such a rule names the argument of `url()`, so the character before its index is the parenthesis.
 *
 * @param pairing - The two texts of the statement
 * @param index - The index that the rule gives
 * @returns The same index, or the one before it
 */
function ownIndex({ prefix, value }: Pairing, index: number): number {
  const before = value.slice(0, Math.max(0, index - 1 - prefix.length));
  return /url\($/i.test(before) ? index - 1 : index;
}

/**
 * Finds the range of a report, as `rangeBy` of PostCSS. The index of a report is one of the text
 * that sass-parser writes, and the range is one of the source text.
 *
 * @param this - A declaration or an at-rule
 * @param options - The index and the end of the report, a word of the source text, or nothing
 * @returns The range in the file
 */
function rangeBy(
  this: AtRule | Declaration,
  options: Parameters<Node['rangeBy']>[0] = {},
): ReturnType<Node['rangeBy']> {
  const { index, endIndex = 0 } = options;
  const pairing = typeof index === 'number' ? pairingOf(this) : null;
  const from = pairing && ownIndex(pairing, index!);
  // A rule that reads `toString()` also finds a fault in the children of a nested property.
  if (!pairing || from! > pairing.prefix.length + pairing.value.length) {
    return (Object.getPrototypeOf(this) as Node).rangeBy.call(this, options);
  }
  const start = sourceIndex(pairing, from!, false);
  // The end is the index after the last character, which has a place of its own.
  const last = sourceIndex(pairing, Math.max(from!, from! + endIndex - index! - 1), true);
  return { start: placeInNode(this, start), end: placeInNode(this, last + 1) };
}

/**
 * Lets each declaration and each at-rule of a tree find the place of a report in the source text.
 *
 * @param root - A tree of sass-parser
 * @returns The same tree
 *
 * @example
 * ```ts
 * const decl = withReportPlaces(sass.parse('$a: 1,   0px')).first;
 * decl.value; // '1, 0px'
 * decl.rangeBy({ index: 7, endIndex: 10 }).start.column; // 10
 * ```
 */
export function withReportPlaces(root: Root): Root {
  root.walk((node) => {
    if (node.type !== 'decl' && node.type !== 'atrule') return;
    Object.defineProperty(node, 'rangeBy', { configurable: true, writable: true, value: rangeBy });
  });
  return root;
}
