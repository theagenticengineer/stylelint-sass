import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import type { Root } from 'postcss';
import customSyntax from '../syntax.js';
import { isGlobalFunction, isSassFunction, loadedModules, sassName } from './modules.js';

/** The Dart Sass that sass-parser parses with. */
const sass = createRequire(createRequire(import.meta.url).resolve('sass-parser'))('sass') as {
  compileString(source: string, options: object): { css: string };
};

/**
 * Compiles SCSS and reads the names in quotes.
 *
 * @param source - A stylesheet that writes a list of strings
 * @returns The text of each string
 */
const names = (source: string): string[] =>
  [
    ...sass
      .compileString(source, { quietDeps: true, logger: { warn() {} } })
      .css.matchAll(/"(.*?)"/g),
  ].map((match) => match[1]!);

const modulesOf = (code: string) => loadedModules(customSyntax.parse!(code) as unknown as Root);
const NONE = modulesOf('');

describe('loadedModules', () => {
  it.each([
    ['a built-in module', '@use "sass:math"', ['math', 'sass:math']],
    ['an alias', '@use "sass:math" as m', ['m', 'sass:math']],
    ['an alias with _', '@use "a" as my_lib', ['my_lib', 'a']],
    ['a partial', '@use "ui/_card.sass"', ['card', 'ui/_card.sass']],
    ['a package', '@use "pkg:lib"', ['lib', 'pkg:lib']],
    ['a path with a trailing slash', '@use "ui/" as ui', ['ui', 'ui/']],
    ['a configuration', '@use "a" with ($x: 1)', ['a', 'a']],
  ])('reads %s', (_name, code, entry) => {
    expect([...modulesOf(`${code}\n`).namespaces]).toEqual([entry]);
  });

  it('keeps the modules of `as *` apart', () => {
    const modules = modulesOf('@use "sass:math" as *\n@use "a"\n');
    expect(modules.unnamespaced).toEqual(['sass:math']);
    expect([...modules.namespaces.keys()]).toEqual(['a']);
  });
});

describe('isSassFunction', () => {
  it.each([
    'color.adjust',
    'math.div',
    'map.get',
    'map-get',
    'map_get',
    'darken',
    'unquote',
    'str-length',
  ])('knows %s with no @use', (name) => {
    expect(isSassFunction(name, NONE)).toBe(true);
  });

  it.each([
    'min',
    'round',
    'rgba',
    'invert',
    'random',
    'if',
    'var',
    'DARKEN',
    'lib.gap',
    'math.gap',
    'div',
  ])('leaves %s with no @use', (name) => {
    expect(isSassFunction(name, NONE)).toBe(false);
  });

  it('knows each call with a loaded namespace', () => {
    const modules = modulesOf('@use "lib" as my-lib\n@use "sass:math" as m\n');
    expect(isSassFunction('my-lib.gap', modules)).toBe(true);
    expect(isSassFunction('my_lib.gap', modules)).toBe(false);
    expect(isSassFunction('m.div', modules)).toBe(true);
    expect(isSassFunction('lib.gap', modules)).toBe(false);
  });

  it('knows a function of `as *` when CSS does not define it', () => {
    const modules = modulesOf('@use "sass:math" as *\n@use "lib" as *\n');
    expect(isSassFunction('div', modules)).toBe(true);
    expect(isSassFunction('clamp', modules)).toBe(false);
    expect(isSassFunction('gap', modules)).toBe(false);
    expect(isSassFunction('div', modulesOf('@use "libs/math" as *\n'))).toBe(false);
  });

  it.each(['color', 'list', 'map', 'math', 'meta', 'selector', 'string'])(
    'knows each function of sass:%s in the installed Dart Sass',
    (module) => {
      const functions = names(
        `@use "sass:map"; @use "sass:meta"; @use "sass:${module}" as x; ` +
          'a { b: meta.inspect(map.keys(meta.module-functions(x))) }',
      );
      expect(functions.length).toBeGreaterThan(5);
      expect(functions.filter((name) => !isSassFunction(`${module}.${name}`, NONE))).toEqual([]);
    },
  );
});

describe('the global functions', () => {
  // CSS defines these names too.
  const ALSO_CSS = [
    ...['abs', 'alpha', 'grayscale', 'hsl', 'hsla', 'hwb', 'if', 'invert', 'max', 'min', 'opacity'],
    ...['random', 'rgb', 'rgba', 'round', 'saturate'],
  ];

  it('are those of the installed Dart Sass, without the CSS names', () => {
    const modules = ['color', 'list', 'map', 'math', 'meta', 'selector', 'string'];
    const members = names(
      '@use "sass:map"; @use "sass:meta"; ' +
        modules.map((module) => `@use "sass:${module}" as x-${module}; `).join('') +
        `a { ${modules.map((module) => `b: meta.inspect(map.keys(meta.module-functions(x-${module})))`).join('; ')} }`,
    );
    // A global name is a member, a member with the name of its module, or an older name.
    const candidates = new Set([
      ...members.flatMap((name) => [
        name,
        ...['color', 'list', 'map', 'selector', 'str', 'string'].map(
          (module) => `${module}-${name}`,
        ),
        `${name}-color`,
      ]),
      ...['rgb', 'rgba', 'hsl', 'hsla', 'comparable', 'unitless', 'map-has-key'],
      ...['list-separator', 'if', 'str-index', 'str-insert', 'str-length', 'str-slice'],
    ]);
    const written = [...candidates].map((name) => `"${name}": function-exists("${name}")`);
    const { css } = sass.compileString(
      `@each $name, $known in (${written.join(', ')}) { @if $known { a { b: "#{$name}" } } }`,
      { logger: { warn() {} } },
    );
    const known = [...css.matchAll(/"(.*?)"/g)].map((match) => match[1]!);
    expect(known.length).toBeGreaterThan(70);
    expect(known.filter((name) => !isSassFunction(name, NONE)).sort()).toEqual(ALSO_CSS);
    const ours = [...candidates].filter((name) => isSassFunction(name, NONE));
    expect(ours.filter((name) => !known.includes(name))).toEqual([]);
    const callable = [...candidates].filter((name) => isGlobalFunction(name, NONE));
    expect(callable.sort()).toEqual(known.sort());
  });
});

describe('isGlobalFunction', () => {
  it('knows a CSS name, and map_get as map-get', () => {
    expect(['if', 'map_get'].map((name) => isGlobalFunction(name, NONE))).toEqual([true, true]);
  });

  it('knows the functions of a sass: module that `as *` loads', () => {
    const modules = modulesOf('@use "sass:math" as *\n');
    expect(['div', 'clamp'].map((name) => isGlobalFunction(name, modules))).toEqual([true, true]);
    expect(isGlobalFunction('div', NONE)).toBe(false);
  });

  it.each(['Darken', 'clac', 'math.div'])('leaves %s', (name) => {
    expect(isGlobalFunction(name, NONE)).toBe(false);
  });
});

describe('sassName', () => {
  it('reads _ as -', () => {
    expect(sassName('a_b-c')).toBe('a-b-c');
  });
});
