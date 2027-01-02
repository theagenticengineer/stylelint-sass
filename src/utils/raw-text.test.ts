import { describe, it, expect } from 'vitest';
import type { Declaration, Root } from 'postcss';
import customSyntax from '../syntax.js';
import { customPropertyText, rawText } from './raw-text.js';

describe('rawText', () => {
  it.each([
    ['a comment', '$a /* $b */ // $c', '$a               '],
    ['a string', '"$a" $b', '     $b'],
    ['an escape', '\\$a $b', '  a $b'],
    ['a string with an interpolated string', '"#{f("$a")}" $b', '             $b'],
    ['an escaped quote', '"\\"$a" $b', '       $b'],
  ])('hides %s', (_name, text, hidden) => {
    expect(rawText(text)).toBe(hidden);
  });

  it('keeps one word around an interpolation', () => {
    expect(rawText('a#{$b}c')).toMatch(/^a\p{L}{5}c$/u);
  });
});

describe('customPropertyText', () => {
  const read = (code: string) => {
    const root = customSyntax.parse!(code) as unknown as Root;
    return customPropertyText((root.first as unknown as Root).first as Declaration);
  };

  it.each([
    ['--x: $a', '     $a'],
    ['--x:$a', '    $a'],
    ['--#{$n}-y: $a', '           $a'],
    ['#{$n}: $a', null],
    ['top: $a', null],
  ])('reads %s', (line, text) => {
    expect(read(`.a\n  ${line}\n`)).toBe(text);
  });
});
