/**
 * Rule: `sass/declaration-nested-properties`
 *
 * Require or disallow nested properties.
 *
 * @example
 * ```sass
 * // BAD with "never", GOOD with "always"
 * .card
 *   font:
 *     size: 12px
 *     weight: 700
 *
 * // GOOD with "never", BAD with "always"
 * .card
 *   font-size: 12px
 *   font-weight: 700
 * ```
 */
import type { ChildNode, Container, Declaration, Rule } from 'postcss';
import stylelint from 'stylelint';
import { hideQuoted } from '../../utils/raw-text.js';
import { isNestedProperty, isPlainCss, nodeText, rangeInNode } from '../../utils/source.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/declaration-nested-properties';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/declaration-nested-properties.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (property: string) => `Expected property "${property}" to be in a nested form`,
  rejected: (property: string) => `Unexpected nested property "${property}"`,
});

/** A property with a namespace: `font-size`. A vendor prefix and a custom property have none. */
const LONGHAND = /^([a-z\d]+)-[a-z][\w-]*$/i;

/** The name and the colon of a group, with interpolations and strings hidden. */
const GROUP_NAME = /^[^:/]*/;

/** A property that holds other properties, and its statements. */
interface Group {
  /** The declaration, or a rule in the tree of postcss-scss. */
  node: Declaration | Rule;
  /** The name as the file writes it. */
  name: string;
  /** `true` for a value after the colon. */
  hasValue: boolean;
  /** Each statement in the group, with no comment. */
  statements: ChildNode[];
}

/** Declarations of one namespace with no other statement between them. */
interface Run {
  /** The properties outside a group: `font-size`. */
  longhands: Declaration[];
  /** The groups, such as `font:` with `size` under it. */
  groups: Group[];
}

/**
 * Lists the statements in a node.
 *
 * @param node - A node of the tree
 * @returns The children that are no comment
 */
function statementsOf(node: ChildNode): ChildNode[] {
  const { nodes } = node as { nodes?: ChildNode[] };
  return Array.isArray(nodes) ? nodes.filter(({ type }) => type !== 'comment') : [];
}

/**
 * Reads a group of nested properties.
 *
 * @param node - A child of any kind
 * @returns The group, or `null` for another statement and for a property that holds only comments
 */
function groupOf(node: ChildNode): Group | null {
  if (node.type !== 'decl' && !isNestedProperty(node)) return null;
  const statements = statementsOf(node);
  if (statements.length === 0) return null;
  const text = nodeText(node);
  const name = text.slice(0, GROUP_NAME.exec(hideQuoted(text, '"'))![0].length).trimEnd();
  const hasValue = node.type === 'decl' && node.value !== '';
  return { node: node as Group['node'], name, hasValue, statements };
}

/**
 * Tells whether a statement declares a variable. In a group, the variable ends with the group.
 *
 * @param node - A child of a block
 * @returns `true` for `$gap: 1px`
 */
const isVariable = (node: ChildNode): boolean => node.type === 'decl' && node.prop.startsWith('$');

/**
 * Finds each statement that holds an `@include` or a `@content`, at any depth. What these write has
 * the name of the group in front, and only there.
 *
 * @param root - The tree
 * @returns The statements around them
 */
function aroundMixins(root: Container): Set<unknown> {
  const found = new Set<unknown>();
  root.walkAtRules(/^(?:include|content)$/, (atRule) => {
    let node: unknown = atRule.parent;
    while (node && !found.has(node)) {
      found.add(node);
      node = (node as ChildNode).parent;
    }
  });
  return found;
}

/**
 * Finds the declarations of each namespace in a block.
 *
 * @param statements - The children of the block that are no comment
 * @returns The runs of each namespace, in source order
 */
function runsOf(statements: readonly ChildNode[]): Iterable<Run[]> {
  const namespaces = new Map<string, Run[]>();
  let last: { namespace: string; run: Run } | null = null;

  /**
   * Gives the run that a declaration belongs to.
   *
   * @param namespace - `font` for `font-size`
   * @param isFirst - `true` for a value of the namespace itself, which starts a group
   * @returns The last run of that namespace, or a new one
   */
  const runFor = (namespace: string, isFirst: boolean): Run => {
    if (last?.namespace === namespace && !isFirst) return last.run;
    const run: Run = { longhands: [], groups: [] };
    last = { namespace, run };
    return run;
  };

  /**
   * Keeps a run that holds a part of a group.
   *
   * @param namespace - The name that the group gets
   * @param run - The declarations side by side
   */
  const keep = (namespace: string, run: Run): void => {
    const runs = namespaces.get(namespace);
    if (!runs) namespaces.set(namespace, [run]);
    else if (runs.at(-1) !== run) runs.push(run);
  };

  for (const node of statements) {
    const group = groupOf(node);
    if (group) {
      const run = runFor(group.name, group.hasValue);
      run.groups.push(group);
      keep(group.name, run);
      // A declaration that joins the group can read its variable.
      if (group.statements.some(isVariable)) last = null;
      continue;
    }
    const namespace = node.type === 'decl' && LONGHAND.exec(node.prop)?.[1];
    if (namespace) {
      const run = runFor(namespace, false);
      run.longhands.push(node as Declaration);
      keep(namespace, run);
    } else {
      last = null;
    }
  }
  return namespaces.values();
}

/**
 * Stylelint rule function for `sass/declaration-nested-properties`.
 *
 * @param primary - `"always"` or `"never"`
 * @param secondaryOptions - `except: ["only-of-namespace"]` turns `"always"` around for a lone one
 * @returns A PostCSS plugin callback that checks each block
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: ['always', 'never'] },
      { actual: secondaryOptions, possible: { except: ['only-of-namespace'] }, optional: true },
    );
    if (!validOptions || isPlainCss(root)) return;

    const { except = [] } = (secondaryOptions ?? {}) as { except?: string | string[] };
    const exceptOnly = [except].flat().includes('only-of-namespace');

    /**
     * Reports the name of a declaration.
     *
     * @param message - What the primary option asks for
     * @param node - The declaration with that name
     * @param name - Its name as the file writes it
     */
    const report = (message: typeof messages.expected, node: ChildNode, name: string): void => {
      utils.report({
        message,
        messageArgs: [name],
        node,
        ...rangeInNode(node, 0, name.length),
        result,
        ruleName,
      });
    };

    const holdsMixin = primary === 'never' ? aroundMixins(root) : new Set();

    /**
     * Reports each group of a block. A group with a variable of its own or with a mixin passes.
     *
     * @param statements - The statements of the block
     */
    const checkNever = (statements: readonly ChildNode[]): void => {
      for (const group of statements.map(groupOf)) {
        if (!group || holdsMixin.has(group.node) || group.statements.some(isVariable)) continue;
        report(messages.rejected, group.node, group.name);
      }
    };

    /**
     * Reports each declaration of a block that fits in one group with the others of its namespace.
     *
     * @param statements - The statements of the block
     */
    const checkAlways = (statements: readonly ChildNode[]): void => {
      for (const [run, ...others] of runsOf(statements)) {
        // One group changes the order of the declarations, and two groups are divided.
        if (others.length > 0) continue;
        const { longhands, groups } = run!;
        const inGroups = groups.flatMap(({ statements: nested }) => nested);
        if (exceptOnly && longhands.length + inGroups.length === 1) {
          const [group] = groups;
          if (group && inGroups[0]!.type !== 'atrule' && !isVariable(inGroups[0]!)) {
            report(messages.rejected, group.node, group.name);
          }
          continue;
        }
        for (const longhand of longhands) report(messages.expected, longhand, longhand.prop);
      }
    };

    const check = primary === 'always' ? checkAlways : checkNever;
    const open: Container[] = [root];
    while (open.length > 0) {
      const statements = statementsOf(open.pop() as unknown as ChildNode);
      check(statements);
      for (const node of statements) {
        if (Array.isArray((node as { nodes?: unknown }).nodes)) open.push(node as Container);
      }
    }
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
