/**
 * Rule: `sass/dollar-variable-no-missing-interpolation`
 *
 * Disallow a Sass variable outside `#{}` where the CSS needs its text.
 *
 * @example
 * ```sass
 * // BAD: the CSS holds the text `$gap`
 * .a
 *   --gap: $gap
 *
 * // GOOD
 * .a
 *   --gap: #{$gap}
 * ```
 */
import type { AtRule, Declaration, Node } from 'postcss';
import stylelint from 'stylelint';
import { isCssFunction } from '../../utils/css-functions.js';
import { isVariable, walkExpressions } from '../../utils/expressions.js';
import { loadedModules } from '../../utils/modules.js';
import { rawText, rawValueText } from '../../utils/raw-text.js';
import { headerText, nodeText, rangeInNode } from '../../utils/source.js';
import { holdsQuotedString } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-no-missing-interpolation';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-no-missing-interpolation.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string, place: string) =>
    `Expected variable ${variable} to be interpolated when using it with ${place}`,
});

/** The properties that take a name of the author. A quoted string is no such name. */
const NAME_PROPERTIES: ReadonlySet<string> = new Set([
  'animation',
  'animation-name',
  'counter-increment',
  'counter-reset',
  'counter-set',
  'will-change',
]);

/** The properties that take a quoted string, so `@supports` can test one with a string. */
const STRING_PROPERTIES: ReadonlySet<string> = new Set([
  '-ms-filter',
  'content',
  'font',
  'font-family',
  'font-feature-settings',
  'font-language-override',
  'font-variation-settings',
  'grid',
  'grid-template',
  'grid-template-areas',
  'hyphenate-character',
  'list-style',
  'list-style-type',
  'quotes',
  'text-emphasis',
  'text-emphasis-style',
  'text-overflow',
]);

/** The at-rules of CSS where Sass evaluates the text. */
const EVALUATED_IN_CSS = ['import', 'media', 'supports'];

/**
 * The at-rules that Sass reads. It writes the text of each other at-rule to the CSS as it is, also
 * of `@MEDIA`.
 */
const SASS_AT_RULES: ReadonlySet<string> = new Set([
  ...EVALUATED_IN_CSS,
  'at-root',
  'charset',
  'content',
  'debug',
  'each',
  'else',
  'elseif',
  'error',
  'extend',
  'for',
  'forward',
  'function',
  'if',
  'include',
  'mixin',
  'return',
  'use',
  'warn',
  'while',
]);

/** The names before a parenthesis of `@import` where Sass evaluates the text. */
const EVALUATED_IMPORT_PART = /(?<![\w-])(?:and|supports|url)$/i;

/** The `supports()` of `@import`, and `@supports` before its first parenthesis. */
const SUPPORTS = /(?<![\w-])supports$/i;

/** The end of a name before a parenthesis. */
const NAME_END = /[\p{L}\p{N}_-]$/u;

/** The functions of `@supports` that hold raw text. */
const RAW_SUPPORTS_FUNCTION = /(?<![\w-])(?:selector|font-tech|font-format)$/i;

/**
 * A variable in a raw text. A name ends with no hyphen, and before the letter that stands for an
 * interpolation.
 */
const VARIABLE =
  /\$-*(?!\u3400)[\p{L}_](?:(?:(?!\u3400)[\p{L}\p{N}_-])*(?!\u3400)[\p{L}\p{N}_])?/gu;

/** A character of a namespace. */
const NAME_CHARACTER = /[\p{L}\p{N}_-]/u;

/** The name of a parameter in the query of a URL, such as `?$filter=1`, up to its `$`. */
const URL_PARAMETER = /url\([^()]*[?&]$/i;

/** A word that `$` continues inside `url()`: `$` is a character of the URL there. */
const INSIDE_URL_WORD = /url\([^()]*[\p{L}\p{N}]$/iu;

/** A variable in a source text. */
interface Found {
  /** The variable as the author wrote it, such as `$gap` or `config.$gap`. */
  name: string;
  /** The index in the text of the statement. */
  index: number;
}

/**
 * Finds the variables of a raw text.
 *
 * @param text - The text, with strings, comments and interpolations hidden
 * @param namespaces - The namespaces of the file
 * @returns Each variable with its place
 */
function variablesOf(text: string, namespaces: ReadonlyMap<string, string>): Found[] {
  const found: Found[] = [];
  for (const { 0: variable, index } of text.matchAll(VARIABLE)) {
    // The word before the dot, read back from the variable: a pattern for it takes a long time.
    let from = index;
    if (text[index - 1] === '.') {
      from--;
      while (from > 0 && NAME_CHARACTER.test(text[from - 1]!)) from--;
      // `$base.$name` holds two variables.
      if (text[from - 1] === '$') from = index;
    }
    const start = namespaces.has(text.slice(from, index - 1)) ? from : index;
    const name = text.slice(start, index + variable.length);
    const url = text.slice(text.lastIndexOf('url(', start), start);
    if (INSIDE_URL_WORD.test(url)) continue;
    if (URL_PARAMETER.test(url) && text[start + name.length] === '=') continue;
    found.push({ name, index: start });
  }
  return found;
}

/**
 * Takes the vendor prefix off a property name.
 *
 * @param property - A name in lower case, such as `-webkit-animation`
 * @returns The name with no prefix, such as `animation`
 */
const withoutPrefix = (property: string): string => property.replace(/^-[a-z]+-/, '');

/**
 * Reads the full name of a property: `name` under `animation:` is `animation-name`.
 *
 * @param decl - A declaration
 * @returns The name in lower case, without a vendor prefix
 */
function fullName(decl: Declaration): string {
  let name = decl.prop;
  for (let node = decl.parent as Node | undefined; node; node = node.parent as Node | undefined) {
    if (node.type === 'decl') name = `${(node as Declaration).prop}-${name}`;
  }
  return withoutPrefix(name.toLowerCase());
}

/**
 * Finds the variables of a value that are a whole item of its list and hold a quoted string.
 *
 * @param decl - A declaration of a property that takes a name
 * @returns Each variable that needs `#{}`, first to last
 */
function stringItems(decl: Declaration): Found[] {
  const found: Found[] = [];
  const text = nodeText(decl);
  const from = decl.source?.start?.offset ?? 0;
  walkExpressions(decl, (expression) => {
    if (isVariable(expression)) {
      const { variableName, namespace, source } = expression;
      if (!namespace && source?.start && holdsQuotedString(decl, variableName)) {
        const index = source.start.offset - from;
        found.push({ name: text.slice(index, source.end!.offset - from), index });
      }
    }
    return expression.sassType === 'list' || expression.sassType === 'parenthesized'
      ? undefined
      : false;
  });
  return found;
}

/**
 * Finds the open parentheses around a place of a text.
 *
 * @param text - The text, with strings, comments and interpolations hidden
 * @param index - The place
 * @returns The index of each open parenthesis, from the inner one to the outer one
 */
function openParentheses(text: string, index: number): number[] {
  const found: number[] = [];
  for (let i = index - 1, closed = 0; i >= 0; i--) {
    if (text[i] === ')') closed++;
    else if (text[i] === '(') {
      if (closed > 0) closed--;
      else found.push(i);
    }
  }
  return found;
}

/**
 * Finds the variables of `@supports`, or of `supports()` in `@import`, that reach the CSS as text or
 * as a quoted string.
 *
 * @param atRule - A `@supports` or `@import` rule of the sass-parser tree
 * @param namespaces - The namespaces of the file
 * @returns Each variable that needs `#{}`, first to last
 */
function supportsVariables(atRule: AtRule, namespaces: ReadonlyMap<string, string>): Found[] {
  const text = rawText(headerText(atRule));
  return variablesOf(text, namespaces).filter(({ name, index }) => {
    const parentheses = openParentheses(text, index);
    if (atRule.name === 'import') {
      const before = text.slice(0, parentheses.at(-1) ?? 0);
      if (!NAME_END.test(before)) return false;
      // Sass writes `layer()` and any function that it does not know as text.
      if (!EVALUATED_IMPORT_PART.test(before)) return true;
      if (!SUPPORTS.test(before)) return false;
    }
    let inFunction = false;
    for (const open of parentheses) {
      const before = text.slice(0, open);
      if (RAW_SUPPORTS_FUNCTION.test(before)) return true;
      const property = /^\s*([\w-]+)\s*:/.exec(text.slice(open + 1, index))?.[1]?.toLowerCase();
      if (property?.startsWith('--')) return true;
      if (NAME_END.test(before) && !SUPPORTS.test(before)) inFunction = true;
      else if (property) {
        const takesString =
          STRING_PROPERTIES.has(property) || STRING_PROPERTIES.has(withoutPrefix(property));
        // Sass evaluates the argument of a function, and the value of a module is unknown.
        return !inFunction && !takesString && holdsQuotedString(atRule, name.slice(1));
      }
    }
    return false;
  });
}

/**
 * Finds the variables in the header of an at-rule that need `#{}`.
 *
 * @param atRule - An at-rule of the tree
 * @param namespaces - The namespaces of the file
 * @returns Each variable that needs `#{}`, first to last
 */
function headerVariables(atRule: AtRule, namespaces: ReadonlyMap<string, string>): Found[] {
  // postcss-scss gives `@return$a` the name `return$a`.
  const name = atRule.name.replace(/\$.*/, '');
  if (name === 'supports' || name === 'import') return supportsVariables(atRule, namespaces);
  const lowerName = name.toLowerCase();
  const isRaw =
    !SASS_AT_RULES.has(lowerName) ||
    (name !== lowerName && EVALUATED_IN_CSS.includes(lowerName)) ||
    isCssFunction(atRule);
  return isRaw ? variablesOf(rawText(headerText(atRule)), namespaces) : [];
}

/**
 * Stylelint rule function for `sass/dollar-variable-no-missing-interpolation`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads the declarations and the at-rules of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const { namespaces } = loadedModules(root);

    const report = (node: AtRule | Declaration, place: string, found: Found[]): void => {
      for (const { name, index } of found) {
        utils.report({
          message: messages.rejected(name, place),
          node,
          ...rangeInNode(node, index, index + name.length),
          result,
          ruleName,
        });
      }
    };

    root.walkDecls((decl) => {
      const raw = rawValueText(decl);
      if (raw !== null) {
        report(decl, decl.prop, variablesOf(raw, namespaces));
        return;
      }
      const name = fullName(decl);
      if (NAME_PROPERTIES.has(name)) report(decl, name, stringItems(decl));
    });

    root.walkAtRules((atRule) => {
      report(atRule, `@${atRule.name}`, headerVariables(atRule, namespaces));
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
