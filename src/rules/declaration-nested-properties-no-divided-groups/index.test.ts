import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/declaration-nested-properties-no-divided-groups';

/**
 * Lists the reports of the rule as `line:column-endLine:endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const result = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } },
  });
  return result.results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

const message = (name: string) =>
  `Expected all nested properties of "${name}" to be in one group (${RULE})`;

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../__tests__/fixtures', name), 'utf8');

describe('sass/declaration-nested-properties-no-divided-groups', () => {
  describe('reports', () => {
    it('each group of a property that has two groups in one block', async () => {
      const code = '.a\n  font:\n    size: 1px\n  top: 0\n  font:\n    weight: 700\n';
      expect(await reports(code)).toEqual([
        `2:3-2:7 ${message('font')}`,
        `5:3-5:7 ${message('font')}`,
      ]);
    });

    it('a group with a value and a group with children alone', async () => {
      const code = '.a\n  margin: 0\n    left: 1px\n  margin:\n    right: 1px\n';
      expect(await reports(code)).toEqual([
        `2:3-2:9 ${message('margin')}`,
        `4:3-4:9 ${message('margin')}`,
      ]);
    });

    it('three groups', async () => {
      const code =
        '.a\n  font:\n    size: 1px\n  font:\n    weight: 700\n  font:\n    style: italic\n';
      expect(await reports(code)).toHaveLength(3);
    });

    it('divided groups inside a nested property', async () => {
      const code = '.a\n  border:\n    top:\n      width: 1px\n    top:\n      style: solid\n';
      expect(await reports(code)).toEqual([
        `3:5-3:8 ${message('top')}`,
        `5:5-5:8 ${message('top')}`,
      ]);
    });

    it.each([
      [
        '@media',
        '.a\n  @media (min-width: 1px)\n    font:\n      size: 1px\n    font:\n      weight: 1\n',
      ],
      ['a mixin', '@mixin m\n  font:\n    size: 1px\n  font:\n    weight: 1\n'],
      ['the = shorthand', '=m\n  font:\n    size: 1px\n  font:\n    weight: 1\n'],
      [
        'the content block of an include',
        '.a\n  @include m\n    font:\n      size: 1px\n    font:\n      weight: 1\n',
      ],
      [
        'the content block of the + shorthand',
        '.a\n  +m\n    font:\n      size: 1px\n    font:\n      weight: 1\n',
      ],
    ])('divided groups inside %s', async (_name, code) => {
      expect(await reports(code)).toHaveLength(2);
    });
  });

  describe('accepts', () => {
    it.each([
      ['one group', '.a\n  font:\n    size: 1px\n    weight: 700\n'],
      ['groups of two properties', '.a\n  font:\n    size: 1px\n  margin:\n    left: 0\n'],
      [
        'one group in each of two blocks',
        '.a\n  font:\n    size: 1px\n.b\n  font:\n    weight: 1\n',
      ],
      [
        'a group in a block and one in its nested rule',
        '.a\n  font:\n    size: 1px\n  .b\n    font:\n      weight: 1\n',
      ],
      [
        'a group in each branch of @if',
        '.a\n  @if $x\n    font:\n      size: 1px\n  @else\n    font:\n      size: 2px\n',
      ],
      [
        'a group and a plain declaration of the same name',
        '.a\n  margin: 0\n  margin:\n    left: 1px\n',
      ],
      ['a group and a full name', '.a\n  font-size: 1px\n  font:\n    weight: 700\n'],
      [
        'two groups with an interpolated name',
        '.a\n  #{$p}:\n    left: 0\n  #{$p}:\n    right: 0\n',
      ],
    ])('%s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each(['sass-constructs.sass', 'valid.sass'])('the fixture %s', async (name) => {
      expect(await reports(fixture(name))).toEqual([]);
    });
  });

  it('reads a group that holds children and no method of PostCSS', async () => {
    // Stylelint rebuilds the nodes of another copy of PostCSS, and a declaration with children
    // has no `each` after that.
    const parse = (css: string) => {
      const root = postcss.parse(css);
      root.walkDecls('font', (decl) => {
        const child = postcss.decl({ prop: 'size', value: '1px', source: decl.source });
        Object.assign(decl, { nodes: [child] });
      });
      return root;
    };
    const { results } = await stylelint.lint({
      code: '.a { font: x; top: 0; font: y; }',
      config: {
        customSyntax: { parse, stringify: postcss.stringify } as never,
        plugins: ['./src/index.ts'],
        rules: { [RULE]: true },
      },
    });
    expect(results[0]!.warnings.map(({ text }) => text)).toEqual([
      message('font'),
      message('font'),
    ]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
