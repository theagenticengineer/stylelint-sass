import { describe, expect, it } from 'vitest';
import { interpolationEnd } from './interpolation.js';

describe('interpolationEnd', () => {
  it.each([
    ['a word', '#{$a}'],
    ['braces', '#{f({})}'],
    ['a brace in a string', '#{"}"}'],
    ['a quote of a string in the interpolation of a string', '#{"#{"}"}"}'],
    ['a string three interpolations deep', '#{"a #{\'b #{"}"} c\'} d"}'],
    ['a brace in a block comment', '#{$a /* } */}'],
    ['a brace in a comment', '#{$a // }\n}'],
    ['a comment that ends at a carriage return', '#{$a // }\r}'],
    ['a comment that ends at a form feed', '#{$a // }\f}'],
    ['a quote in a comment', "#{$a // it's\n}"],
    ['a comment after an open parenthesis', '#{f( // }\n)}'],
    ['a comment after a url()', '#{url(a) // }\n}'],
    ['a comment right after a url()', '#{url(a)// }\n}'],
    ['a comment after a variable in a url()', '#{url($a // }\n)}'],
    ['a comment in a function with a name that ends with url', '#{my-url(// }\n1)}'],
    ['a comment in a function with a letter outside ASCII before url', '#{éurl(// }\n1)}'],
    ['a comment in a url() with an expression', '#{url("a" + // }\n"b")}'],
    ['two slashes in a url()', '#{url(http://a.b)}'],
    ['two slashes in a url() in capitals, after a space', '#{URL( //a.b )}'],
    ['two slashes after an interpolation in a url()', '#{url(#{f(1)}//b)}'],
    ['a comment in an interpolation of a url()', '#{url(#{a // }\n}//b)}'],
    ['a comment mark in a url()', '#{url(a/*b)}'],
    ['a url() with an escape', '#{url(\\)//a)}'],
  ])('reads %s', (_name, text) => {
    expect(interpolationEnd(`a${text}} b "`, 1)).toBe(1 + text.length);
  });

  it.each(['#{$a', '#{"a}', '#{$a /* }', '#{$a // }', '#{url(//a'])(
    'ends at the end of the text for %s',
    (text) => {
      expect(interpolationEnd(text, 0)).toBe(text.length);
    },
  );
});
