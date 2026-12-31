/**
 * Rule: `sass/no-duplicate-dollar-variables`
 *
 * Disallow duplicate `$variable` declarations within the same scope.
 * Duplicate declarations silently override earlier values, making
 * the final value unpredictable and the code confusing.
 *
 * @example
 * ```sass
 * // BAD — $color declared twice in the same scope
 * $color: red
 * $color: blue
 *
 * // GOOD — unique variable names
 * $color-primary: red
 * $color-secondary: blue
 * ```
 */
import stylelint from 'stylelint';
import type { AtRule, ChildNode, Declaration, Node } from 'postcss';
import { Scopes } from '../../utils/scopes.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/no-duplicate-dollar-variables';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/no-duplicate-dollar-variables.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  rejected: (variable: string) => `Unexpected duplicate variable declaration '${variable}'`,
});

/** What sass-parser gives to a variable, beside the PostCSS fields. */
interface VariableDeclaration extends Declaration {
  /** `true` with `!default`. PostCSS leaves the flag in the value. */
  guarded?: boolean;
  /** `true` with `!global`. */
  global: boolean;
}

/**
 * Checks whether a node is inside an `@if` / `@else` chain.
 *
 * @param node - The PostCSS node to check
 * @returns `true` if the node is inside an `@if` or `@else` at-rule
 */
function isInsideIfElse(node: ChildNode): boolean {
  let parent = node.parent;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule') {
      const name = (parent as AtRule).name;
      if (name === 'if' || name === 'else') return true;
    }
    parent = (parent as ChildNode).parent;
  }
  return false;
}

/**
 * Checks whether a node is inside any at-rule.
 *
 * @param node - The PostCSS node to check
 * @returns `true` if the node is inside an at-rule
 */
function isInsideAtRule(node: ChildNode): boolean {
  let parent = node.parent;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule') return true;
    parent = (parent as ChildNode).parent;
  }
  return false;
}

/**
 * Tells whether a block writes the root variables, also with no `!global`. Sass does so in `@if`,
 * `@else`, `@each`, `@for` and `@while` when no other block stands around them.
 *
 * @param node - A declaration in a block
 * @returns `true` when only control flow stands between the node and the root
 */
function sharesRoot(node: Node): boolean {
  const { parent } = node;
  if (parent?.type !== 'atrule') return parent?.type === 'root';
  return /^(?:if|else|each|for|while)$/.test((parent as AtRule).name) && sharesRoot(parent);
}

interface SecondaryOptions {
  ignoreDefaults?: boolean;
  ignoreInside?: string[];
  nestedScopes?: boolean;
}

/**
 * Stylelint rule function for `sass/no-duplicate-dollar-variables`.
 *
 * Walks all declarations starting with `$` and tracks the variable names of each scope (parent
 * node). Reports duplicates within the same scope. `!global` in a block writes another variable than
 * a local one of the same name. With `nestedScopes` it counts for the root, and a variable that a
 * scope around it holds is reported too.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - Optional secondary options
 * @returns A PostCSS plugin callback
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary },
      {
        actual: secondaryOptions,
        possible: {
          ignoreDefaults: [true, false],
          ignoreInside: ['at-rule', 'if-else'],
          nestedScopes: [true, false],
        },
        optional: true,
      },
    );
    if (!validOptions) return;

    const opts = (secondaryOptions ?? {}) as SecondaryOptions;
    const ignoreDefaults = opts.ignoreDefaults === true;
    const ignoreInside = opts.ignoreInside ?? [];

    const { nestedScopes } = opts;
    const scopes = new Scopes(nestedScopes);

    root.walkDecls((decl) => {
      const prop = decl.prop;
      if (!prop.startsWith('$')) return;
      const { global, guarded = decl.value.includes('!default') } = decl as VariableDeclaration;

      // Check ignoreInside options
      if (ignoreInside.includes('if-else') && isInsideIfElse(decl)) return;
      if (ignoreInside.includes('at-rule') && isInsideAtRule(decl)) return;

      // Check ignoreDefaults
      if (ignoreDefaults && guarded) return;

      const writesRoot = global && decl.parent !== root;
      // A block writes a root variable with `!global` on purpose, so by default only a second write
      // of the same block repeats it.
      const known =
        writesRoot && !nestedScopes
          ? scopes.declare(sharesRoot(decl) ? prop : `${prop} !global`, decl.parent!)
          : scopes.declare(prop, writesRoot ? root : decl.parent!);
      // `!default !global` in a block keeps the value of the root variable.
      if (known && !(writesRoot && guarded)) {
        utils.report({
          message: messages.rejected(prop),
          node: decl,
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
