/**
 * The combinators of a selector, and what stands beside each one.
 */
import { interpolationEnd } from './interpolation.js';

/** A combinator of a selector: `>`, `+` or `~`. */
export interface Combinator {
  /** The index of the combinator in the text of the selector. */
  index: number;
  /** The character. */
  sign: string;
}

/** A side of a combinator. */
export type Side = 'before' | 'after';

/** A compound selector, such as `.a:hover`. */
interface Compound {
  /** `true` when it starts with the parent selector `&`. */
  parent: boolean;
}

/** One selector of a list. */
export interface ComplexSelector {
  /** The compound selectors and the combinators between them, in source order. */
  parts: (Compound | Combinator)[];
  /** `true` when it holds a placeholder. Sass writes no selector with a placeholder. */
  placeholder: boolean;
  /** The selectors with `&` in the arguments of its pseudo-classes, at any depth. */
  inner: InnerSelector[];
}

/** A selector in the argument of a pseudo-class. */
export interface InnerSelector {
  /** The compound selectors and the combinators between them, in source order. */
  parts: ComplexSelector['parts'];
  /** `true` in `:has()`, where a selector can start with a combinator. */
  relative: boolean;
}

/** The combinators of a selector list. */
export interface SelectorCombinators {
  /** The selectors of the list. */
  selectors: ComplexSelector[];
  /**
   * The combinators with an empty side inside a pseudo-class, such as `:not(> .a)`. A combinator
   * that stands alone is there once for each side.
   */
  misplaced: { combinator: Combinator; side: Side }[];
}

/**
 * The start of a pseudo-class whose argument Sass reads as a selector, up to that argument. Sass
 * reads a vendor prefix too, and lower case alone.
 */
const TAKES_SELECTOR =
  /(?:^|[^:]):(?:-\w+-)?(?:(not|is|matches|where|current|any|has|host|host-context)\(|nth-(?:last-)?child\([^()]*?\sof\s)$|::(?:-\w+-)?slotted\($/;

/**
 * Narrows a part of a selector.
 *
 * @param part - A part, or `undefined` past an end of the selector
 * @returns `true` for a combinator
 *
 * @example
 * ```ts
 * isCombinator({ index: 0, sign: '>' }); // true
 * ```
 */
export function isCombinator(part: Compound | Combinator | undefined): part is Combinator {
  return part !== undefined && 'sign' in part;
}

/**
 * Tells whether a selector holds the parent selector `&`, outside the argument of a pseudo-class.
 *
 * @param selector - A selector
 * @returns `true` for `& .a` and `.a &-b`
 *
 * @example
 * ```ts
 * holdsParent({ parts: [{ parent: true }] }); // true
 * ```
 */
export function holdsParent({ parts }: Pick<ComplexSelector, 'parts'>): boolean {
  return parts.some((part) => !isCombinator(part) && part.parent);
}

/** The length of the longest name that {@link TAKES_SELECTOR} reads, with room for a prefix. */
const NAME_LENGTH = 64;

/**
 * Reads the combinators of a selector list. An interpolation counts as a compound selector.
 *
 * @param text - The selector as the author wrote it, with comments as spaces
 * @returns The selectors, and the combinators with an empty side inside a pseudo-class
 *
 * @example
 * ```ts
 * readCombinators('> .a:not(.b +)').misplaced; // [{ combinator: { index: 12, … }, side: 'after' }]
 * ```
 */
export function readCombinators(text: string): SelectorCombinators {
  const misplaced: SelectorCombinators['misplaced'] = [];
  let i = 0;

  /** Moves past a string, from its opening quote. */
  const skipString = (): void => {
    const quote = text[i];
    i++;
    while (i < text.length && text[i] !== quote) {
      if (text[i] === '\\') i += 2;
      else if (text.startsWith('#{', i)) i = interpolationEnd(text, i);
      else i++;
    }
    i++;
  };

  /**
   * Reads the argument of a pseudo-class, from its opening parenthesis.
   *
   * @returns The selectors with `&` in the argument
   */
  const readArgument = (): InnerSelector[] => {
    const start = i + 1;
    const name = text.slice(Math.max(0, start - NAME_LENGTH), start);
    const known = misplaced.length;
    const nth = /^[^()]*?\sof\s/.exec(text.slice(start))?.[0] ?? '';
    const pseudo = [nth, ''].map((of) => TAKES_SELECTOR.exec(name + of));
    i = start + (pseudo[0] ? nth.length : 0);
    const inside = readList();
    i++;
    const match = pseudo[0] ?? pseudo[1];
    if (!match) {
      // Sass keeps this argument as text, with each pseudo-class in it.
      misplaced.length = known;
      return [];
    }
    const relative = match[1] === 'has';
    const found: InnerSelector[] = [];
    for (const selector of inside) {
      const { parts } = selector;
      if (holdsParent(selector)) found.push({ parts, relative });
      for (const deeper of selector.inner) found.push(deeper);
      const first = parts[0];
      const last = parts.at(-1);
      if (isCombinator(first) && !relative) {
        misplaced.push({ combinator: first, side: 'before' });
      }
      if (isCombinator(last)) misplaced.push({ combinator: last, side: 'after' });
    }
    return found;
  };

  /**
   * Reads a list, up to the end of the text or the parenthesis that closes it.
   *
   * @returns The selectors of the list, in source order
   */
  function readList(): ComplexSelector[] {
    const empty = (): ComplexSelector => ({ parts: [], placeholder: false, inner: [] });
    let selector = empty();
    const selectors = [selector];
    let inCompound = false;
    while (i < text.length && text[i] !== ')') {
      const char = text[i]!;
      if (/[\s,>+~]/.test(char)) {
        if (char === ',') selectors.push((selector = empty()));
        else if (/\S/.test(char)) selector.parts.push({ index: i, sign: char });
        inCompound = false;
        i++;
        continue;
      }
      if (!inCompound) selector.parts.push({ parent: char === '&' });
      inCompound = true;
      if (char === '%') selector.placeholder = true;
      if (char === '\\') i += 2;
      else if (text.startsWith('#{', i)) i = interpolationEnd(text, i);
      else if (char === '"' || char === "'") skipString();
      else if (char === '(') {
        for (const inner of readArgument()) selector.inner.push(inner);
      } else i++;
    }
    return selectors;
  }

  return { selectors: readList(), misplaced };
}
