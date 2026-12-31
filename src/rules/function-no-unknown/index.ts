/**
 * Rule: `sass/function-no-unknown`
 *
 * Disallow a call of a function that neither CSS nor Sass nor the file defines. The core rule
 * `function-no-unknown` answers for CSS, and this rule adds the names that Sass knows.
 *
 * @example
 * ```sass
 * // BAD: Sass writes `clac(1px)` to the CSS
 * .a
 *   width: clac(1px)
 * ```
 */
import type { AtRule, ChildNode, Declaration, Result, Root } from 'postcss';
import stylelint from 'stylelint';
import { RECENT_CSS_FUNCTIONS } from '../../utils/css-functions.js';
import { runCoreRule } from '../../utils/css-view.js';
import { walkExpressions } from '../../utils/expressions.js';
import { isGlobalFunction, loadedModules, sassName } from '../../utils/modules.js';
import { matchesOption } from '../../utils/patterns.js';
import { rawText } from '../../utils/raw-text.js';
import { nodeText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-no-unknown';

/**
 * The core rule that knows the CSS functions.
 */
const CORE_RULE = 'function-no-unknown';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-no-unknown.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string) => `Unexpected unknown function "${name}"`,
});

/** The name of a call at the start of an expression, with its namespace. */
const CALL_NAME = /^[\p{L}\p{N}_.-]+(?=\()/u;

/** A call in a raw text. A name after a dot is a part of `progid:` in an old filter. */
const RAW_CALL = /(?<![\p{L}\p{N}_.-])[a-z_-][\w-]*(?=\()/giu;

/** The core rule of Stylelint 17 reports a prefixed name that its list lacks. */
const VENDOR_PREFIX = /^-\w+-/;

/** The start of a `url()`. */
const URL_START = /(?<![\w-])url\(/gi;

/**
 * Hides the content of each `url()`, which is no CSS value. It can hold parentheses, at any depth.
 *
 * @param text - A raw text with its strings hidden
 * @returns The text with spaces in place of each content, and the same length
 */
function withoutUrls(text: string): string {
  let hidden = '';
  for (const { 0: start, index } of text.matchAll(URL_START)) {
    const from = index + start.length;
    if (from < hidden.length) continue;
    let end = from;
    for (let depth = 1; end < text.length; end++) {
      if (text[end] === '(') depth++;
      else if (text[end] === ')' && --depth === 0) break;
    }
    hidden += text.slice(hidden.length, from) + ' '.repeat(end - from);
  }
  return hidden + text.slice(hidden.length);
}

/** A function call in the source. */
interface Call {
  /** The statement that holds the call. */
  node: ChildNode;
  /** The name as the author wrote it, with its namespace. */
  name: string;
  /** The index of the name in the text of the statement. */
  index: number;
}

/**
 * Lists the function calls of a file.
 *
 * @param root - The root of the sass-parser tree
 * @returns The calls, statement by statement
 */
function callsOf(root: Root): Call[] {
  const calls: Call[] = [];
  root.walk((node) => {
    const start = node.source?.start?.offset;
    if (start === undefined || node.type === 'comment') return;
    // A condition of `@supports` asks for a value that a browser may not know.
    if (node.type === 'atrule' && /^(?:supports|import)$/i.test(node.name)) return;
    const text = nodeText(node);
    walkExpressions(node, (expression) => {
      const { source, sassType } = expression;
      if (!source?.start || !source.end) return;
      const index = source.start.offset - start;
      const written = text.slice(index, source.end.offset - start);
      if (sassType === 'function-call') {
        const name = CALL_NAME.exec(written)?.[0];
        if (name) calls.push({ node, name, index });
      } else if (sassType === 'string') {
        // `rawText` hides a string in quotes. The value of a custom property, `element()` and
        // `-webkit-calc()` are one text.
        const hidden = withoutUrls(rawText(written));
        for (const { 0: name, index: place } of hidden.matchAll(RAW_CALL)) {
          calls.push({ node, name, index: index + place });
        }
      }
    });
  });
  return calls;
}

/**
 * Tells whether a file loads members with no namespace from a file that the rule cannot read.
 *
 * @param root - The root of the sass-parser tree
 * @param unnamespaced - The modules that `as *` loads
 * @returns `true` for `as *` on a module of a project, and for `@import` of a Sass file
 */
function hasForeignMembers(root: Root, unnamespaced: readonly string[]): boolean {
  if (unnamespaced.some((url) => !url.startsWith('sass:'))) return true;
  let found = false;
  root.walkAtRules('import', (atRule) => {
    const { imports } = atRule as AtRule & { imports?: { nodes: { sassType: string }[] } };
    // `@import "a.css"` and `@import url(a)` are CSS.
    if (imports?.nodes.some(({ sassType }) => sassType === 'dynamic-import')) found = true;
  });
  return found;
}

/**
 * Asks the core rule which names are unknown to CSS.
 *
 * @param names - The names of the calls
 * @param result - The PostCSS result of the Stylelint run
 * @returns The names that the core rule reports
 */
async function unknownToCss(
  names: ReadonlySet<string>,
  result: stylelint.PostcssResult,
): Promise<ReadonlySet<string>> {
  const unknown = new Set<string>();
  if (names.size === 0) return unknown;
  // A new processor of the same PostCSS copy, with no plugin: the processor of the result can
  // hold Stylelint itself.
  const Processor = result.processor.constructor as new () => Result['processor'];
  const css = `a{${[...names].map((name) => `b:${name}()`).join(';')}}`;
  const { root } = new Processor().process(css, { from: undefined });
  await runCoreRule(
    { root, coreRule: CORE_RULE, settings: true, result, ruleName },
    ({ node }) => void unknown.add((node as Declaration).value.slice(0, -2)),
  );
  return unknown;
}

/**
 * Stylelint rule function for `sass/function-no-unknown`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary option of the core rule: `ignoreFunctions`
 * @returns A PostCSS plugin callback that reads each function call of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          ignoreFunctions: [
            (value: unknown) => typeof value === 'string' || value instanceof RegExp,
          ],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const modules = loadedModules(root);
    if (hasForeignMembers(root, modules.unnamespaced)) return;

    const functions = new Set<string>();
    root.walkAtRules('function', ({ params }) => {
      // sass-parser writes the name with `-` for each `_`.
      functions.add(/^[^\s(]+/.exec(params)?.[0] ?? '');
    });
    const { ignoreFunctions } = (secondaryOptions ?? {}) as { ignoreFunctions?: unknown };

    const calls = callsOf(root).filter(({ name }) => {
      if (matchesOption(ignoreFunctions, name)) return false;
      const [namespace, member] = name.split('.');
      // Sass itself stops at an unknown member of a loaded module.
      if (member !== undefined) return !modules.namespaces.has(namespace!);
      if (VENDOR_PREFIX.test(name) || RECENT_CSS_FUNCTIONS.has(name.toLowerCase())) return false;
      return !functions.has(sassName(name)) && !isGlobalFunction(name, modules);
    });
    const unknown = await unknownToCss(
      new Set(calls.map(({ name }) => name).filter((name) => !name.includes('.'))),
      result,
    );

    for (const { node, name, index } of calls) {
      if (!name.includes('.') && !unknown.has(name)) continue;
      utils.report({
        message: messages.rejected,
        messageArgs: [name],
        node,
        ...rangeInNode(node, index, index + name.length),
        result,
        ruleName,
      });
    }
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
