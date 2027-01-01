/**
 * The edits that an editor asks for with `computeEditInfo: true`. sass-parser writes a node as SCSS,
 * so an edit can break a `.sass` file, and some fixes stop the run.
 */
import { createRequire } from 'node:module';
import postcss, { type Root, type Syntax } from 'postcss';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin from '../index.js';
import recommended from '../recommended.js';
import customSyntax from '../syntax.js';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as Syntax;

/** A file with a report of each fixable core rule below. */
const SASS = '@import "a.css"\n.b:before\n  top: 0px\n.c\n  top: 1px\n';

/** Fixable core rules. The fix of the first two stops the run on `.sass`. */
const FIXABLE = {
  'import-notation': 'url',
  'rule-empty-line-before': 'always',
  'selector-pseudo-element-colon-notation': 'double',
  'length-zero-no-unit': true,
};

/**
 * Lints a text in an editor.
 *
 * @param code - The text
 * @param config - Settings to add
 * @returns The line and the rule of each report, and the rules that give an edit
 */
async function lint(code: string, config: stylelint.Config) {
  const { results } = await stylelint.lint({
    code,
    computeEditInfo: true,
    config: { customSyntax, plugins: ['./src/index.ts'], ...config },
  });
  const { warnings } = results[0]!;
  return {
    reports: warnings.map(({ line, rule }) => `${line} ${rule}`),
    edits: warnings.filter(({ fix }) => fix).map(({ rule }) => rule),
  };
}

const REPORTS = [
  '1 import-notation',
  '2 rule-empty-line-before',
  '2 selector-pseudo-element-colon-notation',
  '3 length-zero-no-unit',
  '4 rule-empty-line-before',
];

describe('the edits for an editor', () => {
  it.each(plugin.map(({ ruleName }) => ruleName))('go off with %s', async (ruleName) => {
    const setting = (recommended.rules as stylelint.Config['rules'])![ruleName] ?? true;
    const { reports, edits } = await lint(SASS, { rules: { ...FIXABLE, [ruleName]: setting } });
    expect(reports.filter((report) => !report.includes(ruleName)).sort()).toEqual(REPORTS);
    expect(edits).toEqual([]);
  });

  it('stop the run with no rule of the plugin', async () => {
    await expect(lint(SASS, { rules: FIXABLE })).rejects.toThrow();
  });

  it('stay for a .css file and a .scss file', async () => {
    const code = '.b:before { top: 0px; }\n';
    const rules = { ...FIXABLE, 'sass/no-debug': true };
    for (const syntax of [undefined, postcssScss]) {
      const { edits } = await lint(code, { customSyntax: syntax, rules } as stylelint.Config);
      expect(edits).not.toEqual([]);
    }
  });

  it('stay for the next file of the same config', async () => {
    const config = {
      plugins: ['./src/index.ts'],
      customSyntax: postcssHtml({ sass: customSyntax }),
      rules: { 'length-zero-no-unit': true, 'sass/no-debug': true },
    } as stylelint.Config;
    const css = '<style>\n.a { top: 0px; }\n</style>\n';
    const sass = '<style lang="sass">\n.b\n  top: 0px\n</style>\n';
    const rule = 'length-zero-no-unit';
    expect((await lint(sass, config)).edits).toEqual([]);
    expect(await lint(css, config)).toEqual({ reports: [`2 ${rule}`], edits: [rule] });
    // Stylelint holds one option for the whole file.
    expect(await lint(css + sass, config)).toEqual({
      reports: [`2 ${rule}`, `6 ${rule}`],
      edits: [],
    });
    expect(config).not.toHaveProperty('computeEditInfo');
  });

  it('stay for the next text of the same PostCSS processor', async () => {
    const config = {
      plugins: ['./src/index.ts'],
      rules: { 'length-zero-no-unit': true, 'sass/no-debug': true },
    };
    const processor = postcss([stylelint({ computeEditInfo: true, config })]);
    const syntax = postcssHtml({ sass: customSyntax });
    const edits = async (code: string) => {
      const result = await processor.process(code, { from: undefined, syntax });
      return (result.messages as stylelint.PostcssResult['messages']).map(({ fix }) =>
        Boolean(fix),
      );
    };
    expect(await edits('<style lang="sass">\n.b\n  top: 0px\n</style>\n')).toEqual([false]);
    expect(await edits('<style>\n.a { top: 0px; }\n</style>\n')).toEqual([true]);
  });

  it('go off before a fixable rule of the plugin reads the file', async () => {
    const rules = { 'sass/selector-no-redundant-nesting-selector': true } as const;
    const syntax = postcssHtml({ sass: customSyntax, scss: postcssScss });
    const scss = '<style lang="scss">\n.a {\n  & .c { top: 1px; }\n}\n</style>\n';
    const sass = '<style lang="sass">\n.a\n  & .c\n    top: 1px\n</style>\n';
    const edited = async (code: string, customSyntax: Syntax) => {
      const { reports, edits } = await lint(code, { customSyntax, rules } as stylelint.Config);
      return [reports.length, edits.length];
    };
    expect(await edited('.a\n  & .c\n    top: 1px\n', customSyntax)).toEqual([1, 0]);
    expect(await edited(scss, syntax)).toEqual([1, 1]);
    for (const code of [scss + sass, sass + scss])
      expect(await edited(code, syntax)).toEqual([2, 0]);
  });

  it.each([
    ['.sass', '@debug "a"\n', customSyntax],
    ['.css', '@debug "a";\n', undefined],
  ])('let another plugin run a rule on a %s file', async (_name, code, syntax) => {
    const ruleName = 'other/no-debug';
    const found: string[] = [];
    const rule = ((): stylelint.RuleBase => async (root, result) => {
      await stylelint.utils.checkAgainstRule(
        { ruleName: 'sass/no-debug', ruleSettings: [true], root: root as Root, result },
        ({ text }) => found.push(text),
      );
    }) as unknown as stylelint.Rule;
    Object.assign(rule, { ruleName, messages: {}, meta: { url: '' } });
    const plugins = [stylelint.createPlugin(ruleName, rule), './src/index.ts'];
    const config = { customSyntax: syntax, plugins, rules: { [ruleName]: true } };
    await lint(code, config as stylelint.Config);
    expect(found).toEqual([expect.stringContaining('sass/no-debug')]);
  });

  it('leave the other settings of the config as they are', async () => {
    const rules = { 'length-zero-no-unit': true, 'sass/no-debug': true };
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0px // stylelint-disable-line\n',
      computeEditInfo: true,
      config: { customSyntax, plugins: ['./src/index.ts'], rules, ignoreDisables: true },
    });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual(['length-zero-no-unit']);
  });

  it('keep the metadata of each rule', () => {
    for (const { ruleName, rule } of plugin as { ruleName: string; rule: stylelint.Rule }[]) {
      expect(rule.ruleName).toBe(ruleName);
      expect(rule.meta?.url).toContain(ruleName.slice('sass/'.length));
      expect(rule.messages).toBeTypeOf('object');
    }
  });

  it('stay for a rule of another plugin that the config names first', async () => {
    const ruleName = 'other/no-top';
    const rule = ((): stylelint.RuleBase => (root, result) => {
      root.walkDecls('top', (node) => {
        const fix = { apply: () => node.remove(), node };
        stylelint.utils.report({ message: 'No top', node, result, ruleName, fix });
      });
    }) as unknown as stylelint.Rule;
    Object.assign(rule, { ruleName, messages: {}, meta: { url: '', fixable: true } });
    const plugins = [stylelint.createPlugin(ruleName, rule), './src/index.ts'];
    const code = '.a\n  top: 1px\n';
    const first = { [ruleName]: true, 'sass/no-debug': true };
    const second = { 'sass/no-debug': true, [ruleName]: true };
    expect((await lint(code, { plugins, rules: first })).edits).toEqual([ruleName]);
    expect(await lint(code, { plugins, rules: second })).toEqual({
      reports: [`2 ${ruleName}`],
      edits: [],
    });
  });

  it('leave the error of --fix as it is', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { 'sass/no-debug': true } };
    await expect(stylelint.lint({ code: SASS, fix: true, config })).rejects.toThrow(
      'cannot write the indented syntax',
    );
  });
});
