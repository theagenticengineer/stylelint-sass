/**
 * Rule: `sass/annotation-no-unknown`
 *
 * Disallow an unknown annotation, such as `!importnt`, in a custom property and in the `result` of a
 * function of CSS, which Sass writes to the CSS as text. Disallow an `!important` before the end of a
 * value in each declaration. The core rule `annotation-no-unknown` throws on a `.sass` file.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   --gap: 1px !importnt
 * ```
 */
import type { Declaration } from 'postcss';
import stylelint from 'stylelint';
import { matchesOption, unescapeIdentifier } from '../../utils/patterns.js';
import { hasRawValue, hideQuoted, hideRanges, INTERPOLATED } from '../../utils/raw-text.js';
import { commentRanges, isPlainCss, ownText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/annotation-no-unknown';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/annotation-no-unknown.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (annotation: string) => `Unknown annotation "${annotation}"`,
  misplaced: 'Expected "!important" at the end of the value',
});

/** An annotation, with its name as the source writes it. */
const ANNOTATION = /!\s*((?:\\[^]|#\{|[^\s()[\]{},/;:!"'])*)/y;

/** The character before an annotation that starts a word. A string and a comment end a word too. */
const WORD_START = /[\s(),:/"]/;

/** A rest of an evaluated value that can be empty: variables. Each name ends where its letters end. */
const EMPTY_REST =
  /^(?:\s|(?:[\w\u0080-\uFFFF-]+\.)?\$[\w\u0080-\uFFFF-]+(?![\w\u0080-\uFFFF-]))*$/;

/** An unquoted `url()`, where a bracket is text. Sass stops at a bracket in `URL()`. */
const URL = /url\([^()]*\)/g;

/**
 * Finds the end of a raw value: the first `;` outside parentheses, brackets and braces. Sass reads a
 * comment after it, and writes none of it to the CSS.
 *
 * @param declaration - The text of a declaration, with strings, escapes and interpolations hidden
 * @returns The index of the `;`, or the length of the text
 */
function rawEnd(declaration: string): number {
  const text = declaration.replace(URL, (url) => ' '.repeat(url.length));
  let depth = 0;
  for (let i = text.indexOf(':') + 1; i < text.length; i++) {
    const char = text[i]!;
    if ('{[('.includes(char)) depth++;
    else if ('}])'.includes(char)) depth--;
    else if (char === ';' && depth === 0) return i;
  }
  return text.length;
}

/** An annotation in a text. */
interface Annotation {
  /** The name without its `!`, empty for a `!` alone. */
  name: string;
  /** The index of the `!`. */
  index: number;
  /** The index after the name. */
  endIndex: number;
  /** `true` for an `!important`, which stands before the end of the value. */
  isImportant: boolean;
}

/**
 * Finds the annotations of a declaration, outside `{ }` and an unquoted `url()`.
 *
 * In a value that Sass evaluates, only `!important` counts: Sass stops at another annotation, and
 * reads `!=` as an operator. In parentheses or brackets it goes to a function or a list, so only the
 * ones outside count.
 *
 * @param decl - A declaration
 * @param isRaw - `true` for a value that reaches the CSS as text
 * @returns The annotations, without an `!important` at the end of the value
 */
function annotationsOf(decl: Declaration, isRaw: boolean): Annotation[] {
  const source = ownText(decl);
  // Sass writes the `//` of a raw value to the CSS, where it starts no comment.
  const visible = hideRanges(source, commentRanges(source, isRaw));
  const text = hideQuoted(visible, '"');
  // In SCSS the brace of a nested property follows its value.
  const after = (decl as Declaration & { nodes?: unknown[] }).nodes ? /\{\s*$/ : /;\s*$/;
  const end = isRaw ? rawEnd(text) : text.replace(after, '').length;
  const found: Annotation[] = [];
  const [open, close] = isRaw ? ['{', '}'] : ['{[(', '}])'];
  let depth = 0;
  for (let i = text.indexOf(':') + 1; i < end; i++) {
    const char = text[i]!;
    if (open.includes(char)) depth++;
    else if (close.includes(char)) depth--;
    else if (char === '(' && /(?<![\w-])url$/i.test(text.slice(Math.max(0, i - 4), i))) {
      i = Math.max(i, text.indexOf(')', i));
    } else if (char === '!' && depth === 0 && WORD_START.test(text[i - 1]!)) {
      ANNOTATION.lastIndex = i;
      const name = ANNOTATION.exec(visible)![1]!;
      const endIndex = name ? ANNOTATION.lastIndex : i + 1;
      const isImportant = unescapeIdentifier(name).toLowerCase() === 'important';
      // An interpolation can be empty, and it can give any name.
      if (name.includes('#{') || (!isRaw && !isImportant)) continue;
      const rest = text.slice(endIndex, end).replaceAll(INTERPOLATED, ' ');
      const isLast = isRaw ? rest.trim() === '' : EMPTY_REST.test(rest);
      if (!isImportant || !isLast) found.push({ name, index: i, endIndex, isImportant });
    }
  }
  return found;
}

/**
 * Stylelint rule function for `sass/annotation-no-unknown`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary option of the core rule: `ignoreAnnotations`
 * @returns A PostCSS plugin callback that reads each declaration
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          ignoreAnnotations: [
            (value: unknown) => typeof value === 'string' || value instanceof RegExp,
          ],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const { ignoreAnnotations } = (secondaryOptions ?? {}) as { ignoreAnnotations?: unknown };

    const isCss = isPlainCss(root);
    root.walkDecls((decl) => {
      // Sass keeps the annotation of a variable with its value, which can be one item of a list.
      if (/^(?:[^#.]+\.)?\$/.test(decl.prop)) return;
      if (!ownText(decl).includes('!')) return;
      const isRaw = isCss || hasRawValue(decl);
      for (const { name, index, endIndex, isImportant } of annotationsOf(decl, isRaw)) {
        if (matchesOption(ignoreAnnotations, name)) continue;
        utils.report({
          message: isImportant ? messages.misplaced : messages.rejected(`!${name}`),
          node: decl,
          ...rangeInNode(decl, index, endIndex),
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
