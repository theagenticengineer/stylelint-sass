import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

const RULE = 'sass/declaration-block-no-redundant-longhand-properties';

/**
 * Lints `.sass` source with the rule alone.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @returns The result of the file
 */
async function lint(code: string, options: unknown = true) {
  const result = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: options } },
  });
  return result.results[0]!;
}

/**
 * Lists the reports as `line:column-endLine:endColumn text`.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @returns One line per report
 */
async function reports(code: string, options: unknown = true): Promise<string[]> {
  const { warnings } = await lint(code, options);
  return warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../__tests__/fixtures', name), 'utf8');

const expected = (name: string) => `Expected shorthand property "${name}" (${RULE})`;

const FOUR =
  '.a\n  margin-top: 1px\n  margin-right: 2px\n  margin-bottom: 3px\n  margin-left: 4px\n';

describe('sass/declaration-block-no-redundant-longhand-properties', () => {
  describe('with the forms of a declaration', () => {
    it('reads declarations that end with a semicolon', async () => {
      expect(await reports(FOUR.replaceAll('px\n', 'px;\n'))).toEqual([
        `5:3-5:14 ${expected('margin')}`,
      ]);
    });

    it('names the shorthand of a nested property under @if', async () => {
      const code =
        '.a\n  margin:\n    @if $x\n      top: 1px\n      right: 2px\n      bottom: 3px\n      left: 4px\n';
      expect(await reports(code)).toEqual([`7:7-7:11 ${expected('margin')}`]);
    });

    it('names inset for four sides under @if with no nested property', async () => {
      const code = '.a\n  @if $x\n    top: 1px\n    right: 2px\n    bottom: 3px\n    left: 4px\n';
      expect(await reports(code)).toEqual([`6:5-6:9 ${expected('inset')}`]);
    });
  });

  describe('reports', () => {
    it('the last longhand property of a full set', async () => {
      expect(await reports(FOUR)).toEqual([`5:3-5:14 ${expected('margin')}`]);
    });

    it('a nested property that holds the full set', async () => {
      const code = '.a\n  margin:\n    top: 1px\n    right: 2px\n    bottom: 3px\n    left: 4px\n';
      expect(await reports(code)).toEqual([`6:5-6:9 ${expected('margin')}`]);
    });

    it('a set that is split between a nested property and full names', async () => {
      const code =
        '.a\n  margin:\n    top: 1px\n    right: 2px\n  margin-bottom: 3px\n  color: red\n  margin-left: 4px\n';
      expect(await reports(code)).toEqual([`7:3-7:14 ${expected('margin')}`]);
    });

    it('a set of Sass values', async () => {
      const code =
        '.a\n  margin-top: $a\n  margin-right: $b * 2\n  margin-bottom: m.$c\n  margin-left: f($d)\n';
      expect(await reports(code)).toEqual([`5:3-5:14 ${expected('margin')}`]);
    });

    it('a set where each declaration is !important', async () => {
      const code = FOUR.replaceAll('px\n', 'px !important\n');
      expect(await reports(code)).toEqual([`5:3-5:14 ${expected('margin')}`]);
    });

    it('a longhand property that repeats the value of its shorthand property', async () => {
      expect(await reports('.a\n  margin: 1px\n  margin-top: 1px\n')).toEqual([
        `3:3-3:13 Redundant longhand property "margin-top" after shorthand property "margin" (${RULE})`,
      ]);
    });

    it.each([
      ['a mixin', FOUR.replace('.a', '@mixin m')],
      ['the = shorthand', FOUR.replace('.a', '=m')],
      ['the content block of an include', FOUR.replace('.a', '@include m')],
      ['the content block of the + shorthand', FOUR.replace('.a', '+m')],
      ['@media', FOUR.replace('.a', '@media print')],
    ])('a full set inside %s', async (_name, code) => {
      expect(await reports(`.b\n${code.replace(/^/gm, '  ')}`.trimEnd() + '\n')).toHaveLength(1);
    });
  });

  describe('accepts', () => {
    it.each([
      [
        'three of the four sides',
        '.a\n  margin-top: 1px\n  margin-right: 2px\n  margin-bottom: 3px\n',
      ],
      ['a set where one declaration is !important', FOUR.replace('1px', '1px !important')],
      [
        'a set that is split between a block and its nested rule',
        '.a\n  margin-top: 1px\n  margin-right: 2px\n  .b\n    margin-bottom: 3px\n    margin-left: 4px\n',
      ],
      [
        'a set that is split between the branches of @if',
        '.a\n  @if $x\n    margin-top: 1px\n    margin-right: 2px\n  @else\n    margin-bottom: 3px\n    margin-left: 4px\n',
      ],
      [
        'a set with one interpolated name',
        '.a\n  margin-top: 1px\n  margin-right: 2px\n  margin-bottom: 3px\n  margin-#{$s}: 4px\n',
      ],
      ['a set with a keyword of the whole property', FOUR.replace('1px', 'inherit')],
    ])('%s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });
  });

  describe('options', () => {
    it('ignoreShorthands accepts the set of a named shorthand property', async () => {
      expect(await reports(FOUR, [true, { ignoreShorthands: ['margin'] }])).toEqual([]);
      expect(await reports(FOUR, [true, { ignoreShorthands: ['padding'] }])).toHaveLength(1);
    });

    it('ignoreLonghands leaves a named longhand property out of the set', async () => {
      const code = '.a\n  margin-top: 1px\n  margin-right: 2px\n  margin-bottom: 3px\n';
      expect(await reports(code, [true, { ignoreLonghands: ['margin-left'] }])).toHaveLength(1);
    });

    it('rejects an unknown secondary option', async () => {
      const { invalidOptionWarnings } = await lint('.a\n  color: red\n', [true, { nope: true }]);
      expect(invalidOptionWarnings).toHaveLength(1);
    });
  });

  it('leaves the file free of errors when an option accepts each set', async () => {
    expect((await lint(FOUR)).errored).toBe(true);
    expect((await lint(FOUR, [true, { ignoreShorthands: ['margin'] }])).errored).toBe(false);
  });

  it('is an opt-in rule, and the core rule is off in recommended', () => {
    expect(RULE in recommended.rules).toBe(false);
    expect(recommended.rules).toHaveProperty(
      'declaration-block-no-redundant-longhand-properties',
      null,
    );
  });

  describe('with the shared helpers of the CSS view', () => {
    let folder = '';

    beforeAll(() => {
      folder = mkdtempSync(resolve(import.meta.dirname, '../../__tests__/tmp-properties-run-'));
    });

    afterAll(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    it('keeps its error in the cache beside another rule on the view', async () => {
      const file = join(folder, 'own.sass');
      writeFileSync(file, FOUR);
      for (let run = 0; run < 2; run++) {
        const { errored, results } = await stylelint.lint({
          files: file,
          cache: true,
          cacheLocation: join(folder, 'own.cache'),
          config: {
            customSyntax,
            plugins: ['./src/index.ts'],
            rules: {
              'sass/property-no-unknown': true,
              'sass/declaration-property-value-no-unknown': true,
              [RULE]: true,
            },
          },
        });
        expect(errored).toBe(true);
        expect(results.flatMap((r) => r.warnings.map((w) => w.rule))).toEqual([RULE]);
      }
    });

    it('keeps the error of another rule on the view in the cache', async () => {
      const file = join(folder, 'other.sass');
      writeFileSync(file, '.a\n  colr: red\n');
      for (let run = 0; run < 2; run++) {
        const { errored, results } = await stylelint.lint({
          files: file,
          cache: true,
          cacheLocation: join(folder, 'other.cache'),
          config: {
            customSyntax,
            plugins: ['./src/index.ts'],
            rules: { 'sass/property-no-unknown': true, [RULE]: true },
          },
        });
        expect(errored).toBe(true);
        expect(results.flatMap((r) => r.warnings.map((w) => w.rule))).toEqual([
          'sass/property-no-unknown',
        ]);
      }
    });

    it('reports in a file with a byte order mark', async () => {
      expect(await reports(`\uFEFF${FOUR}`)).toEqual(await reports(FOUR));
      expect(await reports(FOUR)).toHaveLength(1);
    });

    it('reports past a disable comment for the name of the core rule', async () => {
      const code = `// stylelint-disable declaration-block-no-redundant-longhand-properties\n${FOUR}`;
      expect(await reports(code)).toHaveLength(1);
      expect(await reports(`// stylelint-disable ${RULE}\n${FOUR}`)).toEqual([]);
    });

    it('keeps a comment between the name and the colon out of the name', async () => {
      expect(await reports(FOUR.replace('margin-left:', 'margin-left/* c */:'))).toEqual([
        `5:3-5:14 ${expected('margin')}`,
      ]);
    });

    it('reads a value on several lines as one declaration', async () => {
      const code = FOUR.replace('1px', 'calc(1px + // one\n    2px)');
      expect(await reports(code)).toEqual([`6:3-6:14 ${expected('margin')}`]);
    });

    it('reads !important after a bracket that closes on a later line', async () => {
      const mixed = FOUR.replace('1px', 'calc(1px +\n    2px) !important');
      expect(await reports(mixed)).toEqual([]);
    });
  });

  it('reports when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
    const result = await postcss([stylelint({ config })]).process(FOUR, {
      syntax: customSyntax,
      from: undefined,
    });
    expect(result.warnings().map((warning) => warning.text)).toEqual([expected('margin')]);
  });

  it.each(['sass-constructs.sass', 'valid.sass'])('accepts the fixture %s', async (name) => {
    expect(await reports(fixture(name))).toEqual([]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
