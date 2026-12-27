import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintFiles, lintText } from '../lib/index.mjs';

const bin = fileURLToPath(new URL('../bin/bloodlint.cjs', import.meta.url));
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Makes a project directory from `{path: text}`. */
function project(files) {
	// The temporary directory is behind a link on macOS and may have a short name on Windows; reports have the real one.
	const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'bloodlint-test-')));
	dirs.push(dir);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), typeof text === 'string' ? text : JSON.stringify(text));
	}
	return dir;
}

function cli(cwd, args, input) {
	const r = spawnSync(process.execPath, [bin, ...args], { cwd, input, encoding: 'utf8' });
	return { code: r.status, out: r.stdout, err: r.stderr };
}

/** A path in a project, with `/` on every system. */
const inside = (dir, path) => relative(dir, path).replaceAll(sep, '/');
const messages = (r) => r.messages.map((m) => `${m.line}:${m.column} ${m.ruleId}`);
const local = `const local = { rules: { 'no-foo': {
	meta: { fixable: 'code' },
	create: (c) => ({ Identifier(node) { if (node.name === 'foo') c.report({ node, message: 'No foo.', fix: (f) => f.replaceText(node, 'bar') }) } }),
} } };\n`;
let eslint = false;
try {
	createRequire(import.meta.url).resolve('eslint');
	eslint = true;
} catch {}
const withEslint = { skip: !eslint && 'eslint is not installed' };

test('exit codes and the unix format', () => {
	const dir = project({ '.bloodlintrc.json': { rules: { 'no-var': 'error', eqeqeq: 'warn' } }, 'a.js': 'var a = 1;\n', 'b.js': 'a == b;\n', 'c.js': 'a;\n' });
	assert.deepEqual([cli(dir, ['a.js']).code, cli(dir, ['b.js']).code, cli(dir, ['c.js']).code, cli(dir, ['nope.js']).code], [1, 0, 0, 2]);
	assert.equal(cli(dir, ['b.js', '--max-warnings', '0']).code, 1);
	assert.match(cli(dir, ['-f', 'unix', 'a.js']).out, /a\.js:1:1: Unexpected var, use let or const instead\. Replace var with let or const \[Error\/no-var\]/);
	// One line per problem, even when the advice quotes several lines.
	const keys = cli(project({ 'c.json': { rules: { 'sort-keys': 'error' } }, 'a.js': 'export default {\n\tb: 1,\n\ta: 2,\n};\n' }), ['-c', 'c.json', '-f', 'unix', 'a.js']).out;
	assert.match(keys, /^[^\n]* Replace `b: 1, a: 2` with `a: 2, b: 1`[^\n]* \[Error\/sort-keys\]\n/);
});

test('a configuration written in JavaScript applies to files, text and other directories', async () => {
	const dir = project({
		'eslint.config.mjs': `export default [{ files: ['src/**/*.js'], rules: { 'no-debugger': 'error' } }, { ignores: ['src/gen/**'] }];`,
		'src/a.js': 'debugger;\n', 'src/gen/b.js': 'debugger;\n', 'other.js': 'debugger;\n',
	});
	const results = await lintFiles('.', { cwd: dir });
	assert.deepEqual(results.filter((r) => r.messages.length).map((r) => inside(dir, r.filePath)), ['src/a.js']);
	assert.deepEqual(messages(await lintText('debugger;', { cwd: dir, filePath: 'src/x.js' })), ['1:1 no-debugger']);
	assert.equal(cli(join(dir, 'src'), ['a.js']).code, 1);
});

test('paths are taken and given as the system writes them', async () => {
	const dir = project({ 'conf/base.json': { rules: { 'no-debugger': 'error' } }, 'conf/main.json': { extends: './base.json' }, 'src/a.js': 'debugger;\n', 'src/b.js': '' });
	const file = join(dir, 'src', 'a.js');
	for (const config of [join('conf', 'main.json'), join(dir, 'conf', 'main.json')]) {
		for (const path of [join('src', 'a.js'), `.${sep}${join('src', 'a.js')}`, 'src/a.js', file]) {
			const r = await lintFiles(path, { cwd: dir, args: ['-c', config] });
			assert.deepEqual(r.map((x) => [x.filePath, messages(x).join()]), [[file, '1:1 no-debugger']]);
		}
		assert.deepEqual((await lintFiles(join(dir, 'src'), { cwd: dir, args: ['-c', config] })).map((x) => x.filePath), [file, join(dir, 'src', 'b.js')]);
		assert.equal((await lintText('debugger;', { cwd: join(dir, 'src'), filePath: join('..', 'src', 'x.js'), config: { rules: { 'no-debugger': 2 } } })).filePath, join(dir, 'src', 'x.js'));
	}
	assert.match(cli(join(dir, 'conf'), ['-c', 'main.json', '-f', 'unix', '../src']).out, /a\.js:1:1: .*no-debugger/);
});

test('a configuration in oxlint\'s format extends others the way oxlint does', async () => {
	const dir = project({
		'base.json': { env: { browser: true }, globals: { mine: 'readonly' }, rules: { 'no-undef': 'error', eqeqeq: ['error', 'smart'], 'react/no-children-prop': 'error' } },
		'.oxlintrc.json': {
			extends: ['./base.json'], categories: { perf: 'warn' }, rules: { eqeqeq: 'error', 'react/no-danger': 'error' },
			overrides: [{ files: ['b.jsx'], plugins: ['react'], rules: { 'react/no-danger': 'warn' } }],
		},
		'a.jsx': 'window;\nmine;\nif (null == null) debugger;\n',
		'b.jsx': 'export default <p children="a" dangerouslySetInnerHTML={0} />;\n',
	});
	const [a, b] = await lintFiles(['a.jsx', 'b.jsx'], { cwd: dir });
	assert.deepEqual(messages(a), ['1:1 no-undef', '1:1 no-unused-expressions', '2:1 no-undef', '2:1 no-unused-expressions', '3:5 no-constant-binary-expression', '3:5 no-constant-condition', '3:10 eqeqeq', '3:19 no-debugger']);
	assert.deepEqual(messages(b), ['1:16 react/no-danger-with-children', '1:19 react/no-children-prop', '1:32 react/no-danger']);
});

test('minified files are left out in oxlint\'s format', async () => {
	const files = { 'a.min.js': 'debugger;\n', 'a.min/b.js': 'debugger;\n', 'c-min.js': 'debugger;\n' };
	const linted = async (config) => {
		const dir = project({ ...config, ...files });
		return (await lintFiles(['.', 'a.min.js'], { cwd: dir })).map((r) => inside(dir, r.filePath)).filter((f) => !f.includes('config'));
	};
	assert.deepEqual(await linted({ '.oxlintrc.json': {} }), ['a.min/b.js']);
	assert.deepEqual([...new Set(await linted({ 'eslint.config.mjs': 'export default [];' }))].sort(), ['a.min.js', 'a.min/b.js', 'c-min.js']);
});

test('text can be linted and fixed with a configuration given as an object', async () => {
	const config = { rules: { 'no-useless-rename': 'error', eqeqeq: 'error' } };
	const r = await lintText('let { a: a } = c;\nif (a == b) a = 2;\n', { config });
	assert.deepEqual(messages(r), ['1:7 no-useless-rename', '2:7 eqeqeq']);
	const fixed = await lintText('let { a: a } = c;\nif (a == b) a = 2;\n', { config, fix: true });
	assert.equal(fixed.output, 'let { a } = c;\nif (a == b) a = 2;\n');
	assert.deepEqual(messages(fixed), ['2:7 eqeqeq']);
});

test('--fix writes files and reports what is left', () => {
	const dir = project({ '.bloodlintrc.json': { rules: { 'no-useless-rename': 'error', 'no-empty': 'error' } }, 'a.js': 'let { a: a } = b;\nif (a) {}\n' });
	const r = cli(dir, ['--fix', '-f', 'json', 'a.js']);
	assert.equal(readFileSync(join(dir, 'a.js'), 'utf8'), 'let { a } = b;\nif (a) {}\n');
	assert.deepEqual(messages(JSON.parse(r.out)[0]), ['2:8 no-empty']);
});

test('rules that only exist in JavaScript run in the project\'s ESLint', withEslint, async () => {
	const dir = project({
		'eslint.config.mjs': `${local}export default [{ plugins: { local }, rules: { 'local/no-foo': 'error', 'no-var': 'error', eqeqeq: 'error' } }];`,
		'a.js': 'let bar;\nvar x = foo;\nx == 1;\n',
	});
	const [r] = await lintFiles('a.js', { cwd: dir });
	assert.deepEqual(messages(r), ['2:1 no-var', '2:9 local/no-foo', '3:3 eqeqeq']);
	assert.deepEqual(messages(await lintText('\nfoo;', { cwd: dir, filePath: 'b.js' })), ['2:1 local/no-foo']);
	assert.equal((await lintText('var a = foo;', { cwd: dir, filePath: 'b.js', fix: true })).output, 'let a = bar;');
	const fixed = cli(dir, ['--fix', '-f', 'json', '--', 'a.js']);
	assert.equal(readFileSync(join(dir, 'a.js'), 'utf8'), 'let bar;\nlet x = bar;\nx == 1;\n');
	assert.deepEqual(messages(JSON.parse(fixed.out)[0]), ['3:3 eqeqeq']);
});

test('comments naming rules from both sides are neither unknown nor unused', withEslint, async () => {
	const dir = project({
		'eslint.config.mjs': `${local}export default [{ linterOptions: { reportUnusedDisableDirectives: 'error' }, plugins: { local }, rules: { 'local/no-foo': 'error', 'no-var': 'error' } }];`,
		'a.js': '// eslint-disable-next-line local/no-foo\nfoo;\n// eslint-disable-next-line no-var\nvar a;\n// eslint-disable-next-line nope\na;\n',
	});
	const [r] = await lintFiles('a.js', { cwd: dir });
	assert.deepEqual(r.messages.map((m) => m.message), ["Definition for rule 'nope' was not found."]);
});

test('reports what ESLint reports for its own rules', withEslint, async () => {
	const { ESLint } = createRequire(import.meta.url)('eslint');
	const rules = { 'no-var': 2, eqeqeq: 1, 'no-unused-vars': 2, 'no-undef': 2, quotes: [2, 'single'], semi: 2, indent: 2, 'prefer-const': 2 };
	const code = '/* global g:nope */\nvar a = "é";\nlet 𝒳 = a == b\n  if (𝒳) { g }\n/* eslint semi: 0 */ // eslint-disable-line\nfoo()\n';
	const dir = project({ 'eslint.config.mjs': `export default [{ rules: ${JSON.stringify(rules)} }];`, 'a.js': code });
	const [want] = await new ESLint({ cwd: dir }).lintFiles(['a.js']);
	const [got] = await lintFiles('a.js', { cwd: dir });
	const plain = (ms) => ms.map((m) => [m.line, m.column, m.endLine, m.endColumn, m.ruleId, m.severity, m.message, m.fix?.range, m.fix?.text]);
	assert.deepEqual(plain(got.messages), plain(want.messages));
});

test('each file uses the configuration nearest to it', withEslint, async () => {
	const native = (rule) => ({ categories: { correctness: 'off' }, rules: { [rule]: 'error' } });
	const code = 'var a = foo;\ndebugger;\n';
	const files = { 'a.js': code, 'p/a.js': code, 'p/q/a.js': code, 'r/a.js': code, 'gen/a.js': code };
	const all = async (dir, paths = '.') => Object.fromEntries((await lintFiles(paths, { cwd: dir })).map((r) => [inside(dir, r.filePath), r.messages.map((m) => m.ruleId).join()]));

	const json = project({ ...files, '.oxlintrc.json': { ...native('no-var'), ignorePatterns: ['gen'] }, 'p/.oxlintrc.json': native('no-debugger'), 'gen/.oxlintrc.json': native('no-debugger') });
	assert.deepEqual(await all(json), { 'a.js': 'no-var', 'p/a.js': 'no-debugger', 'p/q/a.js': 'no-debugger', 'r/a.js': 'no-var' });
	assert.deepEqual(await all(json, 'p/q'), { 'p/q/a.js': 'no-debugger' });
	assert.equal(messages(await lintText(code, { cwd: json, filePath: 'p/x.js' })).join(), '2:1 no-debugger');
	assert.equal(JSON.parse(cli(join(json, 'r'), ['-f', 'json', '../p/a.js']).out)[0].messages[0].ruleId, 'no-debugger');

	const flat = project({
		...files, 'eslint.config.mjs': `export default [{ ignores: ['gen/'] }, { rules: { 'no-var': 'error' } }];`, 'gen/eslint.config.mjs': `throw new Error('not read')`,
		'p/eslint.config.mjs': `${local}export default [{ plugins: { local }, rules: { 'local/no-foo': 'error', 'no-debugger': 'error' } }];`,
	});
	assert.deepEqual(await all(flat, ['a.js', 'p', 'r']), { 'a.js': 'no-var', 'p/eslint.config.mjs': '', 'p/a.js': 'local/no-foo,no-debugger', 'p/q/a.js': 'local/no-foo,no-debugger', 'r/a.js': 'no-var' });
	const bare = project({ 'p/a.js': code, 'p/eslint.config.mjs': `export default [{ rules: { 'no-debugger': 'error' } }];` });
	assert.deepEqual(await all(bare, 'p/a.js'), { 'p/a.js': 'no-debugger' });
});

test('jsPlugins of an .oxlintrc.json run in ESLint', withEslint, async () => {
	const dir = project({
		'.oxlintrc.json': `{ // comment
			"jsPlugins": ["./plugin.mjs", { "name": "other", "specifier": "eslint-plugin-thing" }], "categories": { "correctness": "off" },
			"rules": { "mine/no-foo": "deny", "no-var": "error" }, "overrides": [{ "files": ["*.test.js"], "rules": { "mine/no-foo": "allow", "other/no-foo": ["warn"] } }] }`,
		'plugin.mjs': `${local}export default { meta: { name: 'eslint-plugin-mine' }, ...local };`,
		'node_modules/eslint-plugin-thing/package.json': { name: 'eslint-plugin-thing', main: 'i.js' },
		'node_modules/eslint-plugin-thing/i.js': `${local}module.exports = local;`,
		'a.js': 'var foo;\n', 'a.test.js': 'var foo;\n',
	});
	const r = await lintFiles(['a.js', 'a.test.js'], { cwd: dir });
	assert.deepEqual(r.map(messages), [['1:1 no-var', '1:5 mine/no-foo'], ['1:1 no-var', '1:5 other/no-foo']]);
	assert.deepEqual(r.map((x) => [x.errorCount, x.warningCount]), [[2, 0], [1, 1]]);
	assert.equal(cli(dir, ['a.js']).err, '');
});

let typescript = false;
try {
	createRequire(import.meta.url).resolve('typescript-eslint');
	typescript = true;
} catch {}

test('--type-aware runs the rules that need types', { skip: !typescript && 'typescript-eslint is not installed' }, async () => {
	const dir = project({
		'.oxlintrc.json': { categories: { correctness: 'off' }, rules: { 'typescript/no-floating-promises': 'error', 'no-debugger': 'error' } },
		'tsconfig.json': { compilerOptions: { strict: true, types: [] }, include: ['*.ts'] },
		'a.ts': 'const f = async () => 1;\nf();\ndebugger;\n',
	});
	assert.deepEqual(messages((await lintFiles('a.ts', { cwd: dir, args: ['--type-aware'] }))[0]), ['2:1 @typescript-eslint/no-floating-promises', '3:1 no-debugger']);
	assert.deepEqual(messages((await lintFiles('a.ts', { cwd: dir }))[0]), ['3:1 no-debugger']);
});

let compiler = false;
try {
	createRequire(import.meta.url).resolve('eslint-plugin-react-hooks');
	compiler = true;
} catch {}

test('the React Compiler\'s rules run in ESLint', { skip: !compiler && 'eslint-plugin-react-hooks is not installed' }, async () => {
	const code = 'import { useState } from "react";\nexport function C() {\n\tconst [n, set] = useState(0);\n\tset(1);\n\treturn <p>{n}</p>;\n}\n';
	const off = { correctness: 'off' };
	const named = project({ '.oxlintrc.json': { plugins: ['react'], categories: off, rules: { 'react/set-state-in-render': 'error' } }, 'a.jsx': code });
	assert.deepEqual(messages((await lintFiles('a.jsx', { cwd: named }))[0]), ['4:2 react-hooks/set-state-in-render']);
	const all = project({ '.oxlintrc.json': { plugins: ['react'] }, 'a.jsx': code });
	assert.deepEqual(messages((await lintFiles('a.jsx', { cwd: all, args: ['--react-compiler'] }))[0]), ['4:2 react-hooks/set-state-in-render']);
	assert.deepEqual(messages((await lintFiles('a.jsx', { cwd: all }))[0]), []);
});

test('a component\'s markup and its other script use what a script declares', async () => {
	const rules = { 'no-unused-vars': 'error', 'no-undef': 'error', 'prefer-const': 'error' };
	const files = {
		'A.svelte': `<script module lang="ts">
export type Kind = 'a' | 'b';
const shared = 1;
</script>
<script lang="ts">
import Icon from './Icon.svelte';
import { page } from './stores';
let { kind }: { kind: Kind } = $props();
let unused = shared;
let title = $page.title;
missing();
</script>
<Icon {kind} bind:title />
`,
		'B.vue': '<script setup>\nimport Foo from "./Foo.vue";\nconst bar = 1, baz = 2;\n</script>\n<template><Foo :a="bar" /></template>\n',
		'c.svelte.ts': 'export const n = $state(0);\n$other();\n',
	};
	const found = async (config) => {
		const dir = project({ ...config, ...files });
		return Object.fromEntries((await lintFiles(['A.svelte', 'B.vue', 'c.svelte.ts'], { cwd: dir })).map((r) => [inside(dir, r.filePath), messages(r).join()]));
	};
	const flat = `export default [{ files: ['**/*.{svelte,vue,ts}'], languageOptions: { parser: { meta: { name: 'svelte-eslint-parser' } } }, rules: ${JSON.stringify(rules)} }];`;
	assert.deepEqual(await found({ 'eslint.config.mjs': flat }), { 'A.svelte': '9:5 no-unused-vars,11:1 no-undef', 'B.vue': '3:16 no-unused-vars', 'c.svelte.ts': '2:1 no-undef' });
	// oxlint reads each script alone.
	assert.deepEqual(await found({ '.oxlintrc.json': { categories: { correctness: 'off' }, rules } }), {
		'A.svelte': '8:32 no-undef,9:14 no-undef,10:13 no-undef,11:1 no-undef', 'B.vue': '', 'c.svelte.ts': '1:18 no-undef,2:1 no-undef',
	});
});

test('a mistake in the setup ends with exit code 2 and says why', () => {
	const dir = project({ 'eslint.config.mjs': 'export default [{ files: [() => true] }];', 'a.js': '' });
	const r = cli(dir, ['a.js']);
	assert.equal(r.code, 2);
	assert.match(r.err, /^bloodlint: .*function/);
});

test('a program that this machine cannot run says why', { skip: process.platform === 'win32' && 'it needs a shell script' }, async () => {
	const dir = project({ '.bloodlintrc.json': {}, 'a.js': '', broken: '#!/bin/sh\nkill -ILL $$\n' });
	chmodSync(join(dir, 'broken'), 0o755);
	const before = process.env.BLOODLINT_BINARY;
	process.env.BLOODLINT_BINARY = join(dir, 'broken');
	try {
		await assert.rejects(lintFiles('a.js', { cwd: dir }), /processor is too old/);
	} finally {
		if (before === undefined) delete process.env.BLOODLINT_BINARY;
		else process.env.BLOODLINT_BINARY = before;
	}
});

test('runes are defined where Svelte\'s parser reads the file', async () => {
	const dir = project({
		'eslint.config.mjs': `export default [{ rules: { 'no-undef': 'error' } },
			{ files: ['**/*.svelte.js'], languageOptions: { parser: { meta: { name: 'svelte-eslint-parser' } } } }];\n`,
		'a.svelte.js': '$state(0);\nother();\n', 'b.js': '$state(0);\n',
	});
	const found = (await lintFiles(['a.svelte.js', 'b.js'], { cwd: dir })).map((r) => messages(r).join());
	assert.deepEqual(found, ['2:1 no-undef', '1:1 no-undef']);
});

test('the cache gives what a run without it gives', () => {
	const dir = project({
		'.oxlintrc.json': { plugins: ['import'], rules: { 'no-debugger': 'error', 'import/named': 'error' } },
		'a.js': "import { x } from './b.js';\nx();\n", 'b.js': 'export const x = () => 1;\n', 'c.js': 'debugger;\n',
	});
	const same = (...args) => {
		const [plain, first, again] = [cli(dir, ['-f', 'json', ...args]), cli(dir, ['--cache', '-f', 'json', ...args]), cli(dir, ['--cache', '-f', 'json', ...args])];
		assert.deepEqual(first, plain);
		assert.deepEqual(again, plain);
		return JSON.parse(plain.out).map((r) => r.messages.length);
	};
	assert.deepEqual(same(), [0, 0, 1]);
	// The file itself doesn't change, but what it imports does.
	writeFileSync(join(dir, 'b.js'), 'export const y = () => 1;\n');
	assert.deepEqual(same(), [1, 0, 1]);
	assert.deepEqual(same('-A', 'no-debugger'), [1, 0, 0]);
	assert.deepEqual(same('--quiet'), [1, 0, 1]);
	writeFileSync(join(dir, 'c.js'), 'debugger; debugger;\n');
	assert.deepEqual(same(), [1, 0, 2]);
	const at = join(dir, '.bloodlintcache');
	const good = readFileSync(at);
	for (const bad of [good.subarray(0, 50), good.subarray(0, 7), Buffer.concat([good, good]), Buffer.from('no cache')]) {
		writeFileSync(at, bad);
		assert.deepEqual(same(), [1, 0, 2]);
	}
	rmSync(join(dir, 'c.js'));
	assert.deepEqual(same(), [1, 0]);
});

test('--fix works with a cache, and a cache can be elsewhere', () => {
	const dir = project({ '.bloodlintrc.json': { rules: { 'prefer-const': 'error' } }, 'a.js': 'let a = 1; f(a);\n', 'sub/x': '' });
	const args = ['--cache', '--cache-location', 'sub', 'a.js'];
	assert.equal(cli(dir, args).code, 1);
	assert.equal(cli(dir, args).code, 1);
	assert.equal(cli(dir, ['--fix', ...args]).code, 0);
	assert.equal(readFileSync(join(dir, 'a.js'), 'utf8'), 'const a = 1; f(a);\n');
	assert.equal(cli(dir, args).code, 0);
	assert.ok(readFileSync(join(dir, 'sub/.bloodlintcache')).length > 24);
});

test('a configuration with mistakes stops the run and says what they are', () => {
	const rules = { eqeqeq: ['error', 'alwayz'], 'max-lines': ['error', { mx: 1 }], 'no-var': 'eror', 'no-debugger': 'error' };
	const dir = project({ 'a.js': 'debugger;\n', 'sub/a.js': '' });
	for (const [name, text] of [['.bloodlintrc.json', { rules }], ['.oxlintrc.json', { overrides: [{ files: ['*.ts'], rules }] }], ['.eslintrc.json', { rules }], ['eslint.config.mjs', `export default [{ rules: ${JSON.stringify(rules)} }];`]]) {
		writeFileSync(join(dir, name), typeof text === 'string' ? text : JSON.stringify(text));
		const r = cli(dir, ['a.js']);
		assert.equal(r.code, 2, name);
		assert.equal(r.out, '');
		assert.ok(r.err.startsWith(`bloodlint: the configuration in ${join(dir, name)} has mistakes:\n`), r.err);
		assert.match(r.err, /The rule "no-var" has the level "eror"/);
		// ESLint gets to the options once the levels are right.
		if (name.includes('eslint')) {
			writeFileSync(join(dir, name), readFileSync(join(dir, name), 'utf8').replace('eror', 'error'));
			r.err = cli(dir, ['a.js']).err;
		}
		assert.match(r.err, /The rule "eqeqeq" has wrong options:\n\tValue "alwayz" should be one of "always", "smart"/);
		assert.match(r.err, /The rule "max-lines" has wrong options:\n[^]*Unexpected property "mx"\. Expected properties: "max", /);
		rmSync(join(dir, name));
	}
});

test('a comment with wrong options is reported, and the configuration stays', () => {
	const dir = project({ '.eslintrc.json': { rules: { eqeqeq: ['error', 'smart'] } }, 'a.js': '/* eslint eqeqeq: ["error", "alwayz"] */\na == b;\na == null;\n' });
	const [{ messages: found }] = JSON.parse(cli(dir, ['-f', 'json', 'a.js']).out);
	assert.deepEqual(found.map((m) => `${m.line} ${m.ruleId}`), ['1 eqeqeq', '2 eqeqeq']);
	assert.match(found[0].message, /^Inline configuration for rule "eqeqeq" is invalid:\n\tValue "alwayz" should be equal to one of the allowed values\.\n/);
});

/** Links `{path: target}`, a target relative to the project; `false` where this user may not make links. */
function link(dir, links) {
	try {
		for (const [path, target] of Object.entries(links)) symlinkSync(relative(dirname(join(dir, path)), join(dir, target)), join(dir, path), /\.\w+$/.test(path) ? 'file' : 'dir');
		return true;
	} catch (e) {
		if (e.code === 'EPERM') return false;
		throw e;
	}
}
const found = (dir, ...args) => cli(dir, ['-f', 'unix', ...args]).out.split('\n').filter((l) => l.includes('no-debugger')).map((l) => inside(dir, l.replace(/:\d+:\d+: .*/, ''))).sort();

test('links are followed as in the tool whose configuration it is', (t) => {
	const files = { 'app/src/a.js': 'debugger;\n', 'lib/b.js': 'debugger;\n', 'lib/deep/c.js': 'debugger;\n', 'app/node_modules/x.txt': '' };
	const links = { 'app/src/lib': 'lib', 'app/src/one.js': 'lib/b.js', 'app/src/up': 'app', 'app/src/gone.js': 'app/nowhere.js', 'app/node_modules/lib': 'lib' };
	const ox = project({ ...files, 'app/.oxlintrc.json': { rules: { 'no-debugger': 'error' } } });
	if (!link(ox, links)) return t.skip('this user may not make links');
	const app = join(ox, 'app');
	const all = ['src/a.js', 'src/lib/b.js', 'src/lib/deep/c.js', 'src/one.js'];
	assert.deepEqual(found(app), all);
	assert.deepEqual(found(app, 'src/lib'), all.slice(1, 3));
	assert.deepEqual(found(join(app, 'src'), '.'), ['a.js', 'lib/b.js', 'lib/deep/c.js', 'one.js', ...all.map((p) => `up/${p}`)].sort());
	const es = project({ ...files, 'app/.eslintrc.json': { root: true, rules: { 'no-debugger': 'error' } } });
	link(es, links);
	assert.deepEqual(found(join(es, 'app')), ['src/a.js', 'src/one.js']);
	assert.deepEqual(found(join(es, 'app'), 'src/lib'), all.slice(1, 3));
});

test('--fix through several links leaves a file whole', (t) => {
	const dir = project({ '.oxlintrc.json': { rules: { eqeqeq: 'error' } }, 'src/a.js': 'f(typeof b == "x");\n'.repeat(500) });
	if (!link(dir, { one: 'src', two: 'src', 'src/b.js': 'src/a.js' })) return t.skip('this user may not make links');
	assert.equal(cli(dir, ['--fix']).code, 0);
	assert.equal(readFileSync(join(dir, 'src/a.js'), 'utf8'), 'f(typeof b === "x");\n'.repeat(500));
	assert.ok(lstatSync(join(dir, 'src/b.js')).isSymbolicLink());
});

test('a file named twice is linted once, and Git\'s ignored directories stay out in oxlint\'s format', () => {
	const files = { 'src/a.js': 'debugger;\n', 'out/b.js': 'debugger;\n', 'out/in/c.js': 'debugger;\n', '.gitignore': 'out/\n' };
	const dir = project({ ...files, '.oxlintrc.json': { rules: { 'no-debugger': 'error' } } });
	assert.deepEqual(found(dir, 'src', 'src/a.js', join(dir, 'src')), ['src/a.js']);
	assert.deepEqual(found(dir, 'out', 'out/in', 'src'), ['src/a.js']);
	assert.deepEqual(found(dir, 'out/b.js'), ['out/b.js']);
	assert.deepEqual(found(dir, '--no-ignore', 'out/in'), ['out/in/c.js']);
	assert.deepEqual(found(project({ ...files, '.eslintrc.json': { root: true, rules: { 'no-debugger': 'error' } } }), 'out/in'), ['out/in/c.js']);
});

test('--changed lints what Git says changed', () => {
	const dir = project({
		'.oxlintrc.json': { rules: { 'no-debugger': 'error' }, ignorePatterns: ['gen'] }, '.gitignore': 'out\n', 'lib/é b.js': 'debugger;\n',
		'app/old.js': 'debugger;\n', 'app/edited.js': 'debugger;\n', 'app/staged.js': 'debugger;\n', 'app/gone.js': 'debugger;\n', 'gen/g.js': 'debugger;\n',
	});
	const git = (...args) => {
		const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
		assert.equal(r.status, 0, r.stderr);
	};
	const edit = (...paths) => paths.forEach((p) => writeFileSync(join(dir, p), 'debugger;\n// changed\n'));
	const nowhere = cli(project({ 'a.js': '' }), ['--changed']);
	assert.equal(nowhere.code, 2);
	assert.match(nowhere.err, /--changed: .*not a git repository/);
	git('init', '-q', '-b', 'main');
	// Before the first commit, everything is new.
	assert.equal(found(dir, '--changed').length, 5);
	git('add', '.');
	git('commit', '-qm', 'one');
	assert.deepEqual(cli(dir, ['--changed']), { code: 0, out: '', err: '' });
	edit('app/edited.js', 'app/staged.js', 'app/new.js', 'gen/g.js', 'lib/é b.js');
	mkdirSync(join(dir, 'out'));
	edit('out/o.js');
	rmSync(join(dir, 'app/gone.js'));
	git('add', 'app/staged.js');
	const changed = ['app/edited.js', 'app/new.js', 'app/staged.js', 'lib/é b.js'];
	assert.deepEqual(found(dir, '--changed'), changed);
	assert.deepEqual(found(dir, '--changed', 'app', 'app/old.js'), changed.slice(0, 3));
	assert.deepEqual(found(join(dir, 'app'), '--changed'), ['edited.js', 'new.js', 'staged.js']);
	// A branch also has what was committed on it, but not what the other one got since.
	git('checkout', '-qb', 'topic');
	git('add', '.');
	git('commit', '-qm', 'two');
	git('checkout', '-q', 'main');
	edit('app/old.js');
	git('commit', '-qam', 'three');
	git('checkout', '-q', 'topic');
	edit('app/newer.js');
	assert.deepEqual(found(dir, '--changed'), ['app/newer.js']);
	assert.deepEqual(found(dir, '--changed=main'), [...changed.slice(0, 2), 'app/newer.js', ...changed.slice(2)].sort());
	for (const [ref, says] of [['nope', /--changed: .*nope/], ['', /needs a branch or commit/], ['--output=x', /needs a branch or commit/]]) {
		const r = cli(dir, [`--changed=${ref}`]);
		assert.equal(r.code, 2);
		assert.match(r.err, says);
	}
	if (link(dir, { 'app/lib': 'lib' })) {
		writeFileSync(join(dir, 'lib/é b.js'), 'debugger;\n// again\n');
		assert.ok(found(dir, '--changed').includes('app/lib/é b.js'));
	}
});

test("a plugin's rule takes what the plugin says", () => {
	const config = (options) => `const plugin = { rules: { 'rules-of-hooks': { meta: { schema: [{ enum: ['mine', 'yours'] }] }, create: () => ({}) } } };
		export default [{ plugins: { 'react-hooks': plugin }, rules: { 'react-hooks/rules-of-hooks': ['error', ${options}] } }];`;
	const dir = project({ 'eslint.config.mjs': config("'mine'"), 'a.js': 'f();\n' });
	assert.deepEqual(cli(dir, ['a.js']), { code: 0, out: '', err: '' });
	writeFileSync(join(dir, 'eslint.config.mjs'), config("'theirs'"));
	const r = cli(dir, ['a.js']);
	assert.equal(r.code, 2);
	// JSON has no Infinity, so nobody checks these here.
	writeFileSync(join(dir, 'eslint.config.mjs'), config("'theirs'").replace('meta: {', 'meta: { defaultOptions: [Infinity],'));
	assert.equal(cli(dir, ['a.js']).code, 0);
	assert.match(r.err, /The rule "react-hooks\/rules-of-hooks" has wrong options:\n\tValue "theirs" should be one of "mine", "yours"\./);
});

test('Windows finds a project by any spelling of its path', { skip: process.platform !== 'win32' && 'only there' }, () => {
	const dir = project({ '.oxlintrc.json': { plugins: ['import'], rules: { 'import/named': 'error' } }, 'a.js': "import { x } from './b.js';\nx();\n", 'b.js': 'export const y = 1;\n' });
	for (const at of [dir, dir.toUpperCase(), dir.toLowerCase()]) assert.match(cli(at, ['-f', 'unix', 'a.js']).out, /import\/named/, at);
});

test('without a configuration, one further down still counts', () => {
	const dir = project({ 'a.js': 'debugger;\n', 'sub/b.js': 'var a;\n' });
	assert.match(cli(dir, ['-f', 'unix']).out, /a\.js:1:1.*no-debugger/);
	writeFileSync(join(dir, 'sub/eslint.config.mjs'), "export default [{ rules: { 'no-var': 'error' } }];");
	const r = cli(dir, ['-f', 'unix']);
	assert.match(r.out, /b\.js:1:1.*no-var/);
	assert.equal(r.code, 1);
	assert.match(cli(dir, ['--stdin-filename', 'x.js', '-f', 'unix'], 'debugger;').out, /x\.js:1:1.*no-debugger/);
	assert.match(cli(dir, ['--no-config', '--stdin-filename', 'x.js', '-f', 'unix'], 'debugger;').out, /x\.js:1:1.*no-debugger/);
});
