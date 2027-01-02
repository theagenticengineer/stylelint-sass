/**
 * The values of the Sass variables of a file.
 */
import type { AtRule, Container, Node } from 'postcss';
import type { StringExpression, VariableDeclaration } from 'sass-parser';
import { sassName } from './modules.js';

/** An at-rule of Sass that names variables: parameters, `using ( )` or the variables of a loop. */
interface Binder extends AtRule {
  parameters?: { nodes: { name: string }[] };
  using?: { nodes: { name: string }[] };
  variables?: string[];
  variable?: string;
}

/** The at-rules whose block shares the variables of the block around it. */
const FLOW_CONTROL: ReadonlySet<string> = new Set(['if', 'else', 'each', 'for', 'while']);

/**
 * Tells whether an at-rule names a variable: a parameter, or the variable of a loop.
 *
 * @param node - A node around the place that reads the variable
 * @param name - The name of the variable, with hyphens
 * @returns `true` when the value comes from a caller or from a list
 */
function binds(node: Node, name: string): boolean {
  const { parameters, using, variables = [], variable } = node as Binder;
  const names = [
    ...[...(parameters?.nodes ?? []), ...(using?.nodes ?? [])].map((parameter) => parameter.name),
    ...variables,
    ...(variable ? [variable] : []),
  ];
  return names.some((bound) => sassName(bound) === name);
}

/**
 * Finds the block that a variable of a block belongs to, past the blocks of `@if` and of loops.
 *
 * @param decl - A variable declaration
 * @returns The rule, the mixin, the function or the root that holds the variable
 */
function blockOf(decl: Node): Node | undefined {
  let block = decl.parent as Node | undefined;
  while (block?.type === 'atrule' && FLOW_CONTROL.has((block as AtRule).name)) {
    block = block.parent as Node | undefined;
  }
  return block;
}

/**
 * Tells whether a variable holds a quoted string at a place of the file.
 *
 * The answer is `true` when the block of the variable assigns it, and each assignment is a string
 * in quotes. A parameter, a loop variable, a variable of another file and a value that Sass
 * computes, such as `unquote("a")`, give `false`.
 *
 * @param place - The statement that reads the variable
 * @param name - The name of the variable, without `$`
 * @returns `true` when the value is a quoted string for sure
 *
 * @example
 * ```ts
 * // $name: "slide"
 * // .a
 * //   animation-name: $name
 * holdsQuotedString(decl, 'name'); // true
 * ```
 */
export function holdsQuotedString(place: Node, name: string): boolean {
  const wanted = sassName(name);
  for (
    let block = place.parent as Container | undefined;
    block;
    block = block.parent as Container | undefined
  ) {
    if (binds(block, wanted)) return false;
    const assignments: VariableDeclaration[] = [];
    let owns = false;
    block.walkDecls((decl) => {
      if (sassName(decl.prop) !== `$${wanted}`) return;
      const assignment = decl as unknown as VariableDeclaration;
      // At the root, a variable of an inner block is another variable, unless it is `!global`.
      if (block.type === 'root' && blockOf(decl) !== block && !assignment.global) return;
      // An assignment with `!global` sets the variable of the root, also from inside this block.
      if (assignment.global && block.type !== 'root') return;
      if (assignment.global || decl.parent === block) owns = true;
      assignments.push(assignment);
    });
    if (!owns) continue;
    return assignments.every(({ expression }) => {
      const { sassType, quotes } = expression as StringExpression;
      return sassType === 'string' && quotes;
    });
  }
  return false;
}
