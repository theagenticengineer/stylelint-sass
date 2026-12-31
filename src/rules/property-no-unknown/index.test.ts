import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import recommended from '../../recommended.js';

import { checkCssView, cssView } from '../../utils/css-view.js';

const RULE = 'sass/property-no-unknown';

/** A second rule on the CSS view, for the cases where two such rules run at the same time. */
const SECOND = 'test/second-wrapper';
const secondWrapper = stylelint.createPlugin(SECOND, ((_primary: unknown, options: object) =>
  async (root: postcss.Root, result: stylelint.PostcssResult) => {
    const check = {
      view: cssView(root, result),
      coreRule: 'property-no-unknown',
      settings: (options ? [true, options] : true) as stylelint.ConfigRuleSettings<true, object>,
      result,
      ruleName: SECOND,
    };
    await checkCssView(check, (origin) => {
      stylelint.utils.report({
        message: `second "${origin.name}"`,
        node: origin.declaration,
        result,
        ruleName: SECOND,
      });
    });
  }) as unknown as stylelint.Rule);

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
 * @param options - The rule setting
 * @returns One line per report
 */
async function reports(code: string, options: unknown = true): Promise<string[]> {
  const { warnings } = await lint(code, options);
  return warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../__tests__/fixtures', name), 'utf8');

describe('sass/property-no-unknown', () => {
  describe('reports', () => {
    it('an unknown property, at its name', async () => {
      expect(await reports('.a\n  colr: red\n')).toEqual([
        `2:3-2:7 Unexpected unknown property "colr" (${RULE})`,
      ]);
    });

    it('an unknown child of a nested property, by its full name', async () => {
      expect(await reports('.a\n  font:\n    family: sans-serif\n    sise: 12px\n')).toEqual([
        `4:5-4:9 Unexpected unknown property "font-sise" (${RULE})`,
      ]);
    });

    it('an unknown child of a nested property that has a value', async () => {
      expect(await reports('.a\n  margin: 0\n    lft: 1px\n')).toEqual([
        `3:5-3:8 Unexpected unknown property "margin-lft" (${RULE})`,
      ]);
    });

    it('each child of an unknown nested property', async () => {
      expect(await reports('.a\n  fnt:\n    family: sans-serif\n    size: 12px\n')).toEqual([
        `3:5-3:11 Unexpected unknown property "fnt-family" (${RULE})`,
        `4:5-4:9 Unexpected unknown property "fnt-size" (${RULE})`,
      ]);
    });

    it.each([
      ['a nested rule', '.a\n  .b\n    colr: red\n', 3],
      ['@media', '.a\n  @media (min-width: 1px)\n    colr: red\n', 3],
      ['a mixin', '@mixin m\n  colr: red\n', 2],
      ['the = shorthand', '=m\n  colr: red\n', 2],
      ['the content block of an include', '.a\n  @include m\n    colr: red\n', 3],
      ['the content block of the + shorthand', '.a\n  +m\n    colr: red\n', 3],
      ['@if and @else', '.a\n  @if $x\n    top: 0\n  @else\n    colr: red\n', 5],
      ['@each', '.a\n  @each $k in a, b\n    colr: red\n', 3],
    ])('an unknown property inside %s', async (_name, code, line) => {
      const found = await reports(code);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(new RegExp(`^${line}:`));
    });

    it('an unknown property with !important and a comment', async () => {
      expect(await reports('.a\n  colr: red !important // note\n')).toHaveLength(1);
    });

    it('an unknown vendor-prefixed property with checkPrefixed', async () => {
      expect(await reports('.a\n  -webkit-colr: red\n', [true, { checkPrefixed: true }])).toEqual([
        `2:3-2:15 Unexpected unknown property "-webkit-colr" (${RULE})`,
      ]);
      // The mark of the view for an interpolated name has a prefix too.
      const code = '.a\n  color: red\n  #{$p}: 1px\n';
      expect(await reports(code, [true, { checkPrefixed: true }])).toEqual([]);
    });
  });

  describe('accepts', () => {
    it.each([
      ['a known property', '.a\n  color: red\n'],
      ['a nested property', '.a\n  font:\n    family: sans-serif\n    size: 12px\n'],
      ['a nested property with a value', '.a\n  margin: 0\n    left: 1px\n'],
      ['two nesting levels', '.a\n  border:\n    top:\n      width: 1px\n'],
      ['an interpolated name', '.a\n  margin-#{$side}: 1px\n  #{$prop}: 1px\n'],
      ['an interpolated nested parent', '.a\n  #{$prop}:\n    left: 1px\n'],
      ['a vendor prefix', '.a\n  -webkit-box-shadow: none\n  -moz-colr: red\n'],
      ['a custom property', '.a\n  --my-token: 1px\n  --Colr: red\n'],
      ['a Sass variable', '$colr: red\n.a\n  $colr: blue\n  color: $colr\n'],
      ['a Sass map', '$m: (colr: red, sise: 1px)\n'],
      ['a descriptor of @font-face', '@font-face\n  font-family: x\n  font-display: swap\n'],
      ['a descriptor of @property', '@property --x\n  syntax: "<length>"\n  inherits: false\n'],
      ['a placeholder', '%base\n  color: red\n'],
      ['upper case', '.a\n  COLOR: red\n'],
    ])('%s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it('a property in ignoreProperties, by its full name', async () => {
      const code = '.a\n  colr: red\n  font:\n    sise: 1px\n';
      expect(await reports(code, [true, { ignoreProperties: ['colr', '/^font-s/'] }])).toEqual([]);
    });

    it('a property under a selector in ignoreSelectors', async () => {
      expect(
        await reports(':export\n  colr: red\n', [true, { ignoreSelectors: [':export'] }]),
      ).toEqual([]);
    });

    it('a property under an at-rule in ignoreAtRules', async () => {
      expect(
        await reports('@supports (x: y)\n  .a\n    colr: red\n', [
          true,
          { ignoreAtRules: ['supports'] },
        ]),
      ).toEqual([]);
    });

    it('a property under a Sass at-rule in ignoreAtRules', async () => {
      const code = '@mixin m\n  colr: red\n.a\n  @include m\n    .b\n      colr: red\n';
      expect(await reports(code)).toHaveLength(2);
      expect(await reports(code, [true, { ignoreAtRules: ['mixin', '/^incl/'] }])).toEqual([]);
    });

    it.each(['sass-constructs.sass', 'valid.sass'])('the fixture %s', async (name) => {
      expect(await reports(fixture(name))).toEqual([]);
    });
  });

  describe('with the forms of a declaration', () => {
    it.each([
      ['a semicolon', '.a\n  display: block;\n  color: red !important;\n  top: 0; // note\n'],
      ['a value that goes on after an operator', '.a\n  width: 10px -\n    2px\n  top: 0\n'],
      ['a group under @if', '.a\n  font:\n    @if $x\n      family: serif\n'],
      [
        'a group under @else',
        '.a\n  font:\n    @if $x\n      size: 1px\n    @else\n      family: x\n',
      ],
      ['a group under @each', '.a\n  margin:\n    @each $i in 1, 2\n      left: 1px\n'],
      ['a group under @for', '.a\n  margin:\n    @for $i from 1 through 2\n      left: 1px\n'],
      ['a group under @while', '.a\n  margin:\n    @while $i < 2\n      left: 1px\n'],
      ['a group with include content', '.a\n  font:\n    @include m\n      style: italic\n'],
      ['two levels under @if', '.a\n  border:\n    top:\n      @if $x\n        width: 1px\n'],
    ])('accepts %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      ['a semicolon', '.a\n  colr: red;\n', '2:3-2:7', 'colr'],
      ['a group under @if', '.a\n  font:\n    @if $x\n      sise: 1px;\n', '4:7-4:11', 'font-sise'],
      [
        'a group under @each',
        '.a\n  margin:\n    @each $i in 1, 2\n      lft: 1px\n',
        '4:7-4:10',
        'margin-lft',
      ],
    ])('reports an unknown name with %s', async (_name, code, range, name) => {
      expect(await reports(code)).toEqual([
        `${range} Unexpected unknown property "${name}" (${RULE})`,
      ]);
    });
  });

  describe('for a child of a nested property that a mixin holds', () => {
    it.each([
      [
        'the body of a mixin that the file includes inside a nested property',
        '@mixin m\n  family: serif\n  size: 1px\n.a\n  font:\n    @include m\n',
      ],
      ['such a body under @if', '=m\n  @if $x\n    family: serif\n.a\n  font:\n    @include m\n'],
      [
        'such a body, included under @if inside the nested property',
        '=m\n  family: serif\n.a\n  font:\n    @if $x\n      @include m\n',
      ],
      ['a child with two parts', '=m\n  top-width: 1px\n.a\n  border:\n    @include m\n'],
      ['a mixin name with _ for -', '=f_x\n  family: serif\n.a\n  font:\n    @include f-x\n'],
      [
        'the body of a mixin that such a mixin includes',
        '=g\n  family: serif\n=f\n  +g\n.a\n  font:\n    @include f\n',
      ],
      [
        'the content of an include, for @content inside a nested property',
        '=m\n  font:\n    @content\n.a\n  +m\n    family: serif\n',
      ],
      [
        'the content of an include inside a nested property',
        '=m\n  @content\n.a\n  font:\n    @include m\n      family: serif\n',
      ],
      [
        'content that a mixin hands on, inside a nested property',
        '=m\n  @content\n=n\n  font:\n    @include m\n      @content\n.a\n  +n\n    family: serif\n',
      ],
      [
        'content inside a mixin that the file includes inside a nested property',
        '=f\n  +g\n    family: serif\n=g\n  @content\n.a\n  font:\n    @include f\n',
      ],
      [
        'content that a second mixin puts inside a nested property',
        '=in\n  font:\n    @content\n=out\n  +in\n    @content\n.a\n  +out\n    family: serif\n',
      ],
      [
        'two mixins that include each other, the first one in the nested property',
        '=f\n  family: serif\n  +g\n=g\n  @if $x\n    +f\n  weight: 700\n.a\n  font:\n    @include f\n',
      ],
      [
        'two mixins that include each other, the second one in the nested property',
        '=f\n  family: serif\n  +g\n=g\n  @if $x\n    +f\n  weight: 700\n.a\n  font:\n    @include g\n',
      ],
      [
        'a mixin that @font-face includes, for the descriptor size-adjust',
        '=m\n  adjust: 90%\n@font-face\n  size:\n    @include m\n',
      ],
    ])('accepts the last part of a property name in %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      ['a style rule', '.a\n  family: serif\n', ['family']],
      ['a style rule inside a mixin', '=m\n  .a\n    family: serif\n', ['family']],
      ['a mixin body that no nested property includes', '=m\n  family: serif\n', ['family']],
      [
        'a mixin body that a style rule includes',
        '=card\n  radius: 4px\n  align: center\n.a\n  +card\n',
        ['radius', 'align'],
      ],
      [
        'the content of an include in a style rule',
        '=mobile\n  @media (max-width: 40em)\n    @content\n.a\n  +mobile\n    spacing: 1px\n    decoration: none\n',
        ['spacing', 'decoration'],
      ],
      [
        'a name that fits no property with the prefix of the include',
        '=m\n  family: serif\n  radius: 4px\n  famly: serif\n.a\n  font:\n    @include m\n',
        ['radius', 'famly'],
      ],
      [
        'a mixin that another mixin of the same name part includes',
        '=m\n  family: serif\n=n\n  radius: 4px\n.a\n  font:\n    @include m\n  +n\n',
        ['radius'],
      ],
      [
        'a mixin of another module with the same name',
        '=m\n  family: serif\n.a\n  font:\n    @include lib.m\n',
        ['family'],
      ],
    ])('reports it in %s', async (_name, code, names) => {
      expect(await reports(code)).toEqual(
        names.map((name) => expect.stringContaining(`Unexpected unknown property "${name}"`)),
      );
    });
  });

  describe('in a mixin body and in the content block of an include', () => {
    it.each([
      [
        '@font-face, from a mixin body',
        '=face\n  font-display: swap\n  src: url(a.woff)\n  unicode-range: U+0025-00FF\n',
      ],
      [
        '@font-face, from the content block of an include',
        '+ff(x)\n  font-display: swap\n  src: url(a.woff)\n',
      ],
      ['@page', '@mixin pg\n  size: A4\n  marks: crop\n'],
      ['@counter-style', '@mixin cs\n  system: cyclic\n  symbols: "*"\n  suffix: " "\n'],
      ['@property', '@mixin prop\n  syntax: "<length>"\n  inherits: false\n  initial-value: 0\n'],
      ['@font-palette-values', '@mixin pal\n  base-palette: 1\n  override-colors: 0 red\n'],
      ['an at-rule, under @if', '=face($swap)\n  @if $swap\n    font-display: swap\n'],
      [
        'an at-rule, beside known properties',
        '=face\n  font-family: x\n  color: red\n  src: url(a)\n',
      ],
    ])('accepts the descriptors of %s', async (_name, code) => {
      expect(await reports(code)).toEqual([]);
    });

    it.each([
      ['a mixin body', '=face\n  src: url(a.woff)\n  colr: red\n', '3:3-3:7'],
      ['the content block of an include', '+ff(x)\n  src: url(a.woff)\n  colr: red\n', '3:3-3:7'],
      ['a loop in a mixin body', '=m\n  @each $s in a, b\n    colr: red\n', '3:5-3:9'],
    ])('reports a name that is no property and no descriptor in %s', async (_name, code, range) => {
      expect(await reports(code)).toEqual([
        `${range} Unexpected unknown property "colr" (${RULE})`,
      ]);
    });

    it.each([
      ['a style rule', '.a\n  src: url(a.woff)\n'],
      ['a style rule inside a mixin', '=m\n  .a\n    src: url(a.woff)\n'],
      ['a branch of @if outside a mixin', '.a\n  @if $x\n    src: url(a.woff)\n'],
      ['@media inside a mixin', '=m\n  @media print\n    src: url(a.woff)\n'],
    ])('reports a descriptor in %s', async (_name, code) => {
      expect(await reports(code)).toHaveLength(1);
    });
  });

  describe('ignoreSelectors', () => {
    it('reads the Sass rule around the declaration, through @if', async () => {
      const code = ':export\n  colr: red\n  @if $x\n    colr: blue\n.a\n  colr: red\n';
      expect(await reports(code, [true, { ignoreSelectors: [':export'] }])).toEqual([
        `6:3-6:7 Unexpected unknown property "colr" (${RULE})`,
      ]);
    });

    it('takes a regular expression', async () => {
      const code = ':export\n  colr: red\n.a\n  colr: red\n';
      expect(await reports(code, [true, { ignoreSelectors: ['/^:exp/'] }])).toHaveLength(1);
    });

    it.each([
      ['a mixin body', '@mixin m\n  colr: red\n'],
      ['the content block of an include', '.a\n  +m\n    colr: red\n'],
      ['a branch of @if', '.a\n  @if $x\n    colr: red\n'],
    ])('never matches "&" for %s', async (_name, code) => {
      expect(await reports(code, [true, { ignoreSelectors: ['&'] }])).toHaveLength(1);
    });

    it('matches a selector that the author wrote with &', async () => {
      const code = '.a\n  &\n    colr: red\n';
      expect(await reports(code, [true, { ignoreSelectors: ['&'] }])).toEqual([]);
    });
  });

  it('reports in a file with a byte order mark', async () => {
    expect(await reports('\uFEFF.a\n  colr: red\n')).toEqual([
      `2:3-2:7 Unexpected unknown property "colr" (${RULE})`,
    ]);
  });

  it('keeps a comment between the name and the colon out of the name', async () => {
    expect(await reports('.a\n  color/* c */: red\n  font/* c */:\n    size: 1px\n')).toEqual([]);
    expect(await reports('.a\n  colr/* c */: red\n')).toEqual([
      `2:3-2:7 Unexpected unknown property "colr" (${RULE})`,
    ]);
  });

  it('stays silent inside @keyframes, as the core rule does', async () => {
    expect(await reports('@keyframes x\n  from\n    colr: red\n')).toEqual([]);
  });

  describe('beside the reporting state of the run', () => {
    let folder = '';

    beforeAll(() => {
      // A folder inside the project: Stylelint leaves `node_modules` out of its file search.
      folder = mkdtempSync(resolve(import.meta.dirname, '../../__tests__/tmp-view-run-'));
    });

    afterAll(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    /**
     * Lints one file twice with the cache on.
     *
     * @param name - The name of the file and of its cache
     * @param code - The `.sass` source
     * @param rules - The rules of the run
     * @returns For each run, the error flag and the rules that reported
     */
    async function twice(name: string, code: string, rules: Record<string, unknown>) {
      const file = join(folder, `${name}.sass`);
      writeFileSync(file, code);
      const runs = [];
      for (let run = 0; run < 2; run++) {
        const { errored, results } = await stylelint.lint({
          files: file,
          cache: true,
          cacheLocation: join(folder, `${name}.cache`),
          config: { customSyntax, plugins: ['./src/index.ts', secondWrapper], rules },
        });
        runs.push({ errored, rules: results.flatMap((r) => r.warnings.map((w) => w.rule)) });
      }
      return runs;
    }

    it('keeps the error of a core rule in the cache', async () => {
      const runs = await twice('core', '.a\n  color: #ggg\n', {
        'color-no-invalid-hex': true,
        [RULE]: true,
      });
      const run = { errored: true, rules: ['color-no-invalid-hex'] };
      expect(runs).toEqual([run, run]);
    });

    it('keeps its own error in the cache beside a second rule on the view', async () => {
      const runs = await twice('second', '.a\n  colr: red\n', {
        [RULE]: true,
        [SECOND]: [true, { ignoreProperties: ['colr'] }],
      });
      const run = { errored: true, rules: [RULE] };
      expect(runs).toEqual([run, run]);
    });

    it('gives no report for the mark of an interpolated name', async () => {
      const name = 'test/each-property';
      const plugin = stylelint.createPlugin(name, (() =>
        async (root: postcss.Root, result: stylelint.PostcssResult) => {
          const view = cssView(root, result);
          const settings = [['/./']] as unknown as stylelint.ConfigRuleSettings<true, object>;
          const check = { view, coreRule: 'property-disallowed-list', settings, result };
          await checkCssView({ ...check, ruleName: name }, ({ name: message, declaration }) => {
            stylelint.utils.report({ message, node: declaration, result, ruleName: name });
          });
        }) as unknown as stylelint.Rule);
      const { results } = await stylelint.lint({
        code: '.a\n  #{$b}: c\n  top: 0\n  #{$d}: e\n',
        config: { customSyntax, plugins: [plugin], rules: { [name]: true } },
      });
      expect(results[0]!.warnings.map(({ line }) => line)).toEqual([3]);
    });

    it('keeps a clean file in the cache', async () => {
      const runs = await twice('clean', '.a\n  color: red\n', { [RULE]: true, [SECOND]: true });
      expect(runs[0]).toEqual({ errored: false, rules: [] });
    });

    it('keeps the invalid option of the core rule in the cache', async () => {
      const file = join(folder, 'option.sass');
      writeFileSync(file, '.a\n  colr: red\n');
      for (let run = 0; run < 2; run++) {
        const { errored, results } = await stylelint.lint({
          files: file,
          cache: true,
          cacheLocation: join(folder, 'option.cache'),
          config: {
            customSyntax,
            plugins: [secondWrapper],
            rules: { [SECOND]: [true, { nope: true }] },
          },
        });
        expect(errored).toBe(true);
        expect(results[0]!.invalidOptionWarnings.map((warning) => warning.text)).toEqual([
          `Invalid option name "nope" for rule "${SECOND}"`,
        ]);
      }
    });

    it('reports an error in quiet mode when the default severity is a warning', async () => {
      const { errored, results } = await stylelint.lint({
        code: '.a\n  colr: red\n',
        quiet: true,
        config: {
          customSyntax,
          plugins: ['./src/index.ts'],
          defaultSeverity: 'warning',
          rules: { [RULE]: [true, { severity: 'error' }] },
        },
      });
      expect(errored).toBe(true);
      expect(results[0]!.warnings.map(({ rule, severity }) => [rule, severity])).toEqual([
        [RULE, 'error'],
      ]);
    });

    it('hides a warning in quiet mode', async () => {
      const { results } = await stylelint.lint({
        code: '.a\n  colr: red\n',
        quiet: true,
        config: {
          customSyntax,
          plugins: ['./src/index.ts'],
          rules: { [RULE]: [true, { severity: 'warning' }] },
        },
      });
      expect(results[0]!.warnings).toEqual([]);
    });

    it('reads languageOptions.syntax', async () => {
      const { results } = await stylelint.lint({
        code: '.a\n  colr: red\n  widht: 1px\n',
        config: {
          customSyntax,
          plugins: ['./src/index.ts'],
          languageOptions: { syntax: { properties: { colr: '<color>' } } },
          rules: { [RULE]: true },
        },
      });
      expect(results[0]!.warnings.map(({ line }) => line)).toEqual([3]);
    });

    it('reports past a disable comment for the name of the core rule', async () => {
      const code = '.a\n  // stylelint-disable-next-line property-no-unknown\n  colr: red\n';
      expect(await reports(code)).toHaveLength(1);
      const { results } = await stylelint.lint({
        code,
        config: {
          customSyntax,
          plugins: ['./src/index.ts'],
          reportNeedlessDisables: true,
          rules: { [RULE]: true },
        },
      });
      expect(results[0]!.warnings.map(({ rule }) => rule).sort()).toEqual([
        '--report-needless-disables',
        RULE,
      ]);
    });

    it('gives a custom message and a custom severity once', async () => {
      const { warnings } = await lint('.a\n  colr: red\n', [
        true,
        { message: 'No such property', severity: 'warning' },
      ]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]!.text).toMatch(/^No such property/);
      expect(warnings[0]!.severity).toBe('warning');
    });
  });

  it('leaves the file free of errors when an option accepts each unknown property', async () => {
    const code = '@mixin m\n  colr: red\n';
    expect((await lint(code)).errored).toBe(true);
    expect((await lint(code, [true, { ignoreAtRules: ['mixin'] }])).errored).toBe(false);
  });

  it('reports when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };
    const result = await postcss([stylelint({ config })]).process('.a\n  colr: red\n', {
      syntax: customSyntax,
      from: undefined,
    });
    expect(result.warnings().map((warning) => warning.text)).toEqual([
      `Unexpected unknown property "colr" (${RULE})`,
    ]);
  });

  it('honours a stylelint-disable comment for its own name', async () => {
    const code = `.a\n  // stylelint-disable-next-line ${RULE}\n  colr: red\n`;
    expect(await reports(code)).toEqual([]);
  });

  it('rejects an unknown secondary option', async () => {
    const { invalidOptionWarnings } = await lint('.a\n  color: red\n', [true, { nope: true }]);
    expect(invalidOptionWarnings).toHaveLength(1);
  });

  it('is on in recommended, and the core rule is off there', () => {
    expect(recommended.rules).toHaveProperty('property-no-unknown', null);
    expect(recommended.rules).toHaveProperty(RULE, true);
  });

  it('keeps the core rule of an earlier config off a nested property', async () => {
    const result = await stylelint.lint({
      code: '.a\n  font:\n    family: serif\n',
      config: {
        customSyntax,
        plugins: ['./src/index.ts'],
        rules: { 'property-no-unknown': true, ...recommended.rules },
      },
    });
    expect(result.results[0]!.warnings).toEqual([]);
  });

  it('declares no fix', async () => {
    const { default: plugin } = await import('./index.js');
    expect(plugin.rule.meta?.fixable).toBeUndefined();
  });
});
