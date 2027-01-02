import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

const RULE = 'sass/declaration-no-important';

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

const MESSAGE = `Unexpected !important (${RULE})`;

describe('sass/declaration-no-important', () => {
  describe('reports', () => {
    it.each([
      ['after a space', '.a\n  color: red !important\n', '2:14-2:24'],
      ['without a space', '.a\n  color: red!important\n', '2:13-2:23'],
      ['with a space after the mark', '.a\n  color: red ! important\n', '2:14-2:25'],
      ['in capitals', '.a\n  color: red !IMPORTANT\n', '2:14-2:24'],
      ['before a comment', '.a\n  color: red !important // why\n', '2:14-2:24'],
      ['after a Sass expression', '.a\n  width: $a + 1px !important\n', '2:19-2:29'],
      ['on a child of a nested property', '.a\n  font:\n    size: 1px !important\n', '3:15-3:25'],
      [
        'on a nested property with a value',
        '.a\n  margin: 0 !important\n    left: 1px\n',
        '2:13-2:23',
      ],
      ['on a custom property', '.a\n  --gap: 1px !important\n', '2:14-2:24'],
    ])('!important %s', async (_name, code, range) => {
      expect(await reports(code)).toEqual([`${range} ${MESSAGE}`]);
    });

    it.each([
      ['a mixin', '@mixin m\n  color: red !important\n'],
      ['the = shorthand', '=m\n  color: red !important\n'],
      ['the content block of an include', '.a\n  @include m\n    color: red !important\n'],
      ['the content block of the + shorthand', '.a\n  +m\n    color: red !important\n'],
      ['@media', '.a\n  @media print\n    color: red !important\n'],
      ['a branch of @else', '.a\n  @if $x\n    top: 0\n  @else\n    color: red !important\n'],
      ['a loop', '.a\n  @each $s in a, b\n    color: red !important\n'],
    ])('!important inside %s', async (_name, code) => {
      expect(await reports(code)).toHaveLength(1);
    });

    it('each !important of a block', async () => {
      expect(await reports('.a\n  color: red !important\n  top: 0 !important\n')).toHaveLength(2);
    });
  });

  describe('reports past the CSS view', () => {
    it.each([
      ['an interpolated name', '.a\n  #{$p}: 1px !important\n', '2:14-2:24'],
      ['a name with interpolation', '=side($s)\n  margin-#{$s}: 0 !important\n', '2:19-2:29'],
      ['a child of an interpolated group', '.a\n  #{$p}:\n    top: 1px !important\n', '3:14-3:24'],
      [
        'an interpolated group with a value',
        '.a\n  #{$p}: 0 !important\n    top: 1px\n',
        '2:12-2:22',
      ],
      [
        'a utility loop',
        '@each $k, $v in $map\n  .u-#{$k}\n    #{$prop}: $v !important\n',
        '3:18-3:28',
      ],
      ['a variable', '$x: red !important\n', '1:9-1:19'],
      ['a variable in a rule', '.a\n  $x: red!important\n  color: $x\n', '2:10-2:20'],
      ['a variable with !default after the mark', '$x: red !important !default\n', '1:9-1:19'],
      ['a variable with !global after the mark', '.a\n  $x: red !important !global\n', '2:11-2:21'],
      ['a semicolon', '.a\n  color: red !important;\n', '2:14-2:24'],
      ['a semicolon and a comment', '.a\n  color: red !important ; // note\n', '2:14-2:24'],
      [
        'the same word in a comment before it',
        '.a\n  color: red /* !important */ !important\n',
        '2:31-2:41',
      ],
      ['a comment inside the mark', '.a\n  color: red ! /* c */ important\n', '2:14-2:33'],
      [
        'a value that goes on after an operator',
        '.a\n  width: 10px -\n    2px !important\n',
        '3:9-3:19',
      ],
      ['a group under @if', '.a\n  font:\n    @if $x\n      size: 1px !important\n', '4:17-4:27'],
    ])('!important on %s', async (_name, code, range) => {
      expect(await reports(code)).toEqual([`${range} ${MESSAGE}`]);
    });
  });

  describe('accepts', () => {
    it.each([
      ['a mixin argument', '.a\n  +m(red !important)\n'],
      ['a value of a map', '$m: (a: 1px !important, b: 2px)\n'],
      [
        'a branch of the CSS if() function',
        '.a\n  color: if(sass(true): red !important; else: blue)\n',
      ],
      ['a variable with the word in a comment', '$x: red // !important\n'],
      ['a variable with !default and a semicolon', '$x: red !default;\n'],
      ['an interpolated name with the word in a string', '.a\n  #{$p}: "!important"\n'],
      ['a plain declaration', '.a\n  color: red\n'],
      ['a variable with !default', '$a: 1px !default\n'],
      ['a variable with !global', '.a\n  $a: 1px !global\n  top: $a\n'],
      ['the word in a string', '.a\n  content: "!important"\n'],
      ['the word in a comment', '.a\n  color: red // !important\n'],
      ['the word in a block comment', '.a\n  /* !important */\n  color: red\n'],
    ])('%s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });
  });

  it('marks the file as failed only when it reports', async () => {
    expect((await lint('.a\n  color: red !important\n')).errored).toBe(true);
    expect((await lint('.a\n  color: red\n')).errored).toBe(false);
  });

  it('is an opt-in rule, and the core rule is off in recommended', () => {
    expect(RULE in recommended.rules).toBe(false);
    expect(recommended.rules).toHaveProperty('declaration-no-important', null);
  });

  describe('with the shared helpers of the CSS view', () => {
    let folder = '';

    beforeAll(() => {
      folder = mkdtempSync(resolve(import.meta.dirname, '../../__tests__/tmp-important-run-'));
    });

    afterAll(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    it('keeps its error in the cache beside another rule on the view', async () => {
      const file = join(folder, 'own.sass');
      writeFileSync(file, '.a\n  color: red !important\n');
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
      expect(await reports(`\uFEFF${'.a\n  color: red !important\n'}`)).toEqual(
        await reports('.a\n  color: red !important\n'),
      );
      expect(await reports('.a\n  color: red !important\n')).toHaveLength(1);
    });

    it('reports past a disable comment for the name of the core rule', async () => {
      const code = `// stylelint-disable declaration-no-important\n${'.a\n  color: red !important\n'}`;
      expect(await reports(code)).toHaveLength(1);
      expect(
        await reports(`// stylelint-disable ${RULE}\n${'.a\n  color: red !important\n'}`),
      ).toEqual([]);
    });

    it.each([
      [
        'a comment between the name and the colon',
        '.a\n  color/* c */: red !important\n',
        '2:21-2:31',
      ],
      [
        'a // comment inside parentheses',
        '.a\n  width: min(1px, // one\n    2px) !important\n',
        '3:10-3:20',
      ],
      [
        'a line break inside square brackets',
        '.a\n  grid-area: [a\n    b] !important\n',
        '3:8-3:18',
      ],
      ['a block comment before the mark', '.a\n  color: red /* c */ !important\n', '2:22-2:32'],
      ['a bracket inside a string', '.a\n  content: "(" !important\n', '2:16-2:26'],
    ])('finds the mark after %s', async (_name, code, range) => {
      expect(await reports(code)).toEqual([`${range} ${MESSAGE}`]);
    });

    it.each([
      ['a // comment inside parentheses', '.a\n  width: min(1px, // !important\n    2px)\n'],
      ['a block comment', '.a\n  width: 1px /* !important */\n'],
    ])('accepts the word in %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });
  });

  it('reports when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
    const result = await postcss([stylelint({ config })]).process('.a\n  color: red !important\n', {
      syntax: customSyntax,
      from: undefined,
    });
    expect(result.warnings().map((warning) => warning.text)).toEqual([MESSAGE]);
  });

  it.each(['sass-constructs.sass', 'valid.sass'])('accepts the fixture %s', async (name) => {
    expect(await reports(fixture(name))).toEqual([]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
