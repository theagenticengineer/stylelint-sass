/**
 * The values of the Sass variables of a file.
 */
import type { AtRule, Container, Declaration, Document, Node, Root } from 'postcss';
import type { StringExpression, VariableDeclaration } from 'sass-parser';
import { loadedModules, sassImports, sassName } from './modules.js';
import { nodeText } from './source.js';
import { boundNames, variablesIn } from './variable-effects.js';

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
  return boundNames(node).includes(name);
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
  return assignmentReader(place.root())(place, name);
}

/**
 * Prepares {@link assignmentsOf} for many places of one file that does not change.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that lists the assignments of a variable at a place
 *
 * @example
 * ```ts
 * const assignments = assignmentReader(root);
 * assignments(decl, 'name');
 * ```
 */
export function assignmentReader(root: Root | Document): typeof assignmentsOf {
  const declarations = new Map<string, Declaration[]>();
  root.walkDecls(/^\$/, (decl) => {
    const name = decl.prop.slice(1);
    const same = declarations.get(name);
    if (same) same.push(decl);
    else declarations.set(name, [decl]);
  });
  return (place, name) => readAssignments(place, sassName(name), declarations);
}

/**
 * Tells whether a block holds a node, at any depth.
 *
 * @param block - A block
 * @param node - A node of the tree
 * @returns `true` for a node inside the block
 */
function holds(block: Node, node: Node): boolean {
  let parent = node.parent as Node | undefined;
  while (parent && parent !== block) parent = parent.parent as Node | undefined;
  return parent === block;
}

/**
 * Reads the assignments for {@link assignmentsOf}.
 *
 * @param place - The statement that reads the variable
 * @param wanted - The name of the variable, with hyphens
 * @param declarations - The variable declarations of the file, by their names with hyphens
 * @returns The declarations that {@link assignmentsOf} gives
 */
function readAssignments(
  place: Node,
  wanted: string,
  declarations: ReadonlyMap<string, readonly Declaration[]>,
): VariableDeclaration[] {
  const named = declarations.get(wanted) ?? [];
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
    for (const decl of named) {
      if (!holds(block, decl)) continue;
      const assignment = decl as unknown as VariableDeclaration;
      // At the root, a variable of an inner block is another variable, unless it is `!global`.
      if (block.type === 'root' && blockOf(decl) !== block && !assignment.global) continue;
      // An assignment with `!global` sets the variable of the root, also from inside this block.
      if (assignment.global && block.type !== 'root') continue;
      if (assignment.global || decl.parent === block) owns = true;
      // `!default` keeps the value that a block around it gives.
      const sets = decl.parent === block && !assignment.guarded;
      if (sets && decl.source!.start!.offset < place.source!.start!.offset) holder = blockOf(decl);
      assignments.push(assignment);
    }
    if (!owns) continue;
    found.push(...assignments);
    if (!holder) continue;
    // The variable of a root `@if` or loop belongs to the root, and `!global` sets it too.
    if (holder.type === 'root') {
      found.push(...(named as object[] as VariableDeclaration[]).filter(({ global }) => global));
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

/**
 * Gives the name of a variable declaration as the file writes it.
 *
 * @param decl - A variable declaration
 * @returns The text before the colon, such as `$my_gap` or `config.$gap`
 *
 * @example
 * ```ts
 * writtenName(root.first); // '$my_gap' for `$my_gap : 1px`
 * ```
 */
export function writtenName(decl: Declaration): string {
  return /^(?:\\.|[^\\:\s/])*/.exec(nodeText(decl))![0];
}

/** The at-rules that repeat their block. */
const LOOP = /^(?:each|for|while)$/;

/** The variables of `sass:math`, which `as *` brings. */
const MATH_VARIABLES = /^\$(?:e|pi|epsilon|(?:max|min)-number|(?:max|min)-safe-integer)$/;

/**
 * Prepares the question whether a variable can have a value above its declaration. `!default` keeps
 * that value.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that gives `true` when an assignment, a parameter, a loop or another file can
 * give the variable a value first
 *
 * @example
 * ```ts
 * // $gap: 1px
 * // $gap: 2px
 * const canHaveValue = oldValueReader(root);
 * canHaveValue(root.first); // false
 * canHaveValue(root.last); // true
 * ```
 */
export function oldValueReader(root: Root): (decl: Declaration) => boolean {
  const modules = loadedModules(root);
  const hasOther = modules.unnamespaced.some((url) => !url.startsWith('sass:'));
  const hasMath = modules.unnamespaced.includes('sass:math');
  const imports = sassImports(root) as Node[];
  const sameName = new Map<string, Declaration[]>();
  root.walkDecls(/^\$/, (decl) => {
    const same = sameName.get(decl.prop);
    if (same) same.push(decl);
    else sameName.set(decl.prop, [decl]);
  });

  return (decl) => {
    // Sass can read the variable in its own value, so another file set it.
    if (variablesIn(decl.value).includes(sassName(decl.prop.slice(1)))) return true;
    if (hasOther || (hasMath && MATH_VARIABLES.test(decl.prop))) return true;
    const same = sameName.get(decl.prop)!;
    /** The place up to which the file has run when Sass reads the variable. */
    let reached = decl.source!.start!.offset;
    let child: Node = decl;
    while (child.parent) {
      const block = child.parent as Node;
      const name = block.type === 'atrule' ? (block as AtRule).name : '';
      // A loop has one scope for all its turns, so a variable can have the value of the turn before.
      if (LOOP.test(name)) reached = block.source!.end!.offset;
      if (binds(block, decl.prop.slice(1))) return true;
      // A file can set a variable of the root from an `@import` in a rule too.
      if (imports.some((rule) => rule.source!.start!.offset < reached)) return true;
      for (const giver of same) {
        const { global } = giver as unknown as VariableDeclaration;
        const isHere = (global ? root : giver.parent) === block;
        if (isHere && giver.source!.start!.offset < reached) return true;
      }
      // A mixin or a function can run after each statement that follows it.
      if (/^(?:function|mixin)$/.test(name)) reached = Infinity;
      child = block;
    }
    return false;
  };
}
