import { describe, it, expect } from 'vitest';
import { hasSassExpression, plainColorCalls } from './sass-value.js';

describe('hasSassExpression', () => {
  it.each([
    ['a variable', '$gap'],
    ['a variable in a list', '1px solid $color'],
    ['a negated variable', '-$gap'],
    ['interpolation', 'calc(100% - #{$gap})'],
    ['interpolation in a string', '"#{$name}.png"'],
    ['a namespaced function', 'math.div(100%, 3)'],
    ['a namespaced variable', 'theme.$gap'],
    ['a user function', 'double(4px)'],
    ['a Sass color function', 'darken(red, 10%)'],
    ['a Sass map function', 'map-get(a, b)'],
    ['invert() of a color', 'invert(red)'],
    ['grayscale() of a color', 'grayscale(#336699)'],
    ['saturate() of a color', 'saturate(red, 10%)'],
    ['opacity() of a color', 'opacity(red)'],
    ['alpha() of a color', 'alpha(red)'],
    ['the Sass if() function', 'if(true, 1px, 2px)'],
    ['an addition', '1px + 2px'],
    ['an addition with no spaces', '1px+2px'],
    ['a subtraction', '10px - 2px'],
    ['a multiplication', '10px * 2'],
    ['a multiplication with no spaces', '10px*2'],
    ['a modulo', '10px % 3'],
    ['a string concatenation', '"a" + "b"'],
    ['an operator inside a plain function', 'translate(1px + 2px)'],
    ['a comparison', '1 == 1'],
    ['a boolean operator', 'a and b'],
    ['a boolean', 'true'],
    ['null', 'null'],
    ['parentheses', '(1px + 2px)'],
    ['a parenthesised list', '(1px, 2px)'],
    ['the parent selector', '&'],
    ['a vendor-prefixed function', '-webkit-gradient(linear, left top, left bottom)'],
    ['a placeholder-like percent word', '%base'],
  ])('finds %s', (_name, value) => {
    expect(hasSassExpression(value)).toBe(true);
  });

  it.each([
    ['a keyword', 'block'],
    ['a misspelled keyword', 'blok'],
    ['a named color', 'red'],
    ['a hex color', '#336699'],
    ['a length', '12px'],
    ['a negative length', '-12px'],
    ['a percentage', '50%'],
    ['a list', '0 auto 1px'],
    ['a comma list', 'opacity .2s ease-in-out, color 1s'],
    ['a slash', '12px/1.5 sans-serif'],
    ['a spaced slash', '16 / 9'],
    ['calc()', 'calc(100% - 2px)'],
    ['nested parentheses in calc()', 'calc((100% - 2px) * 2)'],
    ['min() and max()', 'min(1px, max(2px, 3px + 1px))'],
    ['clamp()', 'clamp(1rem, 2vw + 1rem, 3rem)'],
    ['var()', 'var(--gap, 4px)'],
    ['rgb() in the space form', 'rgb(0 0 0 / 50%)'],
    ['hsl()', 'hsl(120deg 50% 50%)'],
    ['a filter function with a number', 'invert(1) grayscale(50%) opacity(0.5)'],
    ['a transform', 'translate(1px, 2px) rotate(45deg)'],
    ['url() with dots and slashes', 'url(//example.com/a.b.png) no-repeat'],
    ['a gradient', 'linear-gradient(to right, red, blue 50%)'],
    ['a string with Sass-like text', '"$gap + a.b(1) and (x)"'],
    ['a string with an escaped quote', '"a\\"$b"'],
    ['grid areas', '"a b" "c d"'],
    ['an identifier with and inside', 'brand-and-co'],
    ['upper case functions', 'RGB(255 0 0) CALC(1px + 2px)'],
    ['a signed number', '+2px -2px'],
    ['a list with a negative number', '1px -2px'],
    ['a slash between numbers on two lines', '12px/\n    1.5 serif'],
    ['a slash before var()', '1 / var(--x)'],
    ['an empty value', ''],
  ])('finds none in %s', (_name, value) => {
    expect(hasSassExpression(value)).toBe(false);
  });
});

describe('a subtraction with no spaces', () => {
  it.each([
    '10px-2px',
    '20-5',
    '100%-10%',
    '1em-.5em',
    '10px-$a',
    '10px-(2px)',
    'calc(10px)-2px',
    'min(9px, 5px)-1px',
    '1px solid 10px-2px',
  ])('%s is a Sass expression', (value) => {
    expect(hasSassExpression(value)).toBe(true);
  });

  it.each([
    'red-blue',
    '10px -2px',
    '1e-3',
    '1e-3px',
    '-10px',
    '0 -1px',
    'calc(10px - 2px)',
    'calc(10px-2px)',
    'translate(-50%, -50%)',
    'span-2',
    '10px-a',
  ])('%s is plain CSS', (value) => {
    expect(hasSassExpression(value)).toBe(false);
  });
});

describe('the functions of the file', () => {
  const functions = new Set(['color', 'contrast', 'my-scale']);

  it.each(['color(primary)', 'contrast(#fff)', '1px solid color(border)', 'my_scale(2)'])(
    '%s is a call of a function that the file declares',
    (value) => {
      expect(hasSassExpression(value, functions)).toBe(true);
    },
  );

  it.each(['rotate(45)', 'rgb(1 2)', 'scale(2)', 'color(display-p3 1 0 0)'])(
    '%s stays plain CSS in a file that declares no such function',
    (value) => {
      expect(hasSassExpression(value, new Set(['other']))).toBe(false);
      expect(hasSassExpression(value)).toBe(false);
    },
  );
});

describe('an operator outside a CSS math function', () => {
  it.each([
    ['a division of min()', 'min(10px, 5px)/2'],
    ['a spaced division of max()', 'max(1px, 2px) / 2'],
    ['a division by a math function', '10px / min(2, 3)'],
    ['a division of calc()', 'calc(4px)/2'],
    ['a division of min() inside a CSS function', 'translate(min(1px, 2px)/2)'],
    ['a minus sign and a space', '- 2px'],
    ['a plus sign and a space', '+ 2px'],
    ['a plus sign before calc()', '+calc(2px)'],
    ['a minus sign before calc()', '-calc(2px)'],
    ['a minus sign in a list', '1px (- 2px)'],
    ['a minus sign before a plus sign', '10px -+2px'],
    ['two minus signs before a number', '1px --2px'],
    ['a plus sign before a minus sign', '+-2px'],
    ['a subtraction over a line break', '10px -\n    2px'],
    ['an addition over a line break', '1px +\n    2px'],
    ['a multiplication over a line break', '2 *\n    2px'],
  ])('finds %s', (_name, value) => {
    expect(hasSassExpression(value)).toBe(true);
  });
});

describe('plainColorCalls', () => {
  // Sass evaluates a legacy color call: it writes a valid color, or it stops with an error.
  it.each([
    ['rgb(255, 0, 0)', 'red           '],
    ['rgba(0, 0, 0, 0.5)', 'red               '],
    ['rgba(red, 0.5)', 'red           '],
    ['rgba(#fff, .5)', 'red           '],
    ['hsla(red, 0.5)', 'red           '],
    ['hsl(120, 50, 50)', 'red             '],
    ['rgb(10%, 20, 30)', 'red             '],
    ['1px soild rgba(0, 0, 0, .1)', '1px soild red              '],
    [
      '0 2pxx 4px rgba(0, 0, 0, .2) , 0 0 hsl(1, 2, 3)',
      '0 2pxx 4px red               , 0 0 red         ',
    ],
    ['linear-gradient(rgba(red, .5), blue)', 'linear-gradient(red          , blue)'],
    ['rgba(rgb(1, 2, 3), .5)', 'red                   '],
  ])('writes %j as %j', (value, expected) => {
    expect(plainColorCalls(value)).toBe(expected);
    expect(plainColorCalls(value)).toHaveLength(value.length);
  });

  it.each([
    'rgb(255 0 0)',
    'hsl(120 50% 50%)',
    'rgb(0 0 0 / 50%)',
    'hwb(120, 0%, 0%)',
    '"rgba(0, 0, 0, .1)"',
    'url(rgba(0,0,0).png)',
    'my-rgb(1, 2, 3)',
    'RGB(10%, 20, 30)',
    'rgba(var(--rgb), .5)',
    'rgb(calc(1 + env(--r)), 0, 0)',
    '1px solid red',
  ])('keeps %s', (value) => {
    expect(plainColorCalls(value)).toBe(value);
  });

  it.each(['rgb(255, 0, 0)', 'rgba(red, 0.5)', 'hsl(120, 50, 50)', '1px soild rgba(0, 0, 0, .1)'])(
    'is no Sass expression for the rest of the value: %s',
    (value) => {
      expect(hasSassExpression(value)).toBe(false);
    },
  );

  it('leaves a call with a Sass expression inside to hasSassExpression', () => {
    expect(hasSassExpression('rgba($color, 0.5)')).toBe(true);
  });
});
