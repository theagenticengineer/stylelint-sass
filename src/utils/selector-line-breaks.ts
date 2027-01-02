/**
 * Line breaks inside the parentheses of a selector, for sass-parser.
 *
 * Dart Sass reads the header of a rule to its closing parenthesis, over any number of lines.
 * sass-parser reads the selector with the grammar of one line, so it stops at a line break before
 * `)`, before a comma and around a combinator.
 *
 * The parse therefore runs on a masked text: each such line break becomes a space, which keeps
 * every offset exact. The tree then gets the source text and the lines of the original back.
 */
import type { Input, Position } from 'postcss';
import type { Root } from 'sass-parser';
import { interpolationEnd } from './interpolation.js';
import { restoreInput } from './percentage-selectors.js';
import { hideQuoted, hideRanges } from './raw-text.js';
import { commentRanges } from './source.js';

/** A character that ends a line in Sass. */
const LINE_BREAK = /[\n\r\f]/;

/** The content of an unquoted `url()`, where `//` starts no comment. */
const RAW_URL = /(?<=\burl\()\s*(?!["'\s])(?:\\.|[^)\\\n\r\f])*/iy;

/** A statement with no selector: an at-rule, a variable or a declaration. */
const NO_SELECTOR = /^(?:@(?!at-root\b)|[$\w-]+\s*:\s)/;

/**
 * A value that Sass writes as text: a custom property, or the `result` of a function of CSS. At the
 * start of a line, `--a:is(.b)` is a selector.
 */
const RAW_VALUE = /^[ \t]+(?:--|result\s*:)/i;

/** A name, with its escaped characters hidden. */
const NAME = '(?:[\\w-]|[^\\0-\\x7F])+';

/**
 * A variable, or a declaration whose value starts with no letter. Sass reads `top:1px,` as a
 * declaration and `a:hover,` as a selector. An interpolation is a letter, and a string is a digit.
 */
const DECLARATION = new RegExp(
  `^(?:${NAME}\\.)?\\$|^[*.:#]?${NAME}\\s*:(?!:|--|-?(?:[a-z_]|[^\\0-\\x7F]))`,
  'i',
);

/** The place of a Sass exception in its message, such as `- 5:15  root stylesheet`. */
const ERROR_PLACE = /(\s)(\d+):(\d+)(\s+root stylesheet)/;

/** A part of a text, from its first character to the index after its last one. */
type Range = [start: number, end: number];

/**
 * Finds the end of a line.
 *
 * @param css - The source text
 * @param index - An index in the line
 * @returns The index of its line break, or the length of the text
 */
function lineEnd(css: string, index: number): number {
  let end = index;
  while (end < css.length && !LINE_BREAK.test(css[end]!)) end++;
  return end;
}

/**
 * Finds the end of a string.
 *
 * @param css - The source text
 * @param start - The index of its first quote
 * @returns The index after the string, or `null` when the string stays open at the end of its line
 */
function stringEnd(css: string, start: number): number | null {
  let i = start + 1;
  while (i < css.length && !LINE_BREAK.test(css[i]!)) {
    if (css[i] === css[start]) return i + 1;
    if (css.startsWith('#{', i)) i = interpolationEnd(css, i);
    else i += css[i] === '\\' ? 2 : 1;
  }
  return null;
}

/** The first lines of a statement. */
interface Header {
  /** The index of the line break that ends them. */
  end: number;
  /** The line breaks and the `//` comments inside the parentheses. */
  breaks: Range[];
  /** The last character past strings, spaces and comments. It is empty for a comment alone. */
  last: string;
}

/**
 * Reads the first lines of a statement, up to a line break outside parentheses.
 *
 * @param css - The source text
 * @param start - The index of the statement
 * @returns The index of that line break, the line breaks and the `//` comments inside the
 * parentheses, and the last character, or `null` when a parenthesis stays open. A string that stays
 * open ends the header, because Sass stops there.
 */
function readHeader(css: string, start: number): Header | null {
  const breaks: Range[] = [];
  let last = '';
  let depth = 0;
  let i = start;
  while (i < css.length) {
    const char = css[i]!;
    if (LINE_BREAK.test(char)) {
      if (depth === 0) break;
      breaks.push([i, i + 1]);
      i++;
    } else if (char === '\\') {
      last = char;
      i += 2;
    } else if (char === '"' || char === "'") {
      const end = stringEnd(css, i);
      if (end === null) return { end: lineEnd(css, i), breaks, last };
      i = end;
    } else if (css.startsWith('//', i)) {
      const end = lineEnd(css, i);
      if (depth > 0) breaks.push([i, end]);
      i = end;
    } else if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
    } else {
      if (char === '(') depth++;
      else if (char === ')') depth = Math.max(0, depth - 1);
      if (!/\s/.test(char)) last = char;
      i++;
      RAW_URL.lastIndex = i;
      if (char === '(' && RAW_URL.test(css)) i = RAW_URL.lastIndex;
    }
  }
  return depth === 0 ? { end: i, breaks, last } : null;
}

/**
 * Finds the line breaks inside the parentheses of each selector.
 *
 * @param css - The source text
 * @returns The line breaks and the `//` comments to hide, in source order
 */
function findBreaks(css: string): Range[] {
  const found: Range[] = [];
  let commentColumn = Infinity;
  // After a comma the selector goes on, so a comment that starts the next line is a part of it.
  let goesOn = false;
  let i = 0;
  while (i < css.length) {
    const start = i + /^[\uFEFF \t]*/.exec(css.slice(i, lineEnd(css, i)))![0].length;
    const isBlank = start === lineEnd(css, start);
    // A deeper line below a comment belongs to the comment.
    if (!isBlank && start - i <= commentColumn) commentColumn = Infinity;
    if (!goesOn && commentColumn === Infinity && /^\/[/*]/.test(css.slice(start, start + 2))) {
      commentColumn = start - i;
    }
    let end = lineEnd(css, start);
    if (!isBlank && commentColumn === Infinity) {
      const header = readHeader(css, start);
      // The parenthesis stays open to the end of the file, so the rest of it has no statement.
      if (!header) break;
      const isSelector: boolean =
        goesOn || (!NO_SELECTOR.test(css.slice(start, end)) && !RAW_VALUE.test(css.slice(i, end)));
      if (isSelector) found.push(...header.breaks);
      const line = css.slice(start, end);
      goesOn =
        isSelector &&
        /^,?$/.test(header.last) &&
        !DECLARATION.test(hideQuoted(hideRanges(line, commentRanges(line)), '1'));
      end = header.end;
    }
    i = end + 1;
  }
  return found;
}

/**
 * Finds the offset of the first character of each line, as Dart Sass counts the lines.
 *
 * @param css - The source text
 * @returns The offsets, in order
 */
function lineStarts(css: string): number[] {
  return [0, ...[...css.matchAll(/\r\n?|\n/g)].map(({ 0: text, index }) => index + text.length)];
}

/**
 * Finds the line and the column of an offset.
 *
 * @param starts - The offset of each line
 * @param offset - The offset
 * @returns The line and the column, counted from 1
 */
function placeAt(starts: readonly number[], offset: number): { line: number; column: number } {
  let low = 0;
  let high = starts.length;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle;
  }
  return { line: low + 1, column: offset - starts[low]! + 1 };
}

/** The lines of each text that was parsed with a mask, by the input of its tree. */
const linesOfInput = new WeakMap<object, readonly number[]>();

/** The positions that have the line and the column of the source. */
const placed = new WeakSet<object>();

/** Tells whether the positions of sass-parser follow `linesOfInput`. */
let isAdopted = false;

/**
 * Lets each node of sass-parser find its lines in the source text. sass-parser computes a position
 * when a rule reads it, from the text that it parsed, and the offset is right in both texts.
 *
 * The change reaches only a process that parsed a masked text.
 *
 * @param source - The source of a node of sass-parser
 * @returns `false` when this sass-parser has other positions, and then nothing changes
 */
function adoptPositions(source: object): boolean {
  if (isAdopted) return true;
  const prototype = Object.getPrototypeOf(source) as object;
  const fields = ['start', 'end'].map((key) => ({
    key,
    field: Object.getOwnPropertyDescriptor(prototype, key),
  }));
  if (!fields.every(({ field }) => field?.get && field.set && field.configurable)) return false;
  for (const { key, field } of fields) {
    const { get, set } = field!;
    Object.defineProperty(prototype, key, {
      configurable: true,
      get(this: { input: Input }) {
        const position = get!.call(this) as Position | undefined;
        const starts = linesOfInput.get(this.input);
        if (starts && position && !placed.has(position)) {
          placed.add(position);
          Object.assign(position, placeAt(starts, position.offset));
        }
        return position;
      },
      set(this: object, position: Position | undefined) {
        // The position of another tool has its own lines.
        if (position) placed.add(position);
        set!.call(this, position);
      },
    });
  }
  isAdopted = true;
  return true;
}

/**
 * Writes spaces in place of parts of a text.
 *
 * @param css - The text
 * @param ranges - The parts, in order
 * @returns The text, with the same length
 */
function mask(css: string, ranges: readonly Range[]): string {
  let masked = '';
  for (const [start, end] of ranges) {
    masked += css.slice(masked.length, start) + ' '.repeat(end - start);
  }
  return masked + css.slice(masked.length);
}

/** An error of sass-parser, with its place in the text. */
interface SyntaxFault {
  /** The error, whose message is read-only. */
  error: Error;
  /** The offset of the fault. */
  offset: number;
}

/**
 * Parses a text that can have a fault.
 *
 * @param css - The text
 * @param parse - The parser
 * @returns The tree, or the fault
 * @throws An error with no place
 */
function parseOrFault(css: string, parse: (css: string) => Root): Root | SyntaxFault {
  try {
    return parse(css);
  } catch (error) {
    const place = error instanceof Error ? ERROR_PLACE.exec(error.message) : null;
    if (!place) throw error;
    return {
      error: error as Error,
      offset: lineStarts(css)[Number(place[2]) - 1]! + Number(place[3]) - 1,
    };
  }
}

/**
 * Finds the error of a text that stays wrong with its line breaks hidden.
 *
 * Sass names the end of the line for a missing selector, as after a comma before `)`, and the
 * masked text names the next character. So the breaks before that character come back.
 *
 * @param css - The source text
 * @param breaks - The hidden parts
 * @param fault - The fault of the masked text
 * @param parse - The parser
 * @returns An error with the line and the column of the source
 */
function sourceError(
  css: string,
  breaks: readonly Range[],
  fault: SyntaxFault,
  parse: (css: string) => Root,
): Error {
  const gap = mask(css, breaks).slice(0, fault.offset).trimEnd().length;
  const kept = breaks.filter(([start]) => start < gap);
  const nearer = kept.length < breaks.length ? parseOrFault(mask(css, kept), parse) : fault;
  const { error, offset } = 'offset' in nearer ? nearer : fault;
  const { line, column } = placeAt(lineStarts(css), offset);
  const message = error.message.replace(
    ERROR_PLACE,
    (_match, before: string, _line, _column, after: string) => `${before}${line}:${column}${after}`,
  );
  return new Error(message, { cause: error });
}

/**
 * Parses `.sass` text that can hold a selector with parentheses over several lines.
 *
 * A text that sass-parser accepts goes through unchanged.
 *
 * @param css - The source text
 * @param parse - The parser
 * @returns The tree, with the source text and the positions of the original
 * @throws The error of sass-parser, when the text has a syntax error of its own, or when this
 * sass-parser has positions of another shape
 *
 * @example
 * ```ts
 * // .a:is(.b
 * // )
 * //   top: 1px
 * parseWithLineBreaks(css, (text) => sass.parse(text)).first!.source!.end!.line; // 3
 * ```
 */
export function parseWithLineBreaks(css: string, parse: (css: string) => Root): Root {
  try {
    return parse(css);
  } catch (error) {
    const breaks = findBreaks(css);
    if (breaks.length === 0) throw error;
    const root = parseOrFault(mask(css, breaks), parse);
    if ('offset' in root) throw sourceError(css, breaks, root, parse);
    if (!adoptPositions(root.source!)) throw error;
    restoreInput(root, css);
    linesOfInput.set(root.source!.input, lineStarts(css));
    return root;
  }
}
