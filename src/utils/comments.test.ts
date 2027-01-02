import postcss, { type Root } from 'postcss';
import postcssHtml from 'postcss-html';
import { sass, scss } from 'sass-parser';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';
import { placeFinder } from './comments.js';

describe('placeFinder', () => {
  const code = '.a {\n  top: 1px;\n}\n';
  const indented = '.a\n  top: 1px\n  left: 2px\n';
  const html = postcssHtml({ sass: customSyntax }) as unknown as { parse: typeof sass.parse };
  const block = html.parse(`<p></p>\n<style lang="sass">${indented}</style>`);

  it.each<[string, Root]>([
    ['a file', customSyntax.parse(indented)],
    ['a file with a byte order mark', customSyntax.parse(`\uFEFF${indented}`)],
    ['the same in sass-parser', sass.parse(`\uFEFF${indented}`)],
    ['the same in the SCSS of sass-parser', scss.parse(`\uFEFF${code}`)],
    ['the same in PostCSS', postcss.parse(`\uFEFF${code}`)],
    ['a style block', (block as unknown as { first: Root }).first],
  ])('gives the offset that PostCSS finds for the line and the column: %s', (_name, root) => {
    const place = placeFinder(root);
    for (const index of [0, 2, 7, 12]) {
      const { start, end } = place(index, index + 1);
      const places = [start, end].map(({ line, column }) => ({ line, column }));
      expect(root.rangeBy({ start: places[0]!, end: places[1]! })).toEqual({ start, end });
    }
  });
});
