import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';

/**
 * Known mistakes: each case holds one wrong name or one wrong value, in one shape of blocks.
 * Dart Sass compiles the case, the core rule reports the compiled CSS, and the rule of the
 * plugin reports the `.sass` source. The one silent group is a value that Sass computes in part.
 */

/** The Dart Sass that sass-parser depends on. */
const dartSass = createRequire(createRequire(import.meta.url).resolve('sass-parser'))('sass') as {
  compileString(source: string, options: object): { css: string };
};

const NAME_RULE = 'property-no-unknown';
const VALUE_RULE = 'declaration-property-value-no-unknown';

/** The start of each case. */
const PRELUDE = '@use "sass:math"\n$c: red\n$g: 4px\n';

/** Wrong declarations: the core rule that reports each one, and its text. */
const DECLARATIONS = [
  [NAME_RULE, 'colr: red'],
  [NAME_RULE, 'radius: 4px'],
  [NAME_RULE, 'align: center'],
  [VALUE_RULE, 'width: 10'],
  [VALUE_RULE, 'transform: uppercase'],
  [VALUE_RULE, 'position: center'],
  [VALUE_RULE, 'border: 1px soild red'],
] as const;

// The shapes around a declaration.
const SHAPES: [string, (declaration: string) => string][] = [
  ['a plain rule', (d) => `.a\n  ${d}\n`],
  ['a mixin body', (d) => `=m\n  ${d}\n.a\n  +m\n`],
  ['an include block', (d) => `=m\n  @content\n.a\n  +m\n    ${d}\n`],
  ['control flow', (d) => `.a\n  @if true\n    ${d}\n`],
  ['control flow in a mixin', (d) => `=m\n  @each $i in 1\n    ${d}\n.a\n  +m\n`],
  ['a declaration with !important', (d) => `.a\n  ${d} !important\n`],
  ['a declaration with a trailing ;', (d) => `.a\n  ${d};\n`],
];

/** Wrong parts of a nested group: the core rule, the name of the group, and the child. */
const GROUPS = [
  [NAME_RULE, 'font', 'sise: 1px'],
  [NAME_RULE, 'border', 'radus: 1px'],
  [VALUE_RULE, 'font', 'weight: blod'],
  [VALUE_RULE, 'border', 'style: soild'],
  [VALUE_RULE, 'margin', 'top: auto 1'],
] as const;

// The shapes around a nested group.
const GROUP_SHAPES: [string, (group: string, child: string) => string][] = [
  ['a nested group', (g, d) => `.a\n  ${g}:\n    ${d}\n`],
  ['a nested group under control flow', (g, d) => `.a\n  ${g}:\n    @if true\n      ${d}\n`],
  ['a nested group in a mixin', (g, d) => `=m\n  ${g}:\n    ${d}\n.a\n  +m\n`],
  ['a mixin inside a nested group', (g, d) => `=m\n  ${d}\n.a\n  ${g}:\n    @include m\n`],
];

/** A wrong part beside a function call that leaves the rest of the value as written. */
const BESIDE_CALL = [
  'border: 1px soild rgba(0, 0, 0, .1)',
  'border: rgba(red, .5) soild 1px',
  'border: hsl(120, 50, 50) 1px soild',
  'box-shadow: 0 2pxx 4px rgba(0, 0, 0, .2)',
  'box-shadow: 0 2pxx 4px rgb(0 0 0 / 20%)',
  'margin: calc(1px + 2px) auto 1',
];

/** A wrong part beside a part that Sass computes. The rule reads no result of Sass. */
const BESIDE_EXPRESSION = [
  'border: 1px soild $c',
  'margin: $g auto 1',
  'border: 1px soild darken(red, 10%)',
  'margin: math.div(4px, 2) auto 1',
];

/**
 * Counts the reports of the core rule on the compiled CSS, and of the rule of the plugin on the
 * source.
 *
 * @param rule - The name of the core rule
 * @param body - The source after the prelude
 * @returns The two answers: `true` for one report or more
 */
async function answers(rule: string, body: string): Promise<{ css: boolean; sass: boolean }> {
  const source = PRELUDE + body;
  const { css } = dartSass.compileString(source, { syntax: 'indented', logger: { warn() {} } });
  const core = await stylelint.lint({ code: css, config: { rules: { [rule]: true } } });
  const own = await stylelint.lint({
    code: source,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [`sass/${rule}`]: true } },
  });
  return { css: core.results[0]!.warnings.length > 0, sass: own.results[0]!.warnings.length > 0 };
}

describe('known mistakes', () => {
  const inShapes = SHAPES.flatMap(([shape, write]) =>
    DECLARATIONS.map(([rule, text]) => ({ rule, text, shape, body: write(text) })),
  );
  const inGroups = GROUP_SHAPES.flatMap(([shape, write]) =>
    GROUPS.map(([rule, group, text]) => ({ rule, text, shape, body: write(group, text) })),
  );

  it.each([...inShapes, ...inGroups])('reports $text in $shape', async ({ rule, body }) => {
    expect(await answers(rule, body)).toEqual({ css: true, sass: true });
  });

  it.each(BESIDE_CALL)('reports the wrong part of %s', async (text) => {
    expect(await answers(VALUE_RULE, `.a\n  ${text}\n`)).toEqual({ css: true, sass: true });
  });

  it.each(BESIDE_EXPRESSION)('stays silent where Sass computes a part: %s', async (text) => {
    expect(await answers(VALUE_RULE, `.a\n  ${text}\n`)).toEqual({ css: true, sass: false });
  });
});
