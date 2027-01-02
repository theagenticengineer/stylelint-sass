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

describe('sass/no-color-literals in the arguments of a function', () => {
  const colors = async (code: string, options?: Record<string, unknown>) => {
    const { warnings } = await lint(code, options);
    return warnings.map(({ text }) => /"(.*)"/.exec(text)![1]);
  };

  it.each([
    ['linear-gradient(to right, red 0%, #336699)', ['red', '#336699']],
    ['-webkit-linear-gradient(red, blue)', ['red', 'blue']],
    ['repeating-radial-gradient(RED, $a)', ['RED']],
    ['linear-gradient(rgba(0, 0, 0, 0.5), transparent)', ['rgba(0, 0, 0, 0.5)']],
    ['color-mix(in srgb, red 10%, $a)', ['red']],
    ['light-dark(white, black)', ['white', 'black']],
    ['drop-shadow(0 0 2px red)', ['red']],
    ['cross-fade(url(a.png), red)', ['red']],
    ['var(--a, red)', ['red']],
    ['if($a, red, blue)', ['red', 'blue']],
    ['color.adjust(red, $lightness: 1%)', ['red']],
    ['color.mix($a, $color2: red)', ['red']],
    ['darken(red, 10%)', ['red']],
    ['saturate(red, 10%)', ['red']],
    ['fade-in(red, 0.1)', ['red']],
    ['conic-gradient(red, $a)', ['red']],
    // A hex color is no key.
    ['f(1, #036)', ['#036']],
    ['lib.f($b: #036)', ['#036']],
    ['f(1px rgb(0, 0, 0))', ['rgb(0, 0, 0)']],
    ['f(g(#036))', ['#036']],
    // A color that a call makes from a literal.
    ['rgba(red, 0.5)', ['rgba(#ff0000, 0.5)']],
    ['rgba(0, 0, 0, $a)', ['rgba(0, 0, 0, $a)']],
    ['rgba(color.scale(red, $alpha: 1%), 0.5)', ['red']],
    ['rgb(from red $a g b)', ['rgb(from #ff0000 $a g b)']],
    ['rgb(FROM red r g b / $a)', ['rgb(FROM #ff0000 r g b / $a)']],
    // The first value decides, and a variable after it changes nothing.
    ['rgb(0 0 0 / var(--a))', ['rgb(0 0 0 / var(--a))']],
    ['rgb(0 0 0/#{$a})', ['rgb(0 0 0 / #{$a})']],
    ['rgb(255 255 255 / $a)', ['rgb(255 255 255 / $a)']],
    ['hsl(210deg 50% 50% / $a)', ['hsl(210deg 50% 50% / $a)']],
    ['rgb(0 128 $g)', ['rgb(0 128 $g)']],
    ['rgb(0, $g, $b)', ['rgb(0, $g, $b)']],
    ['rgb((0 0 0) / $a)', ['rgb((0 0 0) / $a)']],
    ['rgb((0 0 $b)...)', ['rgb((0 0 $b)...)']],
    ['rgba($alpha: $a, $color: red)', ['rgba($alpha: $a, $color: #ff0000)']],
    ['RGBA(0, 0, 0, $a)', ['RGBA(0, 0, 0, $a)']],
    ['hsla(0, 0%, 0%, $a)', ['hsla(0, 0%, 0%, $a)']],
    ['linear-gradient(rgb(0 0 0 / $a), $b)', ['rgb(0 0 0 / $a)']],
    // `if()` and `var()` hand a name on to the place where they stand.
    ['if($a, if($b, red, blue), $c)', ['red', 'blue']],
    ['map.get($a, if($b, #036, blue))', ['#036']],
    ['linear-gradient(if($a, red, $b), var(--a, blue))', ['red', 'blue']],
    // Each function that takes a color.
    ['f(linear-gradient(red, blue))', ['red', 'blue']],
    ['hsla(red, 0.5)', ['hsla(#ff0000, 0.5)']],
    ['rgba(darken(red, 1%), 0.5)', ['red']],
    ['mix(red, blue)', ['red', 'blue']],
    ['grayscale(red) invert(blue)', ['red', 'blue']],
    ['adjust-hue(red, 1deg) complement(blue)', ['red', 'blue']],
    [
      '-webkit-gradient(linear, 0 0, 0 100%, from(red), color-stop(0.5, blue), TO(Green))',
      ['red', 'blue', 'Green'],
    ],
  ])('rejects the color in %s', async (value, expected) => {
    expect(await colors(`@use "sass:color"\n@use "lib"\n.a\n  b: ${value}\n`)).toEqual(expected);
  });

  it.each([
    ...['adjust-color', 'change-color', 'scale-color', 'darken', 'desaturate', 'fade-out'],
    ...['lighten', 'opacify', 'saturate', 'transparentize', 'repeating-conic-gradient'],
    ...['rgb', 'rgba', 'hsl', 'hsla'],
  ])('reads a name in %s() as a color', async (name) => {
    expect(await colors(`.a\n  b: ${name}(if($a, red, $b), 1)\n`)).toEqual(['red']);
  });

  it.each([
    // A name can be a key.
    'map.get($a, red)',
    'f(red)',
    'map.get($a, if($b, red, blue))',
    'f(if($a, red, if($b, blue, green)), 500)',
    'map.get($a, var(--a, red))',
    'f(var(--a, var(--b, red)))',
    'from(f(red))',
    'f(from(red))',
    'from(red)',
    'f(1px red)',
    'lib.linear-gradient(red)',
    'linear-gradient(f(red), $a)',
    'url(red)',
    'f("red")',
    'f((red: 1))',
    'f()',
    'f($a...)',
    // The color comes from elsewhere.
    'rgba($a, 0.5)',
    'rgb($a...)',
    'rgba(var(--a), 0.5)',
    'rgb(var(--a) / 0.5)',
    'rgba(#{$a}, 0.5)',
    'rgba(map.get($a, red), 0.5)',
    'rgb(from $a r g b)',
    'rgb(FROM $a r g b)',
    'rgb(1 + $r 0 0)',
    'rgb((255 / $r) 0 0)',
    'rgb(from $a r g b / 0.5)',
    'rgb(from var(--a) r g b / 0.5)',
    'rgb($r 0 0)',
    'rgb($r, 0, 0)',
    'rgb($r + 1 0 0 / 0.5)',
    'rgb(var(--a)/50%)',
    'hsl(#{$h} 50% 50%)',
    'hsl(#{$h}deg 50% 50%)',
    'rgba($alpha: 0.5, $color: $a)',
    'rgb($green: 0, $blue: 0, $red: $a)',
    'hsl($lightness: 0%, $saturation: 0%, $hue: $a)',
    'rgb($channels: $a / 0.5)',
    'rgb(from currentColor r g b / 0.5)',
    'hsl(from var(--a) h s l)',
    'lib.rgb(1, 2, 3)',
    'linear-gradient(rgba($a, 0.5), currentColor)',
    'rgb()',
  ])('accepts %s', async (value) => {
    const code = `@use "sass:map"\n@use "lib"\n.a\n  b: ${value}\n`;
    expect(await colors(code)).toEqual([]);
  });

  it('reads a function of the file as a function of the project', async () => {
    const own = '@function darken($name)\n  @return $name\n\n.a\n  b: darken(red) darken(#036)\n';
    expect(await colors(own)).toEqual(['#036']);
  });

  it.each(['mask', 'mask-image', '-webkit-mask-image', 'MASK'])(
    'accepts a gradient in %s, which draws no color',
    async (prop) => {
      expect(await colors(`.a\n  ${prop}: linear-gradient(#000, rgba(0, 0, 0, 0))\n`)).toEqual([]);
    },
  );

  it('reads a property that only starts with the word mask', async () => {
    expect(await colors('.a\n  masked: f(#000)\n')).toEqual(['#000']);
  });

  it('accepts a call that starts with an allowed color', async () => {
    const code = '.a\n  b: rgba(White, 0.5) rgba(red, 0.5)\n';
    expect(await colors(code, { allowedColors: ['white'] })).toEqual(['rgba(#ff0000, 0.5)']);
  });

  it('accepts a gradient in the children of a nested mask property', async () => {
    const gradient = 'linear-gradient(#000, red)';
    const code = `.a\n  mask:\n    image: ${gradient}\n    @if $b\n      image: ${gradient}\n`;
    expect(await colors(code)).toEqual([]);
    expect(await colors(code.replace('mask', 'background'))).toHaveLength(4);
  });

  it('accepts a color in an argument with allowInFunctions', async () => {
    const code = '.a\n  b: linear-gradient(red, rgb(0, 0, 0)) blue\n';
    expect(await colors(code, { allowInFunctions: true })).toEqual(['blue']);
  });

  it('accepts an allowed color in an argument', async () => {
    const code = '.a\n  b: linear-gradient(Red, blue)\n';
    expect(await colors(code, { allowedColors: ['red'] })).toEqual(['blue']);
  });

  it('names the place of the color in the arguments', async () => {
    const { warnings } = await lint('.a\n  b: linear-gradient(1deg,\n    red, $c)\n');
    expect(warnings).toMatchObject([{ line: 3, column: 5, endLine: 3, endColumn: 8 }]);
  });
});
