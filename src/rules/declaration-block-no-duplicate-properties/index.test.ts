import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

const RULE = 'sass/declaration-block-no-duplicate-properties';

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

const message = (name: string) => `Unexpected duplicate property "${name}" (${RULE})`;

describe('sass/declaration-block-no-duplicate-properties', () => {
  describe('reports', () => {
    it('the earlier declaration of a property that a block holds twice', async () => {
      expect(await reports('.a\n  color: red\n  top: 0\n  color: blue\n')).toEqual([
        `2:3-2:8 ${message('color')}`,
      ]);
    });

    it('a child of a nested property and the same full name', async () => {
      expect(await reports('.a\n  margin:\n    top: 1px\n  margin-top: 2px\n')).toEqual([
        `3:5-3:8 ${message('margin-top')}`,
      ]);
    });

    it('a full name and a later child of a nested property', async () => {
      expect(await reports('.a\n  margin-top: 2px\n  margin: 0\n    top: 1px\n')).toEqual([
        `2:3-2:13 ${message('margin-top')}`,
      ]);
    });

    it('the same child in two nested groups', async () => {
      const code = '.a\n  font:\n    size: 1px\n  top: 0\n  font:\n    size: 2px\n';
      expect(await reports(code)).toEqual([`3:5-3:9 ${message('font-size')}`]);
    });

    it.each([
      ['with a space', '.a\n  color: red !important\n  top: 0\n  color: blue\n'],
      ['without a space', '.a\n  color: red!important\n  top: 0\n  color: blue\n'],
    ])('the later declaration when the earlier one is !important %s', async (_name, code) => {
      expect(await reports(code)).toEqual([`4:3-4:8 ${message('color')}`]);
    });

    it.each([
      ['a mixin', '@mixin m\n  color: red\n  top: 0\n  color: blue\n'],
      ['the = shorthand', '=m\n  color: red\n  top: 0\n  color: blue\n'],
      ['the content block of an include', '.a\n  @include m\n    color: red\n    color: blue\n'],
      ['the content block of the + shorthand', '.a\n  +m\n    color: red\n    color: blue\n'],
      ['@media', '.a\n  @media (min-width: 1px)\n    color: red\n    color: blue\n'],
      ['a branch of @if', '.a\n  @if $x\n    color: red\n    color: blue\n'],
    ])('a duplicate inside %s', async (_name, code) => {
      expect(await reports(code)).toHaveLength(1);
    });
  });

  describe('accepts', () => {
    it.each([
      ['a property in a block and in its nested rule', '.a\n  color: red\n  .b\n    color: blue\n'],
      [
        'a property in each branch of @if',
        '.a\n  @if $x\n    color: red\n  @else\n    color: blue\n',
      ],
      [
        'a property in a block and in the content block of an include',
        '.a\n  color: red\n  @include m\n    color: blue\n',
      ],
      [
        'a property in a block and in its @media',
        '.a\n  color: red\n  @media print\n    color: blue\n',
      ],
      ['two declarations with one interpolated name', '.a\n  #{$p}: 1px\n  #{$p}: 2px\n'],
      ['an interpolated child in two groups', '.a\n  margin:\n    #{$s}: 1px\n    #{$s}: 2px\n'],
      ['a variable that is set twice', '.a\n  $x: 1px\n  $x: 2px\n  top: $x\n'],
      ['a custom property that is set twice', '.a\n  --x: 1px\n  --x: 2px\n'],
      [
        'src that is written twice in @font-face',
        '@font-face\n  src: url(a.woff)\n  src: url(b.woff)\n',
      ],
      ['a nested property with a value, and its child', '.a\n  margin: 0\n    top: 1px\n'],
    ])('%s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });
  });

  describe('with the forms of a declaration', () => {
    it('reads a declaration that ends with a semicolon', async () => {
      expect(await reports('.a\n  color: red;\n  top: 0;\n  color: blue;\n')).toEqual([
        `2:3-2:8 ${message('color')}`,
      ]);
      expect(await reports('.a\n  color: red;\n  top: 0; // note\n')).toEqual([]);
    });

    it('reads a child of a nested property under @if by its full name', async () => {
      const code = '.a\n  margin:\n    @if $x\n      top: 1px\n      top: 2px\n';
      expect(await reports(code)).toEqual([`4:7-4:10 ${message('margin-top')}`]);
    });

    it('reads a value that goes on after an operator as one declaration', async () => {
      expect(await reports('.a\n  width: 10px -\n    2px\n  top: 0\n')).toEqual([]);
    });
  });

  describe('options', () => {
    it('ignore: consecutive-duplicates accepts two neighbours', async () => {
      const options = [true, { ignore: ['consecutive-duplicates'] }];
      expect(await reports('.a\n  color: red\n  color: blue\n', options)).toEqual([]);
      expect(await reports('.a\n  color: red\n  top: 0\n  color: blue\n', options)).toHaveLength(1);
    });

    it('ignore: consecutive-duplicates-with-different-syntaxes accepts a fallback', async () => {
      const options = [true, { ignore: ['consecutive-duplicates-with-different-syntaxes'] }];
      expect(await reports('.a\n  width: 100px\n  width: fit-content\n', options)).toEqual([]);
      expect(await reports('.a\n  width: 100px\n  width: 50px\n', options)).toHaveLength(1);
    });

    it('ignore: consecutive-duplicates-with-different-values accepts two values', async () => {
      const options = [true, { ignore: ['consecutive-duplicates-with-different-values'] }];
      expect(await reports('.a\n  width: 100px\n  width: 50%\n', options)).toEqual([]);
      expect(await reports('.a\n  width: 100px\n  width: 100px\n', options)).toHaveLength(1);
      expect(await reports('.a\n  width: 1px\n  top: 0\n  width: 2px\n', options)).toHaveLength(1);
    });

    it('ignore: consecutive-duplicates-with-same-prefixless-values accepts a prefix', async () => {
      const options = [true, { ignore: ['consecutive-duplicates-with-same-prefixless-values'] }];
      const prefixed = '.a\n  width: -moz-fit-content\n  width: fit-content\n';
      expect(await reports(prefixed, options)).toEqual([]);
      expect(await reports('.a\n  width: 100px\n  width: 50px\n', options)).toHaveLength(1);
    });

    it.each([
      ['#{$p}: 1px', 1],
      ['margin-#{$side}: 1px', 1],
      ['#{$p}:\n    size: 1px', 1],
      ['$gap: 1px', 0],
      ['// a comment', 0],
    ])(
      'reads two declarations with %j between them as neighbours: %i report',
      async (line, count) => {
        const options = [true, { ignore: ['consecutive-duplicates-with-different-syntaxes'] }];
        const code = `.a\n  width: 100px\n  ${line}\n  width: fit-content\n`;
        expect(await reports(code, options)).toHaveLength(count);
      },
    );

    it('ignoreProperties reads the full name of a nested child', async () => {
      const code = '.a\n  margin:\n    top: 1px\n  margin-top: 2px\n';
      expect(await reports(code, [true, { ignoreProperties: ['margin-top'] }])).toEqual([]);
      expect(await reports(code, [true, { ignoreProperties: ['top'] }])).toHaveLength(1);
    });

    it('rejects an unknown secondary option', async () => {
      const { invalidOptionWarnings } = await lint('.a\n  color: red\n', [true, { nope: true }]);
      expect(invalidOptionWarnings).toHaveLength(1);
    });
  });

  it('leaves the file free of errors when an option accepts each duplicate', async () => {
    const code = '.a\n  color: red\n  color: blue\n';
    expect((await lint(code)).errored).toBe(true);
    expect((await lint(code, [true, { ignoreProperties: ['color'] }])).errored).toBe(false);
  });

  it('is on in recommended, with the fallback of another syntax accepted', () => {
    expect(recommended.rules).toHaveProperty('declaration-block-no-duplicate-properties', null);
    expect(recommended.rules[RULE]).toEqual([
      true,
      { ignore: ['consecutive-duplicates-with-different-syntaxes'] },
    ]);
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
      writeFileSync(file, '.a\n  color: red\n  top: 0\n  color: blue\n');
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
      expect(await reports(`\uFEFF${'.a\n  color: red\n  top: 0\n  color: blue\n'}`)).toEqual(
        await reports('.a\n  color: red\n  top: 0\n  color: blue\n'),
      );
      expect(await reports('.a\n  color: red\n  top: 0\n  color: blue\n')).toHaveLength(1);
    });

    it('reports past a disable comment for the name of the core rule', async () => {
      const code = `// stylelint-disable declaration-block-no-duplicate-properties\n${'.a\n  color: red\n  top: 0\n  color: blue\n'}`;
      expect(await reports(code)).toHaveLength(1);
      expect(
        await reports(
          `// stylelint-disable ${RULE}\n${'.a\n  color: red\n  top: 0\n  color: blue\n'}`,
        ),
      ).toEqual([]);
    });

    it('keeps a comment between the name and the colon out of the name', async () => {
      expect(await reports('.a\n  color/* c */: red\n  top: 0\n  color: blue\n')).toEqual([
        `2:3-2:8 ${message('color')}`,
      ]);
    });

    it('reads a value on several lines as one declaration', async () => {
      const columns = 'grid-template-columns: [a // n\n    b] repeat(2, // two\n    1fr)';
      expect(await reports(`.a\n  ${columns}\n  top: 0\n  ${columns}\n`)).toEqual([
        `2:3-2:24 ${message('grid-template-columns')}`,
      ]);
      expect(await reports(`.a\n  ${columns}\n  top: 0\n`)).toEqual([]);
    });

    it('reads !important after a bracket that closes on a later line', async () => {
      const code = '.a\n  width: calc(1px +\n    2px) !important\n  top: 0\n  width: 3px\n';
      expect(await reports(code)).toEqual([`5:3-5:8 ${message('width')}`]);
    });
  });

  it('reports when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
    const result = await postcss([stylelint({ config })]).process(
      '.a\n  color: red\n  top: 0\n  color: blue\n',
      {
        syntax: customSyntax,
        from: undefined,
      },
    );
    expect(result.warnings().map((warning) => warning.text)).toEqual([message('color')]);
  });

  it.each(['sass-constructs.sass', 'valid.sass'])('accepts the fixture %s', async (name) => {
    expect(await reports(fixture(name))).toEqual([]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
