import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Document, Node, Root, Syntax } from 'postcss';
import { sass } from 'sass-parser';
import { insertDisableComments, showDisableComments } from './utils/disable-comments.js';
import { parseWithPercentages } from './utils/percentage-selectors.js';
import { withRawSelectors } from './utils/raw-selectors.js';
import { withReportPlaces } from './utils/report-places.js';
import { parseWithLineBreaks } from './utils/selector-line-breaks.js';
import { parseWithoutMark } from './utils/source.js';
import { toCssSyntaxError } from './utils/syntax-error.js';

/** What this module reads of a postcss copy. Its types leave `rebuild` out. */
interface Postcss {
  Container: { rebuild: (node: Node) => void };
  Document: new () => Document;
  Root: new () => Root;
}

/** A postcss copy that Stylelint runs on, with the symbol that marks its nodes. */
interface PostcssCopy {
  postcss: Postcss;
  marker: symbol;
}

/**
 * Finds each postcss copy that Stylelint runs on.
 *
 * postcss marks every node it builds with its own `my` symbol. A node without it counts as
 * foreign, and postcss rebuilds it onto its plain prototypes (in `LazyResult` and in
 * `new Warning()`). sass-parser pins postcss exactly, so a consumer often holds two copies, and
 * the rebuild strips sass-parser's getters (`parsedSelector`, the at-rule `name`). Stylelint is
 * resolved from this package and from the working directory, and postcss from each Stylelint.
 *
 * @returns Each copy found, with its `my` symbol
 */
function stylelintPostcssCopies(): PostcssCopy[] {
  const copies = new Map<symbol, PostcssCopy>();
  for (const base of [import.meta.url, join(process.cwd(), 'package.json')]) {
    try {
      const stylelintManifest = createRequire(base).resolve('stylelint/package.json');
      const postcss = createRequire(stylelintManifest)('postcss') as Postcss;
      const marker = Object.getOwnPropertySymbols(new postcss.Root()).find(
        (symbol) => symbol.description === 'my',
      );
      if (marker) copies.set(marker, { postcss, marker });
    } catch {
      // Stylelint or its postcss does not resolve from this base.
    }
  }
  return [...copies.values()];
}

/** The postcss copies of Stylelint. */
const COPIES = stylelintPostcssCopies();

/**
 * Marks sass-parser's nodes as native to Stylelint's postcss copies.
 *
 * Every node of sass-parser, parsed now or built later, inherits from its postcss
 * `Node.prototype`. With the markers there, postcss never rebuilds the node, so it keeps its
 * sass-parser prototype.
 */
function adoptSassParserNodes(): void {
  let nodePrototype = Object.getPrototypeOf(sass.parse('')) as object;
  while (Object.getPrototypeOf(nodePrototype) !== Object.prototype) {
    nodePrototype = Object.getPrototypeOf(nodePrototype) as object;
  }
  for (const { marker } of COPIES) {
    // Writable: when both share one postcss copy, the marker is the symbol of that copy, and its
    // node constructors assign `this[my] = true`, which throws in strict mode when the inherited
    // property is read-only.
    Object.defineProperty(nodePrototype, marker, {
      value: true,
      configurable: true,
      writable: true,
    });
  }
}

adoptSassParserNodes();

/**
 * Makes the documents of postcss-html native to Stylelint's postcss, when postcss-html runs on
 * another copy.
 *
 * postcss rebuilds a foreign document together with each node inside, also those of sass-parser. And
 * Stylelint asks with `instanceof` whether a root belongs to a document. So the document class of
 * postcss-html inherits from the document of Stylelint's copy here, and postcss rebuilds only the
 * blocks that are foreign, such as a CSS block. Only the class of postcss-html changes: the classes of
 * its postcss copy stay as they are.
 *
 * @param document - A document of the syntax that reads the file
 *
 * @example
 * ```ts
 * adoptDocumentClass(postcssHtml({ sass }).parse(''));
 * ```
 */
function adoptDocumentClass(document: Document): void {
  const foreign = COPIES.filter(({ postcss }) => !(document instanceof postcss.Document));
  if (!foreign[0]) return;
  const prototype = Object.getPrototypeOf(document) as object;
  const base = Object.getPrototypeOf(prototype) as object | null;
  // `toResult` is a method of the document class of postcss itself.
  if (!base || !Object.hasOwn(base, 'toResult')) return;
  // In a workspace with two copies of Stylelint, one of them can own the document.
  if (foreign.length === COPIES.length) {
    Object.setPrototypeOf(prototype, foreign[0].postcss.Document.prototype as object);
  }
  for (const { postcss, marker } of foreign) {
    Object.defineProperty(prototype, marker, {
      configurable: true,
      // postcss reads the mark once after the parse, where it would rebuild the document.
      get(this: Document) {
        for (const root of this.nodes) {
          if (!(marker in root)) postcss.Container.rebuild(root);
        }
        return true;
      },
    });
  }
}

/** The syntaxes of a whole file, and whether each one gives a document with `<style>` blocks. */
const documentSyntaxes = new WeakMap<object, boolean>();

/**
 * Tells whether a syntax gives a document with `<style>` blocks, as postcss-html does, and adopts
 * the class of that document once.
 *
 * The syntax parses an empty text here. So no search for its postcss copy on the disk is needed, and
 * a version of postcss-html that gives a block no `document` option works too.
 *
 * @param fileSyntax - The syntax of the whole file, which postcss hands to each parser
 * @returns `true` for a syntax such as the one of postcss-html
 *
 * @example
 * ```ts
 * givesDocument(postcssHtml({ sass })); // true
 * givesDocument(syntax); // false
 * ```
 */
function givesDocument(fileSyntax: Syntax): boolean {
  const known = documentSyntaxes.get(fileSyntax);
  if (known !== undefined) return known;
  let isDocument = false;
  try {
    const document = fileSyntax.parse!('') as Document | Root;
    isDocument = document.type === 'document';
    if (isDocument) adoptDocumentClass(document as Document);
  } catch {
    // A syntax that takes no empty text keeps its document as postcss makes it.
  }
  documentSyntaxes.set(fileSyntax, isDocument);
  return isDocument;
}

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
 *   fixable rule (`computeEditInfo`), and the text that a fix writes into the tree. Each rule of the
 *   plugin turns these edits off for a Sass file.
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

/** The options that postcss-html gives for a `<style>` block. */
interface BlockOptions {
  /** The text of the whole file. */
  document?: string;
  /** The syntax of the whole file. */
  syntax?: Syntax;
  /** `false` for a block, also in a version that gives no `document`. */
  map?: unknown;
}

/**
 * PostCSS syntax for `.sass` (indented syntax) files, for Stylelint's `customSyntax`.
 *
 * `sass-parser` exports its syntaxes as named objects, so the package itself is not a
 * syntax. The methods are bound because `sass-parser` loses `this` when they are detached.
 * A Sass syntax error becomes a `CssSyntaxError`, which Stylelint reports as a problem in that
 * file instead of aborting the run.
 * A percentage selector, such as `50%` in `@keyframes`, parses although sass-parser rejects it.
 * A selector with a line break inside its parentheses parses too, as in Dart Sass.
 * A report in a selector has its place in the source text, also after a line break, a comment or
 * spaces.
 * A report of a core rule in a value or in the parameters of an at-rule has its place there too,
 * although sass-parser writes that text anew.
 * A disable comment after code, such as `stylelint-disable-line`, reaches Stylelint, although the
 * tree has no node for it.
 * In a `.sass` file with a byte order mark, each report has the place that an editor shows.
 * In the `<style lang="sass">` block of a Vue or an HTML file, each report has its place in that file.
 * A byte order mark counts as a character there when the block starts on the first line.
 * `stringify` never writes a whole file as SCSS, so `stylelint --fix` stops before it changes a
 * `.sass` file.
 * Loading this module marks sass-parser's nodes as native to Stylelint's postcss, so they
 * keep their sass-parser prototype even when the consumer holds two postcss copies. At the first
 * `<style lang="sass">` block, the document class of postcss-html becomes native too.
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
      const read = (root: ReturnType<typeof parse>) => withReportPlaces(withRawSelectors(root));
      // postcss-html names the whole file for a `<style>` block, and counts from its start. PostCSS
      // reads this text for the place of a word, and sass-parser leaves it out.
      const { document, syntax: fileSyntax, map } = (opts ?? {}) as BlockOptions;
      // A syntax that picks the parser by the name of the file reads a `.sass` file too, with no
      // `map`. A build tool can give `null` for no syntax.
      const isBlock = map === false && !!fileSyntax && givesDocument(fileSyntax);
      if (!isBlock && document === undefined) {
        return showDisableComments(read(parseWithoutMark(css.toString(), parse)));
      }
      const root = read(parse(css.toString()));
      if (document !== undefined) Object.assign(root.source!.input, { document });
      return insertDisableComments(root);
    } catch (error) {
      throw toCssSyntaxError(error, opts?.from);
    }
  },
  stringify,
};

export default syntax;
