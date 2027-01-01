/**
 * What the two rules for named arguments share: `sass/at-mixin-named-arguments` and
 * `sass/at-function-named-arguments`.
 */
import type { ChildNode, Root } from 'postcss';
import type { Argument } from 'sass-parser';
import stylelint, { type PostcssResult } from 'stylelint';
import { withoutUrls } from './calls.js';
import { parameterReader } from './parameters.js';
import { isNameOrPattern, matchesSassName } from './patterns.js';
import { rawText } from './raw-text.js';
import { rangeInNode, withoutCommentText } from './source.js';

const { utils } = stylelint;

/** A call of a mixin or of a function. */
export interface ArgumentCall {
  /** The statement that holds the call. */
  node: ChildNode;
  /** The name with hyphens and without its namespace. */
  name: string;
  /** The namespace, as sass-parser gives it. */
  namespace: string | undefined;
  /** The arguments of the sass-parser tree, in source order. */
  arguments: readonly Argument[];
  /** The source text, which holds the name and the whole argument list. */
  text: string;
  /** The index of `text` in the text of the statement. */
  index: number;
}

/** One of the two rules. */
interface NamedArguments {
  /** The full name of the rule. */
  ruleName: string;
  /** The kind of the members that the rule reads. */
  kind: 'function' | 'mixin';
  /** The name of the option that lists the members to skip. */
  ignoreOption: 'ignoreFunctions' | 'ignoreMixins';
  /** The messages of the rule. */
  messages: {
    expected: (argument: string, name: string) => string;
    rejected: (argument: string, name: string) => string;
  };
  /** Lists the calls of a file. */
  callsOf: (root: Root) => ArgumentCall[];
}

/**
 * Finds the place of each argument of a call in its source text. sass-parser gives an argument no
 * place.
 *
 * @param text - The source text, which holds the whole argument list
 * @returns The index of the `(`, and the start and the end of each argument, with no space and no
 * comment around it. An argument with no text has no place
 *
 * @example
 * ```ts
 * argumentPlaces('f(1, $b: (2, 3))'); // { open: 1, places: [[2, 3], [5, 15]] }
 * ```
 */
export function argumentPlaces(text: string): { open: number; places: [number, number][] } {
  // An `url()` with no quotes can hold one bracket alone.
  const hidden = withoutUrls(rawText(text));
  const spaced = withoutCommentText(text);
  const open = hidden.indexOf('(');
  const places: [number, number][] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i >= 0 && i < hidden.length; i++) {
    const char = hidden[i]!;
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
    if (depth > 1 || (depth === 1 && char !== ',')) continue;
    const written = spaced.slice(start, i);
    const end = start + written.trimEnd().length;
    if (written.trim()) places.push([start + written.length - written.trimStart().length, end]);
    start = i + 1;
    if (depth === 0) break;
  }
  return { open, places };
}

/**
 * Lists the arguments that break the option. Each of them can lose or take its name with the same
 * CSS, when all of them do.
 *
 * @param primary - The option
 * @param args - The arguments of a call
 * @param parameters - The parameters that the call fills by position, in order
 * @returns The position of each argument, from 0
 *
 * @example
 * ```ts
 * // With the parameters $a and $b
 * misnamed('always', args, ['a', 'b']); // [0] for (1, $b: 2)
 * misnamed('never', args, ['a', 'b']); // [1] for (1, $b: 2)
 * ```
 */
export function misnamed(
  primary: 'always' | 'never',
  args: readonly Argument[],
  parameters: readonly string[],
): number[] {
  // A rest argument can hold a value or a name for each parameter of the call.
  if (args.some(({ rest }) => rest)) return [];
  const count = args.findIndex(({ name }) => name);
  const positional = count === -1 ? args.length : count;
  if (primary === 'always') {
    return positional > parameters.length ? [] : [...args.keys()].slice(0, positional);
  }
  const found: number[] = [];
  for (let i = positional; args[i]?.name && args[i]!.name === parameters[i]; i++) found.push(i);
  return found;
}

/**
 * Runs one of the two rules on a file.
 *
 * @param rule - The names, the messages and the calls of the rule
 * @param primary - The primary option: `"always"` or `"never"`
 * @param secondaryOptions - `ignore: ["single-argument"]`, and the names and the patterns to skip
 * @param root - The root of the tree
 * @param result - The result of Stylelint, which takes the reports
 */
export function checkNamedArguments(
  { ruleName, kind, ignoreOption, messages, callsOf }: NamedArguments,
  primary: 'always' | 'never',
  secondaryOptions: Record<string, unknown> | undefined,
  root: Root,
  result: PostcssResult,
): void {
  const validOptions = utils.validateOptions(
    result,
    ruleName,
    { actual: primary, possible: ['always', 'never'] },
    {
      actual: secondaryOptions,
      possible: { ignore: ['single-argument'], [ignoreOption]: [isNameOrPattern] },
      optional: true,
    },
  );
  if (!validOptions) return;

  const ignoresSingle = [secondaryOptions?.['ignore']].flat().includes('single-argument');
  const ignored = secondaryOptions?.[ignoreOption] ?? [];
  const memberOf = parameterReader(root, kind);

  for (const call of callsOf(root)) {
    const { node, name, arguments: args, text, index } = call;
    if (ignoresSingle && args.length === 1) continue;
    const member = memberOf({ name, namespace: call.namespace, node });
    if (!member) continue;
    const { parameters, builtIn } = member;
    const found = misnamed(primary, args, parameters);
    if (found.length === 0) continue;

    const { open, places } = argumentPlaces(text);
    // A text that the rule cannot read gets no report.
    if (places.length !== args.length) continue;
    const fullName = /[^\s+]*$/.exec(withoutCommentText(text.slice(0, open)).trimEnd())![0];
    const names = [fullName, fullName.split('.').pop()!, ...(builtIn ? [builtIn] : [])];
    if (matchesSassName(ignored, names)) continue;

    for (const position of found) {
      const [start, end] = places[position]!;
      utils.report({
        message: primary === 'always' ? messages.expected : messages.rejected,
        messageArgs: [parameters[position]!, fullName],
        node,
        ...rangeInNode(node, index + start, index + end),
        result,
        ruleName,
      });
    }
  }
}
