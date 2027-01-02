import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import plugin from '../index.js';
import recommended from '../recommended.js';

const config = { customSyntax, plugins: ['./src/index.ts'], rules: recommended.rules };

// `& .b` and `1+2` have fixable reports in recommended, and `0px` has a fixable core report.
const FIXABLE = '.a\n  & .b\n    width: 1+2\n    margin: 0px\n';
const CLEAN = '.a\n  .b\n    color: $c\n';

const NO_FIX = /cannot write the indented syntax.*Run Stylelint on \.sass files without --fix/s;

// sass-parser stringifies every root as SCSS, and with `fix` on Stylelint writes that text over
// the file (#146). The `/syntax` entry stops the run before the write.
describe('stylelint --fix on .sass', () => {
  let folder = '';

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'stylelint-sass-fix-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it.each([
    ['with fixable problems', FIXABLE],
    ['with no problem', CLEAN],
    ['with a syntax that only .sass accepts', '=box($w)\n  width: $w\n.a\n  +box(1px)\n'],
  ])('leaves a file %s byte-identical', async (_name, source) => {
    const file = join(folder, 'style.sass');
    writeFileSync(file, source);
    const before = readFileSync(file);

    await expect(stylelint.lint({ files: [file], fix: true, config })).rejects.toThrow(NO_FIX);

    expect(readFileSync(file).equals(before)).toBe(true);
  });

  it('leaves every file of the run byte-identical', async () => {
    const files = ['a.sass', 'b.sass'].map((name) => join(folder, name));
    for (const file of files) writeFileSync(file, FIXABLE);

    await expect(stylelint.lint({ files, fix: true, config })).rejects.toThrow(NO_FIX);

    for (const file of files) expect(readFileSync(file, 'utf8')).toBe(FIXABLE);
  });

  it('returns no SCSS as fixed code', async () => {
    await expect(stylelint.lint({ code: FIXABLE, fix: true, config })).rejects.toThrow(NO_FIX);
  });

  it('names the file in the error', async () => {
    const file = join(folder, 'named.sass');
    writeFileSync(file, CLEAN);
    await expect(stylelint.lint({ files: [file], fix: true, config })).rejects.toThrow(
      'named.sass',
    );
  });

  it('still reports the same problems without fix', async () => {
    const { results } = await stylelint.lint({ code: FIXABLE, config });
    expect(results[0]!.warnings.map(({ rule }) => rule).sort()).toEqual([
      'length-zero-no-unit',
      'sass/operator-no-unspaced',
      'sass/selector-no-redundant-nesting-selector',
    ]);
  });

  // An edit is the text of one node, and sass-parser writes a node as SCSS. So `recommended`
  // turns the fix of each fixable rule off: the report stays, and it carries no edit.
  describe('edits for an editor (computeEditInfo) under recommended', () => {
    it.each([
      [
        'a rule with a block',
        '.a\n  & .b\n    color: $c\n',
        'sass/selector-no-redundant-nesting-selector',
      ],
      ['@if with a block', '.a\n  @if $a==1\n    top: 0\n', 'sass/operator-no-unspaced'],
      ['a declaration before another one', '.a\n  margin: 0px\n  top: 0\n', 'length-zero-no-unit'],
      ['a declaration with a comment', '.a\n  margin: 0px // gap\n', 'length-zero-no-unit'],
      ['an include with arguments', '.a\n  +box($a+$b)\n', 'sass/operator-no-unspaced'],
      [
        'a redundant shorthand',
        '.a\n  margin: 1px 1px\n',
        'shorthand-property-no-redundant-values',
      ],
      // sass-parser throws "IncludeRule.params can't be overwritten" when a fix writes here.
      ['a zero length in an include', '.a\n  +box(0px)\n', 'length-zero-no-unit'],
    ])('reports %s and gives no edit', async (_name, code, rule) => {
      const { results } = await stylelint.lint({ code, computeEditInfo: true, config });
      const { warnings } = results[0]!;
      expect(warnings.map((warning) => warning.rule)).toContain(rule);
      expect(warnings.filter((warning) => warning.fix !== undefined)).toEqual([]);
    });
  });

  it('turns the fix off for every fixable rule of recommended', async () => {
    const pluginRules = new Map(plugin.map(({ ruleName, rule }) => [ruleName, rule]));
    const fixable: string[] = [];
    for (const [name, setting] of Object.entries(recommended.rules)) {
      // A rule that is off offers no edit.
      if (setting === null) continue;
      const rule =
        pluginRules.get(name) ?? (await stylelint.rules[name as keyof typeof stylelint.rules]);
      if (!rule?.meta?.fixable) continue;
      fixable.push(name);
      expect(setting, name).toEqual([
        expect.anything(),
        expect.objectContaining({ disableFix: true }),
      ]);
    }
    expect(fixable).toEqual(
      expect.arrayContaining([
        'length-zero-no-unit',
        'shorthand-property-no-redundant-values',
        'sass/operator-no-unspaced',
        'sass/selector-no-redundant-nesting-selector',
      ]),
    );
  });

  it('keeps every report when Stylelint runs as a PostCSS plugin with fix', async () => {
    const result = await postcss([stylelint({ fix: true, config })]).process(FIXABLE, {
      syntax: customSyntax,
      from: undefined,
    });
    expect(result.css).toBe(FIXABLE);
    expect(
      result
        .warnings()
        .map((warning) => (warning as unknown as { rule: string }).rule)
        .sort(),
    ).toEqual([
      'length-zero-no-unit',
      'sass/operator-no-unspaced',
      'sass/selector-no-redundant-nesting-selector',
    ]);
  });

  it('prints nothing on a file with an inline source map', async () => {
    const map = Buffer.from(
      JSON.stringify({ version: 3, sources: ['a.sass'], names: [], mappings: 'AAAA;AACA' }),
    ).toString('base64');
    const code = `.a\n  top: 0\n/*# sourceMappingURL=data:application/json;base64,${map} */\n`;
    const printed: string[] = [];
    const spies = (['log', 'warn', 'error'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        printed.push(args.join(' '));
      }),
    );
    try {
      await stylelint.lint({ code, codeFilename: join(folder, 'a.sass'), config });
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(printed).toEqual([]);
  });

  describe('with PostCSS alone, on a file with an inline source map', () => {
    const map = Buffer.from(
      JSON.stringify({ version: 3, sources: ['a.sass'], names: [], mappings: 'AAAA;AACA' }),
    ).toString('base64');
    const source = '.a\n  top: 0\n';
    const code = `${source}/*# sourceMappingURL=data:application/json;base64,${map} */\n`;

    it('writes one sourceMappingURL comment: the one that PostCSS adds', async () => {
      const result = await postcss([]).process(code, {
        syntax: customSyntax,
        from: 'a.sass',
        to: 'a.sass',
      });
      expect(result.css.match(/sourceMappingURL=/g)).toHaveLength(1);
      expect(result.css.startsWith(`${source}\n/*# sourceMappingURL=`)).toBe(true);
    });

    it('writes no sourceMappingURL comment with `map: false`, as PostCSS does on CSS', async () => {
      const result = await postcss([]).process(code, {
        syntax: customSyntax,
        from: 'a.sass',
        map: false,
      });
      expect(result.css).toBe(source);
    });

    it('keeps the comment of the source while the tree holds it', () => {
      const root = customSyntax.parse!(code, { from: 'a.sass' });
      expect(root.toString(customSyntax)).toBe(code);
    });
  });
});
