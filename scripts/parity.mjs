/**
 * The parity check: compares the rules of stylelint-scss and the newer core Stylelint rules with
 * the decisions in `parity/decisions.json`, proves each decision on a small `.sass` case, and
 * writes `parity/parity.json` and `docs/parity.md`.
 *
 * Run `pnpm parity` to write the two files. Run
 * `node scripts/parity.mjs --against <folder> --notes <file> --output <file>` to report how
 * another stylelint-scss, installed in `<folder>`, differs from the decisions.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * The states of a decision.
 *
 * @example
 * ```js
 * STATES.includes(entry.state); // true for 'partial'
 * ```
 */
export const STATES = ['covered', 'core', 'partial', 'missing', 'excluded'];

/** The states that a rule answers, so one proof or more shows a reported line. */
const ANSWERED = ['covered', 'core', 'partial'];

/** The name a Sass syntax error carries in the reports. */
const SYNTAX_ERROR = 'CssSyntaxError';

/**
 * @typedef {object} Proof
 * @property {string} file - The case file, inside `parity/cases/`
 * @property {number[]} [lines] - The lines that the proving rule reports. `[]` says that the
 * rule reports no line of the case. Every proof has it, except one with `error`
 * @property {boolean} [error] - `true` when the case is a Sass syntax error, on an excluded entry
 */

/**
 * @typedef {object} Entry
 * @property {string} state - One of {@link STATES}
 * @property {string} purpose - What the counterpart rule does
 * @property {string} reason - Why the entry has its state
 * @property {string} [by] - The rule that answers the counterpart rule
 * @property {number} [issue] - The issue of a missing rule
 * @property {string} [tier] - `recommended` or `opt-in`, for a core rule
 * @property {string} [added_in] - The Stylelint release that added a core rule
 * @property {string} [wraps] - The core rule, newer than the floor, that the answering rule of
 * the plugin runs. On a Stylelint with no such rule, the answering rule reports nothing
 * @property {Record<string, unknown>} [options] - Rules to set on top of `recommended`
 * @property {Proof[]} proof - The proof cases
 * @property {{ file: string, lines: number[] }[]} [gaps] - The lines a partial rule misses
 * @property {string} [scss_on_sass] - What the stylelint-scss rule does on a `.sass` file
 * @property {number} [rank] - The value rank of a missing rule
 */

/**
 * @typedef {object} Inputs
 * @property {Record<string, Record<string, Entry>>} decisions - The parsed `decisions.json`
 * @property {{ version: string, rules: string[] }} floor - The core rules of the oldest Stylelint
 * @property {string[]} scssRules - The rule names of stylelint-scss, without the `scss/` prefix
 * @property {{ recommended: string[], standard: string[] }} scssConfigs - The rules each config turns on
 * @property {Record<string, string>} versions - The installed versions
 * @property {string} counterpartPlugin - The entry file of stylelint-scss, to run its rules
 * @property {string} casesDir - The folder of the proof cases
 * @property {{ date: string, versions: Record<string, string> } | null} previous - The committed `parity.json`
 * @property {string} today - The UTC date of this run, as `YYYY-MM-DD`
 */

/**
 * @typedef {object} Toolkit
 * @property {{ lint: Function, rules: Record<string, unknown> }} stylelint - The Stylelint to lint with
 * @property {unknown} customSyntax - The `/syntax` entry of the plugin
 * @property {string[]} plugins - The path of the plugin entry
 * @property {string[]} ruleNames - The names of the plugin rules
 * @property {Record<string, unknown>} recommendedRules - The rules of `recommended`
 */

/**
 * Reads a JSON file.
 *
 * @param {string} file - The path
 * @returns {any} The parsed content
 */
function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Finds a direct dependency of a project. The manifest is read from `node_modules`, because a
 * package with an `exports` field hides its `package.json` from `require.resolve`.
 *
 * @param {string} from - The project folder
 * @param {string} name - The package name
 * @returns {{ version: string, entry: string }} The version, and the URL of the entry module
 */
function dependency(from, name) {
  const folder = join(from, 'node_modules', name);
  const manifest = readJson(join(folder, 'package.json'));
  const main = manifest.exports?.['.'] ?? manifest.exports ?? manifest.main ?? 'index.js';
  const file = typeof main === 'string' ? main : (main.import ?? main.default ?? main.require);
  return { version: manifest.version, entry: pathToFileURL(join(folder, file)).href };
}

/**
 * Reads the rule names of a stylelint-scss.
 *
 * @param {string} from - The folder whose `node_modules` holds stylelint-scss
 * @returns {Promise<{ version: string, rules: string[] }>} The version and the names, without prefix
 *
 * @example
 * ```js
 * const { version, rules } = await readCounterpart(process.cwd());
 * // version: '7.6.1', rules: ['at-each-key-value-single-line', ...]
 * ```
 */
export async function readCounterpart(from) {
  const { version, entry } = dependency(from, 'stylelint-scss');
  const { default: rules } = await import(entry);
  return {
    version,
    rules: rules.map(({ ruleName }) => ruleName.replace(/^scss\//, '')).sort(),
  };
}

/**
 * Reads the `scss/*` rules a config turns on.
 *
 * @param {string} from - The project folder
 * @param {string} name - The config package
 * @returns {Promise<string[]>} The rule names, without prefix
 */
async function readScssConfig(from, name) {
  const { default: config } = await import(dependency(from, name).entry);
  return Object.entries(config.rules)
    .filter(([rule, value]) => rule.startsWith('scss/') && value !== null)
    .map(([rule]) => rule.replace(/^scss\//, ''))
    .sort();
}

/**
 * Reads the version of the Dart Sass that sass-parser depends on.
 *
 * @param {string} root - The repository root
 * @returns {string} The version
 */
function sassVersion(root) {
  const sassParser = createRequire(join(root, 'package.json')).resolve('sass-parser');
  let folder = dirname(createRequire(sassParser).resolve('sass'));
  while (!existsSync(join(folder, 'package.json'))) folder = dirname(folder);
  return readJson(join(folder, 'package.json')).version;
}

/**
 * Reads everything the check compares: the decisions, the installed counterpart and the
 * committed result.
 *
 * @param {string} root - The repository root
 * @returns {Promise<Inputs>} The inputs of {@link buildParity}
 *
 * @example
 * ```js
 * const inputs = await readInputs(process.cwd());
 * inputs.scssRules.length; // 73
 * ```
 */
export async function readInputs(root) {
  const counterpart = await readCounterpart(root);
  const committed = join(root, 'parity/parity.json');
  return {
    decisions: readJson(join(root, 'parity/decisions.json')),
    floor: readJson(join(root, 'parity/stylelint-floor.json')),
    scssRules: counterpart.rules,
    scssConfigs: {
      recommended: await readScssConfig(root, 'stylelint-config-recommended-scss'),
      standard: await readScssConfig(root, 'stylelint-config-standard-scss'),
    },
    versions: {
      'stylelint-sass': readJson(join(root, 'package.json')).version,
      'stylelint-scss': counterpart.version,
      stylelint: dependency(root, 'stylelint').version,
      'sass-parser': dependency(root, 'sass-parser').version,
      sass: sassVersion(root),
      'stylelint-config-recommended-scss': dependency(root, 'stylelint-config-recommended-scss')
        .version,
      'stylelint-config-standard-scss': dependency(root, 'stylelint-config-standard-scss').version,
    },
    counterpartPlugin: fileURLToPath(dependency(root, 'stylelint-scss').entry),
    casesDir: join(root, 'parity/cases'),
    previous: existsSync(committed) ? readJson(committed) : null,
    today: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Formats line numbers for a message.
 *
 * @param {number[]} lines - The lines
 * @returns {string} `lines 1, 3` or `no line`
 */
function linesText(lines) {
  return lines.length ? `lines ${lines.join(', ')}` : 'no line';
}

/**
 * Checks every decision and builds the data of `parity/parity.json`.
 *
 * @param {Inputs} inputs - The decisions and the installed counterpart
 * @param {Toolkit} toolkit - The plugin and the Stylelint to lint with
 * @returns {Promise<{ problems: string[], data: any }>} The problems found, and the data
 *
 * @example
 * ```js
 * const { problems, data } = await buildParity(await readInputs(root), toolkit);
 * problems; // [] when every decision holds
 * ```
 */
export async function buildParity(inputs, toolkit) {
  const { decisions, floor, scssRules, scssConfigs, casesDir } = inputs;
  const { stylelint, recommendedRules, ruleNames } = toolkit;
  const scss = decisions['stylelint-scss'] ?? {};
  const core = decisions.stylelint ?? {};
  const own = decisions['stylelint-sass'] ?? {};
  const installedCore = Object.keys(stylelint.rules);
  const newerCore = installedCore.filter((name) => !floor.rules.includes(name)).sort();
  /** @type {string[]} */
  const problems = [];
  /** @type {Map<string, Promise<{ line: number, rule: string }[]>>} */
  const lintCache = new Map();

  /**
   * Lints one case with `recommended` plus the options of an entry. Rules that the installed
   * Stylelint does not ship are left out, because an unknown rule is a report of its own.
   *
   * @param {string} file - The case file
   * @param {Record<string, unknown>} [options] - Rules to set on top of `recommended`
   * @param {boolean} [alone] - `true` to lint with the options alone
   * @returns {Promise<{ line: number, rule: string }[]>} The reports, in order
   */
  function lint(file, options = {}, alone = false) {
    const key = JSON.stringify([file, options, alone]);
    let reports = lintCache.get(key);
    if (!reports) {
      const rules = Object.fromEntries(
        Object.entries({ ...(alone ? {} : recommendedRules), ...options }).filter(
          ([name]) => name.startsWith('sass/') || installedCore.includes(name),
        ),
      );
      reports = stylelint
        .lint({
          code: readFileSync(join(casesDir, file), 'utf8'),
          codeFilename: join(casesDir, file),
          config: { customSyntax: toolkit.customSyntax, plugins: toolkit.plugins, rules },
        })
        .then(({ results }) =>
          results[0].warnings
            .map(({ line, rule }) => ({ line, rule }))
            .sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)),
        );
      lintCache.set(key, reports);
    }
    return reports;
  }

  /**
   * Tells whether Stylelint can run a rule: a plugin rule, or a core rule it ships.
   *
   * @param {string} rule - The rule name
   * @returns {boolean} `true` when the rule exists
   */
  const exists = (rule) =>
    rule.startsWith('sass/') ? ruleNames.includes(rule) : installedCore.includes(rule);

  /**
   * Lints one case with one stylelint-scss rule alone.
   *
   * @param {string} file - The case file
   * @param {string} name - The counterpart rule, without the `scss/` prefix
   * @param {unknown} [setting] - The rule setting
   * @returns {Promise<number[]>} The lines that the rule reports
   */
  async function counterpartLines(file, name, setting = true) {
    const { results } = await stylelint.lint({
      code: readFileSync(join(casesDir, file), 'utf8'),
      codeFilename: join(casesDir, file),
      config: {
        customSyntax: toolkit.customSyntax,
        plugins: [inputs.counterpartPlugin],
        rules: { [`scss/${name}`]: setting },
      },
    });
    const lines = results[0].warnings
      .filter(({ rule }) => rule === `scss/${name}`)
      .map(({ line }) => line);
    return [...new Set(lines)].sort((a, b) => a - b);
  }

  /**
   * Counts the lines of a case file.
   *
   * @param {string} file - The case file
   * @returns {number} The number of lines
   */
  const lineCount = (file) =>
    readFileSync(join(casesDir, file), 'utf8').replace(/\n$/, '').split('\n').length;

  /**
   * Checks the fields every entry has, and that each case file exists.
   *
   * @param {string} name - The counterpart rule
   * @param {Entry} entry - Its entry
   * @returns {boolean} `true` when the proofs can run
   */
  function wellFormed(name, entry) {
    const before = problems.length;
    if (!STATES.includes(entry.state)) {
      problems.push(`\`${name}\`: the state is one of ${STATES.join(', ')}`);
    }
    if (!entry.purpose) problems.push(`\`${name}\`: the entry gives a purpose`);
    if (!entry.reason) problems.push(`\`${name}\`: the entry gives a reason`);
    if (!Array.isArray(entry.proof) || entry.proof.length === 0) {
      problems.push(`\`${name}\`: the entry lists one proof case or more`);
    }
    for (const { file } of [...(entry.proof ?? []), ...(entry.gaps ?? [])]) {
      if (!existsSync(join(casesDir, file))) {
        problems.push(`\`${name}\`: the proof case ${file} does not exist`);
      }
    }
    if (problems.length > before) return false;
    for (const proof of entry.proof) {
      if (proof.error === true) {
        if (entry.state !== 'excluded') {
          problems.push(`\`${name}\`: \`error: true\` belongs to an excluded entry`);
        }
      } else if (!Array.isArray(proof.lines)) {
        problems.push(
          `\`${name}\`: the proof case ${proof.file} lists its lines, ` +
            'and `lines: []` says that no line is reported',
        );
      }
    }
    if (
      ANSWERED.includes(entry.state) &&
      !entry.proof.some((proof) => !proof.error && proof.lines?.length > 0)
    ) {
      problems.push(
        `\`${name}\`: a ${entry.state} entry has one proof or more with a reported line`,
      );
    }
    // `by` on an entry with no answer would take a rule of the plugin out of the own-rule check.
    if ((entry.state === 'missing' || entry.state === 'excluded') && entry.by) {
      problems.push(
        `\`${name}\`: ${entry.state === 'missing' ? 'a missing' : 'an excluded'} entry names no rule in \`by\``,
      );
    }
    for (const gap of entry.gaps ?? []) {
      if (!Array.isArray(gap.lines) || gap.lines.length === 0) {
        problems.push(`\`${name}\`: the gap case ${gap.file} lists one line or more`);
        continue;
      }
      const last = lineCount(gap.file);
      for (const line of gap.lines) {
        if (!Number.isInteger(line) || line < 1 || line > last) {
          problems.push(`\`${name}\`: line ${line} is outside the gap case ${gap.file}`);
        }
      }
    }
    return problems.length === before;
  }

  /**
   * Checks that a rule reports exactly the expected lines of each proof case.
   *
   * @param {string} name - The counterpart rule
   * @param {string} rule - The rule that must report
   * @param {Entry} entry - The entry
   * @param {boolean} [alone] - `true` to lint with the options alone
   */
  async function checkProofs(name, rule, entry, alone = false) {
    for (const proof of entry.proof) {
      const reports = await lint(proof.file, entry.options, alone);
      if (proof.error) {
        if (!reports.some((report) => report.rule === SYNTAX_ERROR)) {
          problems.push(
            `\`${name}\`: ${proof.file} parses, and the decision expects a syntax error`,
          );
        }
        continue;
      }
      const actual = [...new Set(reports.filter((r) => r.rule === rule).map((r) => r.line))];
      const expected = [...proof.lines].sort((a, b) => a - b);
      if (actual.join() !== expected.join()) {
        problems.push(
          `\`${name}\`: \`${rule}\` reports ${linesText(actual)} of ${proof.file}, ` +
            `and the decision expects ${linesText(expected)}`,
        );
      }
    }
  }

  /**
   * Checks an entry answered by a rule: the rule exists, it is on, and it reports its cases.
   *
   * @param {string} name - The counterpart rule
   * @param {Entry} entry - The entry
   * @returns {Promise<boolean>} `false` when the installed Stylelint is older than the rule
   */
  async function checkAnswered(name, entry) {
    const { by } = entry;
    const isPluginRule = Boolean(by?.startsWith('sass/'));
    if (!by || (entry.state === 'core') === isPluginRule) {
      problems.push(
        entry.state === 'core'
          ? `\`${name}\`: a core entry names a core Stylelint rule in \`by\``
          : `\`${name}\`: a ${entry.state} entry names a \`sass/*\` rule in \`by\``,
      );
      return true;
    }
    if (entry.wraps) {
      if (!isPluginRule || !(entry.wraps in core)) {
        problems.push(
          `\`${name}\`: \`wraps\` names a core rule with a decision, on an entry that a \`sass/*\` rule answers`,
        );
        return true;
      }
      // The wrapper has no core rule to run on an older Stylelint.
      if (!installedCore.includes(entry.wraps)) return false;
    }
    if (!exists(by)) {
      // A core rule newer than the floor is absent from an older Stylelint.
      if (!isPluginRule && by in core) return false;
      problems.push(`\`${name}\`: \`${by}\` is not a rule of the plugin or of Stylelint`);
      return true;
    }
    const value = entry.options && by in entry.options ? entry.options[by] : recommendedRules[by];
    if (value === undefined || value === null) {
      problems.push(
        `\`${name}\`: \`${by}\` is off in recommended, and the decision gives no options`,
      );
      return true;
    }
    await checkProofs(name, by, entry);
    return true;
  }

  /**
   * Checks an excluded stylelint-scss rule. Each case shows why the rule has no place in the
   * indented syntax: the case is a syntax error, or the stylelint-scss rule reports valid Sass
   * on the listed lines.
   *
   * @param {string} name - The counterpart rule
   * @param {Entry} entry - The entry
   */
  async function checkExcludedCounterpart(name, entry) {
    for (const proof of entry.proof) {
      if (proof.error) {
        const reports = await lint(proof.file, entry.options);
        if (!reports.some((report) => report.rule === SYNTAX_ERROR)) {
          problems.push(
            `\`${name}\`: ${proof.file} parses, and the decision expects a syntax error`,
          );
        }
        continue;
      }
      if (proof.lines.length === 0) {
        problems.push(
          `\`${name}\`: an excluded entry shows a syntax error (\`error: true\`), ` +
            'or the lines that the stylelint-scss rule reports on the case',
        );
        continue;
      }
      const actual = await counterpartLines(proof.file, name, entry.options?.[`scss/${name}`]);
      const expected = [...proof.lines].sort((a, b) => a - b);
      if (actual.join() !== expected.join()) {
        problems.push(
          `\`${name}\`: \`scss/${name}\` reports ${linesText(actual)} of ${proof.file}, ` +
            `and the decision expects ${linesText(expected)}`,
        );
      }
    }
  }

  /**
   * Checks one entry of a source.
   *
   * @param {string} name - The counterpart rule
   * @param {Entry} entry - The entry
   * @param {string} source - `stylelint-scss` or `stylelint`
   */
  async function checkEntry(name, entry, source) {
    if (!wellFormed(name, entry)) return;
    if (entry.state === 'missing') {
      if (!Number.isInteger(entry.issue)) {
        problems.push(`\`${name}\`: a missing rule names its issue`);
      }
      if (source === 'stylelint-scss' && ruleNames.includes(`sass/${name}`)) {
        problems.push(`\`${name}\`: stale state, the plugin ships \`sass/${name}\``);
      }
      if (installedCore.includes(name) && (recommendedRules[name] ?? null) !== null) {
        problems.push(`\`${name}\`: stale state, recommended turns on the core rule \`${name}\``);
      }
    } else if (entry.state === 'excluded' && source === 'stylelint') {
      // A core rule is linted alone, to show what it does when a project turns it on.
      if (exists(name)) await checkProofs(name, name, entry, true);
    } else if (entry.state === 'excluded') {
      await checkExcludedCounterpart(name, entry);
    } else {
      const ran = await checkAnswered(name, entry);
      if (!ran || entry.state !== 'partial') return;
      if (!entry.gaps?.length) {
        problems.push(`\`${name}\`: a partial rule lists one gap case or more`);
      }
      for (const gap of entry.gaps ?? []) {
        const reports = await lint(gap.file, entry.options);
        if (reports.some((report) => report.rule === SYNTAX_ERROR)) {
          problems.push(`\`${name}\`: the gap case ${gap.file} is a syntax error`);
        }
        for (const line of gap.lines) {
          if (reports.some((report) => report.rule === entry.by && report.line === line)) {
            problems.push(
              `\`${name}\`: stale gap, \`${entry.by}\` now reports line ${line} of ${gap.file}`,
            );
          }
        }
      }
    }
  }

  // The rule lists.
  for (const name of scssRules) {
    if (!(name in scss)) problems.push(`undecided counterpart rule: \`${name}\``);
  }
  for (const name of Object.keys(scss)) {
    if (!scssRules.includes(name)) {
      problems.push(`stale decision: \`${name}\` is not a rule of the installed stylelint-scss`);
    }
  }
  for (const name of newerCore) {
    if (!(name in core)) problems.push(`undecided core rule: \`${name}\``);
  }
  for (const name of Object.keys(core)) {
    if (floor.rules.includes(name)) {
      problems.push(
        `stale decision: \`${name}\` is a core rule of Stylelint ${floor.version}, the floor`,
      );
    }
  }

  // The entries.
  for (const [name, entry] of Object.entries(scss)) {
    if (scssRules.includes(name)) await checkEntry(name, entry, 'stylelint-scss');
  }
  for (const [name, entry] of Object.entries(core)) {
    if (floor.rules.includes(name)) continue;
    if (!entry.added_in) problems.push(`\`${name}\`: a core entry names its Stylelint release`);
    if (entry.state === 'core') {
      const inPreset = name in recommendedRules;
      if (exists(name) && (entry.tier === 'recommended') !== inPreset) {
        problems.push(
          `\`${name}\`: the tier is recommended when the preset turns the rule on, else opt-in`,
        );
      }
      if (entry.by !== name) problems.push(`\`${name}\`: a core rule answers itself in \`by\``);
    }
    await checkEntry(name, entry, 'stylelint');
  }

  // The rules of the plugin that answer no counterpart rule.
  const answering = new Set(Object.values(scss).map((entry) => entry.by));
  for (const rule of ruleNames) {
    if (answering.has(rule)) continue;
    if (!(rule in own)) {
      problems.push(`unlisted rule: \`${rule}\` answers no counterpart rule and has no entry`);
      continue;
    }
    const entry = { state: 'covered', reason: 'Own rule.', ...own[rule] };
    if (wellFormed(rule, entry)) await checkProofs(rule, rule, entry);
  }
  for (const rule of Object.keys(own)) {
    if (!ruleNames.includes(rule)) {
      problems.push(`stale decision: \`${rule}\` is not a rule of the plugin`);
    } else if (answering.has(rule)) {
      problems.push(`stale decision: \`${rule}\` answers a counterpart rule, so its entry goes`);
    }
  }

  // The case files.
  const used = new Set(
    [scss, core, own]
      .flatMap((section) => Object.values(section))
      .flatMap((entry) => [...(entry.proof ?? []), ...(entry.gaps ?? [])])
      .map(({ file }) => file),
  );
  for (const file of readdirSync(casesDir).sort()) {
    if (!used.has(file)) problems.push(`unused case: no decision names parity/cases/${file}`);
  }

  /**
   * Builds the proof list of a row: every case of the entry, with all the reports on it.
   *
   * @param {Entry} entry - The entry
   * @param {boolean} [alone] - `true` to lint with the options alone
   * @returns {Promise<{ file: string, reported: string[] }[]>} The proof list
   */
  async function proofRows(entry, alone = false) {
    const files = [...(entry.proof ?? []), ...(entry.gaps ?? [])].map(({ file }) => file);
    const rows = [];
    for (const file of [...new Set(files)]) {
      const reports = existsSync(join(casesDir, file))
        ? await lint(file, entry.options, alone)
        : [];
      rows.push({
        file: `parity/cases/${file}`,
        reported: reports.map(({ line, rule }) => `${line}:${rule}`),
      });
    }
    return rows;
  }

  /**
   * Counts the entries of each state.
   *
   * @param {Entry[]} entries - The entries
   * @returns {Record<string, number>} The count of each state
   */
  const count = (entries) =>
    Object.fromEntries(
      STATES.map((state) => [state, entries.filter((entry) => entry.state === state).length]),
    );

  const rows = [];
  for (const name of Object.keys(scss).sort()) {
    const entry = scss[name];
    rows.push({
      name,
      purpose: entry.purpose,
      scss_config: scssConfigs.recommended.includes(name)
        ? 'recommended'
        : scssConfigs.standard.includes(name)
          ? 'standard'
          : null,
      state: entry.state,
      by: entry.by ?? null,
      reason: entry.reason,
      issue: entry.issue ?? null,
      ...(entry.options ? { options: entry.options } : {}),
      proof: await proofRows(entry),
      ...(entry.gaps ? { gaps: entry.gaps } : {}),
      stylelint_scss_rule_on_sass: entry.scss_on_sass ?? null,
      ...(entry.rank ? { value_rank: entry.rank } : {}),
    });
  }

  const coreRows = [];
  for (const name of Object.keys(core).sort()) {
    const entry = core[name];
    coreRows.push({
      name,
      added_in: entry.added_in,
      purpose: entry.purpose,
      state: entry.state,
      by: entry.by ?? null,
      tier: entry.tier ?? null,
      reason: entry.reason,
      issue: entry.issue ?? null,
      ...(entry.options ? { options: entry.options } : {}),
      proof: await proofRows(entry, entry.state === 'excluded'),
    });
  }

  const ownRows = [];
  for (const rule of ruleNames.filter((name) => !answering.has(name)).sort()) {
    const entry = own[rule] ?? {};
    ownRows.push({
      name: rule,
      purpose: entry.purpose ?? null,
      state: 'covered',
      by: rule,
      reason: 'No stylelint-scss rule has this name.',
      proof: await proofRows(entry),
    });
  }

  const data = {
    date: inputs.today,
    versions: inputs.versions,
    counts: {
      stylelint_scss: count(Object.values(scss)),
      core_since_17_8: count(Object.values(core)),
    },
    rows,
    only_in_stylelint_sass: ownRows,
    core_rules_added_since_17_8: coreRows,
  };
  // The date is the day the content last changed, so a new run of the same content is stable.
  if (inputs.previous) {
    const { date, ...before } = inputs.previous;
    if (JSON.stringify(before) === JSON.stringify({ ...data, date: undefined })) data.date = date;
  }
  return { problems, data };
}

/**
 * Escapes a cell of a Markdown table.
 *
 * @param {unknown} text - The cell content
 * @returns {string} The escaped text
 */
function cell(text) {
  return String(text ?? '').replace(/\|/g, '\\|');
}

/**
 * Names the answer of a row for the page.
 *
 * @param {{ state: string, by: string | null, issue: number | null }} row - The row
 * @returns {string} The rule in code style, the issue, or an empty cell
 */
function answer(row) {
  if (row.by) return `\`${row.by}\``;
  if (row.state === 'missing' && row.issue) return `#${row.issue}`;
  return '';
}

/**
 * Writes the page `docs/parity.md` from the data.
 *
 * @param {any} data - The data of `parity/parity.json`
 * @returns {string} The Markdown text, before formatting
 */
function markdown(data) {
  const { versions, counts } = data;
  const scssTotal = data.rows.length;
  const coreTotal = data.core_rules_added_since_17_8.length;
  const lines = [
    '# Parity with stylelint-scss',
    '',
    '<!-- Generated by `pnpm parity` from `parity/decisions.json`. Edit the decisions. -->',
    '<!-- markdownlint-disable MD013 -->',
    '',
    'Every rule of [stylelint-scss](https://github.com/stylelint-scss/stylelint-scss) has one',
    'answer in `stylelint-sass`. `pnpm check` proves each answer on a small `.sass` case in',
    '`parity/cases/`.',
    '',
    `Date of the last change: ${data.date}.`,
    '',
    '## States',
    '',
    '| State | Meaning |',
    '| --- | --- |',
    '| `covered` | A `sass/*` rule answers the counterpart rule. |',
    '| `core` | A core Stylelint rule answers it, in `recommended` or with documented options. |',
    '| `partial` | A rule answers part of it. The entry lists the gap. |',
    '| `missing` | The port is planned. The entry names its issue. |',
    '| `excluded` | The rule has no meaning in the indented syntax, or it reports valid Sass. |',
    '',
    '## Versions',
    '',
    ...Object.entries(versions).map(([name, version]) => `- ${name}: ${version}`),
    '',
    '## Counts',
    '',
    `| State | stylelint-scss rules (${scssTotal}) | Core rules since Stylelint 17.8 (${coreTotal}) |`,
    '| --- | ---: | ---: |',
    ...STATES.map(
      (state) =>
        `| ${state} | ${counts.stylelint_scss[state]} | ${counts.core_since_17_8[state]} |`,
    ),
    '',
    '## stylelint-scss rules',
    '',
    '"Config" names the scss config that turns the rule on: `stylelint-config-recommended-scss`',
    'or `stylelint-config-standard-scss`.',
    '',
    '| Rule | State | Answer | Config | Reason |',
    '| --- | --- | --- | --- | --- |',
    ...data.rows.map(
      (row) =>
        `| \`${row.name}\` | ${row.state} | ${answer(row)} | ${row.scss_config ?? ''} | ${cell(row.reason)} |`,
    ),
    '',
    '## Core rules added since Stylelint 17.8',
    '',
    'Stylelint 17.8 is the oldest supported release. "Tier" tells where a `core` rule is on.',
    '',
    '| Rule | Added in | State | Tier | Reason |',
    '| --- | --- | --- | --- | --- |',
    ...data.core_rules_added_since_17_8.map(
      (row) =>
        `| \`${row.name}\` | ${row.added_in} | ${row.state} | ${row.tier ?? ''} | ${cell(row.reason)} |`,
    ),
    '',
    '## Rules only in stylelint-sass',
    '',
    ...data.only_in_stylelint_sass.map((row) => `- \`${row.name}\`: ${row.purpose}`),
    '',
    '## How to change an answer',
    '',
    '1. Edit the entry of the rule in `parity/decisions.json`.',
    '2. Add or change its proof case in `parity/cases/`.',
    '3. Run `pnpm parity`, and commit the two generated files with the change.',
    '',
  ];
  return lines.join('\n');
}

/**
 * Renders the two generated files, formatted with the Prettier settings of the repository.
 *
 * @param {any} data - The data from {@link buildParity}
 * @param {string} root - The repository root
 * @returns {Promise<Record<string, string>>} The content of each file, by path
 *
 * @example
 * ```js
 * const files = await render(data, root);
 * Object.keys(files); // ['parity/parity.json', 'docs/parity.md']
 * ```
 */
export async function render(data, root) {
  const prettier = await import('prettier');
  const files = {
    'parity/parity.json': JSON.stringify(data),
    'docs/parity.md': markdown(data),
  };
  for (const [path, text] of Object.entries(files)) {
    const filepath = join(root, path);
    const options = await prettier.resolveConfig(filepath);
    files[path] = await prettier.format(text, { ...options, filepath });
  }
  return files;
}

/**
 * Lists the generated files whose committed content differs from the rendered one.
 *
 * @param {Record<string, string>} files - The files from {@link render}, by path
 * @param {Record<string, string | undefined>} committed - The committed content, by path
 * @returns {string[]} The paths that differ
 *
 * @example
 * ```js
 * staleFiles(await render(data, root), { 'docs/parity.md': '# old' });
 * // ['parity/parity.json', 'docs/parity.md']
 * ```
 */
export function staleFiles(files, committed) {
  return Object.keys(files).filter((path) => committed[path] !== files[path]);
}

/**
 * Describes one decision in a few words, for the report.
 *
 * @param {Entry} entry - The entry
 * @returns {string} The state and its answer
 */
function decisionText(entry) {
  if (entry.by) return `${entry.state}, \`${entry.by}\``;
  if (entry.issue) return `${entry.state}, #${entry.issue}`;
  return entry.state;
}

/**
 * Reports how another stylelint-scss differs from the decisions.
 *
 * @param {Record<string, Record<string, Entry>>} decisions - The parsed `decisions.json`
 * @param {{ version: string, rules: string[], notes: string }} other - The other release
 * @returns {string} A Markdown report. Its first line is the marker of the release
 *
 * @example
 * ```js
 * againstReport(decisions, { version: '7.7.0', rules, notes: '- Added: `new-rule` rule.' });
 * // '<!-- parity: stylelint-scss 7.7.0 -->\n## stylelint-scss 7.7.0\n...'
 * ```
 */
export function againstReport(decisions, other) {
  const scss = decisions['stylelint-scss'];
  const added = other.rules.filter((name) => !(name in scss));
  const removed = Object.keys(scss).filter((name) => !other.rules.includes(name));
  const list = (title, names) =>
    names.length ? [`${title}:`, '', ...names.map((name) => `- \`${name}\``)] : [`${title}: none.`];
  const noted = [];
  for (const line of other.notes.split('\n')) {
    const names = [...line.matchAll(/`([a-z0-9-]+)`/g)]
      .map((match) => match[1])
      .filter((name) => name in scss);
    if (names.length === 0) continue;
    const decided = [...new Set(names)]
      .map((name) => `\`${name}\` (${decisionText(scss[name])})`)
      .join(', ');
    // The line is text of another project. A fence longer than each run of backticks in the
    // line keeps it inert: no mention, no HTML, no link back to an issue.
    const quoted = line.replace(/^[-*]\s*/, '').trim();
    const longest = Math.max(2, ...[...quoted.matchAll(/`+/g)].map((run) => run[0].length));
    const fence = '`'.repeat(longest + 1);
    noted.push(`${fence}text`, quoted, fence, '', `Decision: ${decided}`, '');
  }
  return [
    `<!-- parity: stylelint-scss ${other.version} -->`,
    `## stylelint-scss ${other.version}`,
    '',
    ...list('New rules', added),
    '',
    ...list('Removed rules', removed),
    '',
    ...(noted.length
      ? ['Release notes that name a rule with a decision:', '', ...noted]
      : ['Release notes that name a rule with a decision: none.', '']),
    'A new rule gets an entry in `parity/decisions.json` with the state `missing` and its issue.',
    '',
  ].join('\n');
}

/**
 * Reads the value of a command line option.
 *
 * @param {string[]} args - The arguments
 * @param {string} name - The option, such as `--against`
 * @returns {string | undefined} The value, or `undefined` when the option is absent
 * @throws {Error} When the option has no value after it
 */
function option(args, name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}

/**
 * Runs the command line.
 *
 * @param {string[]} args - The arguments
 * @returns {Promise<number>} The exit code
 */
async function main(args) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const against = option(args, '--against');
  const notes = option(args, '--notes');
  const output = option(args, '--output');
  if (against) {
    const report = againstReport(readJson(join(root, 'parity/decisions.json')), {
      ...(await readCounterpart(resolve(against))),
      notes: notes ? readFileSync(notes, 'utf8') : '',
    });
    if (output) writeFileSync(output, report);
    else process.stdout.write(report);
    return 0;
  }
  const load = async (file) => (await import(pathToFileURL(join(root, 'dist', file)).href)).default;
  const plugin = await load('index.js');
  const { problems, data } = await buildParity(await readInputs(root), {
    stylelint: (await import('stylelint')).default,
    customSyntax: await load('syntax.js'),
    plugins: [join(root, 'dist/index.js')],
    ruleNames: plugin.map(({ ruleName }) => ruleName),
    recommendedRules: (await load('recommended.js')).rules,
  });
  for (const [path, text] of Object.entries(await render(data, root))) {
    writeFileSync(join(root, path), text);
  }
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stdout.write(
    `parity: ${data.rows.length} stylelint-scss rules, ${problems.length} problems\n`,
  );
  return problems.length ? 1 : 0;
}

// A path through a symlink names the same file, so the real path decides.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`parity: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
