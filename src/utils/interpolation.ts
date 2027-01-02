/**
 * The interpolations of a source text.
 */

/** The start of a `url()`. Sass reads an argument with no quotes as text. */
const URL_START = /(?<![\w-]|[^\0-\x7F])url\(\s*/iy;

/**
 * Finds the end of an interpolation. A brace inside a string or a comment ends nothing, and a
 * string can hold interpolations of its own, at any depth.
 *
 * @param text - A source text
 * @param start - The index of its `#{`
 * @returns The index after the closing brace, or the length of the text when it stays open
 *
 * @example
 * ```ts
 * interpolationEnd('#{f("#{$a}}")} b', 0); // 14
 * ```
 */
export function interpolationEnd(text: string, start: number): number {
  let depth = 0;
  let quote = '';
  // The depths of braces with an open `url()`, where a comment mark is text.
  const urls = new Set<number>();
  for (let i = start + 1; i < text.length; i++) {
    const char = text[i]!;
    if (char === '\\') i++;
    else if (quote) {
      if (char === quote) quote = '';
      else if (text.startsWith('#{', i)) i = interpolationEnd(text, i) - 1;
    } else if (char === '{') depth++;
    else if (char === '}') {
      if (--depth === 0) return i + 1;
    } else if (/[uU]/.test(char)) {
      URL_START.lastIndex = i;
      const url = URL_START.exec(text);
      if (!url) continue;
      urls.add(depth);
      i += url[0].length - 1;
    } else if (/[)\s"']/.test(char)) {
      urls.delete(depth);
      if (char === '"' || char === "'") quote = char;
    } else if (urls.has(depth)) continue;
    else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return text.length;
      i = end + 1;
    } else if (text.startsWith('//', i)) {
      const end = text.slice(i).search(/[\n\r\f]/);
      if (end === -1) return text.length;
      i += end;
    }
  }
  return text.length;
}
