import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/declaration-property-value-no-unknown';

const stylelintPackage = createRequire(import.meta.url)('stylelint/package.json') as {
  version: string;
};

/**
 * Lints `.sass` source with the rule alone.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @param config - More Stylelint configuration, such as `languageOptions`
 * @returns The result of the file
 */
async function lint(code: string, options: unknown = true, config: object = {}) {
  const result = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: options }, ...config },
  });
  return result.results[0]!;
}

/**
 * Lists the reports as `line:column-endLine:endColumn text`.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @param config - More Stylelint configuration
 * @returns One line per report
 */
async function reports(code: string, options: unknown = true, config: object = {}) {
  const { warnings } = await lint(code, options, config);
  return warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../__tests__/fixtures', name), 'utf8');

describe('sass/declaration-property-value-no-unknown', () => {
  describe('reports', () => {
    it('an unknown keyword, at the value', async () => {
      expect(await reports('.a\n  display: blok\n')).toEqual([
        `2:12-2:16 Unexpected unknown value "blok" for property "display" (${RULE})`,
      ]);
    });

    it('the unknown part of a list', async () => {
      expect(await reports('.a\n  margin: 0 auto 1\n')).toEqual([
        `2:18-2:19 Unexpected unknown value "1" for property "margin" (${RULE})`,
      ]);
    });

    it('an unknown value of a nested property child, by its full name', async () => {
      expect(await reports('.a\n  font:\n    family: sans-serif\n    size: 12pxx\n')).toEqual([
        `4:11-4:16 Unexpected unknown value "12pxx" for property "font-size" (${RULE})`,
      ]);
    });

    it('an unknown value of a nested property parent and of its child', async () => {
      expect(await reports('.a\n  margin: 0 auto 1\n    left: red\n')).toEqual([
        `2:18-2:19 Unexpected unknown value "1" for property "margin" (${RULE})`,
        `3:11-3:14 Unexpected unknown value "red" for property "margin-left" (${RULE})`,
      ]);
    });

    it('an unknown value before !important and a comment', async () => {
      expect(await reports('.a\n  top: 1pxx !important // note\n')).toEqual([
        `2:8-2:12 Unexpected unknown value "1pxx" for property "top" (${RULE})`,
      ]);
    });

    it('a named color where the property takes none', async () => {
      const found = await reports('.a\n  width: red\n');
      expect(found).toHaveLength(1);
      expect(found[0]).toContain('"red"');
    });

    it('a value that breaks the registered syntax of a custom property', async () => {
      const code = '@property --len\n  syntax: "<length>"\n  inherits: false\n.a\n  --len: red\n';
      const found = await reports(code);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/^5:10-5:13 Unexpected unknown value "red" for property "--len"/);
    });

    it.each([
      ['a mixin', '@mixin m\n  display: blok\n'],
      ['the = shorthand', '=m\n  display: blok\n'],
      ['the content block of an include', '.a\n  @include m\n    display: blok\n'],
      ['the content block of the + shorthand', '.a\n  +m\n    display: blok\n'],
      ['@if', '.a\n  @if $x\n    display: blok\n'],
      ['@media', '.a\n  @media (min-width: 1px)\n    display: blok\n'],
    ])('an unknown value inside %s', async (_name, code) => {
      expect(await reports(code)).toHaveLength(1);
    });
  });

  describe('accepts', () => {
    it.each([
      ['a known value', 'display: block'],
      ['a named color', 'color: red'],
      ['a variable', 'width: $gap'],
      ['a variable in a list', 'border: 1px solid $color'],
      ['a negated variable', 'margin: -$gap'],
      ['interpolation', 'width: calc(100% - #{$gap})'],
      ['an interpolated slash', 'font: #{$size}/#{$line} sans-serif'],
      ['a namespaced function', 'width: math.div(100%, 3)'],
      ['a user function', 'width: double(4px)'],
      ['a Sass color function', 'color: darken(red, 10%)'],
      ['a Sass color module function', 'color: color.adjust(red, $lightness: -10%)'],
      ['rgba() with a color and an alpha', 'color: rgba(red, 0.5)'],
      ['rgba() with a variable', 'color: rgba($color, 0.5)'],
      ['invert() of a color', 'color: invert(red)'],
      ['a CSS filter function', 'filter: invert(1)'],
      ['a Sass map function', 'color: map-get($colors, primary)'],
      ['an addition', 'width: 1px + 2px'],
      ['an addition with no spaces', 'width: 1px+2px'],
      ['a multiplication', 'width: 10px * 2'],
      ['a modulo', 'width: 10px % 3'],
      ['parentheses', 'width: (1px + 2px)'],
      ['a string concatenation', 'content: "a" + "b"'],
      ['the Sass if() function', 'width: if($a, 1px, 2px)'],
      ['calc()', 'width: calc(100% - 2px)'],
      ['var()', 'width: var(--w)'],
      ['a custom property', '--x: anything goes'],
      ['a vendor-prefixed property', '-webkit-box-orient: vertical'],
      ['a known value with !important', 'width: 100% !important'],
      ['a known value with no space before !important', 'width: 100%!important'],
      ['a value on two lines', 'width: calc(1px +\n    2px)'],
      ['an interpolated name', 'margin-#{$side}: blok'],
    ])('%s', async (_name, declaration) => {
      expect(await reports(`.a\n  ${declaration}\n`)).toEqual([]);
    });

    it('a nested property parent with children alone', async () => {
      expect(await reports('.a\n  font:\n    family: sans-serif\n    size: 12px\n')).toEqual([]);
    });

    it('a Sass variable and a map', async () => {
      expect(await reports('$display: blok\n$m: (display: blok)\n.a\n  $top: blok\n')).toEqual([]);
    });

    it('a descriptor of @font-face', async () => {
      expect(await reports('@font-face\n  font-family: x\n  src: url(a.woff)\n')).toEqual([]);
    });

    it.each(['sass-constructs.sass', 'valid.sass'])('the fixture %s', async (name) => {
      expect(await reports(fixture(name))).toEqual([]);
    });
  });

  describe('options', () => {
    it('ignoreProperties accepts a value of a property, by its full name', async () => {
      const code = '.a\n  display: blok\n  font:\n    size: huge\n';
      const options = [true, { ignoreProperties: { display: 'blok', 'font-size': '/^hu/' } }];
      expect(await reports(code, options)).toEqual([]);
    });

    it('ignoreProperties keeps the report of another value', async () => {
      const code = '.a\n  display: blok\n  top: 1pxx\n';
      const options = [true, { ignoreProperties: { display: 'blok' } }];
      expect(await reports(code, options)).toEqual([
        `3:8-3:12 Unexpected unknown value "1pxx" for property "top" (${RULE})`,
      ]);
    });

    it.each([
      ['a number in place of a list', { ignoreProperties: { top: 5 } }],
      ['a list with a number', { ignoreProperties: { top: [5] } }],
      ['a list', { ignoreProperties: ['top'] }],
      ['a string', { ignoreProperties: 'top' }],
    ])('ignoreProperties with %s is an invalid option', async (_name, options) => {
      const result = await lint('.a\n  top: 1pxx\n', [true, options]);
      expect(result.invalidOptionWarnings).toHaveLength(1);
      expect(result.invalidOptionWarnings[0]!.text).toContain(`rule "${RULE}"`);
      expect(result.errored).toBe(true);
    });

    // Stylelint 18 has no such options, and `languageOptions.syntax` does the same on each
    // supported version.
    it.each([
      ['propertiesSyntax', { propertiesSyntax: { display: '| blok' } }],
      ['typesSyntax', { typesSyntax: { 'my-size': 'huge' } }],
    ])('%s is an invalid option', async (name, options) => {
      const result = await lint('.a\n  display: blokk\n', [true, options]);
      expect(result.invalidOptionWarnings.map(({ text }) => text)).toEqual([
        `Invalid option name "${name}" for rule "${RULE}"`,
      ]);
    });

    it('languageOptions.syntax passes through to the core rule', async () => {
      const languageOptions = { syntax: { properties: { display: '| blok' } } };
      expect(await reports('.a\n  display: blok\n', true, { languageOptions })).toEqual([]);
      expect(await reports('.a\n  display: blokk\n', true, { languageOptions })).toHaveLength(1);
    });

    it('languageOptions.syntax extends a type, and keeps the report of another value', async () => {
      const languageOptions = {
        syntax: { properties: { top: '| <my-size>' }, types: { 'my-size': 'huge' } },
      };
      expect(await reports('.a\n  top: huge\n  left: huge\n', true, { languageOptions })).toEqual([
        `3:9-3:13 Unexpected unknown value "huge" for property "left" (${RULE})`,
      ]);
    });

    it('rejects an unknown secondary option', async () => {
      const { invalidOptionWarnings } = await lint('.a\n  top: 0\n', [true, { nope: true }]);
      expect(invalidOptionWarnings).toHaveLength(1);
    });
  });

  describe('functions of the stylesheet', () => {
    const declared =
      '@function color($n)\n  @return red\n@function my_scale($n)\n  @return $n * 4px\n';

    it('accepts a call of a function that the file declares, with a CSS function name', async () => {
      const code = `${declared}.a\n  color: color(primary)\n  border: 1px solid color(border)\n  width: my-scale(2)\n  height: my_scale(2)\n`;
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      ['@use ... as *', '@use "palette" as *\n'],
      ['@import', '@import "palette"\n'],
    ])(
      'accepts a rejected call with a CSS function name in a file with %s',
      async (_name, head) => {
        const code = `${head}.a\n  color: color(primary)\n  width: scale(2px)\n  display: blok\n`;
        expect(await reports(code)).toEqual([
          `5:12-5:16 Unexpected unknown value "blok" for property "display" (${RULE})`,
        ]);
      },
    );

    it.each([
      ['no @use and no @import', ''],
      ['a namespaced @use', '@use "palette"\n@use "sass:math" as m\n'],
      ['another function', '@function other($n)\n  @return $n\n'],
    ])('reports a wrong call of a CSS function in a file with %s', async (_name, head) => {
      const code = `${head}.a\n  transform: rotate(45)\n  color: rgb(1 2)\n`;
      expect(await reports(code)).toHaveLength(2);
    });
  });

  describe('a semicolon at the end of a declaration', () => {
    it('accepts valid values', async () => {
      const code =
        '.a\n  display: block;\n  color: red !important;\n  top: 0; // note\n' +
        '  margin: 0 auto ;\n  font:\n    size: 12px;\n';
      expect(await reports(code)).toEqual([]);
    });

    it('reports a wrong value at its place', async () => {
      expect(await reports('.a\n  display: blok;\n  top: 1 !important; // note\n')).toHaveLength(2);
      const [first] = await reports('.a\n  display: blok;\n');
      expect(first).toMatch(/^2:12-2:16 .+ "blok" for property "display" /);
    });
  });

  describe('an operator outside a CSS math function', () => {
    it.each([
      'min(10px, 5px)/2',
      'max(1px, 2px) / 2',
      '- 2px',
      '+ 2px',
      '+calc(2px)',
      '10px -\n    2px',
    ])('accepts width: %s', async (value) => {
      expect(await reports(`.a\n  width: ${value}\n  top: 0\n`)).toEqual([]);
    });

    it('accepts font: 12px/1.5 over a line break, and grid-area: 1 / 2', async () => {
      const code = '.a\n  font: 12px/\n    1.5 serif\n  grid-area: 1 /\n    2\n';
      expect(await reports(code)).toEqual([]);
    });
  });

  describe('a legacy color call that Sass repairs', () => {
    it.each([
      'hsl(120, 50, 50)',
      'hsl(120, 50%, 50)',
      'rgb(10%, 20, 30)',
      'rgba(red, 0.5)',
      'rgba(#fff, .5)',
      'hsla(red, 0.5)',
    ])('accepts color: %s', async (value) => {
      expect(await reports(`.a\n  color: ${value}\n`)).toEqual([]);
    });

    it.each([
      'border: 1px solid rgba(red, .1)',
      'box-shadow: 0 2px 4px rgba(#000, .2), 0 0 1px hsl(120, 50, 50)',
      'background: linear-gradient(rgba(red, .5), blue)',
    ])('accepts it beside plain parts: %s', async (declaration) => {
      expect(await reports(`.a\n  ${declaration}\n`)).toEqual([]);
    });

    it.each([
      ['before the call', 'border: 1px soild rgba(0, 0, 0, .1)', '2:15-2:20', 'soild', 'border'],
      ['before a repaired call', 'border: 1px soild rgba(red, .1)', '2:15-2:20', 'soild', 'border'],
      ['after a repaired call', 'border: rgba(red, .1) soild 1px', '2:25-2:30', 'soild', 'border'],
      [
        'in a list with the call',
        'box-shadow: 0 2pxx 4px rgba(0, 0, 0, .2)',
        '2:17-2:21',
        '2pxx',
        'box-shadow',
      ],
      [
        'in a list with a repaired call',
        'box-shadow: 0 2pxx 4px rgba(#000, .2)',
        '2:17-2:21',
        '2pxx',
        'box-shadow',
      ],
    ])('reports a mistake %s', async (_name, declaration, range, value, property) => {
      expect(await reports(`.a\n  ${declaration}\n`)).toEqual([
        `${range} Unexpected unknown value "${value}" for property "${property}" (${RULE})`,
      ]);
    });

    it('names a function around the call as written', async () => {
      expect(await reports('.a\n  background: linear-gradient(blok, rgba(red, .5))\n')).toEqual([
        `2:15-2:51 Unexpected unknown value "linear-gradient(blok, rgba(red, .5))" for property "background" (${RULE})`,
      ]);
    });

    // Sass writes such a call as it is, and the core rule skips a value with an unknown var().
    it.each(['color: rgba(var(--rgb), .5)', 'border: 1px soild rgba(var(--rgb), .5)'])(
      'stays silent beside var(), as the core rule on the CSS: %s',
      async (declaration) => {
        expect(await reports(`.a\n  ${declaration}\n`)).toEqual([]);
      },
    );

    // Sass knows the lower-case names alone, so the CSS holds this call as written.
    it('reports a wrong call in upper case', async () => {
      expect(await reports('.a\n  color: RGBA(#fff, .5)\n')).toHaveLength(1);
      expect(await reports('.a\n  color: RGBA(0, 0, 0, .5)\n')).toEqual([]);
    });

    it('takes an entry of ignoreProperties that names the call', async () => {
      const code = '.a\n  border: 1px soild rgba(red, .5)\n';
      const options = (value: string) => [true, { ignoreProperties: { border: value } }];
      expect(await reports(code, options('/rgba/'))).toEqual([]);
      expect(await reports(code, options('/hsla/'))).toHaveLength(1);
    });

    it.each([
      ['the name of the plain color', '/red/', 1],
      ['a name that the author wrote', '/soild/', 0],
    ])('reads ignoreProperties on the source text: %s', async (_name, entry, count) => {
      const code = '.a\n  border: 1px soild rgba(0, 0, 0, .1)\n';
      const options = [true, { ignoreProperties: { border: entry } }];
      expect(await reports(code, options)).toHaveLength(count);
    });

    it('reads a value on two lines as one line in ignoreProperties', async () => {
      const code = '.a\n  transform: translate(1pxx,\n    2px)\n';
      expect(await reports(code)).toHaveLength(1);
      const options = [true, { ignoreProperties: { transform: '/^translate.1pxx,.*2px.$/' } }];
      expect(await reports(code, options)).toEqual([]);
    });

    it('reports a color in a place that takes no color, with the call as written', async () => {
      expect(await reports('.a\n  width: rgba(red, .5)\n')).toEqual([
        `2:10-2:23 Unexpected unknown value "rgba(red, .5)" for property "width" (${RULE})`,
      ]);
    });
  });

  describe('a subtraction with no spaces', () => {
    it.each(['10px-2px', '100%-10%', '10px-$a', 'calc(10px)-2px'])(
      'accepts width: %s',
      async (value) => {
        expect(await reports(`.a\n  width: ${value}\n`)).toEqual([]);
      },
    );

    it('accepts z-index: 20-5', async () => {
      expect(await reports('.a\n  z-index: 20-5\n')).toEqual([]);
    });

    it('reports an identifier with a hyphen', async () => {
      expect(await reports('.a\n  width: red-blue\n')).toEqual([
        `2:10-2:18 Unexpected unknown value "red-blue" for property "width" (${RULE})`,
      ]);
    });
  });

  describe('a value on several lines', () => {
    it.each([
      ['a // comment inside parentheses', 'grid-template-columns: repeat(2, // two\n    1fr)'],
      ['a // comment in a gradient', 'background: linear-gradient(red, // from\n    blue)'],
      ['a line break inside square brackets', 'grid-template-columns: [full-start\n    a] 1fr'],
      ['a block comment', 'margin: 1px /* top */ 2px'],
    ])('accepts %s', async (_name, declaration) => {
      expect(await reports(`.a\n  ${declaration}\n  top: 0\n`)).toEqual([]);
    });

    it('reports a wrong value on the second line, at its place', async () => {
      const code = '.a\n  grid-template-columns: repeat(2, // two\n    1fr) blok\n';
      expect(await reports(code)).toEqual([
        `3:10-3:14 Unexpected unknown value "blok" for property "grid-template-columns" (${RULE})`,
      ]);
    });

    it('names a wrong call on one line, and reports the lines that it spans', async () => {
      const code = '.a\n  grid-template-columns: repeat(2, // two\n    1frr)\n';
      expect(await reports(code)).toEqual([
        `2:26-3:10 Unexpected unknown value "repeat(2, 1frr)" for property "grid-template-columns" (${RULE})`,
      ]);
    });
  });

  describe('the place of a report', () => {
    it.each([
      ['margin: 10 10px', '2:11-2:13', '10'],
      ['margin: 1 auto 10px', '2:11-2:12', '1'],
      ['margin: 1px 1 auto 1', '2:15-2:16', '1'],
      ['transition: opacity 1s bar, color 1s bar', '2:26-2:29', 'bar'],
    ])('%s: the first rejected part', async (declaration, range, part) => {
      const [first] = await reports(`.a\n  ${declaration}\n`);
      expect(first).toMatch(new RegExp(`^${range} Unexpected unknown value "${part}" for `));
    });

    it('stays on the line of the declaration when the rejected part is there', async () => {
      const value = 'margin: 1 auto calc(1px +\n    10px)';
      // Stylelint 17.8 calls the wrong part of a value with calc() an invalid math expression.
      const found = await reports(`.a\n  ${value}\n`);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/^2:11-2:12 .+ "1" for property "margin" /);
      const disabled = `.a\n  // stylelint-disable-next-line ${RULE}\n  ${value}\n`;
      expect(await reports(disabled)).toEqual([]);
    });

    it('sits on the second line for a part that is there, past a disable-next-line', async () => {
      const disabled = `.a\n  // stylelint-disable-next-line ${RULE}\n  margin: calc(1px +\n    10px) blok\n`;
      const found = await reports(disabled);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/^4:11-4:15 .+ "blok" for property "margin" /);
    });
  });

  // Stylelint 17.8 skips a value with var(). Later versions check the registered value.
  it('names the wrong value of a report through var()', async () => {
    const code =
      '@property --w\n  syntax: "<color>"\n  inherits: false\n  initial-value: red\n.a\n  width: var(--w)\n';
    const found = await reports(code);
    const checksVar = Number(stylelintPackage.version.split('.')[0]) >= 18;
    if (checksVar) {
      expect(found).toEqual([
        `6:10-6:18 Unexpected unknown value "red" for property "width", via "var(--w)" (${RULE})`,
      ]);
    } else {
      expect(found).toEqual([]);
    }
  });

  describe('in a mixin body and in the content block of an include', () => {
    it.each([
      ['a mixin body', '=face\n  font-weight: 100 900\n  src: url(a.woff) format("woff")\n'],
      ['the content block of an include', '+ff(x)\n  font-weight: 100 900\n'],
      ['a mixin for @page', '=pg\n  size: A4\n'],
    ])('accepts a value that fits the descriptor: %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      [
        'a mixin that the file includes inside a nested property',
        '=m\n  size: 4\n.a\n  tab:\n    @include m\n',
      ],
      [
        'a mixin for a descriptor inside a nested property',
        '=m\n  display: swap\n@font-face\n  font:\n    @include m\n',
      ],
      [
        'content for @content inside a nested property',
        '=m\n  border:\n    @content\n.a\n  +m\n    top-width: thin\n',
      ],
    ])('accepts a value that fits the joined property: %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      ['a mixin body that a style rule includes', '=m\n  width: 10\n.a\n  +m\n', ['10']],
      [
        'a mixin body that no place includes',
        '=m\n  width: 10\n  transform: uppercase\n  position: center\n',
        ['10', 'uppercase', 'center'],
      ],
      ['the content block of an include', '.a\n  +m\n    width: 10\n', ['10']],
      [
        'a value that fits no joined property',
        '=m\n  size: blok\n  width: 10\n.a\n  tab:\n    @include m\n',
        ['blok', '10'],
      ],
      ['a style rule', '.a\n  size: 4\n', ['4']],
    ])('reports a value in %s', async (_name, code, values) => {
      expect(await reports(code)).toEqual(
        values.map((value) => expect.stringContaining(`unknown value "${value}"`)),
      );
    });

    it.each([
      [
        'a wrong keyword',
        '=m\n  weight: blod\n.a\n  font:\n    @include m\n',
        '2:11-2:15 Unexpected unknown value "blod" for property "font-weight"',
      ],
      [
        'a wrong part of a list',
        '=m\n  style: solid soild\n.a\n  border:\n    @include m\n',
        '2:16-2:21 Unexpected unknown value "soild" for property "border-style"',
      ],
      [
        'a wrong part beside a legacy color call',
        '=m\n  inline: 1px soild rgba(red, .5)\n.a\n  border:\n    @include m\n',
        '2:15-2:20 Unexpected unknown value "soild" for property "border-inline"',
      ],
      [
        'content for @content inside a nested property',
        '=m\n  text:\n    @content\n.a\n  +m\n    align: middle\n',
        '6:12-6:18 Unexpected unknown value "middle" for property "text-align"',
      ],
    ])('reports by the joined name: %s', async (_name, code, expected) => {
      expect(await reports(code)).toEqual([`${expected} (${RULE})`]);
    });

    it.each([
      ['a value that fits', '=m\n  weight: bold\n  style: italic\n.a\n  font:\n    @include m\n'],
      [
        'a value that fits one of two places',
        '=m\n  style: italic\n.a\n  font:\n    @include m\n  border:\n    @include m\n',
      ],
      ['a variable', '=m\n  weight: $w\n.a\n  font:\n    @include m\n'],
      ['a name that fits no property there', '=m\n  radius: blod\n.a\n  font:\n    @include m\n'],
    ])('stays silent by the joined name for %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it('reports a value that fits neither of two places', async () => {
      const code = '=m\n  style: blod\n.a\n  font:\n    @include m\n  border:\n    @include m\n';
      expect(await reports(code)).toHaveLength(1);
    });

    it('reports a value that fits no property and no descriptor', async () => {
      expect(await reports('=face\n  font-weight: blok\n  display: blok\n')).toHaveLength(2);
    });

    it('reports the descriptor value in a style rule', async () => {
      expect(await reports('.a\n  font-weight: 100 900\n')).toHaveLength(1);
    });
  });

  it('reports the value of a nested property parent that is no full shorthand', async () => {
    expect(await reports('.a\n  font: 12px\n    family: serif\n')).toEqual([
      `2:9-2:13 Unexpected unknown value "12px" for property "font" (${RULE})`,
    ]);
  });

  it('reports at the same place in a file with a byte order mark', async () => {
    const code = '.a\n  display: blok\n  margin: 1px blok 2px\n';
    expect(await reports(`\uFEFF${code}`)).toEqual(await reports(code));
    expect(await reports(code)).toEqual([
      `2:12-2:16 Unexpected unknown value "blok" for property "display" (${RULE})`,
      `3:15-3:19 Unexpected unknown value "blok" for property "margin" (${RULE})`,
    ]);
  });

  it('keeps a comment between the name and the colon out of the name', async () => {
    expect(await reports('.a\n  display/* c */: blok\n')).toEqual([
      `2:19-2:23 Unexpected unknown value "blok" for property "display" (${RULE})`,
    ]);
  });

  it('reports past a disable comment for the name of the core rule', async () => {
    const code =
      '.a\n  // stylelint-disable-next-line declaration-property-value-no-unknown\n  display: blok\n';
    expect(await reports(code)).toHaveLength(1);
  });

  it('stays silent inside @keyframes, as the core rule does', async () => {
    expect(await reports('@keyframes x\n  from\n    display: blok\n')).toEqual([]);
  });

  describe('beside another rule on the CSS view', () => {
    let folder = '';

    beforeAll(() => {
      folder = mkdtempSync(resolve(import.meta.dirname, '../../__tests__/tmp-value-run-'));
    });

    afterAll(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    it.each([
      ['the property rule', '.a\n  colr: red\n', 'sass/property-no-unknown'],
      ['the value rule', '.a\n  display: blok\n', RULE],
    ])('keeps the error of %s in the cache', async (_name, code, rule) => {
      const file = join(folder, `${rule.replace('/', '-')}.sass`);
      writeFileSync(file, code);
      for (let run = 0; run < 2; run++) {
        const { errored, results } = await stylelint.lint({
          files: file,
          cache: true,
          cacheLocation: join(folder, `${rule.replace('/', '-')}.cache`),
          config: {
            customSyntax,
            plugins: ['./src/index.ts'],
            rules: { 'sass/property-no-unknown': true, [RULE]: true },
          },
        });
        expect(errored).toBe(true);
        expect(results.flatMap((r) => r.warnings.map((w) => w.rule))).toEqual([rule]);
      }
    });
  });

  it('leaves the file free of errors when each value is a Sass expression', async () => {
    const sass = '.a\n  width: 1px + 2px\n  color: darken(red, 10%)\n';
    expect((await lint(sass)).errored).toBe(false);
    expect((await lint('.a\n  display: blok\n')).errored).toBe(true);
  });

  it('reports when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
    const result = await postcss([stylelint({ config })]).process('.a\n  display: blok\n', {
      syntax: customSyntax,
      from: undefined,
    });
    expect(result.warnings().map((warning) => warning.text)).toEqual([
      `Unexpected unknown value "blok" for property "display" (${RULE})`,
    ]);
  });

  it('honours a stylelint-disable comment for its own name', async () => {
    const code = `.a\n  // stylelint-disable-next-line ${RULE}\n  display: blok\n`;
    expect(await reports(code)).toEqual([]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
