import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const RULE = 'sass/function-unquote-no-unquoted-strings-inside';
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
    const [, name] = /^Unexpected unquoted string inside "(.+)\(\)" \(/.exec(text) ?? [];
    return `${line}:${column}-${endColumn} ${name}`;
  });
}

describe(RULE, () => {
  it.each([
    ['the global function', '$a: unquote(b)\n', ['1:5-12 unquote']],
    [
      'the function of sass:string',
      '@use "sass:string"\n$a: string.unquote(b)\n',
      ['2:5-19 string.unquote'],
    ],
    [
      'an alias of sass:string',
      '@use "sass:string" as my_s\n$a: my_s.unquote(b)\n',
      ['2:5-17 my_s.unquote'],
    ],
    ['sass:string as *', '@use "sass:string" as *\n$a: unquote(b)\n', ['2:5-12 unquote']],
    ['parentheses', '$a: unquote(((b)))\n', ['1:5-12 unquote']],
    ['a comment and a line break', '$a: unquote( /* b */ b // c\n  )\n', ['1:5-12 unquote']],
    ['a trailing comma', '$a: unquote(b,)\n', ['1:5-12 unquote']],
    ['a named argument', '$a: unquote($string: b)\n', ['1:5-12 unquote']],
    ['a rest argument', '$a: unquote(b...)\n', ['1:5-12 unquote']],
    ['interpolation in the string', '$a: unquote(b-#{$c})\n', ['1:5-12 unquote']],
    ['a sum that starts with the string', '$a: unquote(b + 1px + $b)\n', ['1:5-12 unquote']],
    ['a nested call of the same function', '$a: unquote(unquote("b"))\n', ['1:5-12 unquote']],
    [
      'each of two nested calls',
      '$a: unquote(unquote(b))\n',
      ['1:5-12 unquote', '1:13-20 unquote'],
    ],
    ['an argument of a function', '$a: f(1, g(unquote(b)))\n', ['1:12-19 unquote']],
    ['a map', '$a: (k: unquote(b))\n', ['1:9-16 unquote']],
    ['an argument of a mixin', '+m($a: unquote(b))\n', ['1:8-15 unquote']],
    ['a default of a mixin', '=m($a: unquote(b))\n  top: $a\n', ['1:8-15 unquote']],
    ['@return', '@function f()\n  @return unquote(b)\n', ['2:11-18 unquote']],
    [
      '@if and @else if',
      '@if unquote(b) == $b\n  a\n    top: 0\n@else if unquote(b) == $b\n  a\n    top: 0\n',
      ['1:5-12 unquote', '4:10-17 unquote'],
    ],
    ['interpolation in a selector', 'a#{unquote(b)}\n  top: 0\n', ['1:4-11 unquote']],
    ['interpolation in a string', 'a\n  top: "b #{unquote(b)}"\n', ['2:13-20 unquote']],
    ['interpolation in a custom property', 'a\n  --b: #{unquote(b)}\n', ['2:10-17 unquote']],
    ['the if() function', '$a: if(sass($b): unquote(b); else: 1)\n', ['1:18-25 unquote']],
    ['a byte order mark', '\ufeff$a: unquote(b)\n', ['1:5-12 unquote']],
    ['a variable of the root', '$b: b\na\n  top: unquote($b)\n', ['3:8-15 unquote']],
    [
      'a function of the file with a longer name',
      '@function unquote-all($a)\n  @return $a\n$b: unquote(b)\n',
      ['3:5-12 unquote'],
    ],
    ['a variable in parentheses', '$b: b\n$a: unquote(($b))\n', ['2:5-12 unquote']],
    ['a variable with an underscore', '$b_c: b\n$a: unquote($b-c)\n', ['2:5-12 unquote']],
    [
      'a variable that each assignment gives the string',
      '$b: b\n@if $c\n  $b: (b + 1)\n$a: unquote($b)\n',
      ['4:5-12 unquote'],
    ],
    ['a variable that holds a call', '$b: unquote("b")\n$a: unquote($b)\n', ['2:5-12 unquote']],
    ['a variable of a block', '$b: "b"\na\n  $b: b\n  top: unquote($b)\n', ['4:8-15 unquote']],
    ['a sum that starts with a variable', '$b: b\n$a: unquote($b + c)\n', ['2:5-12 unquote']],
    [
      'a function of another name in the file',
      '@function quotes($a)\n  @return $a\n$a: unquote(b)\n',
      ['3:5-12 unquote'],
    ],
    [
      'sass:string beside a function of the file',
      '@use "sass:string"\n@function unquote($a)\n  @return $a\n$a: string.unquote(b)\n',
      ['4:5-19 string.unquote'],
    ],
    ['a file that imports another file', '@import "b"\n$a: unquote(b)\n', ['2:5-12 unquote']],
  ])('reports %s', async (_name, code, expected) => {
    expect(await reports(code)).toEqual(expected);
  });

  it.each([
    [
      'a namespace with _ for the - of its @use',
      '@use "sass:string" as my-s\n$a: my_s.unquote(b)\n',
    ],
    ['the string that the function changes', '$a: unquote("b")\n'],
    ['the same in sass:string', '@use "sass:string"\n$a: string.unquote("b")\n'],
    ['the other function', '$a: quote(b)\n'],
    ['a sum that starts with the other form', '$a: unquote("b" + b)\n'],
    ['a subtraction and a division', '$a: unquote(b - b)\n$b: unquote(b / b)\n'],
    ['a call of the other function inside', '$a: unquote(quote(b))\n'],
    [
      'a call of an unknown function inside',
      '$a: unquote(f(b))\n$b: unquote(string.slice(b, 1))\n',
    ],
    ['the if() function inside', '$a: unquote(if(sass($b): b; else: "b"))\n'],
    ['a variable that holds another variable', '$b: b\n$c: $b\n$a: unquote($c)\n'],
    ['an unknown variable', '$a: unquote($b)\n'],
    ['a variable of a module', '@use "b"\n$c: b\n$a: unquote(b.$c)\n'],
    ['a variable with the other form', '$b: "b"\n$a: unquote($b)\n'],
    ['a variable with both forms', '$b: b\n@if $c\n  $b: "b"\n$a: unquote($b)\n'],
    ['a variable that a configuration can change', '$b: b !default\n$a: unquote($b)\n'],
    ['a parameter', '$b: b\n=m($b)\n  top: unquote($b)\n'],
    ['a parameter in a later default', '$b: b\n=m($b, $c: unquote($b))\n  top: $c\n'],
    ['a loop variable', '$b: b\n@each $b in 1, 2\n  a\n    top: unquote($b)\n'],
    ['a variable that an inner block assigns later', '$b: "b"\na\n  top: unquote($b)\n  $b: b\n'],
    [
      'a variable that an inner @if assigns later',
      'a\n  $b: "b"\n  @if $c\n    top: unquote($b)\n    $b: b\n',
    ],
    ['a function of the file', '@function unquote($a)\n  @return $a + b\n$a: unquote(b)\n'],
    [
      'a sum that starts with a function of the file',
      '@use "sass:string"\n@function unquote($a)\n  @return $a + b\n$a: string.unquote(unquote("b"))\n',
    ],
    ['a module of the project with the name string', '@use "ui/string"\n$a: string.unquote(b)\n'],
    ['a module of the project with that function', '@use "ui"\n$a: ui.unquote(b)\n'],
    ['a CSS function in capitals', '$a: UNQUOTE(b)\n'],
    ['no argument', '$a: unquote()\n'],
    ['a string and a comment that hold the call', '$a: "unquote(b)" // unquote(b)\n'],
    ['the text of a custom property', 'a\n  --b: unquote(b)\n'],
    [
      'a color name, a number and CSS functions',
      '$a: unquote(red)\n$b: unquote(1px)\n$c: unquote(var(--b))\n',
    ],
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
      code: '$a: unquote(b)\n',
      config: { ...config, rules },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
