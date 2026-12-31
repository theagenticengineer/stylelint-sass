import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/function-quote-no-quoted-strings-inside';
const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true } };

/**
 * Lists the reports as `line:column-endColumn function`.
 *
 * @param code - The `.sass` source
 * @returns One line per report
 */
async function reports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config });
  const { warnings, parseErrors } = results[0]!;
  expect(parseErrors).toEqual([]);
  return warnings.map(({ line, column, endColumn, text }) => {
    const [, name] = /^Unexpected quoted string inside "(.+)\(\)" \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${name}`;
  });
}

describe(RULE, () => {
  it.each([
    ['the global function', '$a: quote("b")\n', ['1:5-10 quote']],
    [
      'the function of sass:string',
      '@use "sass:string"\n$a: string.quote("b")\n',
      ['2:5-17 string.quote'],
    ],
    [
      'an alias of sass:string',
      '@use "sass:string" as my_s\n$a: my_s.quote("b")\n',
      ['2:5-15 my_s.quote'],
    ],
    ['sass:string as *', '@use "sass:string" as *\n$a: quote("b")\n', ['2:5-10 quote']],
    ['parentheses', '$a: quote((("b")))\n', ['1:5-10 quote']],
    ['a comment and a line break', '$a: quote( /* b */ "b" // c\n  )\n', ['1:5-10 quote']],
    ['a trailing comma', '$a: quote("b",)\n', ['1:5-10 quote']],
    ['a named argument', '$a: quote($string: "b")\n', ['1:5-10 quote']],
    ['a rest argument', '$a: quote("b"...)\n', ['1:5-10 quote']],
    ['interpolation in the string', '$a: quote("b #{$c} d")\n', ['1:5-10 quote']],
    ['a sum that starts with the string', '$a: quote("b" + 1px + $b)\n', ['1:5-10 quote']],
    ['a nested call of the same function', '$a: quote(quote(b))\n', ['1:5-10 quote']],
    ['each of two nested calls', '$a: quote(quote("b"))\n', ['1:5-10 quote', '1:11-16 quote']],
    ['an argument of a function', '$a: f(1, g(quote("b")))\n', ['1:12-17 quote']],
    ['a map', '$a: (k: quote("b"))\n', ['1:9-14 quote']],
    ['an argument of a mixin', '+m($a: quote("b"))\n', ['1:8-13 quote']],
    ['a default of a mixin', '=m($a: quote("b"))\n  top: $a\n', ['1:8-13 quote']],
    ['@return', '@function f()\n  @return quote("b")\n', ['2:11-16 quote']],
    [
      '@if and @else if',
      '@if quote("b") == $b\n  a\n    top: 0\n@else if quote("b") == $b\n  a\n    top: 0\n',
      ['1:5-10 quote', '4:10-15 quote'],
    ],
    ['interpolation in a selector', 'a#{quote("b")}\n  top: 0\n', ['1:4-9 quote']],
    ['interpolation in a string', 'a\n  top: "b #{quote("b")}"\n', ['2:13-18 quote']],
    ['interpolation in a custom property', 'a\n  --b: #{quote("b")}\n', ['2:10-15 quote']],
    ['the if() function', '$a: if(sass($b): quote("b"); else: 1)\n', ['1:18-23 quote']],
    ['a byte order mark', '\ufeff$a: quote("b")\n', ['1:5-10 quote']],
    ['a variable of the root', '$b: "b"\na\n  top: quote($b)\n', ['3:8-13 quote']],
    [
      'a function of the file with a longer name',
      '@function quote-all($a)\n  @return $a\n$b: quote("b")\n',
      ['3:5-10 quote'],
    ],
    ['a variable in parentheses', '$b: "b"\n$a: quote(($b))\n', ['2:5-10 quote']],
    ['a variable with an underscore', '$b_c: "b"\n$a: quote($b-c)\n', ['2:5-10 quote']],
    [
      'a variable that each assignment gives the string',
      '$b: "b"\n@if $c\n  $b: ("b" + 1)\n$a: quote($b)\n',
      ['4:5-10 quote'],
    ],
    ['a variable that holds a call', '$b: quote(b)\n$a: quote($b)\n', ['2:5-10 quote']],
    ['a variable of a block', '$b: b\na\n  $b: "b"\n  top: quote($b)\n', ['4:8-13 quote']],
    ['a sum that starts with a variable', '$b: "b"\n$a: quote($b + c)\n', ['2:5-10 quote']],
    [
      'a function of another name in the file',
      '@function unquotes($a)\n  @return $a\n$a: quote("b")\n',
      ['3:5-10 quote'],
    ],
    [
      'sass:string beside a function of the file',
      '@use "sass:string"\n@function quote($a)\n  @return $a\n$a: string.quote("b")\n',
      ['4:5-17 string.quote'],
    ],
    ['a file that imports another file', '@import "b"\n$a: quote("b")\n', ['2:5-10 quote']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    [
      'a namespace with _ for the - of its @use',
      '@use "sass:string" as my-s\n$a: my_s.quote("b")\n',
    ],
    ['the string that the function changes', '$a: quote(b)\n'],
    ['the same in sass:string', '@use "sass:string"\n$a: string.quote(b)\n'],
    ['the other function', '$a: unquote("b")\n'],
    ['a sum that starts with the other form', '$a: quote(b + "b")\n'],
    ['a subtraction and a division', '$a: quote("b" - b)\n$b: quote("b" / b)\n'],
    ['a call of the other function inside', '$a: quote(unquote("b"))\n'],
    [
      'a call of an unknown function inside',
      '$a: quote(f("b"))\n$b: quote(string.slice("b", 1))\n',
    ],
    ['the if() function inside', '$a: quote(if(sass($b): "b"; else: b))\n'],
    ['a variable that holds another variable', '$b: "b"\n$c: $b\n$a: quote($c)\n'],
    ['an unknown variable', '$a: quote($b)\n'],
    ['a variable of a module', '@use "b"\n$c: "b"\n$a: quote(b.$c)\n'],
    ['a variable with the other form', '$b: b\n$a: quote($b)\n'],
    ['a variable with both forms', '$b: "b"\n@if $c\n  $b: b\n$a: quote($b)\n'],
    ['a variable that a configuration can change', '$b: "b" !default\n$a: quote($b)\n'],
    ['a parameter', '$b: "b"\n=m($b)\n  top: quote($b)\n'],
    ['a parameter in a later default', '$b: "b"\n=m($b, $c: quote($b))\n  top: $c\n'],
    ['a loop variable', '$b: "b"\n@each $b in 1, 2\n  a\n    top: quote($b)\n'],
    ['a variable that an inner block assigns later', '$b: b\na\n  top: quote($b)\n  $b: "b"\n'],
    [
      'a variable that an inner @if assigns later',
      'a\n  $b: b\n  @if $c\n    top: quote($b)\n    $b: "b"\n',
    ],
    ['a function of the file', '@function quote($a)\n  @return $a + b\n$a: quote("b")\n'],
    [
      'a sum that starts with a function of the file',
      '@use "sass:string"\n@function quote($a)\n  @return $a + b\n$a: string.quote(quote(b))\n',
    ],
    ['a module of the project with the name string', '@use "ui/string"\n$a: string.quote("b")\n'],
    ['a module of the project with that function', '@use "ui"\n$a: ui.quote("b")\n'],
    ['a CSS function in capitals', '$a: QUOTE("b")\n'],
    ['no argument', '$a: quote()\n'],
    ['a string and a comment that hold the call', '$a: "quote(b)" // quote(b)\n'],
    ['the text of a custom property', 'a\n  --b: quote("b")\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
  });

  it.each(['valid.sass', 'sass-constructs.sass'])('reports nothing on %s', async (file) => {
    const files = resolve(import.meta.dirname, '../../__tests__/fixtures', file);
    const { results } = await stylelint.lint({ files, config });
    expect(results[0]!.warnings).toEqual([]);
  });

  it('refuses another option', async () => {
    const rules = { [RULE]: ['never'] };
    const { results } = await stylelint.lint({
      code: '$a: quote("b")\n',
      config: { ...config, rules },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
