/**
 * Selectors with parentheses over several lines. Dart Sass reads each line break there, and
 * sass-parser on its own stops at most of them.
 */
import postcssHtml from 'postcss-html';
import type { AtRule, Declaration, Rule } from 'postcss';
import { sass, type AnyNode } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it, vi } from 'vitest';
import customSyntax from '../syntax.js';
import { parseWithLineBreaks } from '../utils/selector-line-breaks.js';
import { nodeText } from '../utils/source.js';
import { compile, sass1, sass2 } from './dart-sass.js';

/**
 * Lints a text with rules that report a variable, a debug statement and an ID.
 *
 * @param code - The text
 * @param config - Settings to add
 * @returns The place and the rule of each problem
 */
async function lint(code: string, config: stylelint.Config = {}): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    config: {
      customSyntax,
      plugins: ['./src/index.ts'],
      rules: {
        'sass/no-debug': true,
        'sass/operator-no-unspaced': true,
        'selector-max-id': 0,
        'color-no-invalid-hex': true,
      },
      ...config,
    },
  });
  return results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, rule }) =>
      `${line}:${column}-${endLine}:${endColumn} ${rule}`,
  );
}

/** Selectors that sass-parser rejects, with the selector that Sass reads, or none. */
const SELECTORS: [name: string, header: string, selector: string][] = [
  ['a break before the parenthesis', '.a:is(.b\n)', '.a:is(.b)'],
  ['each selector on its line', '.a:is(\n  .b,\n  .c\n)', '.a:is(.b, .c)'],
  ['a break in a descendant', '.a:is(.b\n  .c)', '.a:is(.b .c)'],
  ['a break before a combinator', '.a:is(.b\n  > .c)', '.a:is(.b > .c)'],
  ['a break after a combinator', '.a:is(.b >\n  .c)', '.a:is(.b > .c)'],
  ['a break before a comma', '.a:is(.b\n  , .c)', '.a:is(.b, .c)'],
  ['an empty line', '.a:is(.b\n\n)', '.a:is(.b)'],
  ['a deeper parenthesis', '.a:is(.b\n    )', '.a:is(.b)'],
  ['nested parentheses', '.a:not(:is(.b\n  )\n)', '.a:not(:is(.b))'],
  ['two selectors', '.a:is(.b\n), .c:is(.d\n)', '.a:is(.b), .c:is(.d)'],
  ['text after the parenthesis', '.a:is(.b\n).c > .d', '.a:is(.b).c > .d'],
  [':nth-child() with a selector', '.a:nth-child(2n of .b\n)', '.a:nth-child(2n of .b)'],
  ['::slotted()', '.a::slotted(.b\n)', '.a::slotted(.b)'],
  ['a silent comment', ".a:is(.b // it's )\n)", '.a:is(.b)'],
  ['a silent comment on its line', '.a:is(.b\n  // )\n)', '.a:is(.b)'],
  ['a block comment', '.a:is(.b /* ) */\n)', '.a:is(.b)'],
  ['a parenthesis in a string', '.a:is([b=")"]\n)', '.a:is([b=")"])'],
  ['an escaped quote in a string', '.a:is([b="\\")"]\n)', ''],
  ['a string in a string', '.a:is([b="#{")"}"]\n)', ''],
  ['an escaped parenthesis', '.a:is(.b\\)\n)', '.a:is(.b\\))'],
  ['an interpolation', '.a:is(#{".b:is(.c)"}\n)', ''],
  ['CRLF', '.a:is(.b\r\n)', '.a:is(.b)'],
  ['a carriage return', '.a:is(.b\r)', '.a:is(.b)'],
  ['a form feed', '.a:is(.b\f)', '.a:is(.b)'],
  ['a tag name', 'a:is(.b\n)', 'a:is(.b)'],
  ['@at-root', '@at-root .a:is(.b\n)', '.a:is(.b)'],
  ['a file with a mark', '\uFEFF.a:is(.b\n)', '.a:is(.b)'],
  ['a comment below a comma', '.c,\n/* x */ :is(.a\n)', '.c, :is(.a)'],
  ['a comment with an indent below a comma', '.c,\n  /* x */ :is(.a\n  )', '.c, :is(.a)'],
  ['a comment below an empty line', '.c,\n\n/* x */ :is(.a\n)', '.c, :is(.a)'],
  ['a comment below a comma and a comment', '.c, // y\n/* x */ :is(.a\n)', '.c, :is(.a)'],
  ['a comment below a comma and a block', '.c, /* y */\n/* x */ :is(.a\n)', '.c, :is(.a)'],
  ['a comment over two lines', '.c,\n/* (\n  y */ :is(.a\n)', '.c, :is(.a)'],
  ['two comments below a comma', '.c,\n/* x */ /* ( */ :is(.a\n)', '.c, :is(.a)'],
  ['a silent comment below a comma', '.c,\n  // (\n    :is(.a\n)', '.c, :is(.a)'],
  ['two silent comments below a comma', '.c,\n// x\n// (\n  :is(.a\n)', '.c, :is(.a)'],
  ['a tag name of two hyphens below a comma', '.c,\n  --b:is(.a\n)', '.c, --b:is(.a)'],
  ['a comment below a second comma', '.c,\n.d,\n/* x */ :is(.a\n)', '.c, .d, :is(.a)'],
  ['a comment after @at-root', '@at-root .c,\n/* x */ :is(.a\n)', '.c, :is(.a)'],
  ['a comment below a comma and CRLF', '.c,\r\n/* x */ :is(.a\r\n)', '.c, :is(.a)'],
];

describe('a selector with a line break inside its parentheses', () => {
  it.each(SELECTORS.filter(([, , selector]) => selector))(
    'parses as in Dart Sass: %s',
    (_name, header, selector) => {
      const code = `${header}\n  top: 1px\n`;
      for (const version of [sass1, sass2]) {
        // Sass keeps a line break after a comma.
        expect(compile(version, code).css!.replaceAll(',\n', ', ')).toContain(`${selector} {`);
      }
      expect(() => sass.parse(code)).toThrow();
      const rule = customSyntax.parse(code).first as unknown as { selector?: string };
      expect(rule.selector ?? selector).toBe(selector);
    },
  );

  it('reads an interpolation with a parenthesis', () => {
    const code = '.a:is(#{".b:is(.c)"}\n)\n  top: 1px\n';
    for (const version of [sass1, sass2]) {
      expect(compile(version, code).css).toContain('.a:is(.b:is(.c)) {');
    }
    expect(nodeText(customSyntax.parse(code).first as never)).toBe(code.trimEnd());
  });

  it.each(SELECTORS)('keeps the place of each report: %s', async (_name, header) => {
    const code = `${header}\n  top: 1px+1px\n@debug "a"\n`;
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(() => sass.parse(code)).toThrow();
    const lines = header.split(/\r\n?|\n/).length;
    expect(await lint(code)).toEqual([
      `${lines + 2}:1-${lines + 2}:12 sass/no-debug`,
      `${lines + 1}:11-${lines + 1}:12 sass/operator-no-unspaced`,
    ]);
  });

  it('gives each node the place and the text that a parsed file has', () => {
    const rest = '  top: 1px + 1px\n  .e\n    left: $a // note\n\n// end\n$b: (c: 1)\n';
    const walk = (code: string) => {
      const found: unknown[] = [];
      customSyntax.parse(code).walk((node) => {
        const { start, end } = (node as AnyNode).source!;
        found.push([node.type, start!.line, start!.column, end!.line, end!.column]);
        found.push(node.source!.input.css.slice(start!.offset, end!.offset));
      });
      return found.slice(2);
    };
    expect(walk(`.a:is(.b,\n  .c\n)\n${rest}`)).toEqual(walk(`.a:is(.b,\n\n  .c)\n${rest}`));
  });

  it('keeps the source text in the input', () => {
    const code = '.a:is(.b // c\n)\n  top: 1px\n';
    expect(customSyntax.parse(code).source!.input.css).toBe(code);
  });

  it('reports a part of the selector on its own line', async () => {
    expect(await lint('.a:is(\n  .b,\n  #c\n)\n  top: 1px\n')).toEqual([
      expect.stringMatching(/ selector-max-id$/),
    ]);
  });

  it('reports a part of the selector after a comment in a list', async () => {
    const config = { customSyntax, rules: { 'selector-class-pattern': '^a$' } };
    const code = '.a,\n  /* .x */ :is(.a,\n    .b\n  ),\n  /* ( */ .c\n  top: 0\n';
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint(code, config)).toEqual([
      '3:5-3:7 selector-class-pattern',
      '5:11-5:13 selector-class-pattern',
    ]);
    const disable = '/* stylelint-disable-line */';
    expect(await lint(code.replace('.b', `.b ${disable}`), config)).toEqual([
      '5:11-5:13 selector-class-pattern',
    ]);
  });

  it('reads a disable comment inside and below the selector', async () => {
    const code =
      '.a:is(.b\n)\n  top: 1px+1px // stylelint-disable-line\n  left: 1px+1px\n@debug "a"\n';
    expect(await lint(code)).toEqual([
      '5:1-5:12 sass/no-debug',
      '4:12-4:13 sass/operator-no-unspaced',
    ]);
  });

  it('reads a percentage selector in the same file', async () => {
    const code = '@keyframes a\n  50%\n    top: 0\n.a:is(.b\n)\n  top: 1px+1px\n';
    expect(await lint(code)).toEqual(['6:11-6:12 sass/operator-no-unspaced']);
  });

  it('leaves the other parentheses of the file as they are', () => {
    const values = ['  --c: (\n    d\n  )', '  e: f(\n    g\n  )', '  top: 1px'];
    const before = ['$m: (\n  a: b(\n    1\n  )\n)', '@e-f (\n  g\n)'];
    const root = customSyntax.parse(`${before.join('\n')}\n.a:is(.b\n)\n${values.join('\n')}\n`);
    const rule = root.last as unknown as Rule;
    expect(root.nodes.slice(0, 2).map((node) => nodeText(node as never))).toEqual(before);
    expect(rule.nodes.map((node) => `  ${nodeText(node)}`)).toEqual(values);
  });

  it.each([
    ['a comment with a parenthesis', '// (\n//\n  deeper (\n'],
    ['a comment with an empty line', '// a\n\n  b (\n'],
    ['a block comment with no end', "/* a (\n  it's (\n"],
    ['a block comment with a quote', "/* it's (\n  deeper ( */\n"],
    ['an unquoted url() in capitals', '.u\n  background: URL(//a.b/c)\n'],
    ['a url() with a string', '.u\n  background: url("a)(")\n'],
    ['an unquoted url()', '.u\n  background: url(//a.b/c)\n'],
    ['an unquoted url() with an escape', '.u\n  background: url(a\\)//b)\n'],
    ['a comment in the block of a selector', ".u\n  /* it's (\n     a */\n  top: 0\n"],
    ['a comma in a comment', ".u // a,\n  // it's (\n    b (\n  top: 0\n"],
    // Dart Sass reads the next line too, and sass-parser ends the selector here.
    ['an escaped comma', ".u\\,\n  // it's (\n    b (\n  top: 0\n"],
    ['an escape after a comma', ".u,\\z\n  // it's (\n    b (\n  top: 0\n"],
    ['a comma at the end of a variable', "$l: 1px,\n// it's (\n  b (\n"],
    ['a comma in a value', ".u\n  top: f(a,\n  b)\n  // it's (\n    b (\n"],
    ['a quote in a comment after code', ".u\n  top: 0 // it's (\n"],
  ])('reads the selector after %s', async (_name, before) => {
    const code = `${before}.a:is(.b\n)\n  top: 1px\n@debug "a"\n`;
    const line = code.split('\n').length - 1;
    expect(await lint(code)).toEqual([`${line}:1-${line}:12 sass/no-debug`]);
  });

  it.each([
    ['a number', '.u\n  top:1px,\n'],
    ['a negative number', '.u\n  margin:-1px,\n'],
    ['a name outside ASCII', '.u\n  é:1px,\n'],
    ['a space before the colon', '.u\n  top :1px,\n'],
    ['a variable', '$t: a 1s\n.u\n  transition:$t,\n'],
    ['a string', '.u\n  font-family:"A","B"\n'],
    ['a string in a variable', '$f:A,"B C"\n.u\n  top: 0\n'],
    ['a string after an interpolated name', '$p: font-family\n.u\n  #{$p}: a, "b"\n'],
    ['a comma after a dot', '.u\n  .top:1px,\n'],
    ['a comma after a star', '.u\n  *top:1px,\n'],
    ['a comma after an interpolated name', '.u\n  margin-#{"top"}: 1px,\n'],
    ['a comma after two interpolations', '.u\n  #{"mar"}gin-#{"#{"top"}"}:1px,\n'],
    ['a name with an escape', '.u\n  t\\6fp:1px,\n'],
    ['a comma after a colon', '.u\n  :top:1px,\n'],
    ['a comma after a hash', '.u\n  #top:1px,\n'],
    ['a comment after the name', '.u\n  top/* x */:1px,\n'],
    ['a list of selectors', '.t,\n  /* x */ .u, // y\n.v\n  top: 0\n'],
  ])('keeps a comment and a custom property after a declaration with %s', (_name, before) => {
    const value = ' (\n    1,\n    d // e\n  )';
    const code = `${before}  // it's (\n    b (\n  --c:${value}\n.a:is(.b\n)\n  top: 1px\n`;
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    const values: string[] = [];
    customSyntax.parse(code).walkDecls('--c', (decl) => {
      values.push(nodeText(decl).slice('--c:'.length));
    });
    expect(values).toEqual([value]);
  });

  it('reads a block comment with no end after a variable of another module', () => {
    const code = '@use "a"\na.$b:c,\n/* it\'s (\n\n$s: 1px\n.a:is(.b\n)\n  top: 0\n';
    expect(customSyntax.parse(code).last!.source!.start!.line).toBe(6);
  });

  it.each([
    'a:hover',
    'a:HOVER',
    'a::before',
    'a:-moz-any-link',
    'a:--b',
    'a:_b',
    'a:é',
    '.b',
    '#c:hover',
    ':hover',
    '&-c',
    '#{$d}',
  ])('reads a comment after %s and a comma', (selector) => {
    const code = `$d: d\n.t\n  ${selector},\n  /* x */ :is(.b\n  )\n    top: 0\n`;
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    const tree = customSyntax.parse(code).last as unknown as Rule;
    expect((tree.first as Rule).first!.source!.start!.line).toBe(6);
  });

  it('reads the selector after the comments of a file with tabs', async () => {
    const code =
      "// it's (\n\tb (\n.u\n\t// c (\n\t\td (\n\ttop: 0\n.a:is(.b\n)\n\ttop: 0\n@debug 1\n";
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint(code)).toEqual(['10:1-10:10 sass/no-debug']);
  });

  it.each([
    ['after the selector', '.a:is(.b\n)\n  top: 1px\n.c\n  top: 1px +\n', /^5:/],
    ['in the selector', '.a:is(.b\n  ]\n)\n  top: 1px\n', /^1:9-/],
    ['a break outside the parentheses', '.a:is(.b)\n, .c\n  top: 1px\n', /^1:10-/],
    ['a comma at the end', '.a:is(\n  .b,\n  .c,\n)\n  top: 1px\n', /^3:6-/],
    ['no selector', '.a:is(\n)\n  top: 1px\n', /^1:7-/],
    ['a string for a selector', '.a:is(\n  .b,\n  "x"\n)\n  top: 1px\n', /^2:6-/],
    ['a comma below another selector', '.a:is(.b\n)\n  top: 1px\n.c:is(\n  .d,\n)\n', /^5:6-/],
    ['a comma above another selector', '.c:is(\n  .d,\n)\n  top: 0\n.a:is(.b\n)\n', /^2:6-/],
    ['a comment below a comma', '.a:is(.b,\n  // c\n\n  "x"\n)\n  top: 1px\n', /^2:7-/],
    ['a fault after a break', '.a:is(.b\n  .)\n  top: 1px\n', /^2:4-/],
    ['a string over a line break', '.a:is([b="x\n  y"]\n)\n  top: 1px\n', /^1:12-/],
    ["a string with a quote, '", ".a:is([b='x\\'\n  y']\n)\n  top: 1px\n", /^1:14-/],
    ['a string below a break', '.a:is(.b\n, [b="x\n  y"]\n)\n  top: 1px\n', /^2:8-/],
  ])('keeps the syntax error of the file: %s', async (_name, code, place) => {
    for (const version of [sass1, sass2]) {
      const [, line, column] = /(\d+):(\d+)\s+root stylesheet/.exec(compile(version, code).error!)!;
      expect(`${line}:${column}-`).toMatch(place);
    }
    expect(await lint(code)).toEqual([expect.stringMatching(place)]);
    expect(await lint(code)).toEqual([expect.stringMatching(/CssSyntaxError$/)]);
  });

  it('throws the error of sass-parser for a parenthesis that stays open', async () => {
    const code = '.a:is(.b\n  top: 1px\n.c\n  top: 0\n';
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeDefined();
    expect(await lint(code)).toEqual(['1:9-undefined:undefined CssSyntaxError']);
  });

  it('throws the error of sass-parser for a block comment with no end', async () => {
    const code = '.a:is(.b\n) /* c\n  top: 1px\n';
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeDefined();
    expect(await lint(code)).toEqual([expect.stringMatching(/CssSyntaxError$/)]);
  });

  it('lets an error with no place through', () => {
    const errors = [new Error('1:9  root stylesheet'), new RangeError('a')];
    const parse = () => {
      throw errors.shift()!;
    };
    expect(() => parseWithLineBreaks('.a:is(.b\n)\n', parse)).toThrow(RangeError);
  });

  it('keeps the places in a style block', async () => {
    const code =
      '<template></template>\n<style lang="sass">\n.a:is(.b\n)\n  top: 1px+1px\n@debug "a"\n</style>\n';
    const { results } = await stylelint.lint({
      code,
      codeFilename: 'a.vue',
      config: {
        customSyntax: postcssHtml({ sass: customSyntax }),
        plugins: ['./src/index.ts'],
        rules: { 'sass/no-debug': true, 'sass/operator-no-unspaced': true },
      },
    });
    expect(results[0]!.warnings.map(({ line, column }) => `${line}:${column}`)).toEqual([
      '6:1',
      '5:11',
    ]);
  });

  it.each(['--c: (', '--c:(', '--#{c}: (', '--#{c}:('])(
    'keeps the value of a custom property as written: %s',
    (start) => {
      const code = `.a:is(.b\n)\n  ${start}\n    d // e\n  )\n`;
      for (const version of [sass1, sass2])
        expect(compile(version, code).css).toContain('d // e\n');
      const rule = customSyntax.parse(code).first as unknown as Rule;
      expect((rule.first as Declaration).value.trim()).toBe('(\n    d // e\n  )');
    },
  );

  it('reads a disable comment in the value of a custom property', async () => {
    const value = (comment: string) =>
      `.a:is(.b\n)\n  --c:max(\n    1px,\n    #GGG${comment}\n  )\n`;
    const report = async (code: string) => {
      const { results } = await stylelint.lint({
        code,
        config: { customSyntax, rules: { 'color-no-invalid-hex': true } },
      });
      return results[0]!.warnings.map(({ line, column }) => `${line}:${column}`);
    };
    expect(await report(value(''))).toEqual(['5:5']);
    expect(await report(value(' // stylelint-disable-line'))).toEqual([]);
  });

  it.each(['result:(', 'result: (', 'RESULT:('])('keeps the value of %s as written', (start) => {
    const code = `.a:is(.b\n)\n  top: 1px\n@function --f()\n  ${start}\n    d // e\n  )\n`;
    for (const version of [sass1, sass2]) expect(compile(version, code).css).toContain('d // e\n');
    const rule = customSyntax.parse(code).last as unknown as Rule;
    expect((rule.first as Declaration).value.trim()).toBe('(\n    d // e\n  )');
  });

  it('reads the custom property of a file with tabs', () => {
    const rule = customSyntax.parse('.a:is(.b\n)\n\t--c:(\n\t\td\n\t)\n').first as unknown as Rule;
    expect((rule.first as Declaration).value).toBe('(\n\t\td\n\t)');
  });

  it.each(['--a:is(.b\n)', "[b=')']:is(.c\n)", "[b='(']:is(.c\n)"])(
    'reads the selector %j',
    (selector) => {
      const code = `${selector}\n  top: 1px\n`;
      for (const version of [sass1, sass2])
        expect(compile(version, code).css).toContain('top: 1px');
      const rule = customSyntax.parse(code).first as unknown as Rule;
      expect(rule.selector).toBe(selector.replace('\n', ''));
    },
  );

  it('leaves sass-parser as it is until a file needs the mask', async () => {
    vi.resetModules();
    const parser = await import('sass-parser');
    const prototype = Object.getPrototypeOf(parser.sass.parse('').source) as object;
    const getters = () =>
      ['start', 'end'].map((key) => Object.getOwnPropertyDescriptor(prototype, key)!.get);
    const before = getters();
    const { parseWithLineBreaks } = await import('../utils/selector-line-breaks.js');
    const parse = (css: string) => parser.sass.parse(css);
    parseWithLineBreaks('.a\n  top: 1px\n', parse);
    expect(() => parseWithLineBreaks('.a:is(.b,\n)\n  top: 1px\n', parse)).toThrow();
    expect(getters()).toEqual(before);
    parseWithLineBreaks('.a:is(.b\n)\n  top: 1px\n', parse);
    expect(getters()).not.toEqual(before);
    const after = getters();
    parseWithLineBreaks('.a:is(.b\n)\n  top: 1px\n', parse);
    expect(getters()).toEqual(after);
  });

  it.each([
    ['no start', { start: undefined }],
    ['no end', { end: undefined }],
    ['a locked end', { end: { get: () => undefined, set: () => undefined, configurable: false } }],
    ['a start with no getter', { start: { set: () => undefined, configurable: true } }],
    ['a start with no setter', { start: { get: () => undefined, configurable: true } }],
  ])('throws the first error of a sass-parser with %s', async (_name, shape) => {
    vi.resetModules();
    const first = new Error('first');
    const usual = { get: () => undefined, set: () => undefined, configurable: true };
    const fields = Object.entries({ start: usual, end: usual, ...shape }).filter(([, it]) => it);
    const prototype = Object.defineProperties({}, Object.fromEntries(fields));
    vi.doMock('sass-parser', () => ({
      sass: { parse: () => ({ source: Object.create(prototype) as object }) },
    }));
    try {
      const { parseWithLineBreaks } = await import('../utils/selector-line-breaks.js');
      const { sass } = await import('sass-parser');
      const before = Object.getOwnPropertyDescriptors(prototype);
      const parse = (css: string) => {
        if (/\n\)/.test(css)) throw first;
        return sass.parse(css);
      };
      expect(() => parseWithLineBreaks('.a:is(.b\n)\n  top: 1px\n', parse)).toThrow(first);
      expect(Object.getOwnPropertyDescriptors(prototype)).toEqual(before);
    } finally {
      vi.doUnmock('sass-parser');
      vi.resetModules();
    }
  });

  it('keeps the header of an at-rule as written', () => {
    const params = (after: string) =>
      (customSyntax.parse(`@e-f (\n  g\n)\n${after}`).first as unknown as AtRule).params;
    expect(params('.a:is(.b\n)\n  top: 1px\n')).toBe(params(''));
  });

  it('keeps a position that another tool gives a node', () => {
    const node = customSyntax.parse('.a:is(.b\n)\n  top: 1px\n').first!;
    node.source!.start = { line: 9, column: 8, offset: 1 };
    expect(node.source!.start).toEqual({ line: 9, column: 8, offset: 1 });
  });

  it('reads a style block that starts with a mark and a comment', () => {
    const code = "\uFEFF// it's (\n  b (\n.a:is(.b\n)\n  top: 1px\n";
    const root = customSyntax.parse(code, { document: code } as object);
    expect(root.last!.source!.start).toMatchObject({ line: 3, column: 1 });
  });

  it('reads a file with open parentheses in little time', () => {
    const start = performance.now();
    expect(() => customSyntax.parse('.a:is(.b\n'.repeat(20_000))).toThrow();
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it('reads a large file in little time', () => {
    const rule = '.a:is(\n  .b,\n  .c\n)\n  top: 1px\n';
    const start = performance.now();
    expect(customSyntax.parse(rule.repeat(5000)).nodes).toHaveLength(5000);
    expect(performance.now() - start).toBeLessThan(10_000);
  });
});
