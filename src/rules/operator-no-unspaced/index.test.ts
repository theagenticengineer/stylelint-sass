import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';
import { fixSyntax } from '../../__tests__/fix-syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/operator-no-unspaced': true },
};

async function lint(code: string) {
  const result = await stylelint.lint({ code, config });
  return result.results[0]!;
}

async function fix(code: string) {
  const result = await stylelint.lint({
    code,
    config: { ...config, customSyntax: fixSyntax },
    fix: true,
  });
  return result;
}

describe('sass/operator-no-unspaced', () => {
  // BAD cases from spec — should warn

  it('rejects unspaced addition', async () => {
    const result = await lint('.box\n  width: $a+$b');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced multiplication', async () => {
    const result = await lint('.grid\n  width: $columns*$col-width');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced division', async () => {
    const result = await lint('.half\n  width: $width/2');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced modulo and equality', async () => {
    const result = await lint('.alt-row\n  @if $index%2==0\n    background: $gray');
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced comparison (>)', async () => {
    const result = await lint('.foo\n  @if $size>10\n    font-size: 14px');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced equality (==)', async () => {
    const result = await lint('.foo\n  @if $theme=="dark"\n    background: #111');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects partially spaced operator (left only)', async () => {
    const result = await lint('.box\n  margin: $a +$b');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects partially spaced operator (right only)', async () => {
    const result = await lint('.box\n  margin: $a+ $b');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced operator in variable declaration', async () => {
    const result = await lint('$sum: $a+$b');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced operator in @return', async () => {
    const result = await lint('@function double($n)\n  @return $n*2');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced operator in @while condition', async () => {
    const result = await lint('@while $i>0\n  $i: $i - 1');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced != operator', async () => {
    const result = await lint('.foo\n  @if $a!=$b\n    color: red');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced <= operator', async () => {
    const result = await lint('.foo\n  @if $a<=$b\n    color: red');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced >= operator', async () => {
    const result = await lint('.foo\n  @if $a>=$b\n    color: red');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('rejects unspaced < operator', async () => {
    const result = await lint('.foo\n  @if $a<$b\n    color: red');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/operator-no-unspaced');
  });

  it('reports multiple violations in nested binary operations', async () => {
    const result = await lint('.foo\n  @if $index%2==0\n    background: $gray');
    // Both % and == are unspaced
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects unspaced operator in @each list expression', async () => {
    const result = await lint('@each $item in 1+2, 3*4\n  .item\n    content: ""');
    expect(result.warnings).toHaveLength(2);
  });

  it('rejects unspaced operator in @include mixin call arguments', async () => {
    const result = await lint('@mixin foo($a, $b)\n  width: $a\n+foo(1+2, 3*4)');
    expect(result.warnings).toHaveLength(2);
  });

  // GOOD cases from spec — should NOT warn

  it('accepts spaced addition', async () => {
    const result = await lint('.box\n  width: $a + $b');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced subtraction', async () => {
    const result = await lint('.box\n  width: $total - $padding');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced multiplication', async () => {
    const result = await lint('.grid\n  width: $columns * $col-width');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts math.div function call', async () => {
    const result = await lint('@use "sass:math"\n\n.half\n  width: math.div($width, 2)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced comparison', async () => {
    const result = await lint('.foo\n  @if $size > 10\n    font-size: 14px');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts negative numbers (unary minus)', async () => {
    const result = await lint('.offset\n  margin-left: -$spacing');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts minus in property value (not an operator)', async () => {
    const result = await lint('.animation\n  transition: all 0.3s ease-in-out');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts minus in variable name', async () => {
    const result = await lint('$font-size-sm: 12px');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced equality in @if', async () => {
    const result = await lint('.foo\n  @if $theme == "dark"\n    background: #111');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced modulo and equality', async () => {
    const result = await lint('.alt-row\n  @if $index % 2 == 0\n    background: $gray');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced operator in @return', async () => {
    const result = await lint('@function double($n)\n  @return $n * 2');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced operator in variable declaration', async () => {
    const result = await lint('$sum: $a + $b');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced operator in @each list expression', async () => {
    const result = await lint('@each $item in 1 + 2, 3 * 4\n  .item\n    content: ""');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts spaced operator in @include mixin call arguments', async () => {
    const result = await lint('@mixin foo($a, $b)\n  width: $a\n+foo(1 + 2, 3 * 4)');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts numeric literals without operators', async () => {
    const result = await lint('.box\n  width: 100px\n  margin: 0');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts color values without operators', async () => {
    const result = await lint('.box\n  color: #333');
    expect(result.warnings).toHaveLength(0);
  });

  // Fixable behavior

  it('fixes unspaced addition', async () => {
    const result = await fix('.box\n  width: $a+$b');
    expect(result.code).toContain('$a + $b');
  });

  it('fixes unspaced multiplication', async () => {
    const result = await fix('.grid\n  width: $columns*$col-width');
    expect(result.code).toContain('$columns * $col-width');
  });

  it('fixes partially spaced operator', async () => {
    const result = await fix('.box\n  margin: $a +$b');
    expect(result.code).toContain('$a + $b');
  });

  it('fixes unspaced operator in variable declaration', async () => {
    const result = await fix('$sum: $a+$b');
    expect(result.code).toContain('$a + $b');
  });
});

/**
 * Lints a text and lists its reports.
 *
 * @param code - A stylesheet of the indented syntax
 * @returns The reports, as `line:column-endColumn operator`.
 */
async function reports(code: string) {
  const { warnings, parseErrors } = await lint(code);
  expect(parseErrors).toEqual([]);
  return warnings.map((w) => `${w.line}:${w.column}-${w.endColumn} ${/"(.+)"/.exec(w.text)![1]}`);
}

describe('sass/operator-no-unspaced, each expression', () => {
  it.each([
    ['an interpolation', 'a\n  width: #{$a+$b}px\n', ['2:14-15 +']],
    ['an interpolation in calc()', 'a\n  top: calc(1px * #{$a*2})\n', ['2:23-24 *']],
    ['an interpolation in a string', 'a\n  content: "}+#{$a+1}"\n', ['2:19-20 +']],
    ['an interpolation in a selector', '.a-#{$i+1}\n  top: 0\n', ['1:8-9 +']],
    ['an interpolation in a name', 'a\n  b-#{$i+1}: 0\n', ['2:9-10 +']],
    ['an interpolation in a custom property', 'a\n  --x: #{$a+1}\n', ['2:12-13 +']],
    ['an interpolation in @media', '@media (min-width: #{$a+1})\n  a\n    top: 0\n', ['1:24-25 +']],
    ['a value of @media', '@media (min-width: $a+1)\n  a\n    top: 0\n', ['1:22-23 +']],
    ['@debug', '@debug 1+2\n', ['1:9-10 +']],
    ['@else if', '@if $a\n  a\n    top: 0\n@else if $a>1\n  a\n    top: 0\n', ['4:12-13 >']],
    ['a default of a mixin', '=m($a: 1+2)\n  top: $a\n', ['1:9-10 +']],
    ['each operator once', 'a\n  +m($a+1)\n    top: $b*2\n', ['2:8-9 +', '3:12-13 *']],
    ['the key of a map', '$m: (a+b: 1)\n', ['1:7-8 +']],
    ['a comment that touches the operator', 'a\n  top: $a +/* - */ $b\n', ['2:11-12 +']],
    ['a comment beside the operator', 'a\n  top: $a/* + */+ $b\n', ['2:17-18 +']],
    ['the line of the operator', '$m: (a: 1,\n  b: 1+2)\n', ['2:7-8 +']],
    ['a division', 'a\n  grid-area: $a/2\n', ['2:16-17 /']],
    ['a division of an interpolation in calc()', 'a\n  top: calc(#{$a}/2)\n', ['2:18-19 /']],
    ['a division in parentheses', 'a\n  top: (1/2)\n', ['2:10-11 /']],
    ['a division in a sum', 'a\n  top: 1/2 + $a\n', ['2:9-10 /']],
    ['a division of a call', 'a\n  top: f(1)/2\n', ['2:12-13 /']],
    ['a division of a negative variable', 'a\n  top: -$a/2\n', ['2:11-12 /']],
    ['a division in a function', 'a\n  top: percentage(1/3)\n', ['2:20-21 /']],
    ['a division in a mixin argument', 'a\n  +m(1/2)\n', ['2:7-8 /']],
    ['a division of a product', 'a\n  grid-area: 1*2/3\n', ['2:17-18 /', '2:15-16 *']],
    ['a division of a function of a module', 'a\n  top: math.max(1, 2)/2\n', ['2:22-23 /']],
    ['a division of a variable with a number', '$b: 1px\na\n  top: $b/2\n', ['3:10-11 /']],
    ['a division of max() with one unit', 'a\n  top: max($a, 3px)/2\n', ['2:20-21 /']],
    ['a sum of names', 'a\n  top: a+b\n', ['2:9-10 +']],
    ['a division in a variable', '$a: 1/2\n', ['1:6-7 /']],
    ['a division in a return', '@function f()\n  @return 1/2\n', ['2:12-13 /']],
    ['a division between plain numbers in calc()', 'a\n  width: calc(100%/3)\n', ['2:19-20 /']],
    ['a sum in the argument of a function', 'a\n  width: g($n+1)\n', ['2:14-15 +']],
    ['a division in the argument of a CSS function', 'a\n  top: g((1px/2))\n', ['2:14-15 /']],
    [
      'a division by a variable before an alpha channel',
      'a\n  color: rgb(0 0 0/$a)\n',
      ['2:19-20 /'],
    ],
    ['a division in a map', '$m: (k: 1px/2)\n', ['1:12-13 /']],
    ['a division in a named argument', 'a\n  +m($a: 1px/2)\n', ['2:13-14 /']],
    ['a division in a default', '=m($a: 1px/2)\n  top: $a\n', ['1:11-12 /']],
    ['a division in the options of @use', '@use "a" with ($b: 1px/2)\n', ['1:23-24 /']],
    ['a division in a condition', '@if 1px/2 == $a\n  $b: 1\n', ['1:8-9 /']],
    [
      'a division in the list of @each',
      '@each $a in 1px/2, (3px/2)\n  a\n    top: $a\n',
      ['1:16-17 /', '1:24-25 /'],
    ],
    [
      'a division in a list in parentheses of @each',
      '@each $a in (1px/2, 2px)\n  a\n    top: $a\n',
      ['1:17-18 /'],
    ],
    [
      'a division in a function of the file',
      '@function g-h($a)\n  @return $a\na\n  top: g_h(1px/2)\n',
      ['4:15-16 /'],
    ],
    [
      'a division in the value of the if() function',
      '$a: if(sass($b): 1px/2; else: 0)\n',
      ['1:21-22 /'],
    ],
    ['a division of an absolute number', 'a\n  font: ABS(-3px)/2\n', ['2:18-19 /']],
    ['a division in a function of a project module', 'a\n  top: lib.half(1px/2)\n', ['2:20-21 /']],
    [
      'a division in a list of lists of @each',
      '@each $a, $b in 1 2px/3, 4 5\n  a\n    top: $a\n',
      ['1:22-23 /'],
    ],
    ['a division before a sum with a name', 'a\n  top: 1px/2 + b\n', ['2:11-12 /']],
    ['a division in a CSS function in a map', '$m: (k: g(1px/2))\n', ['1:14-15 /']],
    ['a division in a CSS function in parentheses', '$m: (g(1px/2))\n', ['1:11-12 /']],
    ['a division in an interpolation in a map', '$m: (k: "#{1px/2}")\n', ['1:15-16 /']],
    ['a division in a comma list in parentheses', '$m: (1, 1px/2)\n', ['1:12-13 /']],
    ['a division in square brackets in a map', '$m: (k: [1px/2])\n', ['1:13-14 /']],
    ['a division before a slash with a name in a map', '$m: (k: 1px/2/b)\n', ['1:12-13 /']],
    [
      'a division in a list with spaces in parentheses of @each',
      '@each $a in (1px/2 3px)\n  a\n    top: $a\n',
      ['1:17-18 /'],
    ],
    [
      'a division of a function of the file with a name of CSS',
      '@function rem($a)\n  @return $a\nb\n  padding: rem(24)/2\n  margin: 0 rem(24)/2\n',
      ['4:19-20 /', '5:20-21 /'],
    ],
    [
      'a division of a function of the file with the name of a CSS value',
      '@function repeat($a)\n  @return $a\nb\n  top: repeat(24)/2\n',
      ['4:18-19 /'],
    ],
    [
      'a division in an argument of a function of the file with a name of CSS',
      '@function rem($a)\n  @return $a\nb\n  top: rem(24/2)\n',
      ['4:14-15 /'],
    ],
    [
      'a division of a helper from @import',
      '@import "a"\nb\n  padding: rem(24)/2\n',
      ['3:19-20 /'],
    ],
    [
      'a division of a helper from as *',
      '@use "a" as *\nb\n  padding: pow(2, 3)/2\n',
      ['3:21-22 /'],
    ],
    [
      'a division of a helper with a namespace',
      '@use "a"\nb\n  padding: a.rem(24)/2\n',
      ['3:21-22 /'],
    ],
    ['a division of a rounded number', 'a\n  font: round(2.4)/2\n', ['2:19-20 /']],
    ['a division after a product in a list', '$a: 1 $b/2 3\n', ['1:9-10 /']],
    ['a division before a slash with a name', 'a\n  top: $a/2/b\n', ['2:10-11 /']],
    [
      'two divisions, the second by a variable',
      'a\n  grid-area: 1/2/$a\n',
      ['2:17-18 /', '2:15-16 /'],
    ],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    ['the slash of font', 'a\n  font: 12px/1.5 $f\n'],
    ['the slashes of a grid area', 'a\n  grid-area: 1/2/span 3/4\n'],
    ['two slashes of numbers', 'a\n  grid-area: 1/2/3\n'],
    ['a slash in a CSS function of a list in parentheses', '$m: (g(1px/2) 3)\n'],
    ['a slash of a list in a CSS function in a map', '$m: (k: inset(0 round 1px/2px))\n'],
    ['a slash of a list in square brackets in a map', '$m: (k: [1, 1px/2])\n'],
    ['a slash in a comma list', '$g: 1, 1px/2\n'],
    ['a slash of an inner list of @each', '@each $a in 10px/20px b, c\n  a\n    top: $a\n'],
    [
      'a slash two lists deep in @each with three variables',
      '@each $a, $b, $c in 1 (2 3px/6) 5, 6 7 8\n  a\n    top: $b\n',
    ],
    ['a slash two lists deep in @each', '@each $a, $b in 1 (2 3px/4), 5 6\n  a\n    top: $a\n'],
    [
      'a slash in a list of a function of the file with a name of CSS',
      '@function rem($a...)\n  @return $a\nb\n  top: rem(0 1px/2)\n',
    ],
    [
      'a slash of a CSS function with no file loaded',
      '@use "sass:math" as *\n@use "a"\n@import "b.css"\nb\n  font: rem(24px, 7px)/2 serif\n',
    ],
    [
      'a slash of calc(), min(), max() and clamp() beside @import',
      '@import "a"\nb\n  font: clamp(1px, 2vw, 3px)/2 serif\n  font: calc(1px + 1vw)/2 serif\n  font: min(1px, 1vw)/2 serif\n  font: max(1px, 1vw)/2 serif\n  block-size: calc-size(auto, size)/2\n  font: CALC(1px + 1vw)/2 serif\n',
    ],
    [
      'a slash of var() and repeat() beside as *',
      '@use "a" as *\nb\n  font: var(--a)/2 serif\n  grid: repeat(2, 1fr)/2\n',
    ],
    ['a slash of names', 'a\n  grid-row: auto/span 2\n'],
    ['a slash of interpolations', 'a\n  font: #{$a}/#{$b} $f\n'],
    ['a slash after an interpolation', '$f: #{$a}/2\n'],
    ['a slash before a name', 'a\n  grid-row: $a/auto\n'],
    ['a slash of var()', 'a\n  font: var(--a)/var(--b) serif\n'],
    ['a slash of calc()', 'a\n  font: calc(1px * 2)/1.5 serif\n'],
    ['a slash of a color', 'a\n  font: red/2\n'],
    ['a slash of numbers in a list', 'a\n  border-radius: 1px 2px/3px, 1px/2px\n'],
    ['an operator beside the if() function', '$c: if($a, 1, 2)+1\n'],
    ['a slash inside an interpolation of a value', 'a\n  grid-area: #{1/2}\n'],
    ['a slash of tracks', 'a\n  grid-template: repeat(2, 1fr)/minmax(1px, 2px)\n'],
    ['the slash of an alpha channel', 'a\n  color: rgb(0 0 0/50%)\n'],
    ['the slash of an alpha channel in var()', 'a\n  color: hsl(0 0% 0%/var(--a))\n'],
    ['an alpha channel in a variable', '$s: rgb(0 0 0/50%)\n'],
    [
      'an alpha channel in a list of a variable',
      '$s: 0 1px rgb(0 0 0/12%), 0 2px rgb(0 0 0/24%)\n',
    ],
    ['an alpha channel in a map', '$m: (k: rgb(0 0 0/50%))\n'],
    ['an alpha channel in an argument', 'a\n  +m(rgb(0 0 0/50%))\n'],
    ['an alpha channel in a default', '=m($a: rgb(0 0 0/50%))\n  top: $a\n'],
    ['an alpha channel in a return', '@function g()\n  @return rgb(0 0 0/50%)\n'],
    ['an alpha channel in @each', '@each $a in rgb(0 0 0/50%), red\n  a\n    top: $a\n'],
    [
      'an alpha channel in a CSS function',
      'a\n  background: linear-gradient(rgb(0 0 0/50%), red)\n',
    ],
    ['an alpha channel in a Sass function', 'a\n  color: color.adjust(rgb(0 0 0/50%), $red: 1)\n'],
    ['an alpha channel after calc()', 'a\n  color: lab(50% -10 calc(1)/50%)\n'],
    ['an alpha channel after none', '$s: rgb(0 0 none/50%)\n'],
    ['the radii of inset()', '$c: inset(0 round 10px/20px)\n'],
    ['a slash in the fallback of var()', 'a\n  aspect-ratio: var(--ratio, 16/9)\n'],
    ['a slash in the argument of a CSS function', '$t: rotate(1turn/3)\n'],
    ['a slash of names of lines', 'a\n  grid-template: [a] 1fr/[b] 1fr\n'],
    ['a slash after names of lines', '$g: 1 [a]/2\n'],
    ['a slash of a list in parentheses', '$g: (1px 2px)/3px\n'],
    ['the slash of font in a variable', '$f: 14px/1.5 Arial, sans-serif\n'],
    ['a slash of a list in a function', 'a\n  top: list.join(1px 2px/3px, 4px)\n'],
    ['a slash in square brackets', '$g: [1px/2]\n'],
    ['a slash in the if() function', 'a\n  top: if(sass($b): 1px/2; else: 0)\n'],
    ['a slash in an interpolation of a variable', '$g: #{1px/2}\n'],
    ['a slash before a second slash with a name', '$g: 1px/2/b\n'],
    ['a slash of a square root', 'a\n  font: sqrt(9)/2\n'],
    ['a message', '@debug 1px/2\n@warn 1px/2\n@error 1px/2\n'],
    ['a ratio in @media', '@media (min-aspect-ratio: 16/9)\n  a\n    top: 0\n'],
    ['a ratio in @supports', '@supports (aspect-ratio: 16/9)\n  a\n    top: 0\n'],
    ['a range in @media', '@media (width>=600px)\n  a\n    top: 0\n'],
    ['a slash of numbers in an interpolation in calc()', 'a\n  top: calc(#{1px/2})\n'],
    ['a slash in a CSS function in calc()', 'a\n  top: calc(var(--a, 1px/2))\n'],
    ['a slash in a function with an interpolated name', 'a\n  top: b-#{$a}(1/2)\n'],
    ['a slash of max() with two units', 'a\n  font: max(1px, 1vw)/2 serif\n'],
    ['a slash of a variable that holds text', '$b: auto\na\n  top: $b/2\n'],
    ['a slash of a kept calculation', '$b: calc(1px + 1%)\na\n  font: $b/2 serif\n'],
    ['type()', 'a\n  width: attr(data-w type(<length>))\n'],
    ['a string with a brace', 'a\n  content: "}+a"\n'],
    ['a comment beside a spaced operator', 'a\n  top: $a /* +1 */ + /* - */ $b\n'],
    ['a filter', 'a\n  filter: alpha(opacity=50)\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each('rgb rgba hsl hsla hwb lab lch oklab oklch color'.split(' '))(
    'accepts the slash of %s()',
    async (name) => {
      expect(await reports(`a\n  color: ${name}(1 2 3/4)\n`)).toEqual([]);
    },
  );

  it.each('var env attr repeat minmax fit-content'.split(' '))(
    'accepts a slash after %s()',
    async (name) => {
      expect(await reports(`$c: ${name}(--a)/2\n`)).toEqual([]);
    },
  );

  it.each(
    'calc clamp hypot sqrt sin cos tan asin acos atan atan2 pow log exp sign mod rem'.split(' '),
  )('keeps a slash beside %s() in a value alone', async (name) => {
    for (const written of [name, name.toUpperCase()]) {
      expect(await reports(`a\n  font: ${written}(1px)/2\n`)).toEqual([]);
      expect(await reports(`$c: ${written}(1px)/2\n`)).toHaveLength(1);
      expect(await reports(`a\n  top: ${written}(1px/2, 3px)\n`)).toHaveLength(1);
    }
  });

  it.each(['abs', 'round', 'calc-size', 'ABS'])('reads a division in %s()', async (name) => {
    expect(await reports(`a\n  top: ${name}(#{$a}/2)\n`)).toHaveLength(1);
  });

  it('reads the names of CSS functions in capitals', async () => {
    expect(await reports('$c: VAR(--a)/2\n')).toEqual([]);
  });
});
