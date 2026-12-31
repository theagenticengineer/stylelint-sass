import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';
import { lintSass, SASS_CONSTRUCTS } from './lint.js';

/**
 * Valid `.sass`. The first file holds the constructs of the tests of each core rule. Each other file
 * stops a rule that no other file stops, with the four longhands and with the keyframe.
 */
const FILES = [
  SASS_CONSTRUCTS,
  '$a: 1px !default\n$m: (b: 1, c: 2) !important\n=d($x)\n  left: $x\n@function e($x)\n  @return $x\n' +
    '.f\n  color: red !important\n  --g: 1\n  margin: 1px 2px\n  font: 12px/1 serif\n' +
    '  font-family: Arial, serif\n  grid-template-areas: "h i"\n  background: url("j.png")\n' +
    '  border:\n    top: 1px solid\n  #{$a}-k: calc(1px + $a)\n  +d(1px)\n' +
    '  margin-top: 1px\n  margin-right: 2px\n  margin-bottom: 3px\n  margin-left: 4px\n',
  '@keyframes l\n  from\n    top: 0 !important\n  50%\n    top: $a\n  to\n    --g: 1px\n',
];

/** Options that make a core rule run. Each rule takes the first one that it accepts. */
const OPTIONS: unknown[] = [
  true,
  ...['always', 'never', 'lower', 'upper', 'short', 'modern', 'double', 'context', 'string'],
  ...['numeric', 'percentage', 'single', 'with-alpha', 'always-unless-keyword', 'angle'],
  ...['flow-relative', 'implicit', '0,2,0', 'complex'],
  1,
  ['x'],
  {},
  { '/x/': ['y'] },
];

/**
 * Runs one core rule on each file.
 *
 * @param name - The core rule
 * @returns `ok`, the message of the error that stops the rule, or `no option` when the rule accepts
 * no option of the list
 *
 * @example
 * ```ts
 * await run('annotation-no-unknown'); // 'Not yet implemented'
 * ```
 */
async function run(name: string): Promise<string> {
  for (const option of OPTIONS) {
    try {
      const { invalidOptions } = await lintSass(FILES[0]!, { [name]: option });
      if (invalidOptions.length > 0) continue;
      for (const code of FILES.slice(1)) await lintSass(code, { [name]: option });
      return 'ok';
    } catch (error) {
      return (error as Error).message;
    }
  }
  return 'no option';
}

describe('each core rule on valid .sass', () => {
  it('runs, or is off in recommended', async () => {
    const stopped: Record<string, string> = {};
    for (const name of Object.keys(stylelint.rules)) {
      const answer = await run(name);
      expect.soft(answer, `Add an option of ${name} to OPTIONS`).not.toBe('no option');
      if (answer !== 'ok' && answer !== 'no option') stopped[name] = answer;
    }
    for (const name of Object.keys(stopped)) {
      expect.soft(recommended.rules).toHaveProperty([name], null);
    }
    // Five rules read `Declaration.important`, which sass-parser has yet to build. One rule knows
    // the comments of CSS alone.
    expect(stopped).toEqual({
      'annotation-no-unknown': 'Not yet implemented',
      'comment-whitespace-inside': expect.stringContaining('Invalid comment: "// Sass constructs'),
      'declaration-block-no-duplicate-properties': 'Not yet implemented',
      'declaration-block-no-redundant-longhand-properties': 'Not yet implemented',
      'declaration-no-important': 'Not yet implemented',
      'keyframe-declaration-no-important': 'Not yet implemented',
    });
  }, 60_000);
});

describe('the README setup beside stylelint-config-standard', () => {
  const README = readFileSync(resolve(import.meta.dirname, '../../../README.md'), 'utf8');
  const BLOCK = README.split('```').find((text) =>
    /^js\n.*'stylelint-config-standard'/s.test(text),
  );
  /** The config of the README. */
  const setup = runInNewContext(
    `(${/export default (\{.*\});/s.exec(BLOCK ?? '')?.[1]})`,
  ) as stylelint.Config;
  const override = setup?.overrides?.[0];

  /**
   * Lints a file with the config of the README, and with this copy of the plugin in the override.
   *
   * @param code - The source
   * @param options - The options of the run
   * @param change - The part of the override that differs from the README
   * @param rules - The rules at the root of the config
   * @returns The rules that report, and the number of the edits
   */
  async function lint(
    code: string,
    options: Partial<stylelint.LinterOptions> = {},
    change: Partial<stylelint.Config> = {},
    rules: stylelint.Config['rules'] = {},
  ): Promise<{ rules: string[]; edits: number }> {
    const { results } = await stylelint.lint({
      code,
      codeFilename: resolve('src/test.sass'),
      ...options,
      config: {
        extends: [...(setup.extends as string[])],
        rules,
        overrides: [
          {
            files: [...(override!.files as string[])],
            computeEditInfo: override!.computeEditInfo!,
            customSyntax,
            extends: [{ plugins: ['./src/index.ts'], rules: recommended.rules }],
            rules: { ...override!.rules },
            ...change,
          },
        ],
      },
    });
    const { invalidOptionWarnings, parseErrors, warnings } = results[0]!;
    expect([...invalidOptionWarnings, ...parseErrors]).toEqual([]);
    return {
      rules: warnings.map(({ rule }) => rule),
      edits: warnings.filter(({ fix }) => fix).length,
    };
  }

  it('gives the syntax and the config of the plugin to .sass files', () => {
    const name = '@theagenticengineer/stylelint-sass';
    expect(JSON.parse(JSON.stringify(setup))).toEqual({
      extends: ['stylelint-config-standard'],
      overrides: [
        {
          files: ['**/*.sass'],
          customSyntax: `${name}/syntax`,
          extends: [`${name}/recommended`],
          computeEditInfo: false,
          rules: { 'declaration-no-important': null, 'sass/declaration-no-important': true },
        },
      ],
    });
  });

  it.each([
    ['a declaration', '.a\n  top: 1px\n'],
    ['a variable', '$a: 1px !default\n'],
    ['a custom property', '.a\n  --x: 1\n'],
    ['a // comment', '// a\n.b\n  top: 1px\n'],
    ['a keyframe', '@keyframes k\n  to\n    top: 1px\n'],
    ['two rules', '.a\n  top: 1px\n.b\n  top: 1px\n'],
    ['a comment after a declaration', '.a\n  top: 1px\n  // c\n  left: 1px\n'],
    ['an at-rule after a rule', '.a\n  top: 1px\n@media print\n  .b\n    top: 1px\n'],
    ['an @import', '@import "a.css"\n'],
    ...FILES.map((code, index) => [`file ${index + 1}`, code] as const),
  ])('reads %s, also in an editor', async (_name, code) => {
    const reports = await lint(code);
    expect(reports.rules).not.toContain('CssSyntaxError');
    // An editor asks for the edit of each report.
    expect(await lint(code, { computeEditInfo: true })).toEqual(reports);
  });

  it.each([
    ['two rules', '.a\n  top: 1px\n.b\n  top: 1px\n', 'cannot write the indented syntax'],
    ['an @import', '@import "a.css"\n', "params can't be overwritten"],
  ])('stops in an editor with computeEditInfo on, on %s', async (_name, code, error) => {
    const editor = { computeEditInfo: true };
    await expect(lint(code, editor, editor)).rejects.toThrow(error);
  });

  it('needs null in the override for a core rule that the root turns on', async () => {
    const root = { 'declaration-no-important': true };
    const code = '.a\n  top: 1px !important\n';
    const report = 'sass/declaration-no-important';
    expect((await lint(code, {}, {}, root)).rules).toContain(report);
    await expect(lint(code, {}, { rules: { [report]: true } }, root)).rejects.toThrow(
      'Not yet implemented',
    );
    const css = await lint(
      '.a { top: 1px !important }\n',
      { codeFilename: resolve('src/test.css') },
      {},
      root,
    );
    expect(css.rules).toContain('declaration-no-important');
  });

  it('needs a sass/* rule in the override, because a .css file has no plugin', async () => {
    const css = { codeFilename: resolve('src/test.css') };
    const rule = 'sass/declaration-no-important';
    const code = '.a { top: 1px }\n';
    expect((await lint(code, css)).rules).not.toContain(rule);
    expect((await lint(code, css, {}, { [rule]: null })).rules).toContain(rule);
  });

  it('keeps the reports and the edits of a .css file beside it', async () => {
    const found = await lint('/*a*/\n.b { top: 0px }\n.c { top: 1px }\n', {
      codeFilename: resolve('src/test.css'),
      computeEditInfo: true,
    });
    expect(found.rules).toContain('comment-whitespace-inside');
    expect(found.rules).toContain('length-zero-no-unit');
    expect(found.edits).toBeGreaterThan(0);
  });
});
