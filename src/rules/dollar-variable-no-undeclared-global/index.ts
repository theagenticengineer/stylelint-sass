/**
 * Rule: `sass/dollar-variable-no-undeclared-global`
 *
 * Disallow `!global` on a variable that the root of the file does not declare first. Dart Sass 2
 * stops there.
 *
 * @example
 * ```sass
 * // BAD
 * =dark
 *   $theme: dark !global
 *
 * // GOOD
 * $theme: light
 *
 * =dark
 *   $theme: dark !global
 * ```
 */
import type { ChildNode, Node, Root } from 'postcss';
import type { ImportRule, UseRule, VariableDeclaration } from 'sass-parser';
import stylelint from 'stylelint';
import { rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-no-undeclared-global';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-no-undeclared-global.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string) =>
    `Unexpected !global on '${variable}'. Declare '${variable}' at the root of the file first`,
  rejectedAtRoot: (variable: string) =>
    `Unexpected !global on '${variable}' at the root of the file. Remove '!global'`,
});

/** Finds the statement of the root that gives a file a variable. */
type DeclaredAt = (name: string) => number;

/**
 * Tells whether a statement of the root brings variables with no namespace from a file that the
 * rule cannot read.
 *
 * @param node - A statement of the root
 * @returns `true` for `as *` on a module of a project, and for `@import` of a Sass file
 */
function bringsVariables(node: ChildNode): boolean {
  const { namespace, useUrl } = node as object as Partial<UseRule>;
  const { imports } = node as object as Partial<ImportRule>;
  if (namespace === null) return !useUrl!.startsWith('sass:');
  return Boolean(imports?.nodes.some(({ sassType }) => sassType === 'dynamic-import'));
}

/**
 * Reads the variables of the root. A variable of `@if` or of a loop belongs to that block.
 *
 * @param root - The root of the sass-parser tree
 * @returns A function that gives the index of the first statement that can declare a name, or
 * `Infinity` for an unknown name
 */
function declarationsOf(root: Root): DeclaredAt {
  const declared = new Map<string, number>();
  let foreign = Infinity;
  root.nodes.forEach((node, index) => {
    if (bringsVariables(node)) foreign = Math.min(foreign, index);
    if (node.type !== 'decl' || (node as object as VariableDeclaration).global) return;
    // sass-parser writes the name with `-` for each `_`.
    if (!declared.has(node.prop)) declared.set(node.prop, index);
  });
  return (name) => Math.min(declared.get(name) ?? Infinity, foreign);
}

/**
 * Finds the statement of the root that runs a declaration.
 *
 * @param decl - A variable declaration
 * @returns Its index in the root, or `Infinity` in a mixin or a function, which can run later
 */
function runsAt(decl: Node): number {
  let node = decl;
  let later = false;
  while (node.parent && node.parent.type !== 'root') {
    node = node.parent as Node;
    if (/^(?:mixin|function)-rule$/.test((node as { sassType?: string }).sassType ?? '')) {
      later = true;
    }
  }
  return later ? Infinity : (node.parent as Root).index(node as ChildNode);
}

/**
 * Stylelint rule function for `sass/dollar-variable-no-undeclared-global`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @returns A PostCSS plugin callback that reads each variable with `!global`
 */
const ruleFunction: stylelint.Rule = (primary) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(result, ruleName, { actual: primary });
    if (!validOptions) return;

    const declaredAt = declarationsOf(root);
    root.walkDecls((node) => {
      if (!(node as object as VariableDeclaration).global) return;
      if (declaredAt(node.prop) < runsAt(node)) return;
      // In a block of the root, such as `@if`, a variable with no flag belongs to the block.
      const isAtRoot = node.parent!.type === 'root';
      utils.report({
        message: isAtRoot ? messages.rejectedAtRoot(node.prop) : messages.rejected(node.prop),
        node,
        ...rangeInNode(node, 0, node.prop.length),
        result,
        ruleName,
      });
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
