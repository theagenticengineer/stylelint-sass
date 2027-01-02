import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/no-global-function-names';
const MODULES = ['color', 'list', 'map', 'math', 'meta', 'selector', 'string'];
const HEAD = `${MODULES.map((name) => `@use "sass:${name}"\n`).join('')}$c: #a1b2c3\n`;

/**
 * Runs an expression with Dart Sass.
 *
 * @param expression - A Sass expression
 * @param sass - The version of Dart Sass
 * @returns The value as text, and the deprecations by id
 */
function run(
  expression: string,
  sass: typeof sass1 | typeof sass2 = sass1,
): { value: string; ids: string[] } {
  const argument = expression.includes('keywords') ? '$k: 2' : '';
  const { css, ids, error } = compile(
    sass,
    `${HEAD}=m($args...)\n  top: meta.inspect(${expression})\na\n  +m(${argument})\n`,
  );
  expect(error).toBeUndefined();
  // Dart Sass 1 writes the keys of a module in quotes, and Dart Sass 2 without.
  return { value: /top: (.*);/s.exec(css)![1]!.replace(/"([\w-]+)":/g, '$1:'), ids };
}

/** The global functions that Dart Sass 2 removed. It writes a call to the CSS as text. */
const REMOVED = [
  ...['red', 'green', 'blue', 'hue', 'saturation', 'lightness', 'adjust-hue', 'saturate'],
  ...['desaturate', 'lighten', 'darken', 'opacify', 'fade-in', 'transparentize', 'fade-out'],
];

/**
 * Reads the report on a call.
 *
 * @param call - A call of a global function
 * @returns The text of each report
 */
async function report(call: string): Promise<string[]> {
  const { results } = await stylelint.lint({
    code: `@use "sass:meta"\n$c: #a1b2c3\n$r: ${call}\n`,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
  });
  return results[0]!.warnings.map(({ text }) => text.replace(` (${RULE})`, ''));
}

/** Each global function in a call, and the calls that give the same value. */
const SAME: [string, ...string[]][] = [
  ['red($c)', 'color.channel($c, "red", $space: rgb)'],
  ['green($c)', 'color.channel($c, "green", $space: rgb)'],
  ['blue($c)', 'color.channel($c, "blue", $space: rgb)'],
  ['hue($c)', 'color.channel($c, "hue", $space: hsl)'],
  ['saturation($c)', 'color.channel($c, "saturation", $space: hsl)'],
  ['lightness($c)', 'color.channel($c, "lightness", $space: hsl)'],
  ['alpha($c)', 'color.channel($c, "alpha")'],
  ['opacity($c)', 'color.channel($c, "alpha")'],
  ['adjust-color($c, $red: 1)', 'color.adjust($c, $red: 1)'],
  ['adjust-hue($c, 9deg)', 'color.adjust($c, $hue: 9deg)'],
  ['change-color($c, $red: 1)', 'color.change($c, $red: 1)'],
  ['complement($c)', 'color.complement($c)'],
  ['darken($c, 9%)', 'color.scale($c, $lightness: -9%)', 'color.adjust($c, $lightness: -9%)'],
  ['desaturate($c, 9%)', 'color.scale($c, $saturation: -9%)', 'color.adjust($c, $saturation: -9%)'],
  ['fade-in($c, 0.1)', 'color.scale($c, $alpha: 10%)', 'color.adjust($c, $alpha: 0.1)'],
  ['fade-out($c, 0.1)', 'color.scale($c, $alpha: -10%)', 'color.adjust($c, $alpha: -0.1)'],
  ['grayscale($c)', 'color.grayscale($c)'],
  ['ie-hex-str($c)', 'color.ie-hex-str($c)'],
  ['invert($c)', 'color.invert($c)'],
  ['lighten($c, 9%)', 'color.scale($c, $lightness: 9%)', 'color.adjust($c, $lightness: 9%)'],
  ['mix($c, red)', 'color.mix($c, red)'],
  ['opacify($c, 0.1)', 'color.scale($c, $alpha: 10%)', 'color.adjust($c, $alpha: 0.1)'],
  ['saturate($c, 9%)', 'color.scale($c, $saturation: 9%)', 'color.adjust($c, $saturation: 9%)'],
  ['scale-color($c, $red: 1%)', 'color.scale($c, $red: 1%)'],
  ['transparentize($c, 0.1)', 'color.scale($c, $alpha: -10%)', 'color.adjust($c, $alpha: -0.1)'],
  ['append(1 2, 3)', 'list.append(1 2, 3)'],
  ['index(1 2, 2)', 'list.index(1 2, 2)'],
  ['is-bracketed(1 2)', 'list.is-bracketed(1 2)'],
  ['join(1 2, 3)', 'list.join(1 2, 3)'],
  ['length(1 2)', 'list.length(1 2)'],
  ['list-separator(1 2)', 'list.separator(1 2)'],
  ['nth(1 2, 1)', 'list.nth(1 2, 1)'],
  ['set-nth(1 2, 1, 3)', 'list.set-nth(1 2, 1, 3)'],
  ['zip(1 2, 3 4)', 'list.zip(1 2, 3 4)'],
  ['map-get((a: 1), a)', 'map.get((a: 1), a)'],
  ['map-has-key((a: 1), a)', 'map.has-key((a: 1), a)'],
  ['map-keys((a: 1))', 'map.keys((a: 1))'],
  ['map-merge((a: 1), (b: 2))', 'map.merge((a: 1), (b: 2))'],
  ['map-remove((a: 1), a)', 'map.remove((a: 1), a)'],
  ['map-values((a: 1))', 'map.values((a: 1))'],
  ['abs(- 5px)', 'math.abs(- 5px)'],
  ['ceil(1.5)', 'math.ceil(1.5)'],
  ['comparable(1px, 1em)', 'math.compatible(1px, 1em)'],
  ['floor(1.5)', 'math.floor(1.5)'],
  ['max(- 5px, 2px)', 'math.max(- 5px, 2px)'],
  ['min(- 5px, 2px)', 'math.min(- 5px, 2px)'],
  ['percentage(0.5)', 'math.percentage(0.5)'],
  ['random(1)', 'math.random(1)'],
  ['round(1.5px)', 'math.round(1.5px)'],
  ['unit(1px)', 'math.unit(1px)'],
  ['unitless(1px)', 'math.is-unitless(1px)'],
  ['call(meta.get-function("lab"), 1% 2 3)', 'meta.call(meta.get-function("lab"), 1% 2 3)'],
  ['content-exists()', 'meta.content-exists()'],
  ['function-exists("lab")', 'meta.function-exists("lab")'],
  ['get-function("lab")', 'meta.get-function("lab")'],
  ['get-mixin("m")', 'meta.get-mixin("m")'],
  ['get-module("map")', 'meta.get-module("map")'],
  ['global-variable-exists("c")', 'meta.global-variable-exists("c")'],
  ['inspect(1)', 'meta.inspect(1)'],
  ['keywords($args)', 'meta.keywords($args)'],
  ['load("sass:map")', 'meta.load("sass:map")'],
  ['mixin-exists("m")', 'meta.mixin-exists("m")'],
  ['module-functions("map")', 'meta.module-functions("map")'],
  ['module-mixins("meta")', 'meta.module-mixins("meta")'],
  ['module-variables("math")', 'meta.module-variables("math")'],
  ['type-of(1)', 'meta.type-of(1)'],
  ['variable-exists("c")', 'meta.variable-exists("c")'],
  ['is-superselector("a", "a.b")', 'selector.is-superselector("a", "a.b")'],
  ['selector-append("a", ".b")', 'selector.append("a", ".b")'],
  ['selector-extend("a", "a", "b")', 'selector.extend("a", "a", "b")'],
  ['selector-nest("a", "b")', 'selector.nest("a", "b")'],
  ['selector-parse("a")', 'selector.parse("a")'],
  ['selector-replace("a", "a", "b")', 'selector.replace("a", "a", "b")'],
  ['selector-unify("a", ".b")', 'selector.unify("a", ".b")'],
  ['simple-selectors("a.b")', 'selector.simple-selectors("a.b")'],
  ['quote(a)', 'string.quote(a)'],
  ['str-index("ab", "b")', 'string.index("ab", "b")'],
  ['str-insert("ab", "c", 1)', 'string.insert("ab", "c", 1)'],
  ['str-length("ab")', 'string.length("ab")'],
  ['str-slice("ab", 1, 1)', 'string.slice("ab", 1, 1)'],
  ['to-lower-case("A")', 'string.to-lower-case("A")'],
  ['to-upper-case("a")', 'string.to-upper-case("a")'],
  ['unique-id()', 'string.unique-id()'],
  ['unquote("a")', 'string.unquote("a")'],
];

/**
 * Reads the name of the function that a call runs.
 *
 * @param call - A call, such as `math.ceil(1.5)`
 * @returns The name with its namespace
 */
const nameOf = (call: string): string => /^[\w.-]+/.exec(call)![0];

describe('the replacements of the global functions', () => {
  it.each(SAME)('%s', async (call, ...replacements) => {
    // A channel needs its arguments, so the message shows the whole call.
    const shown = replacements.map((text) =>
      nameOf(text) === 'color.channel' ? text.replace('$c', '$color') : nameOf(text),
    );
    expect(await report(call)).toEqual([
      `Unexpected global function '${nameOf(call)}'. Use '${shown.join("' or '")}' instead`,
    ]);

    const before = run(call);
    // Dart Sass gives no warning on this one.
    if (nameOf(call) !== 'ie-hex-str')
      expect(before.ids.join()).toMatch(/global-builtin|color-opacity/);
    const after = replacements.map((text) => run(text));
    const after2 = replacements.map((text) => run(text, sass2));
    expect([...after, ...after2].flatMap(({ ids }) => ids)).toEqual([]);
    const name = nameOf(call);
    const { value, ids } = run(call, sass2);
    if (REMOVED.includes(name)) {
      expect(value).toMatch(new RegExp(`^${name}\\(`));
      expect(ids).toEqual([]);
    } else if (name !== 'ie-hex-str') expect(ids.join()).toMatch(/global-builtin|color-opacity/);
    // `random()` and `unique-id()` change with each call. `color.scale()` comes first, and
    // `color.adjust()` after it gives the same color.
    if (name !== 'unique-id') {
      expect(after.at(-1)!.value).toBe(before.value);
      expect(after2.at(-1)!.value).toBe(before.value);
    }
  });

  it('holds each global function that Dart Sass warns on', () => {
    const covered = new Set(SAME.map(([call]) => nameOf(call)));
    const { value } = run(
      `(${MODULES.map((name) => `map.keys(meta.module-functions("${name}"))`).join(', ')})`,
    );
    const members = [...value.matchAll(/"([\w-]+)"/g)].map((match) => match[1]!);
    const names = members.flatMap((name) => [
      name,
      ...['color', 'list', 'map', 'selector', 'str'].map((prefix) => `${prefix}-${name}`),
      `${name}-color`,
    ]);
    // The argument is wrong for most functions. The warning comes before the error.
    const warned = names.filter((name) =>
      compile(sass1, `$r: ${name}("a")\n`).ids.includes('global-builtin'),
    );
    expect(warned.length).toBeGreaterThan(30);
    // `feature-exists()` has no replacement.
    expect(warned.filter((name) => !covered.has(name))).toEqual(['feature-exists']);
  });

  it.each(['feature-exists("at-error")', 'meta.feature-exists("at-error")'])(
    '%s has no replacement',
    async (call) => {
      const code = `@use "sass:meta"\n$r: ${call}\n`;
      const { results } = await stylelint.lint({
        code,
        config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
      });
      expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
        `Unexpected deprecated function '${nameOf(call)}'. Sass has no replacement (${RULE})`,
      ]);
      expect(run(call).ids).toContain('feature-exists');
      const global = compile(sass2, 'a\n  top: feature-exists("at-error")\n');
      expect(global).toMatchObject({ ids: [], css: expect.stringContaining('feature-exists(') });
      const { error } = compile(
        sass2,
        `@use "sass:meta"\n$r: ${call.replace(/^(?!meta)/, 'meta.')}\n`,
      );
      expect(error).toContain('Undefined function');
    },
  );

  it('`color.adjust()` goes past the end of a channel, where the old function stops', () => {
    expect(run('darken($c, 90%)').value).toBe('black');
    expect(run('color.adjust($c, $lightness: -90%)', sass2).value).toContain('-20.19');
  });
});
