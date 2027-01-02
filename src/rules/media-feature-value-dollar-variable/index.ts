/**
 * Rule: `sass/media-feature-value-dollar-variable`
 *
 * Require or disallow a Sass variable as the value of a media feature.
 *
 * @example
 * ```sass
 * // BAD with "always"
 * @media (min-width: 900px)
 *   .card
 *     margin: 0
 *
 * // GOOD with "always"
 * @media (min-width: config.$wide)
 *   .card
 *     margin: 0
 * ```
 */
import stylelint from 'stylelint';
import { hideQuoted, INTERPOLATED } from '../../utils/raw-text.js';
import { headerText, isPlainCss, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/media-feature-value-dollar-variable';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/media-feature-value-dollar-variable.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (value: string) => `Expected a Sass variable in place of "${value}"`,
  rejected: (value: string) => `Unexpected Sass variable in the value "${value}"`,
});

/** One variable, also of a module: `$wide`, `config.$wide`. */
const VARIABLE = /^(?:[\p{L}\p{N}_-]+\.)?\$[\p{L}\p{N}_-]+$/u;

/** One variable in an interpolation: `#{$wide}`. */
const INTERPOLATED_VARIABLE = /^#\{\s*(?:[\p{L}\p{N}_-]+\.)?\$[\p{L}\p{N}_-]+\s*\}$/u;

/** A keyword, such as `landscape`. */
const KEYWORD = /^-?[a-z][a-z\d-]*$/i;

/** The plain name of a media feature, which can hold an interpolation, as in `max-#{$side}`. */
const FEATURE = /^[\p{L}_-][\p{L}\p{N}_-]*$/u;

/** The operators of the range syntax. `==` and `!=` are operators of Sass. */
const COMPARISON = /[<>]=?|(?<![=!])=(?!=)/g;

/** A name right before a parenthesis, which makes it a call. */
const NAME_END = /[\p{L}\p{N}_-]/u;

/** The name of an argument, such as `$a` in `fn($a: 1px)`, with its colon. */
const ARGUMENT_NAME = /\$(?:\\.|[\p{L}\p{N}_-])+\s*:/uy;

/** The start and the end of a part of a text. */
type Part = [start: number, end: number];

/** An open parenthesis of a media query. */
interface Group {
  /** The index after the parenthesis. */
  start: number;
  /** The `:` outside deeper parentheses, or the first operator of a range. */
  divider?: 'colon' | 'range';
  /** Each part between two dividers. The last one has no end yet. */
  parts: Part[];
}

/**
 * Takes the spaces away from both ends of a part.
 *
 * @param text - The text that holds it
 * @param part - Its start and its end
 * @returns The part with no space at its ends
 */
function trimmed(text: string, [start, end]: Part): Part {
  const part = text.slice(start, end);
  const first = start + (part.length - part.trimStart().length);
  return [first, Math.max(first, start + part.trimEnd().length)];
}

/**
 * Finds the values of a media feature in parentheses: `1px` in `(width: 1px)`, and both lengths in
 * `(1px < width < 2px)`.
 *
 * @param text - The text, with strings and interpolations hidden
 * @param group - Its parts
 * @returns The place of each value, and nothing when no part is the plain name of a feature
 */
function valuesOf(text: string, { divider, parts }: Group): Part[] {
  const places = parts.map((part) => trimmed(text, part));
  if (divider === 'colon') return places.slice(1);
  const feature = places.findIndex(([start, end]) => {
    const name = text.slice(start, end);
    return FEATURE.test(name) && name.replaceAll(INTERPOLATED, '') !== '';
  });
  return feature === -1 ? [] : places.filter((_, index) => index !== feature);
}

/**
 * Finds the value of each media feature in a list of media queries.
 *
 * @param text - The header, with strings and interpolations hidden
 * @returns The place of each value, in source order
 */
function featureValues(text: string): Part[] {
  const comparisons = new Map(
    [...text.matchAll(COMPARISON)].map(({ index, 0: operator }) => [index, operator.length]),
  );
  const open: (Group | null)[] = [];
  const found: { start: number; values: Part[] }[] = [];
  for (let i = 0; i < text.length; i++) {
    const group = open.at(-1);
    if (text[i] === '(') {
      // The argument of a call is a part of a value.
      const isCall = NAME_END.test(text[i - 1] ?? '');
      open.push(isCall ? null : { start: i + 1, parts: [[i + 1, i + 1]] });
    } else if (text[i] === ')') {
      open.pop();
      if (!group?.divider) continue;
      group.parts.at(-1)![1] = i;
      // A value can hold parentheses of its own, such as `(1px + 2px)`.
      while (found.length > 0 && found.at(-1)!.start > group.start) found.pop();
      found.push({ start: group.start, values: valuesOf(text, group) });
    } else if (group && group.divider !== 'colon') {
      const length = comparisons.get(i) ?? 0;
      if (length === 0 && text[i] !== ':') continue;
      group.divider ??= length ? 'range' : 'colon';
      group.parts.at(-1)![1] = i;
      i += Math.max(length, 1) - 1;
      group.parts.push([i + 1, i + 1]);
    }
  }
  return found.flatMap(({ values }) => values);
}

/**
 * Tells whether a value reads a variable, also in an interpolation of a string.
 *
 * @param text - The source text of the value
 * @returns `false` for the `$` of a string, of an escape and of the name of an argument
 */
function readsVariable(text: string): boolean {
  // The quote of each open string, `{` for each interpolation, `(` for a group and `f` for a call.
  const open: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    const around = open.at(-1);
    const isString = around === '"' || around === "'";
    if (char === '\\') i++;
    else if (text.startsWith('#{', i)) {
      open.push('{');
      i++;
    } else if (isString) {
      if (char === around) open.pop();
    } else if (char === '"' || char === "'") open.push(char);
    else if (char === '(') open.push(NAME_END.test(text[i - 1] ?? '') ? 'f' : '(');
    else if (char === '}' || char === ')') open.pop();
    else if (text.startsWith('/*', i)) i = Math.max(i, text.indexOf('*/', i + 2)) + 1;
    else if (char === '$') {
      ARGUMENT_NAME.lastIndex = i;
      if (around !== 'f' || !ARGUMENT_NAME.test(text)) return true;
      i = ARGUMENT_NAME.lastIndex - 1;
    }
  }
  return false;
}

/**
 * Stylelint rule function for `sass/media-feature-value-dollar-variable`.
 *
 * @param primary - `"always"` or `"never"`
 * @param secondaryOptions - `ignore: ["keywords"]` passes a keyword with `"always"`
 * @returns A PostCSS plugin callback that reads each media query
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: ['always', 'never'] },
      { actual: secondaryOptions, possible: { ignore: ['keywords'] }, optional: true },
    );
    if (!validOptions || isPlainCss(root)) return;

    const { ignore = [] } = (secondaryOptions ?? {}) as { ignore?: string | string[] };
    const passesKeywords = [ignore].flat().includes('keywords');

    /**
     * Tells whether a value is what the primary option asks for.
     *
     * @param written - The value in the source
     * @param text - The value, with strings and interpolations hidden
     * @returns `false` for a value to report
     */
    const passes = (written: string, text: string): boolean => {
      if (primary === 'never') return !readsVariable(written);
      if (VARIABLE.test(written) || INTERPOLATED_VARIABLE.test(written)) return true;
      // In a variable, Dart Sass 1 writes the result of `16/9`.
      if (text.includes('/')) return true;
      return passesKeywords && KEYWORD.test(written);
    };

    // Sass writes the text of `@MEDIA` to the CSS as it is.
    root.walkAtRules('media', (atRule) => {
      const header = headerText(atRule);
      // `@media(width: 1px)` calls nothing.
      const query = header.replace(/^@media/, ' '.repeat('@media'.length));
      const text = hideQuoted(query, '"');
      for (const [start, end] of featureValues(text)) {
        const written = header.slice(start, end);
        if (passes(written, text.slice(start, end))) continue;
        utils.report({
          message: primary === 'always' ? messages.expected : messages.rejected,
          messageArgs: [written],
          node: atRule,
          ...rangeInNode(atRule, start, end),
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
