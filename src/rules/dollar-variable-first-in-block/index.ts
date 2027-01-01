/**
 * Rule: `sass/dollar-variable-first-in-block`
 *
 * Require the variables of a block above its other statements.
 *
 * @example
 * ```sass
 * // BAD
 * .card
 *   color: red
 *   $gap: 1px
 *   padding: $gap
 *
 * // GOOD
 * .card
 *   $gap: 1px
 *   color: red
 *   padding: $gap
 * ```
 */
import type { AtRule, ChildNode, Container } from 'postcss';
import stylelint from 'stylelint';
import { rangeInNode } from '../../utils/source.js';
import { isOwnVariable, moveReader } from '../../utils/variable-effects.js';
import { writtenName } from '../../utils/variable-values.js';

const { createPlugin, utils } = stylelint;

/**
 * Fully qualified rule name including the plugin namespace.
 */
const ruleName = 'sass/dollar-variable-first-in-block';

/**
 * Rule metadata for documentation linking.
 */
const meta = {
  url: 'https://github.com/theagenticengineer/stylelint-sass/blob/main/docs/rules/dollar-variable-first-in-block.md',
};

/**
 * Diagnostic messages produced by this rule.
 */
const messages = utils.ruleMessages(ruleName, {
  expected: (variable: string) => `Expected '${variable}' at the top of its block`,
});

/** The at-rules of each word of `except`. */
const EXCEPT = {
  'at-rule': /^/,
  function: /^function$/,
  mixin: /^mixin$/,
  'if-else': /^(?:if|else)$/,
  loops: /^(?:each|for|while)$/,
};

/** The secondary options. */
interface Options {
  /** The statements that can stand above the variables. */
  ignore?: string | string[];
  /** The blocks that the rule leaves out. */
  except?: string | string[];
}

/**
 * Tells whether the options leave a block out.
 *
 * @param block - The root, or a statement with a block
 * @param except - The words of `except`
 * @returns `true` for the root with `"root"`, and for an at-rule of one of the words
 */
function isLeftOut(block: Container, except: readonly (string | undefined)[]): boolean {
  if (block.type === 'root') return except.includes('root');
  if (block.type !== 'atrule') return false;
  const { name } = block as AtRule;
  return Object.entries(EXCEPT).some(([word, names]) => except.includes(word) && names.test(name));
}

/**
 * Stylelint rule function for `sass/dollar-variable-first-in-block`.
 *
 * @param primary - The primary option (boolean `true` to enable)
 * @param secondaryOptions - `ignore` for the statements that can stand above, and `except` for the
 * blocks to leave out
 * @returns A PostCSS plugin callback that reads each block
 */
const ruleFunction: stylelint.Rule = (primary, secondaryOptions) => {
  return async (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      { actual: primary, possible: [true] },
      {
        actual: secondaryOptions,
        possible: { ignore: ['comments', 'imports'], except: ['root', ...Object.keys(EXCEPT)] },
        optional: true,
      },
    );
    if (!validOptions) return;

    const options = (secondaryOptions ?? {}) as Options;
    const ignore = [options.ignore].flat();
    const except = [options.except].flat();
    const canMoveAbove = await moveReader(root, result, ruleName);

    /**
     * Tells whether a statement can stand above the variables.
     *
     * @param node - A statement of a block
     * @returns `true` for a variable, and for a statement that `ignore` names
     */
    const isAllowed = (node: ChildNode): boolean => {
      if (isOwnVariable(node)) return true;
      if (node.type === 'comment') return ignore.includes('comments');
      const isLoad = node.type === 'atrule' && /^(?:forward|import|use)$/.test(node.name);
      return isLoad && ignore.includes('imports');
    };

    /**
     * Checks the variables of one block.
     *
     * @param block - The root, or a statement with a block
     */
    const checkBlock = (block: Container): void => {
      if (isLeftOut(block, except)) return;
      const nodes = block.nodes as ChildNode[];
      const top = nodes.findIndex((node) => !isAllowed(node));
      if (top === -1) return;
      const above: ChildNode[] = [];
      for (const node of nodes.slice(top)) {
        if (!isOwnVariable(node) || !canMoveAbove(node, above)) {
          above.push(node);
          continue;
        }
        const written = writtenName(node);
        utils.report({
          message: messages.expected,
          messageArgs: [written],
          node,
          ...rangeInNode(node, 0, written.length),
          result,
          ruleName,
        });
      }
    };
    checkBlock(root);
    root.walk((node) => {
      if ((node as Partial<Container>).nodes) checkBlock(node as Container);
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default createPlugin(ruleName, ruleFunction);
