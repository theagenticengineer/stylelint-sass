import { readdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin from '../index.js';
import recommended from '../recommended.js';
import customSyntax from '../syntax.js';
import { sass1, sass2 } from './dart-sass.js';
import { ruleOption } from './rule-option.js';
import { runBodies, type Run } from './run-bodies.js';

const pagesDir = resolve(import.meta.dirname, '../../docs/rules');

/**
 * The names that the examples use and leave out. An example of a new page defines its own names, or
 * takes them from this list. A parameter of a function or a mixin takes its value from here too.
 */
const VARIABLES = `
$a: 1px
$alpha: 0.5
$b: 2px
$base-padding: 8px
$base-size: 18
$black: #000
$bp: 600px
$brand: #036
$c: 3px
$col-width: 80px
$color: red
$colors: (primary: #036)
$column-count: 3
$columns: 12
$count: 3
$d: 4px
$dark: true
$flat: false
$gap: 8px
$gray: #888
$gutter: 16px
$i: 1
$index: 3
$items: 1px 2px
$layer: 5
$level: 1
$line-height: 1.5
$map: (key: 1px)
$multiplier: 2
$n: 10
$name: primary
$padding: 8px
$position: center
$primary: #036
$px: 32
$ratio: 0.5
$scale-factor: 1.2
$side: top
$sidebar-width: 200px
$sidebar: 200px
$size: 12px
$small: true
$spacing-value: 2
$spacing: 8px
$t: dark
$theme: light
$total-width: 100px
$total: 100px
$val: 5
$variable: 1px
$wide: true
$width: 100px
$x: 4
$y: 2
`;

/** The value of each name in the list. */
const VALUES = new Map(
  VARIABLES.trim()
    .split('\n')
    .map((line) => line.split(/: (.*)/) as [name: string, value: string]),
);

/**
 * Finds the value of an argument.
 *
 * @param name - The name of the parameter
 * @returns The value from the list
 *
 * @example
 * ```ts
 * valueOf('gap'); // '8px'
 * ```
 */
function valueOf(name: string): string {
  const value = VALUES.get(`$${name}`);
  if (value === undefined) throw new Error(`Add a value for $${name} to VARIABLES`);
  return value;
}

/** The mixins that the examples include. */
const MIXINS = `
=center
  top: 0
=flex-layout
  display: flex
=hover-state
  top: 0
=reset
  margin: 0
=respond-to($size)
  @media (min-width: 1px)
    @content
=rounded
  border-radius: 4px
=shadow($level)
  top: $level
=size($size)
  width: $size
`;

/** The placeholders that the examples extend. */
const PLACEHOLDERS = `
%btn-base
  top: 0
%message-base
  top: 0
%rounded
  top: 0
%text-white
  top: 0
%visually-hidden
  top: 0
`;

/** The file behind each `@use` and `@forward` of the examples. */
const MODULE = `
$primary: #036 !default
$-primary: #036 !default
$border-radius: 4px !default
$-border-radius: 4px !default
$gap: 1px !default
$narrow: 400px !default
$wide: 900px !default
=set-gap($value)
  $gap: $value !global
`;

/**
 * What Dart Sass says about the BAD examples of a rule, when the fault that the rule reports is a
 * fault for Dart Sass too. Any other error or warning is a mistake of the page.
 */
const FAULTS: Record<string, RegExp> = {
  'sass/at-extend-no-missing-placeholder':
    /selector was not found|compound selectors may no longer/,
  'sass/dimension-no-non-numeric-values': /^Undefined operation "50 % %"/,
  'sass/dollar-variable-no-duplicate-flags': /should only be written once|^Only one !/,
  'sass/dollar-variable-no-undeclared-global': /^As of Dart Sass 2|^!global assignments may not/,
  'sass/function-call-no-string-name': /^Passing a string to call|is not a function reference/,
  'sass/function-color-channel':
    /^color\.\w+\(\) is (?:deprecated|no longer supported)|^Passing a number \(.*\) to color\.opacity|is not a color/,
  'sass/function-color-no-css-filter': /^Passing a number \(.*\) to color\./,
  'sass/function-if-no-legacy-syntax': /^The Sass if\(\) syntax is deprecated/,
  'sass/function-meta-no-escaped-string-name': /^meta\.[\w-]+\(\) will interpret the/,
  'sass/function-no-list-slash': /^list\.slash\(\) is no longer necessary/,
  'sass/function-no-unknown': /incompatible units|no module with namespace "math"/,
  'sass/function-quote-no-quoted-strings-inside': /Use string\.quote instead/,
  'sass/function-unquote-no-unquoted-strings-inside': /Use string\.unquote instead/,
  'sass/load-no-private-configuration': /^Configuring private variables|^Private variable/,
  'sass/no-duplicate-load-rules': /already a module|Two forwarded modules|@import rules are/,
  'sass/no-global-function-names':
    /^Global built-in functions are|^\w+\(\) is deprecated|^In future versions/,
  'sass/no-import': /@import rules are deprecated/,
  'sass/no-slash-division': /^Using \/ for division/,
  'sass/operator-no-newline-before': /^This operation (?:is|could either be) parsed as/,
  'sass/operator-no-unspaced': /^This operation (?:is|could either be) parsed as|^Using \/ for/,
  'sass/selector-no-adjacent-compounds': /^Adjacent compound selectors/,
  'sass/selector-no-bogus-combinators':
    /is(?: only)? (?:invalid CSS|valid for nesting)|^The selector ".*" is invalid|^expected selector/,
  'sass/selector-no-invalid': /^Expected a number/,
};

/** The rules whose BAD examples hold a body that Sass can never reach, and the reason. */
const HIDDEN: Record<string, string> = {
  'sass/no-duplicate-mixins': 'the second mixin of a name hides the first one',
};

/** One code block of a rule page. */
interface Example {
  /** The rule and the place of the block, such as `at-if-no-null GOOD 2`. */
  title: string;
  /** The full name of the rule. */
  rule: string;
  /** The Sass code. */
  code: string;
}

/**
 * Reads the text below one heading of a page.
 *
 * @param page - The text of the page
 * @param heading - The heading, `GOOD` or `BAD`
 * @returns The text up to the next heading, or an empty text
 *
 * @example
 * ```ts
 * sectionOf('## BAD\n\na\n', 'BAD'); // '\n\na\n'
 * ```
 */
const sectionOf = (page: string, heading: 'GOOD' | 'BAD'): string =>
  new RegExp(`^## ${heading}$(.*?)(?=^## |(?![^]))`, 'ms').exec(page)?.[1] ?? '';

/**
 * Reads the Sass examples below one heading of each rule page.
 *
 * @param heading - The heading, `GOOD` or `BAD`
 * @returns The examples of all pages, in their order
 *
 * @example
 * ```ts
 * examples('GOOD')[0]!.title; // 'at-else-closing-brace-newline-after GOOD 1'
 * ```
 */
function examples(heading: 'GOOD' | 'BAD'): Example[] {
  return readdirSync(pagesDir).flatMap((file) => {
    const page = readFileSync(resolve(pagesDir, file), 'utf8');
    const section = sectionOf(page, heading);
    const rule = basename(file, '.md');
    return [...section.matchAll(/^```sass\n(.*?)^```$/gms)].map(([, code], i) => ({
      title: `${rule} ${heading} ${i + 1}`,
      rule: `sass/${rule}`,
      code: code!,
    }));
  });
}

/**
 * Adds the names that an example leaves out. A mixin goes after the loads, because Sass wants them
 * first.
 *
 * @param code - The example
 * @returns A stylesheet that compiles alone
 *
 * @example
 * ```ts
 * complete('.a\n  top: $gap\n'); // '$gap: 8px\n…\n.a\n  top: $gap\n…'
 * ```
 */
function complete(code: string): string {
  const [loads] = /^(?:(?:\/\/.*|@(?:use|forward) .*|)\n)*/.exec(code)!;
  const uses = (name: string): boolean =>
    new RegExp(`${name.replace(/[$+]/, '\\$&')}(?![\\w-])`).test(code);
  // A module with `as *` brings the names, and a second variable of one name stops Sass.
  const variables = [...VALUES].filter(
    // A variable that the example assigns shows its own fault, such as a missing declaration.
    ([name]) => !loads.includes('as *') && uses(name) && !code.includes(`${name}:`),
  );
  const mixins = MIXINS.split(/\n(?==)/).filter((mixin) => {
    const name = /^\s*=([\w-]+)/.exec(mixin)?.[1];
    const isUsed = name && (uses(`+${name}`) || uses(`@include ${name}`));
    return isUsed && !uses(`=${name}`);
  });
  const parts = [
    ...variables.map(([name, value]) => `${name}: ${value}`),
    ...[loads, ...mixins, code.slice(loads.length), PLACEHOLDERS],
  ];
  return parts.join('\n');
}

/**
 * Runs each body of an example, with the values of the list as the arguments.
 *
 * @param sass - The version of Dart Sass
 * @param example - A code block of the page of a rule
 * @returns The errors, the warnings, and the bodies that Sass did not reach
 *
 * @example
 * ```ts
 * run(sass2, example).problems; // []
 * ```
 */
const run = (sass: typeof sass1 | typeof sass2, { code }: Example): Run =>
  runBodies(sass, complete(code), valueOf, MODULE);

/**
 * Lints an example with the rule of its page. A comment in the example can name an option, such as
 * `with ignoreDefaults: true`.
 *
 * @param example - A code block of the page of a rule
 * @returns The rule behind each report
 *
 * @example
 * ```ts
 * await reports({ title: '', rule: 'sass/no-debug', code: '@debug 1\n' }); // ['sass/no-debug']
 * ```
 */
async function reports({ rule, code }: Example): Promise<string[]> {
  const setting = [ruleOption(rule)].flat();
  const option = /with (\w+): (true|\[.*\])/i.exec(code);
  const options = {
    ...(setting[1] as object | undefined),
    ...(option && { [option[1]!]: JSON.parse(option[2]!) as unknown }),
  };
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: [...plugin], rules: { [rule]: [setting[0], options] } },
  });
  const { warnings, invalidOptionWarnings, parseErrors } = results[0]!;
  expect([...invalidOptionWarnings, ...parseErrors]).toEqual([]);
  return warnings.map((warning) => warning.rule);
}

describe('the rule pages', () => {
  it.each(readdirSync(pagesDir))('%s holds a BAD and a GOOD section', (file) => {
    const page = readFileSync(resolve(pagesDir, file), 'utf8');
    expect(page.match(/^## (?:BAD|GOOD)$/gm)).toEqual(['## BAD', '## GOOD']);
  });

  // Another fence hides an example from the tests below.
  it.each(readdirSync(pagesDir))('%s holds blocks that the tests read', (file) => {
    const page = readFileSync(resolve(pagesDir, file), 'utf8');
    const fences = page.match(/^.*(?:```|~~~).*$/gm)!;
    const opening = fences.filter((_fence, index) => index % 2 === 0);
    const closing = fences.filter((_fence, index) => index % 2 === 1);
    expect(opening.filter((fence) => !/^```(?:sass|json|css)$/.test(fence))).toEqual([]);
    expect(closing.filter((fence) => fence !== '```')).toEqual([]);
    for (const heading of ['GOOD', 'BAD'] as const) {
      const languages = sectionOf(page, heading).match(/^```\w+$/gm);
      expect(new Set(languages), heading).toEqual(new Set(['```sass']));
    }
  });

  it.each(examples('GOOD'))('$title runs on Dart Sass 1 and 2', (example) => {
    for (const sass of [sass1, sass2]) {
      const { problems, unreached } = run(sass, example);
      expect({ problems, unreached }).toEqual({ problems: [], unreached: [] });
    }
  });

  it.each(examples('BAD'))('$title has the fault of its rule alone', (example) => {
    for (const sass of [sass1, sass2]) {
      const { problems, unreached } = run(sass, example);
      expect(problems.filter((problem) => !FAULTS[example.rule]?.test(problem))).toEqual([]);
      // An error of its rule stops Sass before the bodies below it.
      if (!problems.length && !(example.rule in HIDDEN)) expect(unreached).toEqual([]);
    }
  });

  it.each(examples('GOOD'))('$title gets no report', async (example) => {
    expect(await reports(example)).toEqual([]);
  });

  // A repair of this page must not end in a report of another rule.
  const repaired = new Set([
    'sass/at-else-empty-line-before',
    'sass/at-else-if-parentheses-space-before',
    'sass/at-function-parentheses-space-before',
    'sass/at-mixin-argumentless-call-parentheses',
    'sass/at-mixin-parentheses-space-before',
    'sass/at-rule-conditional-no-parentheses',
    'sass/declaration-nested-properties',
    'sass/dollar-variable-colon-newline-after',
    'sass/dollar-variable-colon-space-after',
    'sass/dollar-variable-colon-space-before',
    'sass/dollar-variable-empty-line-after',
    'sass/dollar-variable-empty-line-before',
    'sass/double-slash-comment-empty-line-before',
    'sass/media-feature-value-dollar-variable',
    'sass/no-dollar-variables',
    'sass/no-unused-private-members',
  ]);
  it.each(examples('GOOD').filter(({ rule }) => repaired.has(rule)))(
    '$title gets no report of recommended',
    async ({ code }) => {
      const { rules } = recommended;
      const config = { customSyntax, plugins: [...plugin], rules };
      const { results } = await stylelint.lint({ code, config });
      expect(results[0]!.warnings).toEqual([]);
    },
  );

  // Stylelint 17.10 brings the core rule that this rule runs.
  const reported = examples('BAD').filter(
    ({ rule }) => rule !== 'sass/selector-no-invalid' || 'selector-no-invalid' in stylelint.rules,
  );
  it.each(reported)('$title gets a report', async (example) => {
    const rules = await reports(example);
    expect(rules).not.toEqual([]);
    expect(new Set(rules)).toEqual(new Set([example.rule]));
  });
});
