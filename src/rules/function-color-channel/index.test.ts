import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/function-color-channel';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn function`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  const { warnings, parseErrors } = results[0]!;
  expect(parseErrors).toEqual([]);
  return warnings.map(
    ({ line, column, endColumn, text }) =>
      `${line}:${column}-${endColumn} ${/'([^']+)'/.exec(text)?.[1]}`,
  );
}

/**
 * Writes a stylesheet that runs a call of `sass:color`.
 *
 * @param call - The call, with `$c` for the color
 * @returns The stylesheet
 */
const sheet = (call: string): string => `@use "sass:color"\n$c: #a1b2c3\na\n  top: ${call}\n`;

const COLOR = '@use "sass:color"\n';

describe(RULE, () => {
  it.each([
    ['red', ', $space: rgb'],
    ['green', ', $space: rgb'],
    ['blue', ', $space: rgb'],
    ['hue', ', $space: hsl'],
    ['saturation', ', $space: hsl'],
    ['lightness', ', $space: hsl'],
    ['whiteness', ', $space: hwb'],
    ['blackness', ', $space: hwb'],
    ['alpha', ''],
    ['opacity', ''],
  ])('replaces color.%s() as Dart Sass suggests', async (name, space) => {
    const channel = name === 'opacity' ? 'alpha' : name;
    const replacement = `color.channel($color, "${channel}"${space})`;
    const { results } = await stylelint.lint({ code: `${COLOR}$a: color.${name}($c)\n`, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected deprecated function 'color.${name}'. Use '${replacement}' instead (${RULE})`,
    ]);

    const before = compile(sass1, sheet(`color.${name}($c)`));
    expect(before.texts.join()).toContain(replacement);
    for (const sass of [sass1, sass2]) {
      const after = compile(sass, sheet(replacement.replace('$color', '$c')));
      expect(after).toEqual({ css: before.css, ids: [], texts: [] });
    }
  });

  it('knows what Dart Sass 2 does with each function', () => {
    for (const name of ['red', 'hue', 'whiteness']) {
      const { error } = compile(sass2, sheet(`color.${name}($c)`));
      expect(error).toContain(`color.${name}() is no longer supported`);
    }
    for (const name of ['alpha', 'opacity']) {
      expect(compile(sass2, sheet(`color.${name}($c)`)).ids).toEqual(['color-opacity']);
    }
  });

  it('gives a whole number with math.round(), as color.red() did', () => {
    const mixed = 'color.mix(#a1b2c3, #000, 33%)';
    const channel = `color.channel(${mixed}, "red", $space: rgb)`;
    expect(compile(sass1, sheet(`color.red(${mixed})`)).css).toContain('top: 53;');
    expect(compile(sass2, sheet(channel)).css).toContain('top: 53.13;');
    const rounded = `@use "sass:math"\n${sheet(`math.round(${channel})`)}`;
    expect(compile(sass2, rounded).css).toContain('top: 53;');
  });

  it.each([
    ['1', sass1],
    ['2', sass2],
  ])('accepts each function of sass:color that Dart Sass %s keeps', async (_version, sass) => {
    const { css } = compile(
      sass,
      '@use "sass:color"\n@use "sass:map"\n@use "sass:meta"\n' +
        'a\n  top: #{map.keys(meta.module-functions("color"))}\n',
    );
    const names = /top: (.*);/.exec(css)![1]!.split(', ');
    expect(names.length).toBeGreaterThan(15);
    for (const name of names) {
      // A function that needs more arguments stops. The deprecated ones take the color alone.
      const { ids, error = '' } = compile(sass, sheet(`color.${name}($c)`));
      const refused = ids.length > 0 || error.includes('no longer supported');
      expect(await reports(`${COLOR}$a: color.${name}($c)\n`), name).toHaveLength(refused ? 1 : 0);
    }
  });

  it.each([
    ['an alias', '@use "sass:color" as my_c\n$a: my_c.red($b)\n', ['2:5-13 my_c.red']],
    ['sass:color as *', '@use "sass:color" as *\n$a: red($b)\n', ['2:5-8 red']],
    ['a named argument', `${COLOR}$a: color.red($color: $b)\n`, ['2:5-14 color.red']],
    ['a comment', `${COLOR}$a: 1 + /* b */ color.hue( /* c */ $b)\n`, ['2:17-26 color.hue']],
    ['a nested function', `${COLOR}$a: f(color.hue(color.mix($b, $c)))\n`, ['2:7-16 color.hue']],
    ['a map', `${COLOR}$a: (b: color.hue($b))\n`, ['2:9-18 color.hue']],
    ['a mixin argument', `${COLOR}+m($a: color.hue($b))\n`, ['2:8-17 color.hue']],
    ['a default', `${COLOR}=m($b, $a: color.hue($b))\n  top: $a\n`, ['2:12-21 color.hue']],
    ['@return', `${COLOR}@function f($b)\n  @return color.red($b)\n`, ['3:11-20 color.red']],
    ['@if', `${COLOR}@if color.red($b) > 1\n  a\n    top: 0\n`, ['2:5-14 color.red']],
    ['interpolation', `${COLOR}a\n  --b: #{color.red($b)}\n`, ['3:10-19 color.red']],
    [
      'the function of the module beside one of the file',
      `${COLOR}@function red($a)\n  @return color.red($a)\n`,
      ['3:11-20 color.red'],
    ],
    ['a byte order mark', `\ufeff${COLOR}$a: color.red($b)\n`, ['2:5-14 color.red']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['color.channel()', `${COLOR}$a: color.channel($b, "red", $space: rgb)\n`],
    ['the filter of Internet Explorer', 'a\n  filter: alpha(opacity=50)\n'],
    ['the global function', '$a: red($b)\n'],
    [
      'a function of the file beside sass:color as *',
      '@use "sass:color" as *\n@function red($a)\n  @return $a\n$b: red($c)\n',
    ],
    ['a project module', '@use "ui/color"\n$a: color.red($b)\n'],
    ['a project module as *', '@use "libs/color" as *\n$a: red($b)\n'],
    ['the function of another sass: module', '@use "sass:math" as color\n$a: color.red($b)\n'],
    ['a string', `${COLOR}$a: "color.red($b)"\n`],
    ['the text of a custom property', `${COLOR}a\n  --b: color.red($b)\n`],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['alpha(opacity=50)', 'opacity(50%)'])(
    'reports the filter %s after sass:color as *, where Dart Sass 2 stops',
    async (filter) => {
      const code = (load: string) => `${load}\na\n  filter: ${filter}\n`;
      const flat = code('@use "sass:color" as *');
      expect(await reports(flat)).toHaveLength(1);
      expect(compile(sass1, flat).ids).toEqual(['color-module-compat']);
      expect(compile(sass2, flat).error).toContain('is not a color');

      const named = code('@use "sass:color"');
      expect(await reports(named)).toEqual([]);
      for (const sass of [sass1, sass2]) {
        const { css, texts } = compile(sass, named);
        expect([css, texts]).toEqual([`a {\n  filter: ${filter};\n}`, []]);
      }
    },
  );

  it.each([
    ['color.opacity(50%)', 'opacity(<amount>)'],
    ['color.opacity($n)', 'opacity(<amount>)'],
    ['color.alpha(opacity=20)', 'alpha(<name>=<value>)'],
  ])('names the CSS filter for %s', async (call, form) => {
    const code = `${COLOR}$n: 0.5\n.a\n  filter: ${call}\n`;
    expect(compile(sass1, code).ids).toEqual(['color-module-compat']);
    expect(compile(sass2, code).error).toContain('is not a color');
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      `Unexpected deprecated function '${call.slice(0, call.indexOf('('))}'. ` +
        `Use the CSS filter '${form}' instead (${RULE})`,
    ]);
  });

  it.each(['color.alpha(50%)', 'color.opacity($c)', 'color.alpha($n)', 'color.alpha($n + 1)'])(
    'names color.channel() for %s',
    async (call) => {
      const code = `${COLOR}$n: 0.5\n$c: red\n$a: ${call}\n`;
      const { results } = await stylelint.lint({ code, config });
      expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
        expect.stringContaining(`Use 'color.channel($color, "alpha")' instead`),
      ]);
    },
  );

  it('names color.channel() for a number in color.red(), which CSS does not have', async () => {
    const { results } = await stylelint.lint({ code: `${COLOR}$a: color.red(50%)\n`, config });
    expect(results[0]!.warnings[0]!.text).toContain('color.channel($color, "red", $space: rgb)');
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('reports nothing on %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('refuses another option', async () => {
    const rules = { [RULE]: ['never'] };
    const code = `${COLOR}$a: color.red($b)\n`;
    const { results } = await stylelint.lint({ code, config: { ...config, rules } });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
