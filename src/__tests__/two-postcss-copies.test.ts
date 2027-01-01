/**
 * Style blocks when postcss-html holds another copy of PostCSS than Stylelint, as in a project that
 * lists an older `postcss`. PostCSS knows the nodes of its own copy alone, and rebuilds the others.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Document, Root, Rule, Syntax } from 'postcss';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it, vi } from 'vitest';
import recommended from '../recommended.js';
import customSyntax from '../syntax.js';

const require = createRequire(import.meta.url);

/** PostCSS, as Stylelint loads it. */
const postcss = createRequire(require.resolve('stylelint/package.json'))(
  'postcss',
) as typeof import('postcss');

/**
 * Loads postcss-html with a copy of PostCSS that nothing else uses.
 *
 * @returns The plugin, and the syntax of SCSS from one more copy
 */
function loadCopy(): { html: typeof postcssHtml; scss: Syntax } {
  const fresh = <T>(name: string, from = require): T => {
    const isPostcss = (path: string) => /[\\/]postcss(?:-[\w-]+)?[\\/]/.test(path);
    const kept = Object.entries(require.cache).filter(([path]) => isPostcss(path));
    for (const [path] of kept) delete require.cache[path];
    const loaded = from(name) as T;
    for (const path of Object.keys(require.cache)) if (isPostcss(path)) delete require.cache[path];
    Object.assign(require.cache, Object.fromEntries(kept));
    return loaded;
  };
  return {
    html: fresh('postcss-html'),
    scss: fresh('postcss-scss', createRequire(require.resolve('stylelint-scss'))),
  };
}

const copy = loadCopy();

const SASS =
  '<style lang="sass">\n@use "sass:map"\n$a: #FFF\n.a\n  & .b\n    top: 1px+1px\n@debug $a\n</style>\n';
const CSS = '<style>\n.a { colr: red; }\n.a {}\n</style>\n';
const SCSS = '<style lang="scss">\n$b: 1px;\n.c { .d { top: $b; color: #ggg; } .e {} }\n</style>\n';

/**
 * Lints a file with the rules of `recommended`.
 *
 * @param code - The file
 * @param html - The copy of postcss-html
 * @param scss - The syntax of SCSS
 * @returns The place and the text of each report
 */
async function lint(code: string, html: typeof postcssHtml, scss: Syntax): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    codeFilename: 'a.vue',
    config: {
      customSyntax: html({ sass: customSyntax, scss }),
      plugins: ['./src/index.ts'],
      rules: recommended.rules as stylelint.Config['rules'],
    },
  });
  return results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

describe('postcss-html with another copy of PostCSS', () => {
  const own = createRequire(require.resolve('stylelint-scss'))('postcss-scss') as Syntax;

  it('has another copy of PostCSS', () => {
    const markOf = (html: typeof postcssHtml) =>
      Object.getOwnPropertySymbols(html().parse!('') as Document).find(
        ({ description }) => description === 'my',
      );
    expect(markOf(copy.html)).toBeDefined();
    expect(markOf(copy.html)).not.toBe(markOf(postcssHtml));
  });

  // The CSS file runs before and after the first Sass block.
  it.each([
    ['a CSS block', CSS],
    ['a Sass block', SASS],
    ['a CSS block again', CSS],
    ['an SCSS block', SCSS],
    ['a Sass block between the others', CSS + SASS + SCSS],
    ['two Sass blocks', SASS + SASS],
    ['a syntax error', '<style lang="sass">\n.a\n  top: 1px +\n</style>\n'],
    ['no block', '<template></template>\n'],
  ])('gives the reports of one copy on %s', async (_name, code) => {
    const reports = await lint(code, postcssHtml, own);
    expect(reports.length > 0).toBe(code.includes('<style'));
    expect(await lint(code, copy.html, copy.scss)).toEqual(reports);
  });

  it('reads the block of a syntax that takes no empty text', async () => {
    const html = ((options: object) => {
      const syntax = postcssHtml(options);
      const parse: Syntax['parse'] = (text, opts) => {
        if (!text.toString()) throw new Error('empty');
        return syntax.parse!(text, opts);
      };
      return { ...syntax, parse };
    }) as typeof postcssHtml;
    expect(await lint(SASS, html, own)).toEqual(await lint(SASS, postcssHtml, own));
  });

  it('reads the blocks of a version that hands them no text of the file', async () => {
    const { html, scss } = loadCopy();
    // postcss-html 1.7.0 leaves the option out.
    const old = ((options: { sass: Syntax }) => {
      const parse: Syntax['parse'] = (text, opts) =>
        customSyntax.parse(text, { ...opts, document: undefined } as typeof opts) as never;
      return html({ ...options, sass: { ...customSyntax, parse } as Syntax });
    }) as typeof postcssHtml;
    const disabled = SASS.replace('@debug $a', '@debug $a // stylelint-disable-line');
    const texts = async (code: string, from: typeof postcssHtml) =>
      (await lint(code, from, scss)).map((report) => report.replace(/^\S+ /, ''));
    for (const code of [SASS, disabled, CSS + SASS]) {
      expect(await texts(code, old)).toEqual(await texts(code, postcssHtml));
    }
    expect((await texts(disabled, old)).length).toBe((await texts(SASS, old)).length - 1);
  });

  it('gives the blocks of CSS the classes of the PostCSS of Stylelint', async () => {
    const { html, scss } = loadCopy();
    const ruleName = 'test/classes';
    const found: boolean[] = [];
    const rule = ((): stylelint.RuleBase => (root) => {
      const { first, document } = root as Root & { document: unknown };
      found.push(root instanceof postcss.Root, first instanceof postcss.Rule);
      found.push(document instanceof postcss.Document);
    }) as unknown as stylelint.Rule;
    Object.assign(rule, { ruleName, messages: {}, meta: { url: '' } });
    await stylelint.lint({
      code: '<style>\n.a {}\n</style>\n<style lang="sass">\n.a\n  top: 0\n</style>\n',
      config: {
        customSyntax: html({ sass: customSyntax, scss }),
        plugins: [stylelint.createPlugin(ruleName, rule)],
        rules: { [ruleName]: true },
      },
    });
    // sass-parser keeps its own classes.
    expect(found).toEqual([true, true, true, false, false, true]);
  });

  describe('a rule of Stylelint that asks for the document', () => {
    const rules = {
      'nesting-selector-no-missing-scoping-root': true,
      'no-invalid-position-declaration': true,
    } as const;
    const css = '<style>\n& { top: 0; }\n</style>\n<p style="top: 0"></p>\n';
    const sass = '<style lang="sass">\n&\n  top: 0\n</style>\n';
    const names = async (code: string, html: typeof postcssHtml) => {
      const config = { customSyntax: html({ sass: customSyntax }), rules };
      const { results } = await stylelint.lint({ code, config });
      return results[0]!.warnings.map(({ rule }) => rule).sort();
    };

    it('accepts the code of a file with a Sass block', async () => {
      const { html } = loadCopy();
      for (const code of [sass, css + sass, sass + css]) {
        expect(await names(code, postcssHtml)).toEqual([]);
        expect(await names(code, html)).toEqual([]);
      }
    });

    // The limit in the README. Stylelint reports the same with no `/syntax` in the config.
    it('reports valid code before the first Sass block of the run', async () => {
      const { html } = loadCopy();
      expect(await names(css, postcssHtml)).toEqual([]);
      expect(await names(css, html)).toEqual(Object.keys(rules));
      await names(sass, html);
      expect(await names(css, html)).toEqual([]);
    });
  });
});

describe('a workspace with a Stylelint in a folder too', () => {
  it('keeps the Sass nodes for the PostCSS of each Stylelint', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'stylelint-sass-'));
    const modules = join(folder, 'node_modules');
    const fromStylelint = createRequire(require.resolve('stylelint/package.json'));
    const fromPostcss = createRequire(fromStylelint.resolve('postcss/package.json'));
    const cwd = vi.spyOn(process, 'cwd');
    try {
      mkdirSync(join(modules, 'stylelint'), { recursive: true });
      writeFileSync(join(modules, 'stylelint/package.json'), '{ "name": "stylelint" }');
      for (const name of ['postcss', 'nanoid', 'picocolors', 'source-map-js']) {
        const from = dirname(fromPostcss.resolve(`${name}/package.json`));
        cpSync(from, join(modules, name), { recursive: true, dereference: true });
      }
      cwd.mockReturnValue(folder);
      vi.resetModules();
      const { default: syntax } = await import('../syntax.js');
      const other = createRequire(join(folder, 'package.json'))('postcss') as typeof postcss;
      expect(other.Document).not.toBe(postcss.Document);
      // This postcss-html shares its PostCSS with the Stylelint beside the plugin.
      const html = postcssHtml({ sass: syntax }) as Syntax;
      const code = '<style>\n.a {}\n</style>\n<style lang="sass">\n.a\n  top: 0\n</style>\n';
      for (const copy of [other, postcss]) {
        const { root } = copy([{ postcssPlugin: 'none' }]).process(code, {
          from: undefined,
          syntax: html,
        });
        const [css, sass] = (root as unknown as Document).nodes;
        expect(css).toBeInstanceOf(copy.Root);
        expect(Object.getPrototypeOf(sass)).toBe(Object.getPrototypeOf(syntax.parse('')));
        expect(root).toBeInstanceOf(postcss.Document);
      }
    } finally {
      cwd.mockRestore();
      vi.resetModules();
      rmSync(folder, { recursive: true });
    }
  });
});

describe('the syntax of the whole file', () => {
  it('parses one empty text for all of its blocks', async () => {
    const { html, scss } = loadCopy();
    const texts: string[] = [];
    const counted = ((options: object) => {
      const syntax = html(options);
      const parse: Syntax['parse'] = (text, opts) => {
        texts.push(text.toString());
        return syntax.parse!(text, opts);
      };
      return { ...syntax, parse };
    }) as typeof postcssHtml;
    await lint(SASS + SASS, counted, scss);
    expect(texts).toEqual([SASS + SASS, '']);
  });

  it('parses a .sass file once', async () => {
    const parse = vi.spyOn(customSyntax, 'parse');
    await stylelint.lint({ code: '.a\n  top: 0\n', config: { customSyntax, rules: {} } });
    expect(parse).toHaveBeenCalledTimes(1);
    parse.mockRestore();
  });

  it('reads a .sass file through a syntax that wraps this one', () => {
    const code = '.a\n  top: 0 // stylelint-disable-line\n';
    const parse = (text: string, opts?: object) => customSyntax.parse(text, opts);
    const root = parse(code, { syntax: { parse }, map: false });
    const own = customSyntax.parse(code);
    // A build tool can turn the source map off and name no syntax.
    expect(parse(code, { map: false }).first.nodes).toHaveLength(own.first.nodes!.length);
    expect(Object.getPrototypeOf(root)).toBe(Object.getPrototypeOf(own));
    expect(root.first.nodes).toHaveLength(own.first.nodes!.length);
    expect(Object.getPrototypeOf(Object.getPrototypeOf(root))).not.toBe(postcss.Document.prototype);
  });

  it.each([null, false, undefined])('reads a .sass file with `syntax: %s`', (none) => {
    const options = { syntax: none, map: false } as never;
    expect(customSyntax.parse('.a\n  top: 0\n', options).nodes).toHaveLength(1);
  });

  it('reads a .sass file through a syntax that picks the parser by file name', async () => {
    const html = postcssHtml({ sass: customSyntax }) as Required<Syntax>;
    const parse: Syntax['parse'] = (text, opts) =>
      /\.sass$/.test(opts?.from ?? '')
        ? (customSyntax.parse(text, opts) as never)
        : html.parse(text, opts);
    const rules = { 'comment-empty-line-before': 'always' } as const;
    const code = '.a\n  top: 0 // stylelint-disable-line\n  // c\n  left: 0\n';
    const places = async (syntax: Syntax) => {
      const config = { customSyntax: syntax, rules };
      const { results } = await stylelint.lint({ code, codeFilename: 'a.sass', config });
      return results[0]!.warnings.map(({ line, column }) => `${line}:${column}`);
    };
    const root = (syntax: Syntax) =>
      postcss([{ postcssPlugin: 'none' }]).process(code, { from: 'a.sass', syntax }).root;
    const picker = { parse, stringify: customSyntax.stringify } as unknown as Syntax;
    expect(await places(customSyntax as unknown as Syntax)).toEqual(['3:3']);
    expect(await places(picker)).toEqual(['3:3']);
    expect((root(picker).first as Rule).nodes).toHaveLength(
      (root(customSyntax as unknown as Syntax).first as Rule).nodes.length,
    );
  });

  it('keeps the classes that other packages share', () => {
    const shared = (loadCopy().html().parse!('') as Document).constructor as unknown as object;
    const ForeignDocument = Object.getPrototypeOf(shared) as new () => Document;
    for (const document of [{ type: 'document', nodes: [] }, new ForeignDocument()]) {
      const file = { parse: () => document } as unknown as Syntax;
      const prototype = Object.getPrototypeOf(document) as object;
      const parent = Object.getPrototypeOf(prototype) as object | null;
      customSyntax.parse('.a\n  top: 0\n', { syntax: file, map: false } as never);
      expect(Object.getOwnPropertySymbols(prototype)).toEqual([]);
      expect(Object.getPrototypeOf(prototype)).toBe(parent);
    }
  });
});
