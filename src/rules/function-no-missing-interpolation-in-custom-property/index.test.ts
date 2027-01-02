import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/function-no-missing-interpolation-in-custom-property';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn name | property`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  return results[0]!.warnings.map(({ line, column, endColumn, text }) => {
    const [, name, property] =
      /^Expected function "(.+)" to be interpolated when using it with (.+) \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${name} | ${property}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a module', '@use "sass:math"\n.a\n  --x: math.div(1px, 2)\n', ['3:8-16 math.div | --x']],
    ['an alias', '@use "sass:math" as m\n.a\n  --x: m.div(1px, 2)\n', ['3:8-13 m.div | --x']],
    ['a module of the project', '@use "ui/_lib"\n.a\n  --x: lib.gap()\n', ['3:8-15 lib.gap | --x']],
    ['a built-in module with no @use', '.a\n  --x: map.get($m, k)\n', ['2:8-15 map.get | --x']],
    ['a global function', '.a\n  --x: darken(red, 10%)\n', ['2:8-14 darken | --x']],
    [
      'a function of `as *`',
      '@use "sass:math" as *\n.a\n  --x: div(1px, 2)\n',
      ['3:8-11 div | --x'],
    ],
    [
      'a function of the file',
      '@function my-gap($n)\n  @return $n\n.a\n  --x: my_gap(1)\n',
      ['4:8-14 my_gap | --x'],
    ],
    [
      'a call inside a CSS function',
      '.a\n  --x: calc(percentage(1) + 1px)\n',
      ['2:13-23 percentage | --x'],
    ],
    ['the outer call alone', '.a\n  --x: map-get(map-get($a, b), c)\n', ['2:8-15 map-get | --x']],
    [
      'two calls',
      '.a\n  --x: ceil(1.2) floor(1.2)\n',
      ['2:8-12 ceil | --x', '2:18-23 floor | --x'],
    ],
    ['a call after an interpolation', '.a\n  --x: #{$a} ceil(1.2)\n', ['2:14-18 ceil | --x']],
    ['an interpolated name', '.a\n  --#{$n}: ceil(1.2)\n', ['2:12-16 ceil | --#{$n}']],
    ['no space after the colon', '.a\n  --x:ceil(1.2)\n', ['2:7-11 ceil | --x']],
    ['a value on two lines', '.a\n  --x: (a,\n    ceil(1.2))\n', ['3:5-9 ceil | --x']],
    ['a mixin', '=m\n  --x: ceil(1.2)\n', ['2:8-12 ceil | --x']],
    ['a byte order mark', '\uFEFF.a\n  --x: ceil(1.2)\n', ['2:8-12 ceil | --x']],
    [
      'a percentage selector above',
      '@keyframes k\n  50%\n    --x: ceil(1.2)\n',
      ['3:10-14 ceil | --x'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['an interpolated call', '@use "sass:math"\n.a\n  --x: #{math.div(1px, 2)}\n'],
    ['nested interpolated calls', '.a\n  --x: calc(#{map-get(map-get($a, b), "}")} + 1px)\n'],
    [
      'CSS functions',
      '.a\n  --x: calc(min(1px, 2px) + max(1px, var(--y)))\n  --y: rgba(0 0 0 / 50%)\n',
    ],
    [
      'CSS functions with a Sass name',
      '.a\n  --x: invert(1) opacity(50%) round(up, 1px, 2px) random(1, 2)\n',
    ],
    ['an unknown function', '.a\n  --x: gap(1)\n'],
    ['a function of an unknown module', '@use "lib" as *\n.a\n  --x: gap(1)\n'],
    ['a plain CSS function', '@function --gap($n)\n  result: 1px\n.a\n  --x: --gap(1)\n'],
    ['a string', '.a\n  --x: "darken(red, 10%)"\n'],
    ['a string with a quote in its interpolation', `.a\n  --x: "#{f("it's")} ceil(1)"\n`],
    ['a comment', '.a\n  --x: 1px /* darken(red, 10%) */\n'],
    ['a variable before a parenthesis', '.a\n  --x: $darken(1)\n'],
    ['a part of a word', '.a\n  --x: my-darken(1) #{$a}darken(1)\n'],
    [
      'a property that Sass evaluates',
      '.a\n  width: ceil(1.2px)\n  #{--x}: ceil(1.2px)\n  $x: ceil(1.2)\n',
    ],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('accepts %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('follows a disable comment', async () => {
    expect(await reports(`.a\n  --x: ceil(1.2) /* stylelint-disable-line ${RULE} */\n`)).toEqual(
      [],
    );
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  --x: ceil(1)\n',
      config: { ...config, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
