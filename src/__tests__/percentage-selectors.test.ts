import { describe, it, expect } from 'vitest';
import type { AtRule, Rule } from 'postcss';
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
    ['an exponent, a sign and a bare fraction', 'a\n  1e1%, +5%, .5%\n    top: 0\n', null],
    ['tabs', '@keyframes a\n\t0%\n\t\ttop: 0\n', ['0%']],
    ['CRLF line ends', '@keyframes a\r\n  0%\r\n    top: 0\r\n', ['0%']],
    ['a trailing comment', '@keyframes a\n  0% // start\n    top: 0\n', ['0%']],
    ['a list over two lines', '@keyframes a\n  0%,\n  50%\n    top: 0\n', null],
    ['mixin content', '=k\n  @content\n+k\n  0%\n    top: 0\n', ['0%']],
    ['a control directive', '@keyframes a\n  @if true\n    0%\n      top: 0\n', ['0%']],
  ])('parses %s', (_, code, expected) => {
    const selectors = selectorsOf(code);
    if (expected) expect(selectors).toEqual(expected);
    const written = code.match(/[+-]?[\d.]+(?:e\d+)?%/g);
    expect(selectors.join().match(/[+-]?[\d.]+(?:e\d+)?%/g)).toEqual(written);
  });

  it('keeps the source text and the positions', () => {
    const code = '@keyframes a\n  0%, 50%\n    top: 0\n  100%\n    top: 1px\n';
    const root = customSyntax.parse(code);
    const last = (root.first as unknown as AtRule).last as Rule;
    expect(root.source!.input.css).toBe(code);
    expect(last.source!.start).toMatchObject({ line: 4, column: 3, offset: code.indexOf('100%') });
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
