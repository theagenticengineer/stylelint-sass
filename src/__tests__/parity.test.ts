import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import plugin from '../index.js';
import recommended from '../recommended.js';
import {
  againstReport,
  buildParity,
  readInputs,
  render,
  staleFiles,
} from '../../scripts/parity.mjs';

const root = resolve(import.meta.dirname, '../..');
const readRootJson = (file: string) =>
  JSON.parse(readFileSync(join(root, file), 'utf8')) as unknown;
const FLOOR = readRootJson('parity/stylelint-floor.json') as { version: string };
const installedStylelint = (
  readRootJson('node_modules/stylelint/package.json') as { version: string }
).version;

/**
 * The lines of its case that `scss/partial-no-import` reports. The rule `sass/no-import` answers two
 * more counterparts, so this entry can change its state.
 */
const IMPORT_LINES = [1];

/** The plugin under test, as `pnpm parity` passes the built one. */
const toolkit = {
  stylelint,
  customSyntax,
  plugins: [join(root, 'src/index.ts')],
  ruleNames: plugin.map(({ ruleName }) => ruleName),
  recommendedRules: recommended.rules as Record<string, unknown>,
};

type Entry = Record<string, unknown> & {
  proof: { file: string; lines?: number[]; error?: boolean }[];
  gaps?: { file: string; lines: number[] }[];
};
type Inputs = Awaited<ReturnType<typeof readInputs>> & {
  decisions: Record<'stylelint-scss' | 'stylelint' | 'stylelint-sass', Record<string, Entry>>;
};

/**
 * Reads the committed inputs and lets one test change its own copy.
 *
 * @param change - Edits the copy
 * @returns The problems the check reports
 */
async function problemsAfter(change: (inputs: Inputs) => void): Promise<string[]> {
  const inputs = structuredClone(await readInputs(root)) as Inputs;
  change(inputs);
  return (await buildParity(inputs, toolkit)).problems;
}

describe('parity with stylelint-scss', () => {
  let inputs: Inputs;
  let built: Awaited<ReturnType<typeof buildParity>>;

  beforeAll(async () => {
    inputs = (await readInputs(root)) as Inputs;
    built = await buildParity(inputs, toolkit);
  });

  it('holds: every counterpart rule has a decision, and every proof reports', () => {
    expect(built.problems).toEqual([]);
  });

  it('counts each counterpart rule once', () => {
    const counts = built.data.counts.stylelint_scss as Record<string, number>;
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(
      inputs.scssRules.length,
    );
  });

  /**
   * Turns the decision of `at-if-no-null` into a partial one.
   *
   * @param changed - The inputs of a parity run
   * @returns The entry, for a test to add its gaps
   */
  const partialEntry = (changed: Inputs) =>
    Object.assign(changed.decisions['stylelint-scss']['at-if-no-null']!, { state: 'partial' });

  /**
   * Turns the decision of `partial-no-import` into a missing one. The plugin ships no rule of that
   * name, so the rest of the decisions still holds.
   *
   * @param changed - The inputs of a parity run
   * @returns The entry, for a test to break
   */
  const missingEntry = (changed: Inputs) => {
    const entry = changed.decisions['stylelint-scss']['partial-no-import']!;
    const proof = [{ file: '_partial-no-import.sass', lines: [] }];
    delete entry.by;
    return Object.assign(entry, { state: 'missing', issue: 173, proof }) as Entry;
  };

  it('accepts a missing rule with its issue', async () => {
    expect(await problemsAfter((changed) => void missingEntry(changed))).toEqual([]);
  });

  describe('fails', () => {
    it('on a counterpart rule with no decision, by name', async () => {
      const problems = await problemsAfter((changed) => {
        changed.scssRules.push('brand-new-rule');
      });
      expect(problems).toEqual(['undecided counterpart rule: `brand-new-rule`']);
    });

    it('on a decision for a rule that stylelint-scss no longer ships', async () => {
      const problems = await problemsAfter((changed) => {
        changed.scssRules = changed.scssRules.filter((name) => name !== 'at-if-no-null');
      });
      expect(problems).toEqual([
        'stale decision: `at-if-no-null` is not a rule of the installed stylelint-scss',
      ]);
    });

    it('on a covered rule whose proof case stops reporting', async () => {
      const problems = await problemsAfter((changed) => {
        changed.decisions['stylelint-scss']['at-mixin-pattern']!.proof[0]!.lines = [1];
      });
      expect(problems).toEqual([
        '`at-mixin-pattern`: `sass/at-mixin-pattern` reports lines 1, 3 of ' +
          'at-mixin-pattern.sass, and the decision expects lines 1',
      ]);
    });

    it('on a covered rule that the preset leaves off', async () => {
      const inputsCopy = structuredClone(await readInputs(root));
      const { problems } = await buildParity(inputsCopy, {
        ...toolkit,
        recommendedRules: { ...toolkit.recommendedRules, 'sass/at-mixin-pattern': null },
      });
      expect(problems).toContain(
        '`at-mixin-pattern`: `sass/at-mixin-pattern` is off in recommended, ' +
          'and the decision gives no options',
      );
    });

    it('on a core rule whose proof case stops reporting', async () => {
      const problems = await problemsAfter((changed) => {
        changed.decisions['stylelint-scss']['at-rule-no-unknown']!.proof[0]!.lines = [1];
      });
      expect(problems).toEqual([
        '`at-rule-no-unknown`: `at-rule-no-unknown` reports lines 2 of ' +
          'at-rule-no-unknown.sass, and the decision expects lines 1',
      ]);
    });

    it('on a partial rule with no gap', async () => {
      const problems = await problemsAfter((changed) => {
        partialEntry(changed).gaps = [];
      });
      expect(problems).toEqual(['`at-if-no-null`: a partial rule lists one gap case or more']);
    });

    it('on a gap that the rule now reports', async () => {
      const problems = await problemsAfter((changed) => {
        partialEntry(changed).gaps = [{ file: 'at-if-no-null.sass', lines: [3] }];
      });
      expect(problems).toEqual([
        '`at-if-no-null`: stale gap, `sass/at-if-no-null` now reports line 3 of at-if-no-null.sass',
      ]);
    });

    it('on a missing rule with no issue', async () => {
      const problems = await problemsAfter((changed) => {
        delete missingEntry(changed).issue;
      });
      expect(problems).toEqual(['`partial-no-import`: a missing rule names its issue']);
    });

    it('on a missing rule that the plugin ships', async () => {
      const problems = await problemsAfter((changed) => {
        changed.scssRules.push('no-debug');
        changed.decisions['stylelint-scss']['no-debug'] = {
          state: 'missing',
          purpose: 'Disallow @debug.',
          reason: 'A test entry.',
          issue: 1,
          proof: [{ file: 'u-no-debug.sass', lines: [] }],
        };
      });
      expect(problems).toContain('`no-debug`: stale state, the plugin ships `sass/no-debug`');
    });

    it('on an excluded rule with no reason', async () => {
      const problems = await problemsAfter((changed) => {
        changed.decisions['stylelint-scss']['at-if-closing-brace-space-after']!.reason = '';
      });
      expect(problems).toEqual(['`at-if-closing-brace-space-after`: the entry gives a reason']);
    });

    it('on an excluded rule whose proof case parses', async () => {
      const problems = await problemsAfter((changed) => {
        changed.decisions['stylelint-scss']['at-if-closing-brace-space-after']!.proof = [
          { file: 'at-if-no-null.sass', error: true } as Entry['proof'][number],
        ];
      });
      expect(problems).toContain(
        '`at-if-closing-brace-space-after`: at-if-no-null.sass parses, ' +
          'and the decision expects a syntax error',
      );
    });

    it('on an unknown state', async () => {
      const problems = await problemsAfter((changed) => {
        missingEntry(changed).state = 'later';
      });
      expect(problems).toEqual([
        '`partial-no-import`: the state is one of covered, core, partial, missing, excluded',
      ]);
    });

    it('on a proof case that does not exist', async () => {
      const problems = await problemsAfter((changed) => {
        missingEntry(changed).proof = [{ file: 'absent.sass' }];
      });
      expect(problems).toEqual([
        '`partial-no-import`: the proof case absent.sass does not exist',
        'unused case: no decision names parity/cases/_partial-no-import.sass',
      ]);
    });

    // A core rule newer than the floor exists only on a newer Stylelint.
    it.skipIf(!('selector-no-invalid' in stylelint.rules))(
      'on a core rule newer than the Stylelint floor with no decision',
      async () => {
        const problems = await problemsAfter((changed) => {
          delete changed.decisions.stylelint['selector-no-invalid'];
          delete changed.decisions['stylelint-scss']['selector-no-invalid'];
          changed.scssRules = changed.scssRules.filter((name) => name !== 'selector-no-invalid');
        });
        expect(problems).toContain('undecided core rule: `selector-no-invalid`');
      },
    );

    it('on a wrapped core rule that has no decision', async () => {
      const problems = await problemsAfter((changed) => {
        changed.decisions['stylelint-scss']['selector-no-invalid']!.wraps = 'no-such-core-rule';
      });
      expect(problems).toEqual([
        '`selector-no-invalid`: `wraps` names a core rule with a decision, ' +
          'on an entry that a `sass/*` rule answers',
      ]);
    });

    it('on a rule of the plugin with no row', async () => {
      const problems = await problemsAfter((changed) => {
        delete changed.decisions['stylelint-sass']['sass/no-debug'];
      });
      expect(problems).toContain(
        'unlisted rule: `sass/no-debug` answers no counterpart rule and has no entry',
      );
    });

    describe('on a proof that shows nothing', () => {
      const scssEntry = (inputs: Inputs, name: string) => inputs.decisions['stylelint-scss'][name]!;

      it('a missing entry flipped to covered, with its proof untouched', async () => {
        const problems = await problemsAfter((changed) => {
          const entry = missingEntry(changed);
          Object.assign(entry, { state: 'covered', by: 'sass/no-debug' });
          delete entry.issue;
        });
        expect(problems).toContain(
          '`partial-no-import`: a covered entry has one proof or more with a reported line',
        );
      });

      it('a proof with no `lines`', async () => {
        const problems = await problemsAfter((changed) => {
          scssEntry(changed, 'at-use-no-unnamespaced').proof.push({
            file: 'dollar-variable-empty-line-after.sass',
          });
        });
        expect(problems).toContain(
          '`at-use-no-unnamespaced`: the proof case dollar-variable-empty-line-after.sass lists its lines, ' +
            'and `lines: []` says that no line is reported',
        );
      });

      it('a covered entry whose proofs all have empty `lines`', async () => {
        const problems = await problemsAfter((changed) => {
          scssEntry(changed, 'at-use-no-unnamespaced').proof = [
            { file: 'dollar-variable-empty-line-after.sass', lines: [] },
          ];
        });
        expect(problems).toContain(
          '`at-use-no-unnamespaced`: a covered entry has one proof or more with a reported line',
        );
      });

      it('accepts `lines: []` on a further proof of a covered entry', async () => {
        const problems = await problemsAfter((changed) => {
          scssEntry(changed, 'at-use-no-unnamespaced').proof.push({
            file: 'dollar-variable-empty-line-after.sass',
            lines: [],
          });
        });
        expect(problems).toEqual([]);
      });

      it('`error: true` outside an excluded entry', async () => {
        const problems = await problemsAfter((changed) => {
          scssEntry(changed, 'at-use-no-unnamespaced').proof.push({
            file: 'at-if-closing-brace-space-after.sass',
            error: true,
          });
        });
        expect(problems).toContain(
          '`at-use-no-unnamespaced`: `error: true` belongs to an excluded entry',
        );
      });

      it('a missing entry with a proof that has no `lines`', async () => {
        const problems = await problemsAfter((changed) => {
          delete missingEntry(changed).proof[0]!.lines;
        });
        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain('lists its lines');
      });

      it('`by` on a missing entry', async () => {
        const problems = await problemsAfter((changed) => {
          missingEntry(changed).by = 'sass/no-debug';
        });
        expect(problems).toContain('`partial-no-import`: a missing entry names no rule in `by`');
      });

      it('`by` on an excluded entry', async () => {
        const problems = await problemsAfter((changed) => {
          scssEntry(changed, 'at-else-closing-brace-newline-after').by = 'sass/no-debug';
        });
        expect(problems).toContain(
          '`at-else-closing-brace-newline-after`: an excluded entry names no rule in `by`',
        );
      });

      it('a missing entry when the preset turns on the core rule of its name', async () => {
        const inputs = structuredClone(await readInputs(root)) as Inputs;
        const name = 'function-disallowed-list';
        const entry = inputs.decisions['stylelint-scss'][name]!;
        Object.assign(entry, { state: 'missing', by: undefined, issue: 173 });
        const { problems } = await buildParity(inputs, {
          ...toolkit,
          recommendedRules: { ...toolkit.recommendedRules, [name]: true },
        });
        expect(problems).toContain(
          `\`${name}\`: stale state, recommended turns on the core rule \`${name}\``,
        );
      });

      it('an excluded counterpart rule with a case that shows nothing', async () => {
        const problems = await problemsAfter((changed) => {
          const entry = missingEntry(changed);
          entry.state = 'excluded';
          delete entry.issue;
        });
        expect(problems).toEqual([
          '`partial-no-import`: an excluded entry shows a syntax error (`error: true`), ' +
            'or the lines that the stylelint-scss rule reports on the case',
        ]);
      });

      it('an excluded counterpart rule whose lines the stylelint-scss rule does not report', async () => {
        const problems = await problemsAfter((changed) => {
          const entry = scssEntry(changed, 'partial-no-import');
          Object.assign(entry, {
            state: 'excluded',
            proof: [{ file: '_partial-no-import.sass', lines: [3] }],
          });
          delete entry.by;
        });
        expect(problems).toEqual([
          '`partial-no-import`: `scss/partial-no-import` reports lines 1 of _partial-no-import.sass, ' +
            'and the decision expects lines 3',
        ]);
      });

      it('accepts an excluded counterpart rule with the lines that the stylelint-scss rule reports', async () => {
        const problems = await problemsAfter((changed) => {
          const entry = scssEntry(changed, 'partial-no-import');
          Object.assign(entry, {
            state: 'excluded',
            proof: [{ file: '_partial-no-import.sass', lines: IMPORT_LINES }],
          });
          delete entry.by;
        });
        expect(problems).toEqual([]);
      });
    });

    describe('on a gap that shows nothing', () => {
      it('a gap with empty `lines`', async () => {
        const problems = await problemsAfter((changed) => {
          partialEntry(changed).gaps = [{ file: 'x-at-if-no-null.sass', lines: [] }];
        });
        expect(problems).toContain(
          '`at-if-no-null`: the gap case x-at-if-no-null.sass lists one line or more',
        );
      });

      it('a gap with no `lines`', async () => {
        const problems = await problemsAfter((changed) => {
          partialEntry(changed).gaps = [
            { file: 'x-at-if-no-null.sass' } as { file: string; lines: number[] },
          ];
        });
        expect(problems).toContain(
          '`at-if-no-null`: the gap case x-at-if-no-null.sass lists one line or more',
        );
      });

      it('a gap line outside the file', async () => {
        const problems = await problemsAfter((changed) => {
          partialEntry(changed).gaps = [{ file: 'x-at-if-no-null.sass', lines: [999] }];
        });
        expect(problems).toContain(
          '`at-if-no-null`: line 999 is outside the gap case x-at-if-no-null.sass',
        );
      });

      it('a gap in a case with a syntax error', async () => {
        const problems = await problemsAfter((changed) => {
          partialEntry(changed).gaps = [
            { file: 'at-if-closing-brace-space-after.sass', lines: [1] },
          ];
        });
        expect(problems).toContain(
          '`at-if-no-null`: the gap case at-if-closing-brace-space-after.sass is a syntax error',
        );
      });
    });
  });

  describe('the floor file', () => {
    const { peerDependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      peerDependencies: { stylelint: string };
    };

    it('holds the lowest Stylelint of the peer range', () => {
      const lowest = /^>=(\d+\.\d+\.\d+)/.exec(peerDependencies.stylelint)?.[1];
      expect(inputs.floor.version).toBe(lowest);
    });

    // Only the run on the floor version can compare the list with the real rules.
    it.skipIf(FLOOR.version !== installedStylelint)(
      'lists the core rules of that Stylelint',
      () => {
        expect([...inputs.floor.rules].sort()).toEqual(Object.keys(stylelint.rules).sort());
      },
    );
  });

  // The generated files hold the reports of one Stylelint and one sass-parser. The CI jobs that
  // install other versions set PARITY_GENERATED=skip. Every other run compares, so the committed
  // files have no say in whether they are checked.
  describe('generated files', () => {
    const compared = process.env.PARITY_GENERATED !== 'skip';
    const committed = () => ({
      'parity/parity.json': readFileSync(join(root, 'parity/parity.json'), 'utf8'),
      'docs/parity.md': readFileSync(join(root, 'docs/parity.md'), 'utf8'),
    });

    it.runIf(compared)('equal the generated ones', async () => {
      expect(staleFiles(await render(built.data, root), committed())).toEqual([]);
    });

    it.runIf(compared)('keep their date while the content stays the same', () => {
      expect(built.data.date).toBe(inputs.previous!.date);
    });

    it('fail the comparison when the committed file names another Stylelint and has no row', async () => {
      const edited = JSON.parse(committed()['parity/parity.json']) as {
        versions: Record<string, string>;
        rows: unknown[];
      };
      edited.versions.stylelint = '17.9.0';
      edited.rows = [];
      const files = await render(built.data, root);
      expect(
        staleFiles(files, { ...committed(), 'parity/parity.json': JSON.stringify(edited) }),
      ).toContain('parity/parity.json');
      expect(
        staleFiles(files, { ...files, 'docs/parity.md': `${files['docs/parity.md']}hand edit\n` }),
      ).toEqual(['docs/parity.md']);
    });
  });

  describe('command line', () => {
    const script = join(root, 'scripts/parity.mjs');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });

    it.each([['--against'], ['--against', '--notes', 'x'], ['--against', root, '--output']])(
      'stops with an error on an option with no value: %s %s %s',
      (...args) => {
        const before = readFileSync(join(root, 'parity/parity.json'), 'utf8');
        const { status, stderr, stdout } = run(script, ...args.filter(Boolean));
        expect(status).toBe(2);
        expect(stderr).toMatch(/needs a value/);
        expect(stdout).toBe('');
        expect(readFileSync(join(root, 'parity/parity.json'), 'utf8')).toBe(before);
      },
    );

    it('runs through a symlinked path', () => {
      const folder = mkdtempSync(join(root, 'node_modules/.parity-link-'));
      try {
        symlinkSync(root, join(folder, 'repo'), 'dir');
        const { status, stdout } = run(join(folder, 'repo/scripts/parity.mjs'), '--against', root);
        expect(status).toBe(0);
        expect(stdout).toContain(`## stylelint-scss ${inputs.versions['stylelint-scss']}`);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });

  describe('report against another stylelint-scss', () => {
    const notes = [
      '- Added: `brand-new-rule` rule (#1).',
      '- Fixed: `at-if-no-null` false negatives for `@else if` (#2) by @someone.',
      '- Fixed: a typo in the docs.',
    ].join('\n');

    it('lists new rules, removed rules and the release note lines that name a decided rule', () => {
      const report = againstReport(inputs.decisions, {
        version: '9.9.9',
        rules: [
          ...inputs.scssRules.filter((name) => name !== 'dollar-variable-empty-line-after'),
          'brand-new-rule',
        ],
        notes,
      });
      expect(report).toContain('stylelint-scss 9.9.9');
      expect(report).toContain('- `brand-new-rule`');
      expect(report).toContain('- `dollar-variable-empty-line-after`');
      expect(report).toContain('`at-if-no-null` (covered, `sass/at-if-no-null`)');
      expect(report).toContain(
        'Fixed: `at-if-no-null` false negatives for `@else if` (#2) by @someone.',
      );
      expect(report).not.toContain('a typo in the docs');
    });

    it('starts with the marker of the release', () => {
      const report = againstReport(inputs.decisions, { version: '9.9.9', rules: [], notes });
      expect(report.split('\n')[0]).toBe('<!-- parity: stylelint-scss 9.9.9 -->');
    });

    it('keeps every quoted note line inside a fence that the line cannot close', () => {
      const hostile = [
        '- `at-if-no-null` thanks [@victim] and "@victim2", cc:@victim3 see stylelint/stylelint#1',
        '- `at-if-no-null` <!-- parity: stylelint-scss 8.0.0 -->',
        '- `at-if-no-null` <!-- unterminated',
        '- `at-if-no-null` <img src="https://example.invalid/x.png"> [click](https://example.invalid)',
        '- `at-if-no-null` ``` ```` ~~~',
        '````',
        '- `at-if-no-null` after a fence line',
      ].join('\n');
      const report = againstReport(inputs.decisions, {
        version: '9.9.9',
        rules: [],
        notes: hostile,
      });
      const lines = report.split('\n');
      const outside: string[] = [];
      let fence = '';
      for (const line of lines) {
        if (fence) {
          if (line === fence) fence = '';
        } else if (/^`{3,}text$/.test(line)) {
          fence = line.replace('text', '');
        } else {
          outside.push(line);
        }
      }
      expect(fence).toBe('');
      const free = outside.slice(1).join('\n');
      expect(free).not.toMatch(/@|<|#\d|victim|example\.invalid/);
      expect(report).toContain('cc:@victim3');
      expect(report.match(/after a fence line/g)).toHaveLength(1);
    });

    it('says so when the rule list is the same', () => {
      const report = againstReport(inputs.decisions, {
        version: '9.9.9',
        rules: inputs.scssRules,
        notes: '',
      });
      expect(report).toContain('New rules: none.');
      expect(report).toContain('Removed rules: none.');
    });
  });
});
