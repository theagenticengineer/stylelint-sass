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
  if (node.type !== 'atrule') return false;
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
 * Lists the assignments that can give a variable its value at a place of the file.
 *
 * A block that assigns the variable before the place holds the variable. When the assignment
 * stands after the place or has `!default`, the value can come from a block around it too, so the
 * list holds both.
 *
 * @param place - The statement that reads the variable
 * @param name - The name of the variable, without `$`
 * @returns The assignments, or an empty list when a caller, a loop or another file gives the value
 *
 * @example
 * ```ts
 * // $name: "slide"
 * // .a
 * //   animation-name: $name
 * assignmentsOf(decl, 'name'); // the declaration of `$name`
 * ```
 */
export function assignmentsOf(place: Node, name: string): VariableDeclaration[] {
  const wanted = sassName(name);
  // A default can read a parameter before it: `=box($a, $b: $a)`.
  if (binds(place, wanted)) return [];
  const found: VariableDeclaration[] = [];
  for (
    let block = place.parent as Container | undefined;
    block;
    block = block.parent as Container | undefined
  ) {
    if (binds(block, wanted)) return [];
    const assignments: VariableDeclaration[] = [];
    let owns = false;
    let holder: Node | undefined;
    block.walkDecls((decl) => {
      if (sassName(decl.prop) !== `$${wanted}`) return;
      const assignment = decl as unknown as VariableDeclaration;
      // At the root, a variable of an inner block is another variable, unless it is `!global`.
      if (block.type === 'root' && blockOf(decl) !== block && !assignment.global) return;
      // An assignment with `!global` sets the variable of the root, also from inside this block.
      if (assignment.global && block.type !== 'root') return;
      if (assignment.global || decl.parent === block) owns = true;
      // `!default` keeps the value that a block around it gives.
      const sets = decl.parent === block && !assignment.guarded;
      if (sets && decl.source!.start!.offset < place.source!.start!.offset) holder = blockOf(decl);
      assignments.push(assignment);
    });
    if (!owns) continue;
    found.push(...assignments);
    if (!holder) continue;
    // The variable of a root `@if` or loop belongs to the root, and `!global` sets it too.
    if (holder.type === 'root') {
      (holder as Container).walkDecls((decl) => {
        const assignment = decl as unknown as VariableDeclaration;
        if (assignment.global && sassName(decl.prop) === `$${wanted}`) found.push(assignment);
      });
    }
    break;
  }
  return found;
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
  const assignments = assignmentsOf(place, name);
  return (
    assignments.length > 0 &&
    assignments.every((assignment) => {
      // PostCSS reads `$a: "b"` in a `.css` file, and its declaration has no expression.
      const expression = assignment.expression as StringExpression | undefined;
      return expression?.sassType === 'string' && expression.quotes;
    })
  );
}
