/**
 * The setup of the README beside a config for SCSS. `stylelint-config-recommended-scss` and
 * `stylelint-config-standard-scss` turn on rules of stylelint-scss that stop the run on `.sass`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';
import { compile, sass1 } from '../dart-sass.js';
import { VALID_FILES } from './lint.js';

const root = resolve(import.meta.dirname, '../../..');
const BLOCK = readFileSync(resolve(root, 'README.md'), 'utf8')
  .split('```')
  .find((text) => /^js\n.*'stylelint-config-standard-scss'/s.test(text));

/** The config of the README. */
const setup = JSON.parse(
  JSON.stringify(
    runInNewContext(`(${/export default (\{.*\});/s.exec(BLOCK ?? '')?.[1]})`) as unknown,
  ),
) as stylelint.Config;

const casesDir = resolve(root, 'parity/cases');

/** The valid files, and each `.sass` file of the parity check. */
const FILES = [
  ...VALID_FILES,
  ...readdirSync(casesDir)
    .filter((file) => file.endsWith('.sass'))
    .map((file) => readFileSync(resolve(casesDir, file), 'utf8')),
];

/** A file with mistakes for rules of stylelint-scss and for core rules, and with edits. */
const SCSS = '$a:1px;\n$B_c: 2px;\n.a { top: 1px+$a; left: 0px; }\n.d { color: #FFFFFF; }\n';

/** A file with mistakes for core rules that both setups turn on, and with edits. */
const CSS = '/*a*/\n.a { left: 0px; }\n.d { colr: #FFFFFF; }\n';

/** The rows of the table in the README: a config for SCSS, and the config for the root. */
const PAIRS = [
  ...readFileSync(resolve(root, 'README.md'), 'utf8').matchAll(
    /^ +\| `(stylelint-config-\w+-scss)` +\| `([\w-]+)` +\|$/gm,
  ),
].map(([, scssConfig, rootConfig]) => [scssConfig!, rootConfig!] as const);

/**
 * Makes the config of the README, with a row of its table and this copy of the plugin.
 *
 * @param scssConfig - The config for SCSS
 * @param rootConfig - The config for the root
 * @returns The setup, for a run in this repository
 */
function configWith(scssConfig: string, rootConfig: string): stylelint.Config {
  const [scss, sass] = setup.overrides!;
  return {
    ...setup,
    extends: [rootConfig],
    overrides: [
      { ...scss!, extends: [scssConfig] },
      {
        ...sass!,
        customSyntax,
        extends: [{ plugins: ['./src/index.ts'], rules: recommended.rules }],
      },
    ],
  };
}

/**
 * Lints a file.
 *
 * @param code - The source
 * @param file - The name of the file
 * @param config - The setup to run
 * @param computeEditInfo - `true` in an editor, which asks for the edit of each report
 * @returns The problems, sorted by their place
 */
async function lint(
  code: string,
  file: string,
  config: stylelint.Config,
  computeEditInfo = false,
): Promise<stylelint.Warning[]> {
  const { results } = await stylelint.lint({
    code,
    codeFilename: resolve('src', file),
    config,
    computeEditInfo,
  });
  // The order of the reports follows the order of the rules in the config.
  const key = ({ line, column, text }: stylelint.Warning) => `${line}:${column} ${text}`;
  return results[0]!.warnings.toSorted((a, b) => key(a).localeCompare(key(b)));
}

describe('the README setup beside a config for SCSS', () => {
  it('gives .scss files the config for SCSS, and .sass files the plugin', () => {
    const name = '@theagenticengineer/stylelint-sass';
    expect(setup).toEqual({
      extends: ['stylelint-config-standard'],
      overrides: [
        {
          files: ['**/*.scss'],
          extends: ['stylelint-config-standard-scss'],
          rules: { 'scss/dollar-variable-pattern': null },
        },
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

  it('has the two configs for SCSS in its table, and the block as its first row', () => {
    expect(PAIRS).toEqual([
      ['stylelint-config-standard-scss', 'stylelint-config-standard'],
      ['stylelint-config-recommended-scss', 'stylelint-config-recommended'],
    ]);
  });

  it('installs the two configs of the block', () => {
    const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
    const line = /npm install --save-dev (stylelint-config-.+)/.exec(readme)?.[1];
    expect(line?.split(' ').sort()).toEqual([...PAIRS[0]!].sort());
  });

  describe.each(PAIRS)('%s with %s', (scssConfig, rootConfig) => {
    const config = configWith(scssConfig, rootConfig);
    const own = setup.overrides![0]!.rules!;

    it.each([false, true])(
      'reads each .sass file with no scss/* report (computeEditInfo: %s)',
      async (computeEditInfo) => {
        const broken: string[] = [];
        for (const code of FILES) {
          const rules = (await lint(code, 'a.sass', config, computeEditInfo)).map((w) => w.rule);
          expect(rules.filter((rule) => rule.startsWith('scss/'))).toEqual([]);
          if (rules.includes('CssSyntaxError')) broken.push(code);
        }
        // Sass itself stops at each one.
        expect(broken.filter((code) => !compile(sass1, code).error)).toEqual([]);
        expect(broken.length).toBeLessThan(FILES.length / 10);
      },
      60_000,
    );

    it.each([
      ['.scss', 'a.scss', SCSS],
      ['.css', 'a.css', CSS],
    ])('gives a %s file the reports and the edits of the old setup', async (_name, file, code) => {
      const old = { extends: [scssConfig], rules: { ...own } };
      const warnings = await lint(code, file, config, true);
      expect(warnings).toEqual(await lint(code, file, old, true));
      expect(warnings.some(({ fix }) => fix)).toBe(rootConfig === 'stylelint-config-standard');
    });

    it('stops the run on .sass from the root of the config', async () => {
      await expect(
        lint('.a\n  top: 1px\n', 'a.sass', { ...config, extends: [scssConfig] }),
      ).rejects.toThrow("reading 'length'");
    });

    it('gives an unknown rule for a scss/* rule at the root', async () => {
      const moved = { ...config, rules: { ...own } };
      for (const [file, code] of [
        ['a.sass', '.a\n  top: 1px\n'],
        ['a.css', '.a {\n  top: 1px;\n}\n'],
      ] as const) {
        const [name] = Object.keys(own);
        expect((await lint(code, file, moved)).map(({ rule }) => rule)).toContain(name);
        expect((await lint(code, file, config)).map(({ rule }) => rule)).not.toContain(name);
      }
    });
  });

  it('accepts empty rules at the root, and no root without rules', async () => {
    const { overrides } = configWith(...PAIRS[0]!);
    const code = '.a\n  top: 1px\n';
    expect(await lint(code, 'a.sass', { rules: {}, overrides: overrides! })).toEqual([]);
    await expect(lint(code, 'a.sass', { overrides: overrides! })).rejects.toThrow('No rules found');
    const rootRules = await lint(SCSS, 'a.scss', { rules: {}, overrides: overrides! });
    expect(rootRules).toEqual(await lint(SCSS, 'a.scss', configWith(...PAIRS[0]!)));
  });
});
