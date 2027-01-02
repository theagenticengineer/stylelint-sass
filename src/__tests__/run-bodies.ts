/**
 * Runs each body of a stylesheet. Sass reads the body of a function or a mixin when something calls
 * it, and one branch of an `@if`, so a plain compilation leaves a fault in the others unseen.
 *
 * The side of `or`, `and` and `if()` that Sass does not take stays unseen here too.
 */
import type { AtRule, ChildNode, Container, Root } from 'postcss';
import { sass as syntax, type AnyExpression } from 'sass-parser';
import { compile, type sass1, type sass2 } from './dart-sass.js';

/** What Dart Sass gives on all bodies of a stylesheet. */
export interface Run {
  /** Each error and each warning, once. */
  problems: string[];
  /** The id of the deprecation behind each warning, once. */
  ids: string[];
  /**
   * The first line of each body that no call and no branch reached, and each statement after a
   * `@return` or an `@error` that no run reached.
   */
  unreached: string[];
}

/** What sass-parser gives to an at-rule with a body, beside the PostCSS fields. */
interface Body extends AtRule {
  sassType?: string;
  mixinName?: string;
  functionName?: string;
  parameters?: { nodes: { name: string; defaultValue?: AnyExpression }[] };
  ifCondition?: AnyExpression;
  elseCondition?: AnyExpression;
}

/** A change of the source: the text between two offsets gives way to another text. */
type Edit = [start: number, end: number, text: string];

/** The message of a mark. */
const MARK = 'reached ';

/**
 * Applies changes to a source.
 *
 * @param source - The stylesheet
 * @param edits - The changes, in any order
 * @returns The new stylesheet
 *
 * @example
 * ```ts
 * edit('a b', [[2, 3, 'c']]); // 'a c'
 * ```
 */
function edit(source: string, edits: Edit[]): string {
  return edits
    .toSorted((a, b) => b[0] - a[0])
    .reduce((text, [start, end, by]) => text.slice(0, start) + by + text.slice(end), source);
}

/**
 * Collects the at-rules with a body: functions, mixins, branches, loops, and content blocks.
 *
 * @param root - The root of the sass-parser tree
 * @returns The at-rules, in source order
 *
 * @example
 * ```ts
 * bodiesOf(parse('=a\n  top: 0\n')).length; // 1
 * ```
 */
function bodiesOf(root: Root): Body[] {
  const bodies: Body[] = [];
  root.walkAtRules((rule) => {
    const first = rule.nodes?.[0]?.source?.start?.line;
    // `@at-root .a` holds a rule on its own line, and Sass always runs it.
    if (first !== undefined && first > rule.source!.start!.line) bodies.push(rule);
  });
  return bodies;
}

/**
 * Finds the statements that run only when the statement above them lets Sass go on: the ones below
 * a `@return` or an `@error`, and below a block that holds one.
 *
 * @param root - The root of the sass-parser tree
 * @returns The statements, in source order
 *
 * @example
 * ```ts
 * // @function f($n)
 * //   @if $n
 * //     @return 1
 * //   @return 2
 * afterExits(root); // [the last `@return`]
 * ```
 */
function afterExits(root: Root): ChildNode[] {
  const found = new Set<ChildNode>();
  root.walkAtRules(/^(?:return|error)$/, (exit) => {
    for (let rule: Body | undefined = exit; rule; rule = rule.parent as Body | undefined) {
      let next = rule.next() as Body | undefined;
      while (next?.type === ('comment' as string)) next = next!.next() as Body | undefined;
      if (next) found.add(next);
    }
  });
  return [...found];
}

/**
 * Writes a call of each function and mixin of the root, below the stylesheet.
 *
 * @param root - The root of the sass-parser tree
 * @param valueOf - Gives the value of an argument by the name of its parameter
 * @returns The statements to add. A function gives a variable its result, and a mixin stands in `.run`
 *
 * @example
 * ```ts
 * callsOf(parse('=a($n)\n  top: $n\n'), () => '1'); // '.run\n  +a(1)\n'
 * ```
 */
function callsOf(root: Root, valueOf: (name: string) => string): string {
  // The tree holds the name with no escape: `sm:gap` for `sm\:gap`.
  const written = (name: string): string => name.replace(/[^\w-]/gu, '\\$&');
  const calls = (root.nodes as Body[]).map((rule) => {
    const args = (rule.parameters?.nodes ?? [])
      .filter(({ defaultValue }) => !defaultValue)
      .map(({ name }) => valueOf(name));
    if (rule.functionName) return `$run: ${written(rule.functionName)}(${args.join(', ')})\n`;
    if (!rule.mixinName) return '';
    let content = '';
    rule.walkAtRules('content', () => {
      content = '    top: 0\n';
    });
    return `.run\n  +${written(rule.mixinName)}(${args.join(', ')})\n${content}`;
  });
  return calls.join('');
}

/**
 * Lists the changes that send Sass into each branch of each `@if`, one list for each branch, and
 * the ones that let it read each condition after the first. The last list makes each condition of
 * the file false, so the statements below each `@if` run.
 *
 * @param bodies - The at-rules with a body
 * @returns The changes of the conditions
 *
 * @example
 * ```ts
 * branchesOf(bodies); // [[[4, 6, ' true']], [[4, 6, ' false']], [[4, 6, ' false']]]
 * ```
 */
function branchesOf(bodies: Body[]): Edit[][] {
  const lists: Edit[][] = [];
  const allFalse: Edit[] = [];
  for (const body of bodies.filter(({ ifCondition }) => ifCondition)) {
    const conditions: AnyExpression[] = [];
    let next: Body | undefined = body;
    while (next) {
      const condition: AnyExpression | undefined = next.ifCondition ?? next.elseCondition;
      if (condition) conditions.push(condition);
      const after = next.next() as Body | undefined;
      next = after?.sassType === 'else-rule' ? after : undefined;
    }
    const changes = (value: string) =>
      conditions.map(({ source }): Edit => [source!.start!.offset, source!.end!.offset, value]);
    // The space keeps the words of `@else if($a)` apart.
    const [yes, no] = [changes(' true'), changes(' false')];
    for (let taken = 0; taken <= conditions.length; taken++) {
      lists.push([...no.slice(0, taken), ...yes.slice(taken, taken + 1)]);
      if (taken > 0 && taken < conditions.length) lists.push(no.slice(0, taken));
    }
    allFalse.push(...no);
  }
  return [...lists, allFalse];
}

/**
 * Runs each body of a stylesheet on one version of Dart Sass: the stylesheet as it is, and once more
 * for each branch of each `@if`.
 *
 * @param sass - The version of Dart Sass
 * @param source - The stylesheet
 * @param valueOf - Gives the value of an argument by the name of its parameter
 * @param module - The stylesheet behind each URL that the source loads
 * @returns The errors and the warnings, and the bodies that Sass did not reach
 *
 * @example
 * ```ts
 * runBodies(sass2, '@function f($n)\n  @return math.div($n, 2)\n', () => '1').problems;
 * // ['There is no module with the namespace "math". …']
 * ```
 */
export function runBodies(
  sass: typeof sass1 | typeof sass2,
  source: string,
  valueOf: (name: string) => string,
  module?: string,
): Run {
  const root = syntax.parse(source) as object as Root;
  const bodies = bodiesOf(root);
  // A message that the stylesheet writes itself is no fault.
  const isOwn = (text: string): boolean =>
    source.includes(`@warn "${text}"`) || source.includes(`@error ${text}`);
  const places = [
    ...bodies.map((body) => ({ line: body, first: (body as Container).first! })),
    ...afterExits(root).map((node) => ({ line: node, first: node })),
  ];
  const marks = places.map(({ first }, index): Edit => {
    const { offset, column } = first.source!.start!;
    return [offset, offset, `@warn "${MARK}${index}"\n${' '.repeat(column - 1)}`];
  });
  const calls = callsOf(root, valueOf);
  const problems = new Set<string>();
  const ids = new Set<string>();
  const reached = new Set<string>();
  for (const branch of [[], ...branchesOf(bodies)]) {
    const result = compile(sass, `${edit(source, [...marks, ...branch])}\n${calls}`, module);
    result.ids.forEach((id) => ids.add(id));
    const error = result.error?.split('\n')[0];
    for (const text of error === undefined ? result.texts : [...result.texts, error]) {
      if (text.startsWith(MARK)) reached.add(text);
      else if (!isOwn(text)) problems.add(text);
    }
  }
  return {
    problems: [...problems],
    ids: [...ids],
    unreached: places
      .filter((_place, index) => !reached.has(`${MARK}${index}`))
      .map(({ line: { source: { start } = {} } }) => source.split('\n')[start!.line - 1]!),
  };
}
