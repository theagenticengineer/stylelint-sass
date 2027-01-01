/**
 * Rule: `sass/function-no-missing-interpolation-in-custom-property`
 *
 * Disallow a Sass function call outside `#{}` in a custom property, in a function of CSS and after an
 * at-rule such as `@container`. They hold raw text, so Sass writes the call to the CSS as it is.
 *
 * @example
 * ```sass
 * // BAD: the CSS holds the text `math.div(16px, 2)`
 * .a
 *   --size: math.div(16px, 2)
 *
 * // GOOD: the CSS holds `8px`
 * .a
 *   --size: #{math.div(16px, 2)}
 * ```
 */
import type { AtRule, Declaration } from 'postcss';
import stylelint from 'stylelint';
import { isCssFunction } from '../../utils/css-functions.js';
import { headerPlaces } from '../../utils/header-places.js';
import { isSassFunction, loadedModules, sassName } from '../../utils/modules.js';
import { rawText, rawValueText } from '../../utils/raw-text.js';
import { headerText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-no-missing-interpolation-in-custom-property';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-no-missing-interpolation-in-custom-property.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (name: string, place: string) =>
    `Expected function "${name}" to be interpolated when using it with ${place}`,
});

/** A function call: a name, with or without a namespace, and `(`. */
const CALL = /(?<![\p{L}\p{N}_.$-])((?:[\p{L}_-][\p{L}\p{N}_-]*\.)?[\p{L}_-][\p{L}\p{N}_-]*)\(/gu;

/** The functions of CSS that an at-rule takes. A `@function` of the file can have the same name. */
const AT_RULE_FUNCTIONS: ReadonlySet<string> = new Set([
  'anchored',
  'domain',
  'media-document',
  'regexp',
  'scroll-state',
  'style',
  'url-prefix',
]);

/** The functions of CSS that one at-rule alone takes. */
const OWN_FUNCTIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ['scope', ['to']],
  ['when', ['font-format', 'font-tech', 'media', 'selector', 'supports']],
]);

/** The selectors with arguments, such as `:has()` and `::part()`, also of CSS modules and Vue. */
const PSEUDO_SELECTORS: ReadonlySet<string> = new Set(
  (
    '-webkit-any active-view-transition-type cue cue-region current deep dir global has heading ' +
    'highlight host host-context is lang matches nth nth-child nth-col nth-last-child ' +
    'nth-last-col nth-last-of-type nth-of-type part picker scroll-button slotted state ' +
    'view-transition-group view-transition-group-children view-transition-image-pair ' +
    'view-transition-new view-transition-old where'
  ).split(' '),
);

/**
 * Tells whether a call in the header of an at-rule is a function or a selector of CSS. In the header
 * of a function of CSS, a default such as `--a: style(1)` is a value, so no name is.
 *
 * @param atRule - The at-rule
 * @param name - The name of the call
 * @param before - The header up to the call
 * @returns `true` for a name that the at-rule or a selector takes
 */
function isNameOfCss(atRule: AtRule, name: string, before: string): boolean {
  if (isCssFunction(atRule)) return false;
  const lowerName = name.toLowerCase();
  return (
    AT_RULE_FUNCTIONS.has(lowerName) ||
    (OWN_FUNCTIONS.get(atRule.name.toLowerCase())?.includes(lowerName) ?? false) ||
    (before.endsWith(':') && PSEUDO_SELECTORS.has(lowerName))
  );
}

/**
 * Finds the end of a call.
 *
 * @param text - The text, with strings and interpolations hidden
 * @param open - The index of the opening parenthesis
 * @returns The index after the closing parenthesis, or the length of the text
 */
function callEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i + 1;
  }
  return text.length;
}

/**
 * Stylelint rule function for `sass/function-no-missing-interpolation-in-custom-property`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads the raw text of the file
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const modules = loadedModules(root);
    const functions = new Set<string>();
    root.walkAtRules('function', (atRule) => {
      const name = /^[^\s(]+/.exec(atRule.params)?.[0];
      if (name && !isCssFunction(atRule)) functions.add(sassName(name));
    });

    const check = (
      node: AtRule | Declaration,
      place: string,
      text: string,
      isText: (name: string, index: number) => boolean = () => true,
    ): void => {
      // `#{}` around the outer call covers the calls inside it.
      let end = 0;
      for (const { 0: call, 1: name = '', index } of text.matchAll(CALL)) {
        // The name of a function of CSS starts with `--`, and a call of it is CSS. A dot follows a
        // namespace, so `--m.div()` is a call of Sass.
        if (index < end || /^--[^.]*$/.test(name)) continue;
        if (!functions.has(sassName(name)) && !isSassFunction(name, modules)) continue;
        if (!isText(name, index)) continue;
        end = callEnd(text, index + call.length - 1);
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
      const text = rawValueText(decl);
      if (text !== null) check(decl, decl.prop, text);
    });
    root.walkAtRules((atRule) => {
      const text = rawText(headerText(atRule));
      const placeAt = headerPlaces(atRule, text);
      check(atRule, `@${atRule.name}`, text, (name, index) => {
        // In `@container(width > 1px)`, the name of the at-rule touches the parenthesis.
        if (text.slice(0, index) === '@') return false;
        return !isNameOfCss(atRule, name, text.slice(0, index)) && placeAt(index) === 'text';
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
