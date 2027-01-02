import { createRequire } from 'node:module';
import { join } from 'node:path';
import { sass } from 'sass-parser';
import { insertDisableComments, showDisableComments } from './utils/disable-comments.js';
import { parseWithPercentages } from './utils/percentage-selectors.js';
import { parseWithLineBreaks } from './utils/selector-line-breaks.js';
import { parseWithoutMark } from './utils/source.js';
import { toCssSyntaxError } from './utils/syntax-error.js';

/**
 * Finds the private `my` symbol of each postcss copy that Stylelint runs on.
 *
 * postcss marks every node it builds with its own `my` symbol. A node without it counts as
 * foreign, and postcss rebuilds it onto its plain prototypes (in `LazyResult` and in
 * `new Warning()`). sass-parser pins postcss exactly, so a consumer often holds two copies, and
 * the rebuild strips sass-parser's getters (`parsedSelector`, the at-rule `name`). Stylelint is
 * resolved from this package and from the working directory, and postcss from each Stylelint.
 *
 * @returns The `my` symbol of each postcss copy found.
 */
function stylelintPostcssMarkers(): symbol[] {
  const markers = new Set<symbol>();
  for (const base of [import.meta.url, join(process.cwd(), 'package.json')]) {
    try {
      const stylelintManifest = createRequire(base).resolve('stylelint/package.json');
      const postcss = createRequire(stylelintManifest)('postcss') as { Root: new () => object };
      const marker = Object.getOwnPropertySymbols(new postcss.Root()).find(
        (symbol) => symbol.description === 'my',
      );
      if (marker) markers.add(marker);
    } catch {
      // Stylelint or its postcss does not resolve from this base.
    }
  }
  return [...markers];
}

/**
 * Marks sass-parser's postcss `Node.prototype` as native to Stylelint's postcss copies, so
 * every sass-parser node (parsed now or built later) keeps its own prototype.
 */
function adoptSassParserNodes(): void {
  let nodePrototype = Object.getPrototypeOf(sass.parse('')) as object | null;
  while (nodePrototype && Object.getPrototypeOf(nodePrototype) !== Object.prototype) {
    nodePrototype = Object.getPrototypeOf(nodePrototype) as object | null;
  }
  if (!nodePrototype) return;
  for (const marker of stylelintPostcssMarkers()) {
    // Writable: when sass-parser and Stylelint share one postcss copy, the marker is
    // sass-parser's own symbol, and its node constructors assign `this[my] = true`, which
    // throws in strict mode when the inherited property is read-only.
    Object.defineProperty(nodePrototype, marker, {
      value: true,
      configurable: true,
      writable: true,
    });
  }
}

adoptSassParserNodes();

/** The issue that tracks a writer for the indented syntax. */
const FIX_ISSUE = 'https://github.com/theagenticengineer/stylelint-sass/issues/146';

/** A sourceMappingURL comment at the start of a line, with the line break after it. */
const SOURCE_MAP_COMMENT = /^\/\*# sourceMappingURL=.*?\*\/[^\S\n]*\n?/gm;

/** The roots that PostCSS has written once, right after the parse. */
const writtenOnce = new WeakSet<object>();

/**
 * Stringifies one node, and never writes a whole file as SCSS.
 *
 * sass-parser writes every node as SCSS. With `fix` on, Stylelint stringifies the root and
 * writes that text over the `.sass` file. PostCSS also stringifies each root once, right after
 * the parse and before any rule runs. That first call gets the source text as it is. Every
 * later call comes from `fix`, and the error stops the run before the write.
 *
 * Limits:
 * - The first write is the source text, whatever a PostCSS plugin did to the tree before it. So
 *   a tree changed outside a Stylelint `fix` run is never written.
 * - A `sourceMappingURL` comment that PostCSS took out of the tree stays out of the text, because
 *   PostCSS adds its own.
 * - A single node still stringifies as SCSS. That is the edit that Stylelint computes for a
 *   fixable rule (`computeEditInfo`), and the text that a fix writes into the tree. `recommended`
 *   sets `disableFix: true` on each fixable rule, so it gives no such edit. A fixable rule
 *   turned on outside `recommended` needs the same setting.
 *
 * @param node - The node that PostCSS asks to write
 * @param builder - The PostCSS builder that receives the text
 * @throws An `Error` that names the file, when a root is written a second time
 *
 * @example
 * ```ts
 * root.toString(syntax); // the source text, unchanged
 * root.toString(syntax); // throws: stylelint-sass cannot write the indented syntax
 * ```
 */
const stringify: typeof sass.stringify = (node, builder) => {
  if (node.type !== 'root' && node.type !== 'document') {
    sass.stringify(node, builder);
    return;
  }
  const input = node.source?.input;
  if (input && !writtenOnce.has(node)) {
    writtenOnce.add(node);
    // No node goes with the text: PostCSS maps a node to a position, and the text of a whole
    // file has none, so a file with an inline source map would print "Invalid mapping".
    // PostCSS takes the sourceMappingURL comment out of the tree before it adds its own. The
    // source text then loses that comment too, so the output holds one.
    const annotated = node.nodes.some(
      (child) => child.type === 'comment' && child.text.startsWith('# sourceMappingURL='),
    );
    builder(annotated ? input.css : input.css.replace(SOURCE_MAP_COMMENT, ''));
    return;
  }
  throw new Error(
    `stylelint-sass cannot write the indented syntax${input?.file ? ` (${input.file})` : ''}. ` +
      'sass-parser writes every file as SCSS, so --fix stops before it changes a .sass file. ' +
      `Run Stylelint on .sass files without --fix. See ${FIX_ISSUE}`,
  );
};

/**
 * PostCSS syntax for `.sass` (indented syntax) files, for Stylelint's `customSyntax`.
 *
 * `sass-parser` exports its syntaxes as named objects, so the package itself is not a
 * syntax. The methods are bound because `sass-parser` loses `this` when they are detached.
 * A Sass syntax error becomes a `CssSyntaxError`, which Stylelint reports as a problem in that
 * file instead of aborting the run.
 * A percentage selector, such as `50%` in `@keyframes`, parses although sass-parser rejects it.
 * A selector with a line break inside its parentheses parses too, as in Dart Sass.
 * A disable comment after code, such as `stylelint-disable-line`, reaches Stylelint, although the
 * tree has no node for it.
 * In a `.sass` file with a byte order mark, each report has the place that an editor shows.
 * In the `<style lang="sass">` block of a Vue or an HTML file, each report has its place in that file.
 * A byte order mark counts as a character there when the block starts on the first line.
 * `stringify` never writes a whole file as SCSS, so `stylelint --fix` stops before it changes a
 * `.sass` file.
 * Loading this module marks sass-parser's nodes as native to Stylelint's postcss, so they
 * keep their sass-parser prototype even when the consumer holds two postcss copies.
 *
 * @example
 * ```js
 * export default {
 *   customSyntax: '@theagenticengineer/stylelint-sass/syntax',
 *   extends: ['@theagenticengineer/stylelint-sass/recommended'],
 * };
 * ```
 */
const syntax: { parse: typeof sass.parse; stringify: typeof sass.stringify } = {
  parse: (css, opts) => {
    try {
      const parse = (source: string) =>
        parseWithLineBreaks(source, (lines) =>
          parseWithPercentages(lines, (text) => sass.parse(text, opts)),
        );
      // postcss-html names the whole file for a `<style>` block, and counts from its start. PostCSS
      // reads this text for the place of a word, and sass-parser leaves it out.
      const { document } = (opts ?? {}) as { document?: string };
      if (document === undefined) {
        return showDisableComments(parseWithoutMark(css.toString(), parse));
      }
      const root = parse(css.toString());
      Object.assign(root.source!.input, { document });
      return insertDisableComments(root);
    } catch (error) {
      throw toCssSyntaxError(error, opts?.from);
    }
  },
  stringify,
};

export default syntax;
