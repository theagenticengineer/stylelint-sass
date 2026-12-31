import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/no-global-function-names': true },
};

async function lint(code: string, options?: object) {
  const rules = { 'sass/no-global-function-names': options ? [true, options] : true };
  const result = await stylelint.lint({ code, config: { ...config, rules } });
  return result.results[0]!;
}

describe('sass/no-global-function-names', () => {
  // --- BAD: global function names that should be namespaced ---

  it('rejects adjust-color()', async () => {
    const result = await lint('.link\n  color: adjust-color($primary, $lightness: -10%)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-global-function-names');
    expect(result.warnings[0].text).toContain('adjust-color');
    expect(result.warnings[0].text).toContain('color.adjust');
  });

  it('rejects darken()', async () => {
    const result = await lint('.btn\n  background: darken($primary, 10%)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('darken');
    expect(result.warnings[0].text).toContain('color.adjust');
  });

  it('rejects lighten()', async () => {
    const result = await lint('.surface\n  background: lighten($gray, 20%)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('lighten');
    expect(result.warnings[0].text).toContain('color.adjust');
  });

  it('rejects mix()', async () => {
    const result = await lint('.blend\n  color: mix($black, $primary, 50%)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('mix');
    expect(result.warnings[0].text).toContain('color.mix');
  });

  it('rejects map-get()', async () => {
    const result = await lint('.theme\n  color: map-get($colors, primary)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-get');
    expect(result.warnings[0].text).toContain('map.get');
  });

  it('rejects str-index() in a variable declaration', async () => {
    const result = await lint('$pos: str-index("helvetica", "vet")');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('str-index');
    expect(result.warnings[0].text).toContain('string.index');
  });

  it('rejects unitless() inside @if condition', async () => {
    const code = [
      '@function to-rem($val)',
      '  @if unitless($val)',
      '    @return $val * 1px',
      '  @return $val',
    ].join('\n');
    const result = await lint(code);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('unitless');
    expect(result.warnings[0].text).toContain('math.is-unitless');
  });

  it('rejects percentage()', async () => {
    const result = await lint('.col-half\n  width: percentage(0.5)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('percentage');
    expect(result.warnings[0].text).toContain('math.percentage');
  });

  // --- Additional deprecated globals ---

  it('rejects map-merge()', async () => {
    const result = await lint('$merged: map-merge($a, $b)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-merge');
    expect(result.warnings[0].text).toContain('map.merge');
  });

  it('rejects map-remove()', async () => {
    const result = await lint('$clean: map-remove($map, key)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-remove');
    expect(result.warnings[0].text).toContain('map.remove');
  });

  it('rejects map-has-key()', async () => {
    const result = await lint('$has: map-has-key($map, key)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-has-key');
    expect(result.warnings[0].text).toContain('map.has-key');
  });

  it('rejects map-keys()', async () => {
    const result = await lint('$keys: map-keys($map)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-keys');
    expect(result.warnings[0].text).toContain('map.keys');
  });

  it('rejects map-values()', async () => {
    const result = await lint('$vals: map-values($map)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('map-values');
    expect(result.warnings[0].text).toContain('map.values');
  });

  it('rejects str-length()', async () => {
    const result = await lint('$len: str-length("hello")');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('str-length');
    expect(result.warnings[0].text).toContain('string.length');
  });

  it('rejects comparable()', async () => {
    const result = await lint('$ok: comparable(1px, 1em)');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].text).toContain('comparable');
    expect(result.warnings[0].text).toContain('math.compatible');
  });

  it('rejects multiple deprecated calls in one declaration', async () => {
    const result = await lint('.x\n  color: mix(darken($a, 10%), $b, 50%)');
    expect(result.warnings).toHaveLength(2);
  });

  // --- GOOD: namespaced and user-defined functions ---

  it('accepts namespaced color.adjust()', async () => {
    const code = '@use "sass:color"\n\n.link\n  color: color.adjust($primary, $lightness: -10%)';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts namespaced math.div()', async () => {
    const code = [
      '@use "sass:math"',
      '',
      '@function to-rem($px)',
      '  @return math.div($px, 16) * 1rem',
    ].join('\n');
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts namespaced map.get()', async () => {
    const code = '@use "sass:map"\n\n.theme\n  color: map.get($colors, primary)';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts namespaced list.nth()', async () => {
    const code = '@use "sass:list"\n\n$first: list.nth($items, 1)';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts user-defined global function', async () => {
    const code = [
      '@function spacing($multiplier)',
      '  @return $multiplier * 8px',
      '',
      '.box',
      '  padding: spacing(2)',
    ].join('\n');
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts function name as substring in non-function context', async () => {
    const result = await lint('.darken\n  color: red');
    expect(result.warnings).toHaveLength(0);
  });

  // --- CSS-native functions excluded to prevent false positives ---

  it('accepts CSS min()', async () => {
    const result = await lint('.container\n  width: min(100px, 50vw)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS max()', async () => {
    const result = await lint('.container\n  height: max(200px, 10vh)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS round()', async () => {
    const result = await lint('.grid\n  width: round(up, 100.5px, 10px)');
    expect(result.warnings).toHaveLength(0);
  });

  describe('the math functions that CSS has too', () => {
    /**
     * Writes a stylesheet with one value.
     *
     * @param value - The value of a property
     * @returns The stylesheet
     *
     * @example
     * ```ts
     * at('round($a)'); // '…a\n  top: round($a)\n'
     * ```
     */
    const at = (value: string): string =>
      `@use "sass:math"\n$a: 26.4px\n$n: 2.6 !default\n$p: -10%\n$b: $a * 2\n$t: 1px\n$t: 2px\n$m: 1\n$m: 2px\n$k: (l: 5px)\n$l: 5px 2\na\n  top: ${value}\n`;

    it.each([
      ['round(26.4px)', 'math.round'],
      ['round(26px)', 'math.round'],
      ['round((2.5px))', 'math.round'],
      ['round(5vw)', 'math.round'],
      ['round(10.5%)', 'math.round'],
      ['round($a)', 'math.round'],
      ['round(-$a)', 'math.round'],
      ['round(-$n)', 'math.round'],
      ['round(- 2.5)', 'math.round'],
      ['round($b)', 'math.round'],
      ['round($t)', 'math.round'],
      ['round($a * 2)', 'math.round'],
      ['round(2 * $a)', 'math.round'],
      ['round($n * 1px)', 'math.round'],
      ['round($a + $a)', 'math.round'],
      ['round($a - 1)', 'math.round'],
      ['round(1 + $a)', 'math.round'],
      ['round($a / 2)', 'math.round'],
      ['round($a * $p)', 'math.round'],
      ['round($n % 1)', 'math.round'],
      ['round(math.div($a, 3))', 'math.round'],
      ['round(1px / 1px * 2.5px)', 'math.round'],
      ['round(math.percentage(0.555))', 'math.round'],
      ['round($number: 2.5)', 'math.round'],
      ['round($a...)', 'math.round'],
      ['calc(round($a) + 1px)', 'math.round'],
      ['max(-$a, 1px)', 'math.max'],
      ['max(+$a, 1px)', 'math.max'],
      ['max((-$a), 1px)', 'math.max'],
      ['max(-$a * 2, 1px)', 'math.max'],
      ['max($a % 5, 1px)', 'math.max'],
      ['max((1px 2px)...)', 'math.max'],
      ['min(- 5px, 2px)', 'math.min'],
      ['min(max(1px, -$a), 2px)', 'math.max'],
      ['abs(-$a)', 'math.abs'],
      ['abs(-$n)', 'math.abs'],
      ['abs($number: -5px)', 'math.abs'],
      ['abs($a % 5)', 'math.abs'],
    ])('reports %s, where Sass runs its own function', async (value, replacement) => {
      const { warnings } = await lint(at(value));
      expect(warnings.map(({ text }) => /Use '(.+)' instead/.exec(text)![1])).toEqual([
        replacement,
      ]);
      for (const sass of [sass1, sass2])
        expect(compile(sass, at(value)).ids).toContain('global-builtin');
    });

    it.each([
      'round(2.6)',
      'round($n)',
      'round($a / 2px)',
      'round($a / $a)',
      'round(math.div($a, 1px))',
      'round(var(--b))',
      'round(#{$a})',
      'round(1px + 1vw)',
      'round(calc(1px + 1vw))',
      'round($a, 5px)',
      'round(up, 101px, 10px)',
      'max($a, 1px)',
      'max(1px, 1vw)',
      'max(-5px, 2px)',
      'max(-1 * $a, 1px)',
      'max(math.abs(-$a), 1px)',
      'max(#{-$a}, 1px)',
      'min(1px, 2px)',
      'abs(-5px)',
      'abs($a)',
      'math.round($a)',
      'math.max(-$a, 1px)',
    ])('accepts %s', async (value) => {
      expect((await lint(at(value))).warnings).toEqual([]);
      for (const sass of [sass1, sass2]) {
        const { error, texts } = compile(sass, at(value));
        expect({ error, texts }).toEqual({ error: undefined, texts: [] });
      }
    });

    it.each([
      'abs(-10%)',
      'abs($p)',
      'abs(-$p)',
      'abs(-10% * 2)',
      'abs($number: -5%)',
      'abs(5% % 3%)',
    ])('accepts %s, which Dart Sass 2 writes to the CSS', async (value) => {
      expect((await lint(at(value))).warnings).toEqual([]);
      expect(compile(sass1, at(value)).ids).toEqual(['abs-percent']);
      const { css, texts } = compile(sass2, at(value));
      expect(css).toMatch(/top: abs\(-?\d+%\);/);
      expect(texts).toEqual([]);
    });

    it.each([
      'round(math.max($a, 1px))',
      'round(math.max($a, 2))',
      'round(math.div($l...))',
      'round(calc($a * 2))',
      'round($m)',
      'round($k-l)',
      'round(10px - 1, 5px)',
      'round(up, 10px - 1, 5px)',
      'max($a - 1, 1px)',
    ])('stays silent for %s, a known limit', async (value) => {
      const code = at(value.replace('$k-l', 'map.get($k, l)')).replace('\n', '\n@use "sass:map"\n');
      expect((await lint(code)).warnings).toEqual([]);
      expect(compile(sass2, code).ids).toContain('global-builtin');
    });

    describe('in @supports, where Sass writes the functions of CSS', () => {
      const supports = (test: string) => `$a: 26.4px\n@supports ${test}\n  a\n    b: c\n`;

      it.each([
        '(width: round(5.5px))',
        '(width: round($a))',
        '(width: calc(round(5.5px)))',
        '(width: foo(round(5.5px)))',
        'not ((width: round(5.5px)) or (top: 1px))',
        '(top: #{1px}) and (width: round(5.5px))',
        '(width: round(5.5px)) and (top: #{1px})',
        '/* #{ */ (width: round(5.5px))',
      ])('accepts %s', async (test) => {
        const options = { checkUnknownUnits: true };
        expect((await lint(supports(test), options)).warnings).toEqual([]);
        for (const sass of [sass1, sass2]) {
          const { css, error, texts } = compile(sass, supports(test));
          expect({ error, texts }).toEqual({ error: undefined, texts: [] });
          expect(css).toContain('round(');
        }
      });

      it.each([
        ['(width: round(-$a))', 19],
        ['(width: #{round(5.5px)})', 21],
        ['(width: foo(#{round(5.5px)}))', 25],
        ['(#{round(5.5px)}: 1px)', 14],
        ['(top: #{1px}) and (width: #{round(5.5px)})', 39],
      ])('reports %s', async (test, column) => {
        const { warnings } = await lint(supports(test));
        expect(warnings.map((warning: { column: number }) => warning.column)).toEqual([column]);
        for (const sass of [sass1, sass2])
          expect(compile(sass, supports(test)).ids).toContain('global-builtin');
      });

      it('reports round() in @media', async () => {
        const code = '@media (min-width: round(5.5px))\n  a\n    b: c\n';
        expect((await lint(code)).warnings).toHaveLength(1);
        expect(compile(sass2, code).ids).toEqual(['global-builtin']);
      });
    });

    describe('with checkUnknownUnits', () => {
      const options = { checkUnknownUnits: true };
      // Another file gives `$u` and `f()`, and Sass gets `26.4px` from both.
      const module = '$u: 26.4px\n@function f($a)\n  @return $a\n';
      const file = (value: string) =>
        `@use "sass:map"\n@use "sass:math"\n@use "m"\n$a: 26.4px\n$n: 2.6\n$d: 26.4px\n$d: 2\n$d: 3px\n$k: (l: 5px)\n$v: var(--b)\n$w: calc(1px + 1vw)\n@function g($a)\n  @return $a\n=c($p, $q: 1px)\n  top: ${value}\na\n  +c(26.4px)\n`;

      it.each([
        'round($p)',
        'round($q)',
        'round(m.$u)',
        'round($d)',
        'round(($p))',
        'round($p + 1px)',
        'round(2 * $p)',
        'round($p / 2)',
        'round(m.f(1.5px))',
        'round(g(1.5px))',
        'round(map.get($k, l))',
        'round(math.max($a, 1px))',
        'round(calc($a * 2))',
        'round(calc($p))',
        'round(max($p, 1px))',
        'round(max(-1px, 2px))',
        'round(1px + 1in)',
        'round(1vw / 1px)',
        'round($p * calc(2))',
        'round($a + hypot(3))',
        'round(if($n > 1, $p, 1px))',
      ])('reports %s', async (value) => {
        const code = file(value);
        expect((await lint(code)).warnings).toEqual([]);
        const { warnings } = await lint(code, options);
        expect(warnings).toHaveLength(1);
        expect(warnings[0].text).toContain("Use 'math.round' instead");
        for (const sass of [sass1, sass2])
          expect(compile(sass, code, module).ids).toContain('global-builtin');
      });

      it.each([
        'round(2.6)',
        'round($n)',
        'round($n * 2)',
        'round($a / 1px)',
        'round(var(--b))',
        'round((var(--b)))',
        'round($v)',
        'round($w)',
        'round(env(x))',
        'round(foo($a))',
        'round(#{$p})',
        'round(#{$p} + $p)',
        'round($p + var(--b))',
        'round($p * calc(1 + var(--b)))',
        'round(1px + 1vw)',
        'round($a + 1vw)',
        'round(max($a, 1vw))',
        'round(calc(1px + 1vw))',
        'round($n * calc(1px + 1vw))',
        'round(sqrt(4))',
        'round(min($n, 3))',
        'round(calc($n * 2))',
        'round(pi)',
        'round($p, 5px)',
        'round(up, $p, 5px)',
        'max($p, 1px)',
        'abs($p)',
        'math.round($p)',
      ])('accepts %s', async (value) => {
        const code = file(value);
        expect((await lint(code, options)).warnings).toEqual([]);
        for (const sass of [sass1, sass2]) {
          const { error, texts } = compile(sass, code, module);
          expect({ error, texts }).toEqual({ error: undefined, texts: [] });
        }
      });

      it('reports a division of two values that the file does not show', async () => {
        // Here both units go. With `$q: 2`, Sass gets `13.2px` and gives the deprecation.
        expect((await lint(file('round($p / $q)'), options)).warnings).toHaveLength(1);
      });

      it('reports round() of a sign too, beside the report of max()', async () => {
        const { warnings } = await lint(file('round(max(-$p, 1px))'), options);
        expect(warnings.map(({ text }) => /Use '(.+)' instead/.exec(text)![1])).toEqual([
          'math.round',
          'math.max',
        ]);
        expect(compile(sass2, file('round(max(-$p, 1px))'), module).ids).toHaveLength(2);
      });

      it('reads the functions of a file with @import', async () => {
        const code = (value: string) => `@import "m"\na\n  top: ${value}\n`;
        expect((await lint(code('round(f(1.5px))'), options)).warnings).toHaveLength(1);
        expect(compile(sass2, code('round(f(1.5px))'), module).ids).toContain('global-builtin');
        expect((await lint(code('round(var(--f))'), options)).warnings).toEqual([]);
      });

      it('accepts round() with an unknown value when the option is false', async () => {
        const { warnings } = await lint(file('round($p)'), { checkUnknownUnits: false });
        expect(warnings).toEqual([]);
      });

      it.each([{ checkUnknownUnits: 1 }, { unknownUnits: true }])(
        'refuses the option %j',
        async (option) => {
          const rules = { 'sass/no-global-function-names': [true, option] };
          const { results } = await stylelint.lint({
            code: '$a: percentage(1)\n',
            config: { ...config, rules },
          });
          expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
          expect(results[0]!.warnings).toEqual([]);
        },
      );
    });

    it.each([
      ['a parameter', '=c($a)\n  top: round($a)\na\n  +c(1.5px)\n'],
      ['a function of the file', '@function round($a)\n  @return 1\na\n  top: round(2.5px)\n'],
      ['a function of `as *`', '@use "sass:math" as *\na\n  top: round(2.5px) max(- 1px, 2px)\n'],
      ['a variable of a module', '@use "m"\n$a: 2px\na\n  top: round(m.$a)\n'],
      ['a variable of itself', '$i: 1.5px\n$i: $i + 1px\na\n  top: round($i)\n'],
      ['a custom property', 'a\n  --b: round(2.5px)\n'],
      ['a function of CSS', 'a\n  top: round(div(5px, 2))\n'],
    ])('accepts %s', async (_name, code) => {
      expect((await lint(code)).warnings).toEqual([]);
    });
  });

  it.each([
    'rgb(1, 2, 3)',
    'rgba(1, 2, 3, 0.5)',
    'hsl(200, 50%, 50%)',
    'hsla(1, 2%, 3%, 0.5)',
    'hwb(1 2% 3%)',
  ])('reports a function on the color %s, also in a variable', async (color) => {
    const code = `$h: (${color})\na\n  top: invert(${color}) grayscale(${color}) opacity($h)\n`;
    const { warnings } = await lint(code);
    expect(warnings.map(({ text }) => /'([\w-]+)'/.exec(text)![1])).toEqual([
      'invert',
      'grayscale',
      'opacity',
    ]);
    const ids = compile(sass1, code).ids.filter((id) => id === 'global-builtin');
    expect(ids).toHaveLength(3);
  });

  it('accepts a function of the file or of a module where a color stood', async () => {
    const own = '@function rgb-of($a)\n  @return $a\na\n  top: opacity(rgb-of(1))\n';
    expect((await lint(own)).warnings).toEqual([]);
    const module = '@use "ui"\na\n  top: opacity(ui.hsl(1))\n';
    expect((await lint(module)).warnings).toEqual([]);
  });

  it('reads color.hwb() as a color, and no other name that holds the name of one', async () => {
    const code = (value: string) => `@use "sass:color"\na\n  top: opacity(${value})\n`;
    expect((await lint(code('color.hwb(1 2% 3%)'))).warnings).toHaveLength(1);
    expect(compile(sass1, code('color.hwb(1 2% 3%)')).ids).toContain('global-builtin');
    for (const value of ['f-rgb(1)', 'rgb-of(1)']) {
      expect((await lint(code(value))).warnings, value).toEqual([]);
    }
  });

  it('refuses another option', async () => {
    const rules = { 'sass/no-global-function-names': ['never'] };
    const { results } = await stylelint.lint({
      code: '$a: percentage(1)\n',
      config: { ...config, rules },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });

  it('accepts CSS abs()', async () => {
    const result = await lint('.offset\n  margin-left: abs(-10px)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS filter invert()', async () => {
    const result = await lint('img\n  filter: invert(1)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS filter grayscale()', async () => {
    const result = await lint('img\n  filter: grayscale(100%)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS filter saturate()', async () => {
    const result = await lint('img\n  backdrop-filter: saturate(140%)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts the filter alpha() of Internet Explorer', async () => {
    const result = await lint('.el\n  filter: alpha(opacity=50)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts CSS opacity()', async () => {
    const result = await lint('.el\n  filter: opacity(50%)');
    expect(result.warnings).toHaveLength(0);
  });

  // --- Places, names and modules ---

  it.each([
    ['the name', '$a: mix(red, $b)\n', ['1:5-8 mix']],
    ['a comment and a line break', '$a: f(1, // red(\n  red(\n  $b))\n', ['2:3-6 red']],
    ['two calls', '$a: mix(darken($b, 1%), $c)\n', ['1:5-8 mix', '1:9-15 darken']],
    ['a name with _', '$a: map_get($b, c)\n', ['1:5-12 map-get']],
    ['a map and a default', '=m($a: (b: ceil(1.5)))\n  top: $a\n', ['1:12-16 ceil']],
    ['@return', '@function f($a)\n  @return red($a)\n', ['2:11-14 red']],
    [
      '@if and @else if',
      '@if nth($a, 1)\n  b\n    top: 0\n@else if nth($a, 2)\n  b\n    top: 0\n',
      ['1:5-8 nth', '4:10-13 nth'],
    ],
    ['@each', '@each $a in map-keys($b)\n  c\n    top: 0\n', ['1:13-21 map-keys']],
    ['an argument of a mixin', '+m(unit($a))\n', ['1:4-8 unit']],
    ['interpolation in a selector', 'a#{nth($a, 1)}\n  top: 0\n', ['1:4-7 nth']],
    ['interpolation in a string', '$a: "b #{nth($a, 1)}"\n', ['1:10-13 nth']],
    ['interpolation in a custom property', 'a\n  --b: #{red($c)}\n', ['2:10-13 red']],
    ['another module as *', '@use "sass:map" as *\n$a: ceil(1.5)\n', ['2:5-9 ceil']],
    ['a file that imports another file', '@import "a"\n$a: ceil(1.5)\n', ['2:5-9 ceil']],
    ['a method beside the function', '@function floor($a)\n  @return ceil($a)\n', ['2:11-15 ceil']],
    ['alpha() of a condition', '=m($a)\n  top: alpha($a or red)\n', ['2:8-13 alpha']],
    ['alpha() of a variable', '=m($a)\n  top: alpha($a)\n', ['2:8-13 alpha']],
    ['opacity() of a color', '$a: opacity(#fff)\n', ['1:5-12 opacity']],
    [
      'grayscale() of a color variable',
      '$b: red !default\na\n  color: grayscale($b)\n',
      ['3:10-19 grayscale'],
    ],
    ['invert() of a color', '$a: invert(red)\n', ['1:5-11 invert']],
    ['invert() of a color in parentheses', '$a: invert((red))\n', ['1:5-11 invert']],
    ['invert() with a weight', '=m($a)\n  color: invert($a, 10%)\n', ['2:10-16 invert']],
    ['saturate() with an amount', '=m($a)\n  color: saturate($a, 10%)\n', ['2:10-18 saturate']],
    [
      'feature-exists() of the module',
      '@use "sass:meta" as m\n$a: m.feature-exists("b")\n',
      ['2:5-21 m.feature-exists'],
    ],
    [
      'feature-exists() as *',
      '@use "sass:meta" as *\n$a: feature-exists("b")\n',
      ['2:5-19 feature-exists'],
    ],
    ['a byte order mark', '\ufeff$a: ceil(1.5)\n', ['1:5-9 ceil']],
  ])('reports %s', async (_name, code, expected) => {
    const { warnings } = await lint(code);
    expect(
      warnings.map(
        ({ line, column, endColumn, text }) =>
          `${line}:${column}-${endColumn} ${/'([^']+)'/.exec(text)?.[1]}`,
      ),
    ).toEqual(expected);
  });

  it.each([
    ['a function of the file', '$a: red($b)\n@function red($c)\n  @return $c\n'],
    ['a function of the file with _', '@function map_get($c)\n  @return $c\n$a: map-get($b)\n'],
    ['alpha() of the file', '@function alpha($c)\n  @return $c\n$a: alpha(red)\n'],
    ['a function of a module as *', '@use "sass:math" as *\n$a: percentage(0.5)\n'],
    ['alpha() of sass:color as *', '@use "sass:color" as *\n$a: alpha(red)\n'],
    ['a function of a project module', '@use "ui"\n$a: ui.red($b)\n'],
    ['feature-exists() of a project module', '@use "ui/meta"\n$a: meta.feature-exists($b)\n'],
    [
      'whiteness() and blackness(), which Sass writes to the CSS',
      '$a: whiteness(red) blackness(red)\n',
    ],
    ['a string', '$a: "darken(red, 1%)"\n'],
    ['a comment', '$a: 1 // darken(red, 1%)\n'],
    ['the text of a custom property', 'a\n  --b: red($c)\n'],
    ['a function in capitals', '$a: RED($b)\n'],
    ['invert() of a number', '$b: 50%\na\n  filter: invert($b)\n'],
    ['invert() of a variable with two kinds', '$b: 50%\n$b: red\na\n  filter: invert($b)\n'],
    ['invert() of a parameter', '=m($b)\n  filter: invert($b)\n'],
    ['grayscale() of a module variable', '@use "ui"\n$b: red\na\n  filter: grayscale(ui.$b)\n'],
    ['grayscale() and invert() with no argument', 'a\n  filter: grayscale() invert()\n'],
    ['opacity() of a variable', 'a\n  filter: opacity($b)\n'],
    ['saturate() of a variable', 'a\n  filter: saturate($b)\n'],
    ['saturate() of a rest argument', '=m($b...)\n  filter: saturate($b...)\n'],
  ])('accepts %s', async (_name, code) => {
    expect((await lint(code)).warnings).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('reports nothing on %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });
});
