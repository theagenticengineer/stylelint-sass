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
import type { Root, TypeSelector } from 'sass-parser';

/** A percentage as the keyframe selector grammar of Sass defines it. */
const PERCENTAGE = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%`;

/** A line that holds only percentages, `from`, `to` and commas, with an optional comment. */
const SELECTOR_LINE = new RegExp(
  String.raw`^[ \t]*(?:${PERCENTAGE}|from|to)(?:[ \t]*,[ \t]*(?:${PERCENTAGE}|from|to))*[ \t]*,?[ \t]*(?=\r?$|//|/\*)`,
  'gim',
);

/** The first code point of the CJK Extension A block, which is valid in a CSS identifier. */
const FIRST_PLACEHOLDER = 0x3400;

/** The original text of each masked percentage, by its offset in the source. */
type Masks = Map<number, string>;

/**
 * Finds the percentages of each line that can be a keyframe selector.
 *
 * @param css - The source text
 * @returns The percentages, in source order
 */
function findPercentages(css: string): Masks {
  const masks: Masks = new Map();
  for (const line of css.matchAll(SELECTOR_LINE)) {
    for (const percentage of line[0].matchAll(new RegExp(PERCENTAGE, 'gi'))) {
      masks.set(line.index + percentage.index, percentage[0]);
    }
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
 * Replaces each percentage with the placeholder, repeated to the same length.
 *
 * @param css - The source text
 * @param masks - The percentages to hide, in source order
 * @param placeholder - A character that the source does not hold
 * @returns The masked text, as long as the source text
 */
function applyMasks(css: string, masks: Masks, placeholder: string): string {
  let masked = '';
  let end = 0;
  for (const [offset, text] of masks) {
    masked += css.slice(end, offset) + placeholder.repeat(text.length);
    end = offset + text.length;
  }
  return masked + css.slice(end);
}

/**
 * Gives each masked type selector its percentage back.
 *
 * @param root - The tree of the masked text
 * @param masks - The hidden percentages
 * @returns The offsets of the percentages restored
 */
function restoreSelectors(root: Root, masks: Masks): Set<number> {
  const restored = new Set<number>();
  root.walkRules((rule) => {
    for (const complex of rule.parsedSelector.nodes) {
      for (const { compound } of complex.nodes) {
        const [simple] = compound.nodes;
        if (simple?.sassType !== 'type') continue;
        const offset = simple.source!.start!.offset;
        const text = masks.get(offset);
        if (text === undefined) continue;
        (simple as TypeSelector).type.name = text;
        restored.add(offset);
      }
    }
  });
  return restored;
}

/**
 * Parses `.sass` text that can hold percentage selectors.
 *
 * A text that sass-parser accepts goes through unchanged. A percentage that turns out to stand in
 * a comment or in a value stays as written: the parse runs again without its mask.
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
      const restored = restoreSelectors(root, masks);
      if (restored.size === masks.size) {
        root.source!.input.css = css;
        return root;
      }
      masks = new Map([...masks].filter(([offset]) => restored.has(offset)));
    }
  }
}
