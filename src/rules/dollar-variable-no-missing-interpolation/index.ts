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
import { isVariable, walkExpressions } from '../../utils/expressions.js';
import { headerPlaces } from '../../utils/header-places.js';
import { loadedModules } from '../../utils/modules.js';
import { rawText, rawValueText } from '../../utils/raw-text.js';
import { headerText, nodeText, rangeInNode, startOffset } from '../../utils/source.js';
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
  const from = startOffset(decl);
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
 * Finds the variables in the header of an at-rule that need `#{}`.
 *
 * @param atRule - An at-rule of the tree
 * @param namespaces - The namespaces of the file
 * @returns Each variable that needs `#{}`, first to last
 */
function headerVariables(atRule: AtRule, namespaces: ReadonlyMap<string, string>): Found[] {
  const text = rawText(headerText(atRule));
  const placeAt = headerPlaces(atRule, text);
  return variablesOf(text, namespaces).filter(({ name, index }) => {
    const place = placeAt(index);
    if (place === null || place === 'text') return place !== null;
    const takesString =
      STRING_PROPERTIES.has(place.property) || STRING_PROPERTIES.has(withoutPrefix(place.property));
    // The value of a module is unknown.
    return !takesString && holdsQuotedString(atRule, name.slice(1));
  });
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
