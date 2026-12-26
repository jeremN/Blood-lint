// Records what ESLint reports for every case of its own rule tests, in test/cases/eslint.jsonl.br.
// usage: node test/extract-eslint.mjs [WORK]   WORK is a directory to download ESLint to, kept for the next time
// Another version: change COMMIT, run this, then `node test/conform.mjs --write-known` once the new differences are looked at.
import { mkdtempSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CASES, checkout, npmInstall, writePacked } from './cases.mjs';

const COMMIT = '5290c35d52d94dc10106ee2e987ffc35a2181e1c'; // 10.17.0 and what came until 2026-12-25

const work = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), 'bloodlint-cases-')));
const root = join(work, 'eslint');
if (checkout('https://github.com/eslint/eslint', COMMIT, root)) npmInstall(root, '--omit=dev');
// What the tests themselves need; Node finds it from the folder below.
npmInstall(work, '@typescript-eslint/parser@8.77.0', 'typescript@6.0.3', 'chai@4', 'sinon@21');

const require = createRequire(join(root, 'package.json'));
const testerPath = require.resolve('./lib/rule-tester/rule-tester');
require(testerPath);
const { Linter } = require('./lib/linter');
const rules = require('./lib/rules');
const linter = new Linter({ configType: 'flat' });
const lines = [];
const count = { files: 0, 'other parser': 0, 'helper plugin': 0, 'no rule': 0, fatal: 0 };
const problems = [];

/** Stands in for ESLint's RuleTester, and takes the cases instead of testing them. */
class Recorder {
	constructor(config = {}) {
		this.config = config;
	}
	run(name, rule, tests) {
		if (!rules.has(name)) return void count['no rule']++;
		for (const kind of ['valid', 'invalid']) for (const t of tests[kind]) this.record(name, kind, typeof t === 'string' ? { code: t } : t);
	}
	record(name, kind, t) {
		const base = this.config.languageOptions;
		const languageOptions = { ...base, ...t.languageOptions };
		const parserOptions = { ...base?.parserOptions, ...t.languageOptions?.parserOptions };
		const ts = /typescript-eslint/.test(languageOptions.parser?.meta?.name ?? '');
		if (languageOptions.parser && !ts) return void count['other parser']++;
		// These plugins only mark variables as used, for a comment in the code that names them.
		const plugins = { ...this.config.plugins, ...t.plugins };
		if (/eslint\s+[\w-]+\//.test(t.code) || Object.keys(plugins).some((p) => t.code.includes(`${p}/`))) return void count['helper plugin']++;
		if (Object.keys(parserOptions).length) languageOptions.parserOptions = parserOptions;
		const jsx = !!parserOptions.ecmaFeatures?.jsx;
		const filename = t.filename || (ts ? (jsx ? 't.tsx' : 't.ts') : 't.js');
		const options = t.options || [];
		const config = { files: ['**/*', '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'], languageOptions, linterOptions: { reportUnusedDisableDirectives: 0 }, rules: { [name]: [2, ...options] } };
		if (t.settings) config.settings = t.settings;
		if (Object.keys(plugins).length) config.plugins = plugins;
		let messages;
		try {
			messages = linter.verify(t.code, config, { filename });
		} catch (e) {
			return void problems.push(`${name}: ${String(e.message).split('\n')[0]}`);
		}
		if (messages.some((m) => m.fatal)) return void count.fatal++;
		const lo = {};
		for (const k of ['ecmaVersion', 'sourceType', 'globals']) if (languageOptions[k] !== undefined) lo[k] = languageOptions[k];
		if (parserOptions.ecmaFeatures) lo.ecmaFeatures = parserOptions.ecmaFeatures;
		const expect = messages.map(({ line, column, endLine, endColumn, message, fix }) => ({ line, column, endLine, endColumn, message, fix }));
		lines.push(JSON.stringify({ rule: name, kind, lang: ts ? 'ts' : 'js', jsx, filename, code: t.code, options, lo, settings: t.settings, expect }));
	}
	static setDefaultConfig() {}
}
for (const [path, module] of Object.entries(require.cache)) if (path === testerPath) module.exports = Recorder;
const index = require.resolve('./lib/rule-tester');
require(index);
require.cache[index].exports = { RuleTester: Recorder };

globalThis.describe = (_, f) => f();
globalThis.it = globalThis.before = globalThis.after = globalThis.beforeEach = globalThis.afterEach = () => {};
const dir = join(root, 'tests/lib/rules');
for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
	try {
		require(join(dir, f));
		count.files++;
	} catch (e) {
		problems.push(`${f}: ${String(e.message).split('\n')[0]}`);
	}
}
writePacked(join(CASES, 'eslint.jsonl.br'), `${lines.join('\n')}\n`);
console.log(`${lines.length} cases written; left out:`, count);
if (problems.length) {
	console.log(problems.slice(0, 40).join('\n'));
	process.exitCode = 1;
}
