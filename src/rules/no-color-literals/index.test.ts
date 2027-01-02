import { describe, it, expect } from 'vitest';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import postcssHtml from 'postcss-html';
import customSyntax from '../../syntax.js';

const defaultConfig = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/no-color-literals': true },
};

async function lint(code: string, options?: Record<string, unknown>) {
  const config = options
    ? {
        ...defaultConfig,
        rules: { 'sass/no-color-literals': [true, options] },
      }
    : defaultConfig;
  const result = await stylelint.lint({ code, config });
  return result.results[0]!;
}

describe('sass/no-color-literals', () => {
  // BAD cases from spec

  it('rejects hex color in property declaration', async () => {
    const result = await lint('.header\n  background: #336699');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects named color in property declaration', async () => {
    const result = await lint('.error\n  color: red');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects short hex color in property declaration', async () => {
    const result = await lint('.link\n  color: #036');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects rgb() in property declaration', async () => {
    const result = await lint('.overlay\n  background: rgb(0, 0, 0)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects hsl() in property declaration', async () => {
    const result = await lint('.accent\n  color: hsl(210, 100%, 50%)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects rgba() in property declaration', async () => {
    const result = await lint('.modal-backdrop\n  background: rgba(0, 0, 0, 0.5)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  it('rejects color in shorthand property', async () => {
    const result = await lint('.card\n  border: 1px solid #ccc');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-color-literals');
  });

  // GOOD cases from spec

  it('accepts variable reference instead of color literal', async () => {
    const result = await lint('$primary: #036\n\n.link\n  color: $primary');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts color literals in variable assignments (allowInVariables default)', async () => {
    const result = await lint(
      '$error-color: red\n$primary: #336699\n$overlay-bg: rgba(0, 0, 0, 0.5)',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts allowed colors (transparent, currentColor, inherit)', async () => {
    const result = await lint(
      '.hidden\n  color: transparent\n\n.icon\n  fill: currentColor\n\n.reset\n  color: inherit',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts namespaced function calls with variable arguments', async () => {
    const result = await lint(
      '@use "sass:color"\n$primary: #036\n\n.adjusted\n  color: color.adjust($primary, $lightness: -10%)',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts design token map with colors in variable assignment', async () => {
    const result = await lint(
      '$colors: (primary: #036, error: red, success: green)\n\n.link\n  color: map-get($colors, error)',
    );
    expect(result.warnings).toHaveLength(0);
  });

  // Option: allowInVariables: false

  it('rejects color in variable assignment when allowInVariables is false', async () => {
    const result = await lint('$primary: #036', { allowInVariables: false });
    expect(result.warnings).toHaveLength(1);
  });

  // Option: allowInFunctions: true

  it('accepts color literal in function argument when allowInFunctions is true', async () => {
    const result = await lint('.box\n  background: rgba(0, 0, 0, 0.5)', {
      allowInFunctions: true,
    });
    expect(result.warnings).toHaveLength(0);
  });

  it('rejects color literal in function argument by default', async () => {
    const result = await lint('.box\n  background: rgba(0, 0, 0, 0.5)');
    expect(result.warnings).toHaveLength(1);
  });

  // Option: allowedColors

  it('accepts custom allowed colors', async () => {
    const result = await lint('.box\n  background: white', {
      allowedColors: ['transparent', 'currentColor', 'inherit', 'white'],
    });
    expect(result.warnings).toHaveLength(0);
  });

  it('rejects colors not in allowedColors list', async () => {
    const result = await lint('.box\n  color: red', {
      allowedColors: ['transparent'],
    });
    expect(result.warnings).toHaveLength(1);
  });

  // Edge cases

  it('reports multiple violations in a single rule', async () => {
    const result = await lint('.box\n  color: red\n  background: blue');
    expect(result.warnings).toHaveLength(2);
  });

  it('does not flag non-color values', async () => {
    const result = await lint('.box\n  width: 100px\n  display: block\n  margin: 1em auto');
    expect(result.warnings).toHaveLength(0);
  });

  it('does not flag color in comment', async () => {
    const result = await lint('// color: red\n.box\n  width: 100px');
    expect(result.warnings).toHaveLength(0);
  });

  // The place of a report

  it.each([
    ['a color name', '.a\n  border:  1px  Red', [[2, 17, 2, 20]]],
    ['a hex color', '.a\n  border: 1px/* c */#FFF', [[2, 21, 2, 25]]],
    ['a color function', '.a\n  border: 1px rgb( 0,0 ,0 )', [[2, 15, 2, 28]]],
    ['a color on the last line', '.a\n  border: f(1, // c\n    2)  red', [[3, 9, 3, 12]]],
    ['CRLF', '.a\r\n  border: f(1,\r\n    2)  red', [[3, 9, 3, 12]]],
    ['a byte order mark', '\uFEFF.a\n  color: red', [[2, 10, 2, 13]]],
  ])('names the color alone: %s', async (_name, code, places) => {
    const { warnings } = await lint(code);
    expect(warnings.map((w) => [w.line, w.column, w.endLine, w.endColumn])).toEqual(places);
  });

  it('goes silent with a disable comment on the line of the color', async () => {
    const comment = '// stylelint-disable-line sass/no-color-literals';
    const { warnings } = await lint(`.a\n  border: f(1,\n    2) red ${comment}`);
    expect(warnings).toEqual([]);
  });

  it('names the color in a style block', async () => {
    const code = '<style lang="sass">\n.a\n  border: 1px red\n</style>';
    const config = { ...defaultConfig, customSyntax: postcssHtml({ sass: customSyntax }) };
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings).toMatchObject([{ line: 3, column: 15 }]);
  });

  it('names the color in SCSS', async () => {
    // Stylelint copies the object, and the methods of sass-parser stay on its class.
    const syntax = { ...customSyntax, parse: scss.parse.bind(scss) };
    const config = { ...defaultConfig, customSyntax: syntax };
    const { results } = await stylelint.lint({ code: '.a {\n  border: 1px\n    red;\n}', config });
    expect(results[0]!.warnings).toMatchObject([{ line: 3, column: 5 }]);
  });

  it('names the declaration of a color that a plugin made', async () => {
    const root = customSyntax.parse('.a\n  color: red');
    (root.first.first.expression as { source?: object }).source = undefined;
    const syntax = { ...customSyntax, parse: () => root };
    const config = { ...defaultConfig, customSyntax: syntax };
    const { results } = await stylelint.lint({ code: '.a\n  color: red', config });
    expect(results[0]!.warnings).toMatchObject([{ line: 2, column: 3, endColumn: 14 }]);
  });
});
