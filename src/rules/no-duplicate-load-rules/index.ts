/**
 * Rule: `sass/no-duplicate-load-rules`
 *
 * Disallow duplicate `@use`, `@forward`, or `@import` statements that load
 * the same module. Duplicate loads are wasteful and can cause confusion
 * about where members come from.
 *
 * @example
 * ```sass
 * // BAD — duplicate @use
 * @use "variables"
 * @use "mixins"
 * @use "variables"
 *
 * // GOOD — each module loaded once
 * @use "variables"
 * @use "mixins"
 * ```
 */
import type { AtRule, Node, Root } from 'postcss';
import stylelint from 'stylelint';
import { loadsOf } from '../../utils/loads.js';
import { unescapeIdentifier } from '../../utils/patterns.js';
import { nodeText, rangeInNode, startOffset, withoutCommentText } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-duplicate-load-rules';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-duplicate-load-rules.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (atRuleName: string, url: string) => `Unexpected duplicate @${atRuleName} of '${url}'`,
});

/** One file of an `@import`, as sass-parser gives it. */
interface ImportedFile extends Node {
  /** `static-import` for a CSS file. */
  sassType: string;
  /** The URL of a CSS file, as `"a.css"`, `url(a.css)` or `#{url("a.css")}`, with no comment. */
  staticUrl?: object;
  /** The layer, the condition and the queries of a CSS file, with no comment. */
  modifiers?: object;
}

/** What sass-parser gives to `@import`. */
interface ImportRule extends AtRule {
  /** The files of the list. PostCSS gives none to a `.css` file. */
  imports?: { nodes: ImportedFile[] };
}

/** What stands around the URL of a CSS file: `url()`, quotes, and the `#{}` of sass-parser. */
const AROUND_URL = /^(?:(?:#\{)?url\(\s*)?["']?|["']?(?:\s*\)\}?)?$/gi;

/** An `@import` of a `.css` file: the text before the URL, the URL, and the queries. */
const PLAIN_IMPORT =
  /^(@import\s*)(url\(\s*(?:"[^"]*"|'[^']*')\s*\)|url\([^)]*\)|"[^"]*"|'[^']*')([^;]*)/i;

/** One URL that a rule loads. */
interface LoadedUrl {
  /** The at-rule that holds the URL. */
  node: AtRule;
  /** The URL for the message. */
  url: string;
  /** The text that two loads of the same file share. */
  key: string;
  /** The queries of a CSS file, such as `screen`. */
  queries: string[];
  /** The index of the URL in the text of the at-rule. */
  index: number;
  /** The index after the URL. */
  endIndex: number;
}

/**
 * Splits the text after the URL of a CSS `@import` into its queries. A text that starts with
 * `layer`, `supports()` or an interpolation stays whole, because its first part can belong to every
 * query.
 *
 * @param text - The text after the URL, such as `screen, print`
 * @returns The queries, with no space
 */
function queriesOf(text: string): string[] {
  if (/^(?:layer|supports|#\{)/i.test(text)) return [text.replace(/\s+/g, '')];
  const queries = [''];
  let depth = 0;
  for (const char of text.replace(/\s+/g, '')) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === ',' && depth === 0) queries.push('');
    else queries.push(queries.pop() + char);
  }
  return queries.filter(Boolean);
}

/**
 * Reads the CSS files of one `@import`.
 *
 * @param node - The at-rule, from sass-parser or from PostCSS
 * @returns The files, in source order
 */
function cssFilesOf(node: ImportRule): LoadedUrl[] {
  const text = withoutCommentText(nodeText(node));
  const fileAt = (index: number, end: number, written: string, queries: string): LoadedUrl => {
    const url = written.replace(AROUND_URL, '');
    const endIndex = text.slice(0, end).trimEnd().length;
    return { node, url, key: `css ${url}`, queries: queriesOf(queries), index, endIndex };
  };
  if (!node.imports) {
    const plain = PLAIN_IMPORT.exec(text);
    if (!plain) return [];
    const [whole, before, written, queries] = plain;
    return [fileAt(before!.length, whole.length, written!, queries!)];
  }
  const from = startOffset(node);
  return node.imports.nodes
    .filter(({ sassType }) => sassType === 'static-import')
    .map(({ source, staticUrl, modifiers }) =>
      fileAt(
        source!.start!.offset - from,
        source!.end!.offset - from,
        String(staticUrl),
        String(modifiers ?? ''),
      ),
    );
}

/**
 * Lists the CSS files of the `@import` rules.
 *
 * @param root - The root of the tree
 * @returns The CSS files, in source order
 */
function cssImports(root: Root): LoadedUrl[] {
  const found: LoadedUrl[] = [];
  root.walkAtRules('import', (node) => void found.push(...cssFilesOf(node as ImportRule)));
  return found;
}

/**
 * Normalizes a URL for comparison by stripping file extensions.
 *
 * @param url - The raw URL string
 * @returns The normalized URL
 */
function normalizeUrl(url: string): string {
  return url.replace(/\.(sass|scss|css)$/, '');
}

/**
 * Stylelint rule function for `sass/no-duplicate-load-rules`.
 *
 * Reads each URL of `@use`, `@forward` and `@import`, and reports the one that an earlier rule of
 * the same type loads.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, {
      actual: primary,
    });
    if (!validOptions) return;

    const loads = loadsOf(root, true)
      .filter(({ kind }) => kind !== 'load-css')
      .map(({ kind, ...load }) => ({
        ...load,
        queries: [],
        key: `${kind} ${normalizeUrl(unescapeIdentifier(load.url))}`,
      }));
    const seen = new Map<string, string[]>();
    for (const load of [...loads, ...cssImports(root)]) {
      const { node, url, key, queries, index, endIndex } = load;
      const known = seen.get(key);
      // With no query the file loads for every medium, so it repeats each earlier load.
      if (known && (queries.length === 0 || queries.some((query) => known.includes(query)))) {
        utils.report({
          message: messages.rejected(node.name, url),
          node,
          ...rangeInNode(node, index, endIndex),
          result,
          ruleName,
        });
      }
      seen.set(key, [...(known ?? []), ...queries]);
    }
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
