import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import { scss } from 'sass-parser';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

/** Reads SCSS with the nodes of sass-parser. */
const sassParserScss = {
  parse: (css: string | { toString(): string }, options?: object) =>
    scss.parse(css.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/at-function-pattern': [/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/] },
};

async function lint(code: string, pattern?: RegExp | string) {
  const overrides = pattern
    ? { ...config, rules: { 'sass/at-function-pattern': [pattern] } }
    : config;
  const result = await stylelint.lint({ code, config: overrides });
  return result.results[0]!;
}

describe('sass/at-function-pattern', () => {
  // BAD cases from spec

  it('rejects camelCase function name', async () => {
    const result = await lint('@function toRem($px)\n  @return $px / 16 * 1rem');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/at-function-pattern');
  });

  // sass-parser normalizes _ to - in identifiers, so to_rem becomes
  // to-rem which matches kebab-case. This is correct Sass behavior:
  // underscores and hyphens are interchangeable in Sass identifiers.
  it('treats snake_case as kebab-case (sass-parser normalizes _ to -)', async () => {
    const result = await lint('@function to_rem($px)\n  @return $px / 16 * 1rem');
    expect(result.warnings).toHaveLength(0);
  });

  it('rejects PascalCase function name', async () => {
    const result = await lint('@function ToRem($px)\n  @return $px / 16 * 1rem');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/at-function-pattern');
  });

  // sass-parser reads a leading `_` as `-`, so `_private-helper` reaches the rule as
  // `-private-helper`. The pattern of this file has no private prefix, so it reports the name.
  // The default pattern accepts it: see src/__tests__/default-patterns.test.ts.
  it('rejects a private function under a pattern with no private prefix', async () => {
    const result = await lint('@function _private-helper($val)\n  @return $val * 2');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/at-function-pattern');
  });

  it('accepts a private function under the default pattern', async () => {
    const result = await stylelint.lint({
      code: '@function _private-helper($val)\n  @return $val * 2',
      config: { ...config, rules: { 'sass/at-function-pattern': true } },
    });
    expect(result.results[0]!.warnings).toEqual([]);
  });

  // GOOD cases from spec

  it('accepts kebab-case function name', async () => {
    const result = await lint('@function to-rem($px)\n  @return $px / 16 * 1rem');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts single word function name', async () => {
    const result = await lint('@function spacing($multiplier)\n  @return $multiplier * 8px');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts multi-word kebab-case', async () => {
    const result = await lint('@function z-index-above($layer)\n  @return $layer + 1');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts kebab-case name with digits', async () => {
    const result = await lint('@function grid-column-12()\n  @return 12');
    expect(result.warnings).toHaveLength(0);
  });

  // Custom pattern

  it('accepts camelCase with custom pattern', async () => {
    const result = await lint(
      '@function toRem($px)\n  @return $px / 16 * 1rem',
      /^[a-zA-Z][a-zA-Z0-9]*$/,
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts string pattern option', async () => {
    const result = await lint(
      '@function toRem($px)\n  @return $px / 16 * 1rem',
      '^[a-zA-Z][a-zA-Z0-9]*$',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('rejects when string pattern does not match', async () => {
    const result = await lint(
      '@function to-rem($px)\n  @return $px / 16 * 1rem',
      '^[a-zA-Z][a-zA-Z0-9]*$',
    );
    expect(result.warnings).toHaveLength(1);
  });

  // Edge cases

  it('reports multiple violations', async () => {
    const code = [
      '@function toRem($px)',
      '  @return $px / 16 * 1rem',
      '@function ToEm($px)',
      '  @return $px / 16 * 1em',
    ].join('\n');
    const result = await lint(code);
    expect(result.warnings).toHaveLength(2);
  });

  it('does not flag non-function at-rules', async () => {
    const result = await lint('@use "colors"');
    expect(result.warnings).toHaveLength(0);
  });

  it('handles function with no arguments', async () => {
    const result = await lint('@function get-base-size()\n  @return 16px');
    expect(result.warnings).toHaveLength(0);
  });

  describe('a function of CSS', () => {
    /**
     * Lints with the default pattern, and lists the reported names.
     *
     * @param code - The text of the file
     * @param syntax - The parser, or `undefined` for PostCSS
     * @returns The name in each report
     */
    const names = async (code: string, syntax?: stylelint.CustomSyntax): Promise<string[]> => {
      const { results } = await stylelint.lint({
        code,
        config: {
          plugins: config.plugins,
          rules: { 'sass/at-function-pattern': true },
          ...(syntax ? { customSyntax: syntax } : {}),
        },
      });
      return results[0]!.warnings.map(({ text }) => /"(.*?)"/.exec(text)?.[1] ?? text);
    };

    it.each([
      ['a parameter', '@function --gap(--size)\n  result: calc(var(--size) * 2)\n'],
      [
        'a type and a default',
        '@function --gap(--a <length>: 1px) returns <length>\n  result: 1px\n',
      ],
      ['a name in camelCase', '@function --myGap()\n  result: 1px\n'],
      ['an interpolated name', '$n: gap\n@function --#{$n}()\n  result: 1px\n'],
      ['a comment before the name', '@function /* a */ --myGap()\n  result: 1px\n'],
      ['a rule around it', '.a\n  @function --myGap()\n    result: 1px\n'],
    ])('accepts %s', async (_name, code) => {
      for (const sass of [sass1, sass2]) {
        const { css, error, texts } = compile(sass, code);
        expect({ error, texts }).toEqual({ error: undefined, texts: [] });
        expect(css).toContain('@function --');
      }
      expect(await names(code, customSyntax)).toEqual([]);
    });

    // Sass runs these, and sass-parser gives the names with hyphens.
    it.each([
      ['__gap', ['--gap']],
      ['-_gap', ['--gap']],
      ['_-gap', ['--gap']],
      ['myGap', ['myGap']],
      ['-myGap', ['-myGap']],
    ])('reports the function %s of Sass', async (name, expected) => {
      const code = `@function ${name}()\n  @return 1px\n.a\n  top: ${name}()\n`;
      for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('top: 1px');
      expect(await names(code, customSyntax)).toEqual(expected);
    });

    it.each([
      ['a name in kebab-case', '--gap()'],
      ['a name in camelCase', '--myGap(--a)'],
      ['an interpolated name', '--#{$n}()'],
      ['an interpolation inside the name', '--a#{$n}B()'],
      ['a name in upper case with a type', '--GAP(--a <length>) returns <length>'],
    ])('accepts %s in SCSS', async (_name, header) => {
      const code = `$n: fooBar;\n@function ${header} { result: 1px; }\n`;
      for (const sass of [sass1, sass2]) {
        const { css, error, texts } = compile(sass, code, undefined, 'scss');
        expect({ error, texts }).toEqual({ error: undefined, texts: [] });
        expect(css).toContain('@function --');
      }
      expect(await names(code, sassParserScss)).toEqual([]);
      expect(await names(code, postcssScss)).toEqual([]);
    });

    it('accepts one in plain CSS', async () => {
      expect(await names('@function --myGap(--a) { result: var(--a) }')).toEqual([]);
    });

    it.each([
      ['toRem', 'toRem', 'toRem'],
      ['-myGap', '-myGap', '-myGap'],
      ['__gap', '--gap', '__gap'],
    ])('reports the function %s of Sass in SCSS', async (name, inSassParser, inPostcss) => {
      const code = `@function ${name}() { @return 1px; }\n.a { top: ${name}(); }\n`;
      for (const sass of [sass1, sass2]) {
        expect(compile(sass, code, undefined, 'scss').css).toContain('top: 1px');
      }
      expect(await names(code, sassParserScss)).toEqual([inSassParser]);
      expect(await names(code, postcssScss)).toEqual([inPostcss]);
    });

    it('reports a Sass function with a custom property in its parameters', async () => {
      const code = '@function toRem($a: var(--x)) { @return $a; }\n.a { top: toRem(); }\n';
      for (const sass of [sass1, sass2]) {
        expect(compile(sass, code, undefined, 'scss').css).toContain('top: var(--x)');
      }
      expect(await names(code, postcssScss)).toEqual(['toRem']);
      expect(await names(code, sassParserScss)).toEqual(['toRem']);
    });

    it('accepts one with a pattern of the project, and reads the Sass function beside it', async () => {
      const { results } = await stylelint.lint({
        code: '@function --myGap()\n  result: 1px\n@function gap()\n  @return 1px\n',
        config: { ...config, rules: { 'sass/at-function-pattern': '/^app-/' } },
      });
      expect(results[0]!.warnings.map(({ line }) => line)).toEqual([3]);
    });

    it.each(['#{$n}()', '-#{$n}()'])('leaves the name %s to the parser', async (header) => {
      const code = `$n: "-gap"\n@function ${header}\n  result: 1px\n`;
      for (const sass of [sass1, sass2]) {
        expect(compile(sass, code).error).toContain('Expected identifier');
      }
      expect(await names(code, customSyntax)).toEqual([
        expect.stringContaining('Expected identifier'),
      ]);
    });
  });
});
