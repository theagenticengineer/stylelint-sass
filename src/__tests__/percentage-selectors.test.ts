import { describe, it, expect } from 'vitest';
import type { AtRule, Input, Rule } from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import recommended from '../recommended.js';

const config = { plugins: ['./src/index.ts'], rules: recommended.rules, customSyntax };

/**
 * Parses `.sass` text and collects its rule selectors.
 *
 * @param code - The source text
 * @returns Every rule selector, in source order
 */
function selectorsOf(code: string): string[] {
  const selectors: string[] = [];
  customSyntax.parse(code).walkRules((rule) => void selectors.push((rule as Rule).selector));
  return selectors;
}

async function lint(code: string, rules: stylelint.Config['rules'] = recommended.rules) {
  const { results } = await stylelint.lint({ code, config: { ...config, rules } });
  return results[0]!.warnings.map(({ rule, line, column }) => ({ rule, line, column }));
}

describe('percentage selectors', () => {
  it.each([
    ['one percentage', '@keyframes a\n  0%\n    top: 0\n', ['0%']],
    ['a list with keywords', '@keyframes a\n  from, 50.5%, to\n    top: 0\n', ['from, 50.5%, to']],
    ['a vendor prefix', '@-webkit-keyframes a\n  100%\n    top: 0\n', ['100%']],
    [
      'every number form of Sass',
      '@keyframes a\n  1e1%, +5%, .5%, 5.%\n    top: 0\n',
      ['1e1%, +5%, .5%, 5.%'],
    ],
    ['an interpolation last', '@keyframes a\n  0%, #{$x}\n    top: 0\n', ['0%, #{$x}']],
    ['an interpolation first', '@keyframes a\n  #{$x}, 100%\n    top: 0\n', ['#{$x}, 100%']],
    [
      'an interpolated number',
      '@keyframes a\n  #{$p}%, 1#{$p}.5%\n    top: 0\n',
      ['#{$p}%, 1#{$p}.5%'],
    ],
    [
      'an interpolated number with a negative exponent',
      '@keyframes a\n  #{$p}e-1%, 1#{$p}E-1%\n    top: 0\n',
      ['#{$p}e-1%, 1#{$p}E-1%'],
    ],
    [
      'a brace inside an interpolated string',
      '@keyframes a\n  0%, #{f("}")}%\n    top: 0\n',
      ['0%, #{f("}")}%'],
    ],
    ['a comment after a selector', '@keyframes a\n  0% /* c */, 9%\n    top: 0\n', ['0%, 9%']],
    ['a comment before a selector', '@keyframes a\n  0%, /* c */ 9%\n    top: 0\n', ['0%, 9%']],
    ['a mixin body', '=frames\n  0%\n    top: 0\n', ['0%']],
    ['a partial that @keyframes imports', '0%\n  top: 0\n', ['0%']],
    ['keyframes in a style rule', '.b\n  @keyframes a\n    0%\n      top: 0\n', ['.b', '0%']],
    ['an interpolated at-rule', '@#{$k} a\n  0%\n    top: 0\n', ['0%']],
    ['tabs', '@keyframes a\n\t0%\n\t\ttop: 0\n', ['0%']],
    ['CRLF line ends', '@keyframes a\r\n  0%\r\n    top: 0\r\n', ['0%']],
    ['a trailing comment', '@keyframes a\n  0% // start\n    top: 0\n', ['0%']],
    ['a list over two lines', '@keyframes a\n  0%,\n  50%\n    top: 0\n', ['0%, 50%']],
    ['mixin content', '=k\n  @content\n+k\n  0%\n    top: 0\n', ['0%']],
    ['a control directive', '@keyframes a\n  @if true\n    0%\n      top: 0\n', ['0%']],
  ])('parses %s', (_, code, expected) => {
    expect(selectorsOf(code)).toEqual(expected);
  });

  it.each([
    ['a style rule', '.card\n  50%\n    top: 0\n', 1],
    ['a style rule inside keyframes', '@keyframes a\n  .b\n    0%\n      top: 0\n', 2],
    ['another keyframe block', '@keyframes a\n  0%\n    50%\n      top: 0\n', 2],
    ['a negative number', '@keyframes a\n  0%\n    top: 0\n  -5%\n    top: 0\n', 3],
    ['a no-break space after it', '@keyframes a\n  0%\u00a0\n    top: 0\n', 1],
    ['a no-break space in a list', '@keyframes a\n  0%\u00a0, 9%\n    top: 0\n', 1],
    ['a negative interpolated number', '@keyframes a\n  -#{$p}%\n    top: 0\n', 2],
    ['a minus sign after an interpolation', '@keyframes a\n  #{$p}-1%\n    top: 0\n', 2],
    ['a class in the list', '.c-#{$p}, 50%\n  top: 0\n', 1],
  ])('reports a percentage that Sass rejects: %s', async (_, code, line) => {
    // The position of sass-parser: often the end of the line before the selector.
    expect(await lint(code)).toEqual([expect.objectContaining({ rule: 'CssSyntaxError', line })]);
  });

  // Linear time takes milliseconds here, and quadratic time takes more than a minute.
  it.each([
    ['spaces', `0%${' '.repeat(200_000)}x`],
    ['digits', `${'1'.repeat(200_000)}x%`],
  ])('reads a long run of %s in linear time', { timeout: 60_000 }, (_, line) => {
    const start = performance.now();
    expect(() => customSyntax.parse(`@keyframes a\n  ${line}\n    top: 0\n`)).toThrow();
    expect(performance.now() - start).toBeLessThan(20_000);
  });

  it('keeps the source text and the positions', () => {
    const code = '@keyframes a\n  0%, 50%\n    top: 0\n  100%\n    top: 1px\n';
    const root = customSyntax.parse(code);
    const last = (root.first as unknown as AtRule).last as Rule;
    const { css, document } = root.source!.input as Input & { document?: string };
    expect(css).toBe(code);
    expect(document ?? code).toBe(code);
    expect(last.source!.start).toMatchObject({ line: 4, column: 3, offset: code.indexOf('100%') });
  });

  it('handles a byte order mark as sass-parser does', () => {
    const code = '\uFEFF@keyframes a\n  0%\n    top: 0\n';
    const root = customSyntax.parse(code);
    expect(root.source!.input.css).toBe(code.slice(1));
    expect(selectorsOf(code)).toEqual(['0%']);
  });

  it('places the report of a word on the word', async () => {
    const ruleName = 'test/word';
    const rule: stylelint.RuleBase = () => (root, result) => {
      root.walkRules((node) =>
        stylelint.utils.report({ ruleName, result, node, message: 'word', word: '50%' }),
      );
    };
    const plugin = stylelint.createPlugin(ruleName, rule as stylelint.Rule);
    const { results } = await stylelint.lint({
      code: '@keyframes a\n  0%, 50%\n    top: 0\n',
      config: { customSyntax, plugins: [plugin], rules: { [ruleName]: true } },
    });
    expect(results[0]!.warnings).toEqual([
      expect.objectContaining({ line: 2, column: 7, endLine: 2, endColumn: 10 }),
    ]);
  });

  it('leaves percentages of comments and values as written', () => {
    const code = [
      '/* scale',
      '  25%',
      '@keyframes a',
      '  0%',
      '    width: min(',
      '      75%',
      '    )',
      '',
    ].join('\n');
    const root = customSyntax.parse(code);
    const values: string[] = [];
    root.walkDecls((decl) => void values.push(decl.value));
    expect(root.first!.toString()).toContain('25%');
    expect(values).toEqual(['min(75%)']);
    expect(selectorsOf(code)).toEqual(['0%']);
  });

  it('leaves a file that holds the placeholder character as written', () => {
    const code = '.㐀\n  content: "㐀"\n@keyframes a\n  0%\n    top: 0\n';
    expect(selectorsOf(code)).toEqual(['.㐀', '0%']);
  });

  it('gives no report on valid keyframes under recommended', async () => {
    const code = [
      '=named($name)',
      '  @keyframes #{$name}',
      '    @content',
      '',
      '@keyframes fade',
      '  0%',
      '    opacity: 0',
      '  50.5%, to',
      '    opacity: 1',
      '',
      '+named(slide)',
      '  0%',
      '    left: 0',
      '  100%',
      '    left: 1px',
      '',
      '+named(rise)',
      '  0%',
      '    top: 0',
      '',
    ].join('\n');
    expect(await lint(code)).toEqual([]);
  });

  it('reports the same positions as a file that needs no mask', async () => {
    const code = '@keyframes a\n  100%\n    color: #ggg\n.b\n  color: #hhh\n';
    const rules = { 'color-no-invalid-hex': true };
    const reported = await lint(code, rules);
    expect(reported.map(({ line }) => line)).toEqual([3, 5]);
    expect(reported).toEqual(await lint(code.replace('100%', 'from'), rules));
  });

  it('still reports a syntax error of the same file at its position', async () => {
    const code = '@keyframes a\n  0%\n    top: 0\n.b\n  &:hover(\n    color: $c\n';
    expect(await lint(code)).toEqual([{ rule: 'CssSyntaxError', line: 6, column: 14 }]);
  });
});
