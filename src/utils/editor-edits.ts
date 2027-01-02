/**
 * The edits that an editor asks for, turned off for a Sass file.
 *
 * With `computeEditInfo: true`, Stylelint applies the fix of a report to the tree and writes the node
 * before and after it. sass-parser writes a node as SCSS, and some fixes stop on its nodes, so the
 * edit can break the file or end the run.
 */
import type { Document, Root } from 'postcss';
import type stylelint from 'stylelint';

/** What sass-parser adds to a root. */
type MaybeSass = Root & { sassType?: string };

/**
 * Turns the edits off for the run on one file, when the file holds Sass.
 *
 * Stylelint starts the rules of plugins before its own ones, so no core rule gives an edit first. The
 * config object belongs to other files too, so the run on this file gets a copy.
 *
 * sass-parser marks the root of each of its syntaxes in the same way. So a `.scss` file that it reads
 * without `/syntax` gets no edit either.
 *
 * @param root - The root that the rule reads
 * @param result - The result of the run, with the root of the file, or its `<style>` blocks. It has no
 * root when another plugin runs the rule with `checkAgainstRule`.
 *
 * @example
 * ```ts
 * stopEdits(root, result);
 * result.stylelint.config.computeEditInfo; // false
 * ```
 */
function stopEdits(root: Root, result: stylelint.PostcssResult): void {
  const { config } = result.stylelint;
  if (!config?.computeEditInfo) return;
  const file = (result.root as Document | Root | undefined) ?? root;
  const roots = (file.type === 'document' ? file.nodes : [file]) as MaybeSass[];
  if (!roots.some(({ sassType }) => sassType)) return;
  result.stylelint.config = { ...config, computeEditInfo: false };
}

/**
 * Makes a rule turn the edits off on a Sass file, before it reads the file.
 *
 * @param plugin - A plugin of one rule
 * @returns A plugin of the same name, with the messages and the metadata of the rule
 *
 * @example
 * ```ts
 * withoutEdits(createPlugin('sass/no-debug', ruleFunction)).ruleName; // 'sass/no-debug'
 * ```
 */
export function withoutEdits(plugin: stylelint.Plugin): stylelint.Plugin {
  const { ruleName, rule } = plugin as { ruleName: string; rule: stylelint.Rule };
  const wrapped = (...args: Parameters<stylelint.Rule>): ReturnType<stylelint.Rule> => {
    const check = rule(...args);
    return (root, result) => {
      stopEdits(root, result);
      return check(root, result);
    };
  };
  return { ruleName, rule: Object.assign(wrapped, rule) as stylelint.Rule };
}
