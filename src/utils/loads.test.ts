import { describe, it, expect } from 'vitest';
import type { Root } from 'postcss';
import customSyntax from '../syntax.js';
import { filePartOf, loadsOf } from './loads.js';

/**
 * Reads the loads of a source.
 *
 * @param code - The `.sass` source
 * @returns Each load as `kind url`, with the URL cut from the source at its indexes
 */
function loads(code: string): string[] {
  const root = customSyntax.parse!(code) as unknown as Root;
  return loadsOf(root).map(({ kind, node, url, index, endIndex }) => {
    const { input, start } = node.source!;
    const from = start!.offset;
    expect(input.css.slice(from + index, from + endIndex)).toBe(url);
    return `${kind} ${url}`;
  });
}

describe('loadsOf', () => {
  it.each([
    ['@use', '@use "a/_b"\n', ['use a/_b']],
    ['@use with an alias', "@use 'a' as b-c\n", ['use a']],
    ['@use with no namespace', '@use "a" as *\n', ['use a']],
    ['@use with a configuration', '@use "a" as b with ($as: "c")\n', ['use a']],
    ['a comment with a string', '@use /* "z" */ "a" // "y"\n', ['use a']],
    ['@forward', '@forward "a" as b-* show $c\n', ['forward a']],
    ['@import with a list', '@import "a", "b/_c.scss"\n', ['import a', 'import b/_c.scss']],
    [
      '@import with no quotes',
      '@import foo, bar/_baz.sass\n',
      ['import foo', 'import bar/_baz.sass'],
    ],
    ['a nested @import', '.a\n  @import "b"\n', ['import b']],
    [
      'meta.load-css()',
      '@use "sass:meta"\n+meta.load-css("a", $with: (b: "c"))\n',
      ['use sass:meta', 'load-css a'],
    ],
    [
      '$url of load-css()',
      '@use "sass:meta" as m\n.a\n  @include m.load-css($with: (b: c), $url: "a")\n',
      ['use sass:meta', 'load-css a'],
    ],
    [
      'load-css() of `as *`',
      '@use "sass:meta" as *\n+load-css("a")\n',
      ['use sass:meta', 'load-css a'],
    ],
    [
      'an alias of sass:meta with _',
      '@use "sass:meta" as my_m\n+my_m.load-css("a")\n',
      ['use sass:meta', 'load-css a'],
    ],
    ['a mixin of a project with the name', '@use "lib"\n+lib.load-css("a")\n', ['use lib']],
    ['no space before the URL', '@use"a"\n', ['use a']],
    ['the other quote inside a URL', `@use "it's" as b\n`, ["use it's"]],
  ])('reads %s', (_name, code, expected) => {
    expect(loads(code)).toEqual(expected);
  });

  it.each([
    ['CSS imports', '@import "a.css", url(b), "https://a.b/c", "d" screen\n'],
    [
      'a URL with an escape',
      '@use "sass:meta" as *\n@use "_a\\62" as b\n@forward "a\\"b/_c" as d-*\n@import "\\5f a"\n+load-css("\\5f a")\n',
    ],
    [
      'a URL with an escaped line break',
      '@use "sass:meta" as *\n@use "a/\\\n_b" as c\n@forward "a/\\\n_b" as d-*\n@import "a/\\\n_b"\n+load-css("a/\\\n_b")\n',
    ],
    ['a URL with an escaped line break before a string', '@use "_a\\\nb" with ($c: "d")\n'],
    ['another mixin of sass:meta', '@use "sass:meta"\n+meta.apply("_a")\n'],
    ['another mixin with the name', '+load-css("a")\n+lib.load-css("a")\n'],
    [
      'a URL that Sass computes',
      '@use "sass:meta" as *\n+load-css($a)\n+load-css("a#{$b}")\n+load-css("a" + "b")\n',
    ],
  ])('skips %s', (_name, code) => {
    expect(loads(code).filter((load) => !load.startsWith('use sass:'))).toEqual([]);
  });

  it('lists a URL with an escape on demand', () => {
    const code = '@use "a\\"b" as c\n@forward \'a\\62\' as d-*\n@import "\\5f a"\n';
    const root = customSyntax.parse!(code) as unknown as Root;
    expect(loadsOf(root, true).map(({ url }) => url)).toEqual(['a\\"b', 'a\\62', '\\5f a']);
    expect(loadsOf(root)).toEqual([]);
  });
});

describe('filePartOf', () => {
  it.each([
    ['a/_b', 'a/_b'],
    ['../_b', '../_b'],
    ['~lib/_b', '~lib/_b'],
    ['pkg:lib/a/_b', 'a/_b'],
    ['pkg:@s/lib/_b', '_b'],
    ['pkg:lib', null],
    ['pkg:@s/lib.scss', null],
    ['sass:math', null],
    ['https://a.b/_c', null],
    ['HTTP://a.b/_c', null],
    ['x-y.z+1:_a', null],
    ['//a.b/_c', null],
  ])('reads %s', (url, part) => {
    expect(filePartOf(url)).toBe(part);
  });
});
