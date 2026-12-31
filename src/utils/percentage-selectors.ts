/**
 * Percentage selectors, such as `0%` and `50%, to`, for sass-parser.
 *
 * sass-parser parses each plain selector while it reads the file, and its selector grammar has no
 * percentage. So a keyframe block with a percentage stops the parse, inside `@keyframes` and
 * inside the content block of a mixin, although Dart Sass compiles it.
 *
 * The parse therefore runs on a masked text: each percentage becomes a type selector of the same
 * length, which keeps every position exact. The tree then gets the original selectors and the
 * original source text back.
 */
import type { Input } from 'postcss';
import type { AnyExpression, ChildNode, Root, Rule, TypeSelector } from 'sass-parser';

/** A percentage as the keyframe selector grammar of Sass defines it. */
const PERCENTAGE = /^\+?(?:\d+(?:\.\d*)?|\.\d*)(?:e[+-]?\d+)?%$/i;

/** A selector that starts as a number, valid or not. */
const NUMERIC = /^[+-]?[\d.].*%$/;

/**
 * The literal parts that can stand around an interpolation in a percentage, as in `1#{$p}.5%`. A
 * minus sign stands in an exponent only, as in `#{$p}e-1%`.
 */
const NUMBER_PART = /^(?:[\d.+]|e-?)*%?$/i;

/** The whitespace of Sass. Any other space, such as U+00A0, belongs to an identifier. */
const WHITESPACE = /[ \t\n\r\f]/;

/** At-rules whose block can hold keyframe selectors: keyframes, mixins and mixin content. */
const KEYFRAME_PARENT = /^(?:(?:-[^-]+-)?keyframes|mixin|include)$|#\{/i;

/** The first code point of the CJK Extension A block, which is valid in a CSS identifier. */
const FIRST_PLACEHOLDER = 0x3400;

/** The literal parts of a selector, between its interpolations. */
type Mask = { offset: number; text: string }[];

/** The parts to hide of each percentage selector, by the offset of the selector in the source. */
type Masks = Map<number, Mask>;

/**
 * Finds the end of an interpolation.
 *
 * @param line - A line of the source
 * @param start - The index of its `#{`
 * @returns The index after the closing brace, or the length of the line when it stays open
 */
function interpolationEnd(line: string, start: number): number {
  let depth = 0;
  let quote = '';
  for (let i = start + 1; i < line.length; i++) {
    const char = line[i]!;
    if (char === '\\') i++;
    else if (quote) quote = char === quote ? '' : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return i + 1;
  }
  return line.length;
}

/**
 * Finds the end of the spaces and the comments that start at an index.
 *
 * @param line - A line of the source
 * @param start - The index to start from
 * @returns The index of the next selector or comma, or the length of the line
 */
function gapEnd(line: string, start: number): number {
  let i = start;
  while (i < line.length) {
    if (WHITESPACE.test(line[i]!)) i++;
    else if (line.startsWith('//', i)) return line.length;
    else if (line.startsWith('/*', i)) {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) return line.length;
      i = end + 2;
    } else break;
  }
  return i;
}

/**
 * Reads one selector of a keyframe list.
 *
 * @param line - A line of the source
 * @param start - The index of the selector
 * @returns The index after the selector, and its literal parts with their index in the line
 */
function readSelector(line: string, start: number): { end: number; parts: Mask } {
  const parts: Mask = [];
  let from = start;
  let i = start;
  const close = () => {
    if (i > from) parts.push({ offset: from, text: line.slice(from, i) });
  };
  while (
    i < line.length &&
    line[i] !== ',' &&
    !WHITESPACE.test(line[i]!) &&
    !/^\/[/*]/.test(line.slice(i, i + 2))
  ) {
    if (line.startsWith('#{', i)) {
      close();
      i = interpolationEnd(line, i);
      from = i;
    } else i++;
  }
  close();
  return { end: i, parts };
}

/**
 * Finds the percentages of a line that can be a list of keyframe selectors.
 *
 * @param line - A line of the source
 * @returns The parts to hide, by the index of each selector; none for any other line
 */
function percentagesOfLine(line: string): Masks {
  const masks: Masks = new Map();
  let i = gapEnd(line, 0);
  while (i < line.length) {
    const start = i;
    const { end, parts } = readSelector(line, start);
    const text = line.slice(start, end);
    if (text.includes('#{')) {
      // Only `#{$list}` alone and a number with interpolations can be a keyframe selector.
      const isNumber = text.endsWith('%') && parts.every((part) => NUMBER_PART.test(part.text));
      if (isNumber) masks.set(start, parts);
      else if (parts.length > 0) return new Map();
    } else if (PERCENTAGE.test(text)) masks.set(start, parts);
    else if (!NUMERIC.test(text) && !/^(?:from|to)$/i.test(text)) return new Map();
    i = gapEnd(line, end);
    if (i < line.length && line[i] !== ',') return new Map();
    i = gapEnd(line, i + 1);
  }
  return masks;
}

/**
 * Finds the percentages of each line that can be a list of keyframe selectors.
 *
 * @param css - The source text
 * @returns The parts to hide, in source order
 */
function findPercentages(css: string): Masks {
  const masks: Masks = new Map();
  let lineStart = 0;
  for (const line of css.split(/(?<=[\n\r\f])/)) {
    if (line.includes('%')) {
      for (const [index, parts] of percentagesOfLine(line)) {
        masks.set(
          lineStart + index,
          parts.map(({ offset, text }) => ({ offset: lineStart + offset, text })),
        );
      }
    }
    lineStart += line.length;
  }
  return masks;
}

/**
 * Picks the placeholder.
 *
 * @param css - The source text
 * @returns A character that the source does not hold
 */
function unusedCharacter(css: string): string {
  let code = FIRST_PLACEHOLDER;
  while (css.includes(String.fromCharCode(code))) code++;
  return String.fromCharCode(code);
}

/**
 * Replaces each hidden part with the placeholder, repeated to the same length.
 *
 * @param css - The source text
 * @param masks - The percentages to hide, in source order
 * @param placeholder - A character that the source does not hold
 * @returns The masked text, as long as the source text
 */
function applyMasks(css: string, masks: Masks, placeholder: string): string {
  let masked = '';
  let end = 0;
  for (const { offset, text } of [...masks.values()].flat()) {
    masked += css.slice(end, offset) + placeholder.repeat(text.length);
    end = offset + text.length;
  }
  return masked + css.slice(end);
}

/**
 * Tells if a rule can be a keyframe block. Only a style rule around it excludes that: a partial can
 * hold keyframe blocks at its top level, because `@import` can load it inside `@keyframes`.
 *
 * @param rule - A rule of the tree
 * @returns Whether Sass can accept a percentage as the selector of the rule
 */
function canBeKeyframe(rule: Rule): boolean {
  let parent = rule.parent as ChildNode | Root | undefined;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'rule') return false;
    if (parent.type === 'atrule' && KEYFRAME_PARENT.test(parent.name)) return true;
    parent = parent.parent as ChildNode | Root | undefined;
  }
  return true;
}

/**
 * Gives each masked keyframe selector its percentage back.
 *
 * @param root - The tree of the masked text
 * @param masks - The hidden parts
 * @param placeholder - The character that hides them
 * @returns The offsets of the selectors restored
 */
function restoreSelectors(root: Root, masks: Masks, placeholder: string): Set<number> {
  const restored = new Set<number>();
  root.walkRules((node) => {
    const rule = node as unknown as Rule;
    if (!canBeKeyframe(rule)) return;
    for (const complex of rule.parsedSelector.nodes) {
      for (const { compound } of complex.nodes) {
        const [simple] = compound.nodes;
        if (simple?.sassType !== 'type') continue;
        const offset = simple.source!.start!.offset;
        const parts = masks.get(offset)?.values();
        if (!parts) continue;
        const nodes = (simple as TypeSelector).type.name.nodes as (string | AnyExpression)[];
        nodes.forEach((node, index) => {
          if (typeof node !== 'string' || !node.includes(placeholder)) return;
          const { text } = parts.next().value!;
          nodes[index] = node.replace(placeholder.repeat(text.length), () => text);
        });
        restored.add(offset);
      }
    }
  });
  return restored;
}

/**
 * Gives the input of the tree its original text back, with no byte order mark, as postcss does.
 *
 * @param root - The tree of the masked text
 * @param css - The source text
 */
function restoreInput(root: Root, css: string): void {
  const input = root.source!.input as Input & { document?: string };
  const text = css.replace(/^\uFEFF/, '');
  if (input.document === input.css) input.document = text;
  input.css = text;
}

/**
 * Parses `.sass` text that can hold percentage selectors.
 *
 * A text that sass-parser accepts goes through unchanged. A percentage that turns out to stand
 * anywhere else than in a keyframe selector stays as written: the parse runs again without its
 * mask. In a comment or in a value it parses, and as the selector of a style rule it gets the
 * error of sass-parser.
 *
 * Two rare forms still give a syntax error: a list with a comment over two lines, and a percent sign
 * that comes from inside an interpolation or an escape.
 *
 * @param css - The source text
 * @param parse - The parser of sass-parser, bound to its options
 * @returns The tree, with the selectors, the source text and the positions of the original
 * @throws The error of sass-parser, when the text has a syntax error of its own
 *
 * @example
 * ```ts
 * const root = parseWithPercentages(css, (text) => sass.parse(text, opts));
 * ```
 */
export function parseWithPercentages(css: string, parse: (css: string) => Root): Root {
  try {
    return parse(css);
  } catch (error) {
    let masks = findPercentages(css);
    if (masks.size === 0) throw error;
    const placeholder = unusedCharacter(css);
    for (;;) {
      const root = parse(applyMasks(css, masks, placeholder));
      const restored = restoreSelectors(root, masks, placeholder);
      if (restored.size === masks.size) {
        restoreInput(root, css);
        return root;
      }
      masks = new Map([...masks].filter(([offset]) => restored.has(offset)));
    }
  }
}
