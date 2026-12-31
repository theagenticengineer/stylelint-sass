import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: {
    'sass/percent-placeholder-pattern': [/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/],
  },
};

async function lint(code: string, pattern?: RegExp | string) {
  const overrides = pattern
    ? {
        ...config,
        rules: { 'sass/percent-placeholder-pattern': [pattern] },
      }
    : config;
  const result = await stylelint.lint({ code, config: overrides });
  return result.results[0]!;
}

describe('sass/percent-placeholder-pattern', () => {
  // BAD cases from spec

  it('rejects camelCase placeholder', async () => {
    const result = await lint('%visuallyHidden\n  display: none');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/percent-placeholder-pattern');
  });

  // Unlike $variables, sass-parser does NOT normalize _ to - in
  // placeholder selectors, so %visually_hidden keeps the underscore
  // and fails the default kebab-case pattern.
  it('rejects snake_case placeholder (no normalization in selectors)', async () => {
    const result = await lint('%visually_hidden\n  display: none');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/percent-placeholder-pattern');
  });

  it('rejects PascalCase placeholder', async () => {
    const result = await lint('%VisuallyHidden\n  display: none');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/percent-placeholder-pattern');
  });

  it('rejects placeholder starting with uppercase', async () => {
    const result = await lint('%Hidden\n  display: none');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/percent-placeholder-pattern');
  });

  // GOOD cases from spec

  it('accepts kebab-case placeholder', async () => {
    const result = await lint('%visually-hidden\n  display: none');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts single word placeholder', async () => {
    const result = await lint('%clearfix\n  overflow: hidden');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts multi-word kebab-case placeholder', async () => {
    const result = await lint('%reset-list\n  margin: 0');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts placeholder name with numbers', async () => {
    const result = await lint('%grid-12-col\n  width: 100%');
    expect(result.warnings).toHaveLength(0);
  });

  // Custom pattern

  it('accepts PascalCase with custom pattern', async () => {
    const result = await lint('%VisuallyHidden\n  display: none', /^[A-Z][a-zA-Z0-9]*$/);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts string pattern option', async () => {
    const result = await lint('%VisuallyHidden\n  display: none', '^[A-Z][a-zA-Z0-9]*$');
    expect(result.warnings).toHaveLength(0);
  });

  it('rejects when string pattern does not match', async () => {
    const result = await lint('%visually-hidden\n  display: none', '^[A-Z][a-zA-Z0-9]*$');
    expect(result.warnings).toHaveLength(1);
  });

  // Edge cases

  it('does not flag non-placeholder selectors', async () => {
    const result = await lint('.myComponent\n  color: red');
    expect(result.warnings).toHaveLength(0);
  });

  it('reports multiple violations', async () => {
    const code = '%visuallyHidden\n  display: none\n' + '%VisuallyHidden\n  display: none';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(2);
  });

  it('checks placeholder inside @extend usage (no flag)', async () => {
    const result = await lint('.foo\n  @extend %visuallyHidden');
    // @extend references should not be flagged — only
    // placeholder definitions should trigger the rule
    expect(result.warnings).toHaveLength(0);
  });

  it('does not crash on invalid regex string', async () => {
    // toRegExp returns null for invalid patterns; rule exits early
    const result = await lint('%foo\n  display: none', '[');
    expect(result.warnings).toHaveLength(0);
  });
});

describe('sass/percent-placeholder-pattern, each placeholder', () => {
  /**
   * Lints a text and lists its reports.
   *
   * @param code - A stylesheet of the indented syntax
   * @returns The reports, as `line:column-endColumn name`
   */
  async function reports(code: string) {
    const { warnings, parseErrors } = await lint(code);
    expect(parseErrors).toEqual([]);
    return warnings.map(
      (w) => `${w.line}:${w.column}-${w.endColumn} ${/Expected (\S+)/.exec(w.text)![1]}`,
    );
  }

  it.each([
    ['in a list', '.a, %fooBar\n  top: 0\n', ['1:5-12 %fooBar']],
    ['after a class', '.a %fooBar\n  top: 0\n', ['1:4-11 %fooBar']],
    ['on another line', '.a,\n%fooBar // b\n  top: 0\n', ['2:1-8 %fooBar']],
    ['before a pseudo-class', '%fooBar:hover\n  top: 0\n', ['1:1-8 %fooBar']],
    ['in a compound selector', '.a%fooBar.b\n  top: 0\n', ['1:3-10 %fooBar']],
    ['inside a pseudo-class', '.a:not(%fooBar)\n  top: 0\n', ['1:8-15 %fooBar']],
    ['twice', '%fooBar > %x, %barFoo\n  top: 0\n', ['1:1-8 %fooBar', '1:15-22 %barFoo']],
    ['beside an interpolated one', '%a-#{$b}, %fooBar\n  top: 0\n', ['1:11-18 %fooBar']],
    [
      'in a nested rule',
      '.a\n  @media print\n    &:hover %fooBar\n      top: 0\n',
      ['3:13-20 %fooBar'],
    ],
    ['with an escape', '%foo\\42 ar.b\n  top: 0\n', ['1:1-11 %fooBar']],
  ])('reports a name %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['before a pseudo-class', '%a:hover\n  top: 0\n'],
    ['before a class', '%x.aB\n  top: 0\n'],
    ['before a pseudo-element', '%x::before\n  top: 0\n'],
    ['before an attribute', '%x[data-aB="%fooBar"]\n  top: 0\n'],
    ['in a list', '%a, .fooBar, %b-c\n  top: 0\n'],
    ['with an interpolation', '%fooBar#{$b}\n  top: 0\n'],
  ])('accepts a name %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it('accepts a keyframe percentage', async () => {
    expect(await reports('@keyframes a\n  0%, 50%\n    top: 0\n')).toEqual([]);
  });
});
