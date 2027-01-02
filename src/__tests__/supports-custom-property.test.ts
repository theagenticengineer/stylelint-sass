/**
 * The custom properties of `@supports`, and of the `supports()` of an `@import`. Sass writes their
 * value to the CSS as text, so a variable or a call there needs `#{}`.
 */
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';
import { compile, sass1, sass2 } from './dart-sass.js';

/** What the file defines: a function and a variable with a string, which `@supports` can hold. */
const HEAD = '@function gap($a)\n  @return 1px\n$v: "x"\n';

/** The part that a rule reports, and the rule. */
const PARTS = [
  ['$v', 'sass/dollar-variable-no-missing-interpolation'],
  ['gap(2)', 'sass/function-no-missing-interpolation-in-custom-property'],
] as const;

/**
 * The two at-rules, with the place of the condition.
 * @param condition
 */
const AT_RULES = [
  ['@supports', (condition: string) => `@supports (${condition})\n  .a\n    top: 0\n`],
  ['@import', (condition: string) => `@import "b.css" supports(${condition})\n`],
] as const;

/**
 * Lints a file with the two rules.
 *
 * @param code - The file
 * @returns The line, the column and the rule of each report
 */
async function lint(code: string): Promise<string[]> {
  const rules = Object.fromEntries(PARTS.map(([, rule]) => [rule, true]));
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules },
  });
  return results[0]!.warnings.map(({ line, column, rule }) => `${line}:${column} ${rule}`);
}

describe.each(AT_RULES)('a custom property of %s', (_atRule, write) => {
  it.each([
    '--b: X',
    '--#{"x"}: X',
    '--b#{"c"}: X',
    '--#{"x"}-é: X',
    '--é: X',
    '--\\62: X',
    '--b\\:c: X',
    '--\\62 c: X',
    '--\\000031 0: X',
    '--\\4D c: X',
    '--\\31 : X',
    '--\u{1F600}: X',
    ' --b: X',
    '--b/* a */ : X',
    '--: X',
    '--b: (c: X)',
    '--#{"x"}: (c: X)',
    '--b: f((c: X))',
    '(--b: (c: X))',
    'not (--b: (c: (d: X)))',
    '(top: 1px) and (--b: (c: X))',
    '--b: selector(X)',
    '--b: f\\6fo((c: X))',
  ])('is text: %s', async (condition) => {
    for (const [part, rule] of PARTS) {
      const code = HEAD + write(condition.replace('X', part));
      for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain(part);
      const column = code.split('\n')[3]!.indexOf(part) + 1;
      expect(await lint(code)).toEqual([`4:${column} ${rule}`]);
    }
  });

  it('is no property whose name holds parentheses', async () => {
    const code = `${HEAD}@supports (--b(c): map-get((--b: gap(2)), --b))\n  .a\n    top: 0\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).not.toContain('gap(');
    expect(await lint(code)).toEqual([]);
  });

  it('is text with a line break before the name', async () => {
    for (const [part, rule] of PARTS) {
      const code = HEAD + write(`\n      --b: ${part}`);
      for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain(`--b: ${part}`);
      expect(await lint(code)).toEqual([`5:12 ${rule}`]);
    }
  });

  // Each property can take a string. Sass resolves an escape in the name.
  it.each([
    ['#{"content"}', 'content'],
    ['conten#{"t"}', 'content'],
    ['c\\6fntent', 'content'],
    ['font\\-family', 'font-family'],
  ])('accepts a string in a property with the name %s', async (name, written) => {
    const code = HEAD + write(`${name}: $v`);
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).css).toContain(`${written}: "x"`);
    }
    expect(await lint(code)).toEqual([]);
  });

  it('reads many calls in nested parentheses in little time', async () => {
    const calls = 'gap(2) '.repeat(1000);
    const nested = `${'('.repeat(1000)}${calls}${')'.repeat(1000)}`;
    const start = performance.now();
    expect(await lint(HEAD + write(nested))).toEqual([]);
    expect(performance.now() - start).toBeLessThan(4000);
  }, 60_000);

  it.each(['not(display: $v)', '( display : $v)', '(top: 1px) and(display: $v)'])(
    'stands beside a condition that holds a string: %s',
    async (condition) => {
      const code = HEAD + write(condition);
      for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('display: "x"');
      const column = code.split('\n')[3]!.indexOf('$v') + 1;
      expect(await lint(code)).toEqual([`4:${column} ${PARTS[0][1]}`]);
    },
  );

  it.each([
    'top: X',
    '#{"--x"}: X',
    '-#{"-x"}: X',
    '\\--x: X',
    '--b c: X',
    '--\\62  c: X',
    '--b + c: X',
    '(--b: a) and (top: X)',
    'top: map-get((--b: X), --b)',
    ' top : map-get((--b: X), --b)',
    '#{"top"}: map-get((--b: X), --b)',
    't#{"op"}: map-get((c: X), c)',
    '"top": map-get((--b: X), --b)',
    '\u00e9: map-get((--b: X), --b)',
    '--b c: map-get((--b: X), --b)',
    '#{"top"}: selector(X)',
    '--#{"("} \u00a0: X',
    '\u00a0--b: X',
    'top: map-get((c: X), c)',
    'top: if(true, X, 2px)',
    'top: selector(X)',
  ])('stands beside a value that Sass evaluates: %s', async (condition) => {
    const code = HEAD + write(condition.replace('X', 'gap(2)'));
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).not.toContain('gap(');
    expect(await lint(code)).toEqual([]);
  });
});
