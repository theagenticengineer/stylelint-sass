import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

const RULE = 'sass/selector-no-invalid';
const CORE_RULE = 'selector-no-invalid';

/** Stylelint 17.10.0 added the core rule. An older Stylelint has nothing to run. */
const hasCoreRule = CORE_RULE in stylelint.rules;

/**
 * Lints `.sass` source with the rule alone.
 *
 * @param code - The `.sass` source
 * @param options - The rule setting
 * @returns The result of the file
 */
async function lint(code: string, options: unknown = true) {
  const result = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: options } },
  });
  return result.results[0]!;
}

/**
 * Lists the reports as `line:column-endLine:endColumn text`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { warnings } = await lint(code);
  return warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

/**
 * Lints `.sass` source with the `recommended` config.
 *
 * @param code - The `.sass` source
 * @returns The reports of this rule and of the core rule, by rule name
 */
async function recommendedRules(code: string): Promise<string[]> {
  const result = await stylelint.lint({
    code,
    config: { ...recommended, customSyntax, plugins: ['./src/index.ts'] },
  });
  return result.results[0]!.warnings.map((warning) => warning.rule).filter(
    (rule) => rule === RULE || rule === CORE_RULE || rule === 'CssSyntaxError',
  );
}

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../__tests__/fixtures', name), 'utf8');

const message = (selector: string, reason: string) =>
  `Invalid selector "${selector}", ${reason} (${RULE})`;

describe('sass/selector-no-invalid', () => {
  it('is on in recommended', () => {
    expect(recommended.rules[RULE]).toBe(true);
  });

  // A config that names an unknown rule makes Stylelint report `Unknown rule`, also with `null`.
  it('has the core rule off in recommended, on a Stylelint that ships it', () => {
    const rules: Record<string, unknown> = recommended.rules;
    expect(CORE_RULE in rules).toBe(hasCoreRule);
    expect(rules[CORE_RULE] ?? null).toBeNull();
  });

  it.skipIf(!hasCoreRule)('turns off a core rule that an earlier config turned on', async () => {
    const result = await stylelint.lint({
      code: '.a, %x\n  top: 0\n',
      config: {
        customSyntax,
        plugins: ['./src/index.ts'],
        rules: { [CORE_RULE]: true, ...recommended.rules },
      },
    });
    const names = result.results[0]!.warnings.map((warning) => warning.rule);
    expect(names).not.toContain(CORE_RULE);
    expect(names).not.toContain(RULE);
  });

  it.skipIf(hasCoreRule)('reports nothing on a Stylelint with no core rule', async () => {
    expect(await reports('c::before d\n  top: 0\n')).toEqual([]);
    expect((await lint('c::before d\n  top: 0\n')).errored).toBe(false);
  });

  it('refuses an option other than true', async () => {
    const { invalidOptionWarnings } = await lint('.a\n  top: 0\n', 'yes');
    expect(invalidOptionWarnings).toHaveLength(1);
  });

  describe.skipIf(!hasCoreRule)('with the core rule', () => {
    describe('accepts a placeholder', () => {
      it.each([
        ['in a list after a class', '.a, %foo-bar'],
        ['after a descendant combinator', '.a %foo-bar'],
        ['after a selector with a pseudo-class', '.b:hover, %x'],
        ['alone', '%foo-bar'],
        ['with a pseudo-class', '%a:hover'],
        ['after a child combinator', '.a > %x'],
        ['in a compound after a class', '.a%x'],
        ['in a compound before a class', '%x.a'],
        ['with a pseudo-element', '%x::before'],
        ['inside :not()', '.a:not(%x)'],
        ['inside :is()', ':is(.a, %x)'],
        ['with a private name', '.a, %_private'],
        ['on the second line of a list', '.a,\n.b, %x'],
      ])('%s', async (_name, selector) => {
        const code = `${selector}\n  top: 0\n`;
        expect(await reports(code)).toEqual([]);
        expect(await recommendedRules(code)).toEqual([]);
      });
    });

    describe('accepts a suffix of the parent selector', () => {
      it.each([
        ['&-suffix'],
        ['&__el'],
        ['&-1'],
        ['&1'],
        ['&suffix'],
        ['&_x, &-y'],
        ['&-suffix:hover'],
        ['&-suffix &__el'],
        ['&-a, %x'],
        ['.b:not(&-c)'],
        ['&:not(&--on)'],
        ['&::before'],
        ['&%x, &.b, &[c]'],
        ['.c:has(&)'],
      ])('%s', async (selector) => {
        expect(await reports(`.a\n  ${selector}\n    top: 0\n`)).toEqual([]);
      });
    });

    // Angular, Vue and Blazor compile these pseudo-elements away.
    describe('::ng-deep, ::v-deep and ::deep', () => {
      it.each([
        ['&::ng-deep .x'],
        ['& ::ng-deep .x'],
        ['&::v-deep .x'],
        ['&::v-deep(.x) .y'],
        ['&::deep .x'],
        ['& ::deep .x'],
        ['&:hover::ng-deep .x'],
        ['&:hover ::ng-deep > .x'],
        ['&-b::ng-deep .x'],
        ['.b, &::ng-deep .x'],
        ['&:not(.b, .c)::ng-deep .x'],
      ])('accepts %s', async (selector) => {
        expect(await reports(`.a\n  ${selector}\n    top: 0\n`)).toEqual([]);
      });

      it.each([
        ['&::before span', '&::before span', 'combinators are invalid after "::before"'],
        [
          '&::ng-deep .x::before b',
          '&::ng-deep .x::before b',
          'combinators are invalid after "::before"',
        ],
        [
          '&::before::ng-deep .x',
          '&::before::ng-deep .x',
          'combinators are invalid after "::before"',
        ],
        ['&::deeper .x', '&::deeper .x', 'combinators are invalid after "::deeper"'],
        ['::deep .x', '::deep .x', 'combinators are invalid after "::deep"'],
        ['&::ng-deeper .x', '&::ng-deeper .x', 'combinators are invalid after "::ng-deeper"'],
        ['&:not(::ng-deep)', '&:not(::ng-deep)', 'pseudo-elements are invalid within ":not()"'],
        // stylelint-scss reports these two: no part of the item is `&`.
        ['::ng-deep .x', '::ng-deep .x', 'combinators are invalid after "::ng-deep"'],
        ['&, .b::v-deep .x', '.b::v-deep .x', 'combinators are invalid after "::v-deep"'],
      ])('reports %s', async (selector, item, reason) => {
        const [report, ...rest] = await reports(`.a\n  ${selector}\n    top: 0\n`);
        expect(report).toContain(message(item, reason));
        expect(rest).toEqual([]);
      });
    });

    describe('accepts the other selectors of Sass', () => {
      it.each([
        ['an interpolated selector', '#{$s}\n  top: 0\n'],
        ['an interpolated class name', '.a-#{$n}:not(.#{$d})\n  top: 0\n'],
        ['interpolation beside a wrong selector', '#{$s}, c::before d\n  top: 0\n'],
        ['an interpolated suffix', '.a\n  &-#{$n}\n    top: 0\n'],
        ['an interpolated placeholder', '%#{$n}, .a\n  top: 0\n'],
        ['@at-root with a selector', '.a\n  @at-root .c\n    top: 0\n'],
        ['@at-root with a trailing parent selector', '.a\n  @at-root .c &\n    top: 0\n'],
        ['@at-root with a suffix', '.a\n  @at-root &-b, %x\n    top: 0\n'],
        ['@at-root with a block', '.a\n  @at-root\n    .c, %x\n      top: 0\n'],
        ['a trailing parent selector', '.a\n  .b:hover &\n    top: 0\n'],
        ['a parent selector after a combinator', '.a\n  .b > &\n    top: 0\n'],
        ['a leading combinator', '.a\n  > .b, + .c\n    top: 0\n'],
        ['a selector inside @media', '.a\n  @media print\n    &-b, %x\n      top: 0\n'],
        ['a selector inside a mixin', '@mixin m\n  &-b, %x\n    top: 0\n'],
        ['a selector inside the = shorthand', '=m\n  &-b, %x\n    top: 0\n'],
        ['a selector inside include content', '.a\n  +m\n    &-b, %x\n      top: 0\n'],
        ['a selector of @keyframes', '@keyframes k\n  from, 50%\n    top: 0\n'],
        ['an escaped percent sign', '.w-50\\%\n  top: 0\n'],
        ['a percent sign in a string', 'a[title="50%x"], [data-x="&-y"]\n  top: 0\n'],
        ['a // comment after the selector', '.a // %x &-y ::before d\n  top: 0\n'],
        ['a block comment inside the selector', '.a /* ::before d */ .b\n  top: 0\n'],
        ['a nested property', '.a\n  font:\n    size: 1px\n'],
        ['an empty item of a list', 'a,, b\n  top: 0\n'],
        ['an empty item on the next line', 'a,\n, b\n  top: 0\n'],
        ['an empty item inside :is()', ':is(a,, b)\n  top: 0\n'],
      ])('%s', async (_name, code) => {
        expect(await reports(code)).toEqual([]);
      });
    });

    describe('reports invalid CSS', () => {
      it.each([
        [
          'a combinator after a pseudo-element',
          'c::before d\n  top: 0\n',
          `1:1-1:12 ${message('c::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a wrong selector after a placeholder in a list',
          '%x, c::before d\n  top: 0\n',
          `1:5-1:16 ${message('c::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a combinator after a pseudo-element of a placeholder',
          '.a, %x::before d\n  top: 0\n',
          `1:5-1:17 ${message('%x::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a placeholder alone with a combinator after a pseudo-element',
          '%x::before d\n  top: 0\n',
          `1:1-1:13 ${message('%x::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a pseudo-element inside :not() beside a placeholder',
          '.a:not(::before), %x\n  top: 0\n',
          `1:1-1:17 ${message('.a:not(::before)', 'pseudo-elements are invalid within ":not()"')}`,
        ],
        [
          ':has() inside :has()',
          '.a:has(.b:has(.c))\n  top: 0\n',
          `1:1-1:19 ${message('.a:has(.b:has(.c))', '":has()" is invalid within ":has()"')}`,
        ],
        [
          'a wrong :dir()',
          '.a\n  &-b:dir(up)\n    top: 0\n',
          `2:3-2:14 ${message('&-b:dir(up)', 'expected "ltr" or "rtl" within ":dir()"')}`,
        ],
        [
          'a combinator after a pseudo-element of a suffix',
          '.a\n  &-b::before span\n    top: 0\n',
          `2:3-2:19 ${message('&-b::before span', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a combinator after a pseudo-element of the parent selector',
          '.a\n  &::before span\n    top: 0\n',
          `2:3-2:17 ${message('&::before span', 'combinators are invalid after "::before"')}`,
        ],
        [
          'two pseudo-elements',
          '.a::before::after\n  top: 0\n',
          `1:1-1:18 ${message('.a::before::after', '"::after" is invalid after "::before"')}`,
        ],
        [
          'a wrong selector on the second line of a list',
          '.a,\n%x, c::before d\n  top: 0\n',
          `2:5-2:16 ${message('c::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a wrong selector inside @at-root',
          '.a\n  @at-root c::before d\n    top: 0\n',
          `2:12-2:23 ${message('c::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a wrong selector inside a mixin',
          '=m\n  c::before d\n    top: 0\n',
          `2:3-2:14 ${message('c::before d', 'combinators are invalid after "::before"')}`,
        ],
        [
          'two placeholders around a pseudo-element',
          '%card::before %card\n  top: 0\n',
          `1:1-1:20 ${message('%card::before %card', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a placeholder inside :not()',
          '%card:not(%other::before)\n  top: 0\n',
          `1:1-1:26 ${message('%card:not(%other::before)', 'pseudo-elements are invalid within ":not()"')}`,
        ],
        [
          'a placeholder joined after two pseudo-elements',
          '%a::before::after%b\n  top: 0\n',
          `1:1-1:20 ${message('%a::before::after%b', '"::after" is invalid after "::before"')}`,
        ],
        [
          'a placeholder with a letter outside ASCII',
          '%ça::before b\n  top: 0\n',
          `1:1-1:14 ${message('%ça::before b', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a comment with a placeholder inside the selector',
          '.a /* %z */ %card::before f\n  top: 0\n',
          `1:1-1:28 ${message('.a %card::before f', 'combinators are invalid after "::before"')}`,
        ],
        [
          'a placeholder after a // comment in a list',
          '%card, // one\n%d::after e\n  top: 0\n',
          `2:1-2:12 ${message('%d::after e', 'combinators are invalid after "::after"')}`,
        ],
        [
          'a placeholder as the third item of a list',
          '.a, %b::after%c, %d::before e\n  top: 0\n',
          `1:18-1:30 ${message('%d::before e', 'combinators are invalid after "::before"')}`,
        ],
      ])('%s', async (_name, code, expected) => {
        expect(await reports(code)).toEqual([expected]);
      });

      it('names the text of the source, and the range holds the same text', async () => {
        const code = '.a, %card::before span\n  top: 0\n';
        const { warnings } = await lint(code);
        expect(warnings).toHaveLength(1);
        const [warning] = warnings;
        expect(warning!.text).not.toContain('.card');
        expect(code.slice(warning!.column - 1, warning!.endColumn! - 1)).toBe('%card::before span');
      });

      // sass-parser accepts `:nth-child(2n+)`, and the core rule names the whole selector.
      it('a selector that the parser of the core rule refuses', async () => {
        const found = await reports('.list\n  &-item:nth-child(2n+), %x\n    top: 0\n');
        expect(found).toHaveLength(1);
        expect(found[0]).toMatch(
          /^2:\d+-2:\d+ Invalid selector "&-item:nth-child\(2n\+\), %x", integer is expected/,
        );
      });

      it('marks the file as failed', async () => {
        expect((await lint('c::before d\n  top: 0\n')).errored).toBe(true);
      });

      it('reports at the same place in a file with a byte order mark', async () => {
        const code = '.a, c::before d\n  top: 0\n.b\n  &-c, d::before e\n    top: 0\n';
        expect(await reports(`\uFEFF${code}`)).toEqual(await reports(code));
        expect(await reports(code)).toHaveLength(2);
      });

      it('leaves a selector that sass-parser refuses to the syntax error', async () => {
        const { warnings } = await lint('a:is()\n  top: 0\n');
        expect(warnings.map((warning) => warning.rule)).toEqual(['CssSyntaxError']);
      });
    });

    describe('with the shared helpers', () => {
      const BAD = 'c::before d\n  top: 0\n';
      let folder = '';

      beforeAll(() => {
        folder = mkdtempSync(resolve(import.meta.dirname, '../../__tests__/tmp-selector-run-'));
      });

      afterAll(() => {
        rmSync(folder, { recursive: true, force: true });
      });

      it('keeps its error in the cache beside a rule on the CSS view', async () => {
        const file = join(folder, 'own.sass');
        writeFileSync(file, BAD);
        for (let run = 0; run < 2; run++) {
          const { errored, results } = await stylelint.lint({
            files: file,
            cache: true,
            cacheLocation: join(folder, 'own.cache'),
            config: {
              customSyntax,
              plugins: ['./src/index.ts'],
              rules: { 'sass/property-no-unknown': true, [RULE]: true },
            },
          });
          expect(errored).toBe(true);
          expect(results.flatMap((r) => r.warnings.map((w) => w.rule))).toEqual([RULE]);
        }
      });

      it('keeps the error of a rule on the CSS view in the cache', async () => {
        const file = join(folder, 'other.sass');
        writeFileSync(file, '.a\n  colr: red\n');
        for (let run = 0; run < 2; run++) {
          const { errored, results } = await stylelint.lint({
            files: file,
            cache: true,
            cacheLocation: join(folder, 'other.cache'),
            config: {
              customSyntax,
              plugins: ['./src/index.ts'],
              rules: { 'sass/property-no-unknown': true, [RULE]: true },
            },
          });
          expect(errored).toBe(true);
          expect(results.flatMap((r) => r.warnings.map((w) => w.rule))).toEqual([
            'sass/property-no-unknown',
          ]);
        }
      });

      it('follows a disable comment for its own name alone', async () => {
        expect(await reports(`// stylelint-disable ${CORE_RULE}\n${BAD}`)).toHaveLength(1);
        expect(await reports(`// stylelint-disable ${RULE}\n${BAD}`)).toEqual([]);
      });

      it('reports once in quiet mode with the severity of a warning', async () => {
        const result = await stylelint.lint({
          code: BAD,
          quiet: true,
          config: {
            customSyntax,
            plugins: ['./src/index.ts'],
            rules: { [RULE]: [true, { severity: 'warning' }] },
          },
        });
        expect(result.results[0]!.warnings).toEqual([]);
        expect(result.errored).toBe(false);
      });

      it('leaves a rule that another plugin adds', async () => {
        const rules = { [RULE]: true, 'sass/selector-no-bogus-combinators': true };
        const add: postcss.Plugin = {
          postcssPlugin: 'add',
          Once(root) {
            const rule = postcss.rule({ selector: '> .n' });
            rule.append((root.first as postcss.Rule).first!);
            root.prepend(rule);
          },
        };
        const config = { plugins: ['./src/index.ts'], rules };
        const result = await postcss([add, stylelint({ config })]).process('.a { top: 0 }', {
          from: undefined,
        });
        expect(result.warnings()).toEqual([]);
      });

      it('reports when Stylelint runs as a PostCSS plugin', async () => {
        const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
        const result = await postcss([stylelint({ config })]).process(BAD, {
          from: undefined,
          syntax: customSyntax,
        });
        expect(result.warnings().map((warning) => warning.text)).toEqual([
          message('c::before d', 'combinators are invalid after "::before"'),
        ]);
      });
    });

    it.each([
      ['a nested rule on one line', '.p { .a { top: 0 } }', []],
      ['a line break in a nested rule', '.p { .a >\n.b { top: 0 } }', []],
      ['a wrong selector after a line break', '.p { .a\n.b::before c { top: 0 } }', ['1:6']],
    ])('reads %s of plain CSS', async (_name, code, expected) => {
      const { results } = await stylelint.lint({
        code,
        config: { plugins: ['./src/index.ts'], rules: { [RULE]: true } },
      });
      const { warnings } = results[0]!;
      expect(warnings.map(({ line, column }) => `${line}:${column}`)).toEqual(expected);
    });

    it.each(['valid.sass', 'sass-constructs.sass'])('reports nothing on %s', async (name) => {
      expect(await reports(fixture(name))).toEqual([]);
    });
  });
});
