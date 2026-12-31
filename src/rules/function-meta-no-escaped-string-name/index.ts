/**
 * Rule: `sass/function-meta-no-escaped-string-name`
 *
 * Disallow a string that needs an escape as a name in a function of `sass:meta`. Dart Sass 3 reads
 * the string in another way.
 *
 * @example
 * ```sass
 * // BAD
 * $function: meta.get-function("a\\:b")
 *
 * // GOOD
 * $function: meta.get-function(a\:b)
 * ```
 */
import type { Node } from 'postcss';
import type { AnyExpression } from 'sass-parser';
import stylelint from 'stylelint';
import { argumentOf, callReader } from '../../utils/calls.js';
import { walkExpressions, withoutParentheses } from '../../utils/expressions.js';
import { configurationReader } from '../../utils/loads.js';
import { rangeInNode, startOffset } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/function-meta-no-escaped-string-name';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/function-meta-no-escaped-string-name.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (caller: string, repair: string) =>
    `Unexpected name that needs an escape in '${caller}()'. Use ${repair} instead`,
});

/** The position of each parameter that takes a name, by the function of `sass:meta`. */
const NAME_PARAMETERS: ReadonlyMap<string, Readonly<Record<string, number>>> = new Map(
  Object.entries<Record<string, number>>({
    'function-exists': { name: 0, module: 1 },
    'variable-exists': { name: 0 },
    'global-variable-exists': { name: 0, module: 1 },
    'mixin-exists': { name: 0, module: 1 },
    'get-function': { name: 0, module: 2 },
    'get-mixin': { name: 0, module: 1 },
    'get-module': { module: 0 },
    'module-functions': { module: 0 },
    'module-mixins': { module: 0 },
    'module-variables': { module: 0 },
  }),
);

/** A CSS identifier with no escape. */
const PLAIN_NAME = /^(?:--|-?[a-z_\u0080-\u{10ffff}])[\w\-\u0080-\u{10ffff}]*$/iu;

/** An escaped hyphen at the start. Dart Sass warns about it in a name without quotes too. */
const ESCAPED_HYPHEN = /^-?\\-/;

/** A CSS escape: the number of a character with one space after it, or a character. */
const ESCAPE = /\\(?:([\da-f]{1,6})[ \t\n\r\f]?|([^\n]))/giu;

/** A digit that cannot start a name, or a character that a name cannot hold alone. */
const NEEDS_ESCAPE = /^-?\d|[^\w\-\u0080-\u{10ffff}]/gu;

/**
 * A name with an optional namespace and `$`, which can stand at the start, as in `$lib.gap`. The
 * dot of a number, as in `w-1.5`, joins no names.
 */
const MEMBER = /^(?:\$?(?<namespace>[^.]+)\.(?!\d))?\$?(?<name>.+)$/su;

/**
 * Resolves the CSS escapes of a name. CSS reads U+FFFD for a number that is no character.
 *
 * @param text - A name with escapes, such as `\32 x`
 * @returns The name, such as `2x`
 */
function resolveEscapes(text: string): string {
  return text.replace(ESCAPE, (_escape, hex: string | undefined, char: string) => {
    if (!hex) return char;
    const code = Number.parseInt(hex, 16);
    const isCharacter = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return isCharacter ? String.fromCodePoint(code) : '\ufffd';
  });
}

/**
 * Writes the argument that finds a name on Dart Sass 1, 2 and 3, with no warning.
 *
 * @param text - The value of a string that names a member, a variable or a namespace
 * @returns `"gap"` for a plain name, `sm\:gap without quotes` for `sm:gap` and for `sm\:gap`, and
 * `null` when Dart Sass warns about each form
 */
function argumentFor(text: string): string | null {
  const name = resolveEscapes(text);
  if (PLAIN_NAME.test(name)) return `"${name}"`;
  if (name === '' || name === '-') return null;
  const escaped = name.replace(NEEDS_ESCAPE, (part) => {
    const char = part.at(-1)!;
    const isHex = /[\d\x7f]/.test(char) || char < ' ';
    return part.slice(0, -1) + (isHex ? `\\${char.charCodeAt(0).toString(16)} ` : `\\${char}`);
  });
  // The space that ends a hexadecimal escape is needless at the end of the name.
  return `${escaped.replace(/(\\[\da-f]+) $/, '$1')} without quotes`;
}

/** What a string names: a member of a module, a variable in `$with`, or a namespace. */
type Named = 'member' | 'variable' | 'namespace';

/**
 * Finds the form that takes the place of a string.
 *
 * @param text - The value of the string
 * @param named - What the string names
 * @param functionName - The function that takes the string, without its namespace
 * @returns The end of the message, after "Use"
 */
function repairOf(text: string, named: Named, functionName: string): string {
  const member = named === 'member' ? MEMBER.exec(text)?.groups : undefined;
  if (member?.namespace && PLAIN_NAME.test(member.namespace)) {
    const argument = argumentFor(member.name!);
    if (argument === null) return 'another name';
    // `variable-exists()` alone takes no namespace.
    const place = functionName === 'variable-exists' ? " in 'meta.global-variable-exists()'" : '';
    return `${argument} and the namespace "${member.namespace}"${place}`;
  }
  const name = named === 'namespace' ? text : text.replace(/^\$(?=.)/su, '');
  return argumentFor(name) ?? 'another name';
}

/**
 * Reads the value of a string that needs an escape as a name.
 *
 * @param expression - An argument of a call, or a key of a map
 * @returns The value of a string in quotes such as `"a:b"`, `"1a"` or `""`, and of `\-a` without
 * quotes. `null` for another expression, and for a string with an interpolation
 */
function nameWithEscape(expression: AnyExpression): string | null {
  const string = withoutParentheses(expression);
  if (string.sassType !== 'string') return null;
  // sass-parser gives the value of a string in quotes with each escape resolved.
  const value = string.text.asPlain;
  if (value === null) return null;
  return (string.quotes ? !PLAIN_NAME.test(value) : ESCAPED_HYPHEN.test(value)) ? value : null;
}

/**
 * Stylelint rule function for `sass/function-meta-no-escaped-string-name`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each call of a function of `sass:meta`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    /**
     * Reports a string that needs an escape.
     *
     * @param node - The statement that holds the string
     * @param caller - The name of the function or the mixin that takes the string
     * @param expression - The argument, or the key of a map
     * @param named - What the string names
     * @param functionName - The name of the caller without its namespace
     */
    const check = (
      node: Node,
      caller: string,
      expression: AnyExpression,
      named: Named,
      functionName = '',
    ) => {
      const value = nameWithEscape(expression);
      if (value === null) return;
      const { start, end } = expression.source!;
      const from = startOffset(node);
      utils.report({
        message: messages.rejected(caller, repairOf(value, named, functionName)),
        node,
        ...rangeInNode(node, start!.offset - from, end!.offset - from),
        result,
        ruleName,
      });
    };

    const readCall = callReader(root);
    const readConfiguration = configurationReader(root);
    root.walk((node) => {
      for (const { caller, key } of readConfiguration(node)) check(node, caller, key, 'variable');
      walkExpressions(node, (expression) => {
        const call = readCall(expression);
        const parameters = call && NAME_PARAMETERS.get(call.name);
        if (!parameters) return;
        for (const [name, position] of Object.entries(parameters)) {
          const argument = argumentOf(call.expression.arguments, name, position);
          if (!argument) continue;
          check(node, call.fullName, argument, name === 'name' ? 'member' : 'namespace', call.name);
        }
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
