/**
 * Rule: `sass/declaration-property-value-no-unknown`
 *
 * Disallow unknown values for properties. Runs the core rule
 * `declaration-property-value-no-unknown` on the CSS view of the file, and leaves a value with a
 * Sass expression alone.
 *
 * @example
 * ```sass
 * // BAD: triggers the rule
 * .a
 *   display: blok
 *   font:
 *     size: 12pxx
 * ```
 */
import type { Root } from 'postcss';
import stylelint from 'stylelint';
import { buildCssView, checkCssView } from '../../utils/css-view.js';
import { fitsDescriptor, fitsProperty } from '../../utils/descriptors.js';
import { matchesOption } from '../../utils/patterns.js';
import { hasSassExpression, legacyColorCalls, plainColorCalls } from '../../utils/sass-value.js';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-property-value-no-unknown';

/**
 * The core rule that checks the CSS view.
 */
const CORE_RULE = 'declaration-property-value-no-unknown';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-property-value-no-unknown.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (property: string, value: string, detail: string) =>
    `Unexpected unknown value "${value}" for property "${property}"${detail}`,
  rejectedParseError: (property: string, value: string) =>
    `Cannot parse value "${value}" for property "${property}"`,
  rejectedMath: (property: string, expression: string) =>
    `Invalid math expression "${expression}" for property "${property}"`,
});

/**
 * The shape of each message of the core rule. The first group is the part of the value that the
 * core rule names, and the second group is the detail after the property, such as the
 * registered syntax of a custom property.
 */
const CORE_MESSAGES = {
  rejected: /^Unknown value "(.*)" for property "[^"]*"(.*?)(?: \([\w-]+\))?$/s,
  rejectedParseError:
    /^Cannot parse property value "(.*)" for property "[^"]*"(.*?)(?: \([\w-]+\))?$/s,
  rejectedMath: /^Invalid math expression "(.*)" for property "[^"]*"(.*?)(?: \([\w-]+\))?$/s,
} as const;

/**
 * Tells whether an option value is what `ignoreProperties` takes: an object that gives each
 * property a string, a regular expression or a list of them.
 *
 * @param value - An option value
 * @returns `true` for the values that the core rule accepts
 */
const isPatternsByProperty = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof RegExp) &&
  Object.values(value)
    .flat()
    .every((entry) => typeof entry === 'string' || entry instanceof RegExp);

/** A function call inside a value, such as `color(`. */
const CALL = /(?:^|[^\w-])-{0,2}[a-zA-Z_][\w-]*\(/;

/**
 * Reads where the functions of a file can come from.
 *
 * @param root - The root of the sass-parser tree
 * @returns The names of the `@function` rules of the file, with `-` for each `_`, and whether
 * the file loads members with no namespace, through `@use ... as *` or `@import`
 */
function readFunctions(root: Root): { functions: Set<string>; unnamespaced: boolean } {
  const functions = new Set<string>();
  let unnamespaced = false;
  root.walkAtRules((atRule) => {
    if (atRule.name === 'function') {
      const name = /^-{0,2}[a-zA-Z_][\w-]*/.exec(atRule.params.trim())?.[0];
      if (name) functions.add(name.replaceAll('_', '-'));
    } else if (atRule.name === 'import') {
      unnamespaced = true;
    } else if (atRule.name === 'use' && /\bas\s+\*\s*(?:$|with\b)/.test(atRule.params)) {
      unnamespaced = true;
    }
  });
  return { functions, unnamespaced };
}

/**
 * Stylelint rule function for `sass/declaration-property-value-no-unknown`.
 *
 * `languageOptions.syntax` of the configuration reaches the core rule through the result. It
 * takes the place of the options `propertiesSyntax` and `typesSyntax`, which Stylelint 18
 * removed from the core rule.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - The secondary option of the core rule: `ignoreProperties`
 * @returns A PostCSS plugin callback that checks the CSS view of the file
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: { ignoreProperties: [isPatternsByProperty] },
        optional: true,
      },
    );
    if (!validOptions) return;

    const { functions, unnamespaced } = readFunctions(root);
    const check = {
      // Sass writes a color for a legacy color call, such as `rgba(red, .5)`. This view holds a
      // plain color there, so the core rule still checks each other part of the value.
      view: buildCssView(root, result, (value, name) =>
        name.startsWith('--') ? value : plainColorCalls(value),
      ),
      coreRule: CORE_RULE,
      // The core rule would match `ignoreProperties` with the plain color. The wrapper reads the
      // option on the text of the author.
      settings: true,
      result,
      ruleName,
    } satisfies Parameters<typeof checkCssView>[0];
    const { ignoreProperties = {} } = (secondaryOptions ?? {}) as {
      ignoreProperties?: Record<string, unknown>;
    };
    await checkCssView(check, (origin, report) => {
      const { value, valueIndex } = origin.text;
      if (hasSassExpression(value, functions)) return;
      const plain = plainColorCalls(value);
      if (
        Object.entries(ignoreProperties).some(
          ([name, values]) =>
            matchesOption(name, origin.name) &&
            matchesOption(values, value.replace(/[\r\n]/g, ' ')),
        )
      ) {
        return;
      }
      const fits = squeeze(plain);
      // A mixin body can land in `@font-face` or `@page`, where the value is a descriptor.
      if (
        origin.descriptorPlace &&
        origin.names.some((name) => fitsDescriptor(result, name, fits))
      ) {
        return;
      }
      // A mixin can land in more than one place: `size: 4` is right as `tab-size: 4`.
      if (origin.names.some((name) => name !== origin.name && fitsProperty(result, name, fits))) {
        return;
      }

      let kind: keyof typeof CORE_MESSAGES = 'rejected';
      let named: string | undefined;
      let detail = '';
      for (const [name, shape] of Object.entries(CORE_MESSAGES)) {
        const match = shape.exec(report.text);
        if (!match) continue;
        kind = name as keyof typeof CORE_MESSAGES;
        named = match[1] || undefined;
        detail = match[2] ?? '';
        break;
      }

      // The core report gives the place inside the value, and the value of the view keeps each
      // index of the source.
      let start = report.valueStart ?? 0;
      let end =
        report.valueEnd ??
        (report.valueStart === undefined || named === undefined
          ? value.length
          : Math.min(value.length, start + named.length));
      // A report on the plain color, or on a function around it, names the text of the author.
      const call = legacyColorCalls(value).find((span) => start < span.end && end > span.start);
      if (call) {
        start = Math.min(start, call.start);
        end = Math.max(end, call.end);
        named = undefined;
      }
      const part = squeeze(named ?? value.slice(start, end));

      // A function with no namespace can come from `@use ... as *` or `@import`. The core rule
      // names the call that it rejects.
      if (unnamespaced && CALL.test(part)) return;

      utils.report({
        message: messages[kind],
        messageArgs: [origin.name, part, detail],
        node: origin.declaration,
        ...rangeInNode(
          origin.declaration,
          valueIndex + start,
          valueIndex + Math.max(end, start + 1),
        ),
        result,
        ruleName,
      });
    });
  };
};

/**
 * Writes each run of white space as one space. A value on several lines, or with a comment,
 * holds such runs.
 *
 * @param text - A part of a value
 * @returns The text on one line
 */
function squeeze(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
