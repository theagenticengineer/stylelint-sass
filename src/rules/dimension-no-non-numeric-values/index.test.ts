import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/dimension-no-non-numeric-values': true },
};

async function lint(code: string) {
  const result = await stylelint.lint({ code, config });
  return result.results[0]!;
}

describe('sass/dimension-no-non-numeric-values', () => {
  // BAD cases — should report

  it('rejects string concat with px', async () => {
    const result = await lint('.box\n  width: $n + "px"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects interpolation to build dimension with px', async () => {
    const result = await lint('.container\n  max-width: #{$column-count * 80}px');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects concat with em', async () => {
    const result = await lint('.heading\n  font-size: $scale-factor + "em"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects concat with rem', async () => {
    const result = await lint('.body\n  margin-top: $spacing-value + "rem"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects interpolation with %', async () => {
    const result = await lint('.progress\n  width: #{$ratio * 100}%');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects interpolation inside mixin body', async () => {
    const result = await lint('=responsive-width($count)\n  width: #{$count * 120}px');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('rejects concat in @return', async () => {
    const result = await lint('@function to-rem($px)\n  @return math.div($px, 16) + "rem"');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  // GOOD cases — should NOT report

  it('accepts multiplication by unit literal (px)', async () => {
    const result = await lint('.box\n  width: $n * 1px');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts division then multiply by unit (rem)', async () => {
    const result = await lint('.text\n  font-size: math.div($base-size, 16) * 1rem');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts multiply with em', async () => {
    const result = await lint('.heading\n  font-size: $scale-factor * 1em');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts multiply with %', async () => {
    const result = await lint('.progress\n  width: $ratio * 100%');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts plain string concat (not a dimension)', async () => {
    const result = await lint('.greeting\n  content: "hello" + " world"');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts direct dimension literals', async () => {
    const result = await lint('$padding: 16px\n$gutter: 1.5rem');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts arithmetic between dimensioned values', async () => {
    const result = await lint(
      '.wrapper\n  width: $total-width - $sidebar-width\n  padding: $base-padding + 4px',
    );
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts interpolation in selectors (not values)', async () => {
    const result = await lint('.col-#{$i}\n  flex: 0 0 $i * 1%');
    expect(result.warnings).toHaveLength(0);
  });

  // Edge cases

  it('accepts single-quoted unit string concat as violation', async () => {
    const result = await lint(".box\n  width: $n + 'px'");
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/dimension-no-non-numeric-values');
  });

  it('does not flag when rule is disabled', async () => {
    const disabledConfig = {
      plugins: ['./src/index.ts'],
      customSyntax,
      rules: { 'sass/dimension-no-non-numeric-values': [true] },
    };
    const result = await stylelint.lint({
      code: '.box\n  width: $n * 1px',
      config: disabledConfig,
    });
    expect(result.results[0]!.warnings).toHaveLength(0);
  });
});

const CONCAT = 'string concatenation';
const INTERPOLATION = 'interpolation';

/**
 * Lints a text and lists its reports.
 *
 * @param code - A stylesheet of the indented syntax
 * @returns The reports, as `line:column-endColumn kind`.
 */
async function reports(code: string) {
  const { warnings, parseErrors } = await lint(code);
  expect(parseErrors).toEqual([]);
  return warnings.map((w) => {
    const kind = w.text.includes(CONCAT) ? CONCAT : INTERPOLATION;
    return `${w.line}:${w.column}-${w.endColumn} ${kind}`;
  });
}

describe('sass/dimension-no-non-numeric-values, each expression', () => {
  it.each([
    ['@include', 'a\n  @include m(#{$v}px)\n', ['2:14-21 interpolation']],
    ['+', 'a\n  +m($a: $v + "px")\n', ['2:10-19 string concatenation']],
    ['@if', '@if $v == #{$v}px\n  a\n    top: 0\n', ['1:11-18 interpolation']],
    [
      '@else if',
      '@if $v\n  a\n    top: 0\n@else if $v == #{$v}px\n  a\n    top: 0\n',
      ['4:16-23 interpolation'],
    ],
    ['@each', '@each $i in #{$v}px\n  a\n    top: 0\n', ['1:13-20 interpolation']],
    ['@while', '@while $v != #{$v}px\n  $v: 1\n', ['1:14-21 interpolation']],
    ['a default of a mixin', '=m($a: #{$v}px)\n  top: $a\n', ['1:8-15 interpolation']],
    ['a variable', '$s: #{$v * 2}rem !default\n', ['1:5-17 interpolation']],
    [
      'each value of a map',
      '$s: (a: #{$v}px, b: #{$v}em)\n',
      ['1:9-16 interpolation', '1:21-28 interpolation'],
    ],
    ['a nested property', 'a\n  font:\n    size: #{$v}px\n', ['3:11-18 interpolation']],
    ['a percentage', 'a\n  top: #{$v}%\n', ['2:8-14 interpolation']],
    ['a percentage in a list', 'a\n  margin: 0 #{$v}% 0\n', ['2:13-19 interpolation']],
    ['braces inside the interpolation', 'a\n  top: #{f("}")}px\n', ['2:8-19 interpolation']],
    ['a sign', 'a\n  top: -#{$v}px\n', ['2:8-16 interpolation']],
    ['two interpolations', 'a\n  top: #{$s}#{$v}px\n', ['2:8-20 interpolation']],
    ['a unit in capitals', 'a\n  top: #{$v}PX\n', ['2:8-15 interpolation']],
    ['a fraction', 'a\n  grid-template-columns: #{$v}fr\n', ['2:26-33 interpolation']],
    ['a call in calc()', 'a\n  width: calc(100% - #{$v}em)\n', ['2:22-29 interpolation']],
    ['single quotes', "a\n  top: $v+'rem'\n", ['2:8-16 string concatenation']],
    ['a unit with no quotes', 'a\n  top: $v + px\n', ['2:8-15 string concatenation']],
    [
      'a dimension inside #{} of a custom property',
      'a\n  --x: #{#{$v}px}\n',
      ['2:10-17 interpolation'],
    ],
    ['quoted capitals', 'a\n  top: $v + "PX"\n', ['2:8-17 string concatenation']],
    ['a value after a text', '+m("a " + $v + "px")\n', ['1:4-20 string concatenation']],
    [
      'a value with an empty text after it',
      'a\n  top: $v + "" + "px"\n',
      ['2:8-22 string concatenation'],
    ],
    [
      'a value with two empty texts after it',
      'a\n  top: $v + "" + "" + "px"\n',
      ['2:8-27 string concatenation'],
    ],
    ['a text that ends with a digit', 'a\n  top: "1" + "px"\n', ['2:8-18 string concatenation']],
    [
      'a text that ends with an interpolation',
      'a\n  top: "a#{$v}" + "px"\n',
      ['2:8-23 string concatenation'],
    ],
    ['% before the end', 'a\n  top: #{$v}%, 1\n', ['2:8-14 interpolation']],
    ['an outer interpolation', 'a\n  top: #{$v + "px"}\n', ['2:10-19 string concatenation']],
    [
      'the interpolation in a custom property',
      'a\n  --x: #{$v + "px"}\n',
      ['2:10-19 string concatenation'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['a string', 'a\n  content: "#{$v}px"\n'],
    ['a name before', 'a\n  animation-name: slide-#{$v}s\n'],
    ['a name before, with no hyphen', 'a\n  animation-name: b#{$v}s\n'],
    ['a name after', 'a\n  animation-name: #{$v}s-in\n'],
    ['an interpolation after', 'a\n  animation-name: #{$v}s#{$w}\n'],
    ['a longer word', 'a\n  top: #{$v}pxx\n'],
    ['a url()', 'a\n  background: url(#{$v}px.png)\n'],
    ['a custom property', 'a\n  --x: #{$v}px\n'],
    ['a custom property with no space', 'a\n  --x:#{$v}px\n'],
    ['a sum of texts with an empty one', 'a\n  top: "fade-" + "" + "in"\n  left: "" + "px"\n'],
    ['a sum of two texts', '+m("fade-" + "in")\na\n  top: "fade-" + "in"\n'],
    ['a sum of names', 'a\n  animation-name: fade + in\n'],
    ['a sum of text at the end', 'a\n  top: $v + "-" + "s"\n'],
    ['a message', '@error "Max " + $v + "px"\n@warn $v + "px"\n@debug #{$v}px\n'],
    [
      '% before other text',
      'a\n  top: #{$v}%#{$w}\n  left: #{$v}%(2)\n  right: #{$v}%.5\n  bottom: #{$v}%-2\n',
    ],
    ['a trailing comment', 'a\n  top: 0 // #{$v}px + "px"\n'],
    ['a selector and a name', '.a-#{$v}s\n  b-#{$v}s: 0\n'],
    ['@media', '@media (min-width: #{$v}px)\n  a\n    top: 0\n'],
    ['a selector with a sum', '.a-#{$v + "px"}\n  top: 0\n'],
    ['the letter x', 'a\n  top: $v + "x"\n'],
    ['the if() function', 'a\n  top: if($v, 1px, 2px)\n'],
    ['an unspaced %', 'a\n  top: #{$v}%2\n  left: #{$v}%$w\n'],
    ['a spaced %', 'a\n  top: #{$v} % 2\n'],
    ['the % of a later value', 'a\n  margin: #{$v} 5%\n'],
    ['another operator', 'a\n  top: $v == "px"\n'],
    ['a unit in the first operand', 'a\n  top: "px" + $v\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    'px cm mm Q in pt pc %'.split(' '),
    'em ex cap ch ic lh rem rex rcap rch ric rlh'.split(' '),
    'vw vh vi vb vmin vmax svw svh svi svb svmin svmax'.split(' '),
    'lvw lvh lvi lvb lvmin lvmax dvw dvh dvi dvb dvmin dvmax'.split(' '),
    'cqw cqh cqi cqb cqmin cqmax'.split(' '),
    'deg rad grad turn ms s Hz kHz dpi dpcm dppx x fr'.split(' '),
  ])('knows the units %s, %s and the next ones', async (...units) => {
    expect(await reports(units.map((unit) => `a\n  top: #{$v}${unit}\n`).join(''))).toHaveLength(
      units.length,
    );
  });
});
