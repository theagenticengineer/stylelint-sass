/**
 * Text that Sass writes to the CSS as it is, outside `#{}`: the value of a custom property, the name
 * after `@keyframes`, and the `result` and the header of a function of CSS.
 */
import type { Declaration } from 'postcss';
import { inCssFunction } from './css-functions.js';
import { interpolationEnd } from './interpolation.js';
import { commentRanges, nodeText } from './source.js';

/** A CJK letter, which `\p{L}` matches, that stands for an interpolation, so the text around it stays one word. */
const INTERPOLATED = '\u3400';

/**
 * Hides each part of a text where a `$` or a call is no mistake. Every index stays the same.
 *
 * - A comment, a string and an escaped character are spaces.
 * - An interpolation is a run of one letter, so `a#{$b}c` is still one word.
 *
 * @param text - A source text
 * @returns The text with the parts hidden
 *
 * @example
 * ```ts
 * rawText('#{$a} $b "$c"'); // '㐀㐀㐀㐀㐀 $b     '
 * ```
 */
export function rawText(text: string): string {
  let raw = text;
  for (const [start, end] of commentRanges(text)) {
    raw = raw.slice(0, start) + ' '.repeat(end - start) + raw.slice(end);
  }
  let hidden = '';
  while (hidden.length < raw.length) {
    const i = hidden.length;
    const char = raw[i]!;
    if (char === '\\') {
      hidden += '  ';
    } else if (raw.startsWith('#{', i)) {
      hidden += INTERPOLATED.repeat(interpolationEnd(raw, i) - i);
    } else if (char === '"' || char === "'") {
      let end = i + 1;
      while (end < raw.length && raw[end] !== char) {
        if (raw[end] === '\\') end += 2;
        else if (raw.startsWith('#{', end)) end = interpolationEnd(raw, end);
        else end++;
      }
      hidden += ' '.repeat(end + 1 - i);
    } else hidden += char;
  }
  return hidden;
}

/**
 * Reads the value of a custom property, or the `result` of a function of CSS, with
 * {@link rawText}. Sass decides by the name in the source, so it writes the value of `--#{$name}` as
 * text, and it evaluates the value of `#{$name}`.
 *
 * @param decl - A declaration of the sass-parser tree
 * @returns The hidden text of the declaration, with spaces in place of the name and the colon,
 * or `null` for any other property
 *
 * @example
 * ```ts
 * // --gap: $a
 * rawValueText(decl); // '       $a'
 * ```
 */
export function rawValueText(decl: Declaration): string | null {
  const isRaw = decl.prop.startsWith('--') || (/^result$/i.test(decl.prop) && inCssFunction(decl));
  if (!isRaw) return null;
  const raw = rawText(nodeText(decl));
  const value = raw.indexOf(':') + 1;
  return ' '.repeat(value) + raw.slice(value);
}
