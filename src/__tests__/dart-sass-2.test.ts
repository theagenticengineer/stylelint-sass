import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import plugin from '../index.js';
import recommended from '../recommended.js';
import { compile, sass1, sass2 } from './dart-sass.js';
import { ruleOption } from './rule-option.js';

/** How the plugin meets one deprecation that Dart Sass 2 ended. */
type Coverage = { rule: string } | { parser: string } | { noRule: string } | { outOfScope: string };

/**
 * Every deprecation that Dart Sass 2 ended, mapped to what reports it. `rule` names a rule
 * in `recommended`, `parser` a source that sass-parser rejects, `noRule` why the form is valid in
 * Dart Sass 2, and `outOfScope` why no lint rule can see it.
 */
const COVERAGE: Record<string, Coverage> = {
  'adjacent-compounds': { rule: 'sass/selector-no-adjacent-compounds' },
  'color-functions': { rule: 'sass/function-color-channel' },
  elseif: { rule: 'at-rule-no-unknown' },
  'feature-exists': { rule: 'sass/no-global-function-names' },
  'function-name': { rule: 'sass/at-function-pattern' },
  'strict-unary': { rule: 'sass/operator-no-unspaced' },
  'misplaced-rest': { parser: '`@mixin m($args..., $b)` is a CssSyntaxError' },
  'moz-document': {
    noRule:
      'Dart Sass 2 writes it to the CSS, and `at-rule-no-vendor-prefix` reports it as a prefix',
  },
  'abs-percent': {
    noRule:
      '`abs(-10%)` is a function of CSS, and Dart Sass 2 writes it to the CSS. Math on the result ' +
      'stops Dart Sass 2, and the page of `sass/no-global-function-names` names `math.abs()` for it',
  },
  'bogus-combinators': { rule: 'sass/selector-no-bogus-combinators' },
  'call-string': { rule: 'sass/function-call-no-string-name' },
  'duplicate-var-flags': { rule: 'sass/dollar-variable-no-duplicate-flags' },
  'new-global': { rule: 'sass/dollar-variable-no-undeclared-global' },
  'with-private': { rule: 'sass/load-no-private-configuration' },
  'slash-div': { rule: 'sass/no-slash-division' },
  'function-units': { outOfScope: 'units of runtime values reach built-in functions' },
  'relative-canonical': { outOfScope: 'importer API' },
  'fs-importer-cwd': { outOfScope: 'load-path configuration' },
  'color-4-api': { outOfScope: 'the color classes of the JavaScript API' },
  'null-alpha': { outOfScope: 'JavaScript API' },
  'legacy-js-api': { outOfScope: 'JavaScript API' },
  'compile-string-relative-url': { outOfScope: 'JavaScript API' },
};

/**
 * Names what reports a deprecation.
 *
 * @param id - The id of the deprecation
 * @returns The first key of its entry, such as `rule` or `noRule`
 */
const kindOf = (id: string): string => Object.keys(COVERAGE[id]!)[0]!;

/** A stylesheet with a deprecated form, and what Dart Sass 2 makes of it. */
interface Sample {
  /** The stylesheet. */
  code: string;
  /** `error` when Dart Sass 2 stops, or a part of the CSS that it writes with no warning. */
  dartSass2: 'error' | { css: string };
}

/** A sample of each deprecation that a stylesheet can show. */
const SAMPLES: Record<string, Sample> = {
  'adjacent-compounds': { code: '[class]a\n  color: red\n', dartSass2: 'error' },
  'color-functions': {
    code: '@use "sass:color"\n\n$a: color.red(#abc)\n',
    dartSass2: 'error',
  },
  'feature-exists': {
    code: '@use "sass:meta"\n\n$a: meta.feature-exists("at-error")\n',
    dartSass2: 'error',
  },
  elseif: {
    code: '@if false\n  .x\n    y: z\n@elseif true\n  .x\n    y: w\n',
    dartSass2: { css: '@elseif true' },
  },
  'function-name': { code: '@function URL($x)\n  @return $x\n', dartSass2: 'error' },
  'slash-div': { code: '$a: 7px\n.a\n  margin: $a / 2\n', dartSass2: { css: '7px / 2' } },
  'strict-unary': { code: '$a: 2px\n$b: 1px\n.a\n  margin: $a -$b\n', dartSass2: 'error' },
  'misplaced-rest': { code: '@mixin m($args..., $b)\n  a: b\n', dartSass2: 'error' },
  'moz-document': {
    code: '@-moz-document url(a)\n  .a\n    top: 0\n',
    dartSass2: { css: '@-moz-document url(a)' },
  },
  'abs-percent': { code: '.a\n  top: abs(-10%)\n', dartSass2: { css: 'abs(-10%)' } },
  'bogus-combinators': { code: '> .a\n  top: 0\n', dartSass2: 'error' },
  'call-string': {
    code: '@use "sass:meta"\n\n$a: meta.call("lab", 1% 2 3)\n',
    dartSass2: 'error',
  },
  'duplicate-var-flags': { code: '$a: 1 !default !default\n', dartSass2: 'error' },
  'new-global': { code: '.a\n  $x: 1 !global\n', dartSass2: 'error' },
  'with-private': { code: '@use "a" with ($-p: 2)\n', dartSass2: 'error' },
};

describe('the deprecations that Dart Sass 2 ended', () => {
  const ended = Object.values(sass2.deprecations)
    .filter(({ status, obsoleteIn }) => status === 'obsolete' && obsoleteIn?.major === 2)
    .map(({ id }) => id as string)
    .sort();

  it('are each mapped to what reports them, with no stale entry', () => {
    expect(Object.keys(COVERAGE).sort()).toEqual(ended);
    // An `optIn` entry belongs to the map of the next version alone.
    const kinds = new Set(Object.keys(COVERAGE).map(kindOf));
    expect([...kinds].sort()).toEqual(['noRule', 'outOfScope', 'parser', 'rule']);
    const visible = Object.keys(COVERAGE).filter((id) => !('outOfScope' in COVERAGE[id]!));
    expect(Object.keys(SAMPLES).sort()).toEqual(visible.sort());
  });

  it.each(Object.entries(SAMPLES))('%s: what Dart Sass 2 does', (id, { code, dartSass2 }) => {
    const { css, error, ids } = compile(sass2, code);
    if (dartSass2 === 'error') {
      expect(error).toBeDefined();
    } else {
      expect(css).toContain(dartSass2.css);
      expect(ids).toEqual([]);
    }
    // Dart Sass 1 warns. It has no warning for `@elseif` in the indented syntax, and
    // `misplaced-rest` is an error there.
    if (id !== 'elseif' && id !== 'misplaced-rest') {
      expect(compile(sass1, code).ids).toContain(id);
    }
  });

  it.each(Object.entries(SAMPLES).filter(([id]) => /^(?:rule|parser)$/.test(kindOf(id))))(
    '%s is reported by recommended',
    async (id, { code }) => {
      const coverage = COVERAGE[id]!;
      const expected = 'rule' in coverage ? coverage.rule : 'CssSyntaxError';
      const { results } = await stylelint.lint({
        code,
        config: { customSyntax, plugins: ['./src/index.ts'], rules: recommended.rules },
      });
      expect(results[0]!.warnings.map((w) => w.rule)).toContain(expected);
    },
  );

  it('name rules that exist', () => {
    const pluginRules = new Set(plugin.map((p) => p.ruleName));
    for (const coverage of Object.values(COVERAGE)) {
      if (!('rule' in coverage)) continue;
      const name = coverage.rule;
      expect(pluginRules.has(name) || name in stylelint.rules, name).toBe(true);
    }
  });
});

/**
 * Every deprecation that Dart Sass 2 still warns about, and that a later version ends. `rule` names a
 * rule in `recommended`, and `optIn` a rule that `recommended` leaves off.
 */
const NEXT: Record<string, Coverage | { optIn: string }> = {
  'color-module-compat': { rule: 'sass/function-color-no-css-filter' },
  'color-opacity': { rule: 'sass/function-color-channel' },
  'global-builtin': { rule: 'sass/no-global-function-names' },
  'if-function': { rule: 'sass/function-if-no-legacy-syntax' },
  import: { rule: 'sass/no-import' },
  'list-slash': { optIn: 'sass/function-no-list-slash' },
  'meta-escape': { rule: 'sass/function-meta-no-escaped-string-name' },
  'deprecation-version': { outOfScope: 'JavaScript API' },
};

/** A stylesheet with each deprecation of {@link NEXT} that a stylesheet can show. */
const NEXT_SAMPLES: Record<string, string> = {
  'color-module-compat': '@use "sass:color"\n\n$a: color.grayscale(1) !default\n',
  'color-opacity': '@use "sass:color"\n\n$a: color.opacity(red) !default\n',
  'global-builtin': '$a: map-get(("b": 1), "b") !default\n',
  'if-function': '$a: if(true, 1, 2) !default\n',
  import: '@import "a"\n',
  'list-slash': '@use "sass:list"\n\n$a: list.slash(1, 2) !default\n',
  'meta-escape': '@use "sass:meta"\n\n$a: meta.mixin-exists("b:c") !default\n',
};

describe('the deprecations that Dart Sass 2 keeps', () => {
  it('are each mapped to what reports them, with no stale entry', () => {
    const active = Object.values(sass2.deprecations)
      .filter(({ status }) => status === 'active')
      .map(({ id }) => id as string);
    expect(Object.keys(NEXT).sort()).toEqual(active.sort());
    const visible = Object.keys(NEXT).filter((id) => !('outOfScope' in NEXT[id]!));
    expect(Object.keys(NEXT_SAMPLES).sort()).toEqual(visible.sort());
  });

  it.each(Object.entries(NEXT_SAMPLES))('%s: Dart Sass 2 warns', async (id, code) => {
    const { error, ids } = compile(sass2, code);
    expect({ error, ids }).toEqual({ error: undefined, ids: [id] });
    const coverage = NEXT[id]!;
    const reported = async (rules: stylelint.Config['rules']): Promise<string[]> => {
      const config = { customSyntax, plugins: ['./src/index.ts'], rules };
      const { results } = await stylelint.lint({ code, config });
      return results[0]!.warnings.map(({ rule }) => rule);
    };
    expect(await reported(recommended.rules)).toEqual('rule' in coverage ? [coverage.rule] : []);
    const optIn = plugin
      .map(({ ruleName }) => ruleName)
      .filter((name) => !(name in recommended.rules));
    expect(
      await reported(Object.fromEntries(optIn.map((name) => [name, ruleOption(name)]))),
    ).toEqual('optIn' in coverage ? [coverage.optIn] : []);
  });
});
