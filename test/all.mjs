// Runs every comparison with ESLint, oxlint and their parsers side by side, on the program BLOODLINT names or the package's own.
// usage: node test/all.mjs, after `npm ci` in test/packages. It fails when something differs that test/cases/known.txt doesn't list.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import start from '../npm/lib/start.cjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const modules = join(here, 'packages/node_modules');
const temp = mkdtempSync(join(tmpdir(), 'bloodlint-all-'));
const env = { ...process.env, NODE_PATH: modules, BLOODLINT: resolve(process.env.BLOODLINT ?? start.binary()) };
const eslintCases = join(here, 'cases/eslint.jsonl.br');
const realCode = join(temp, 'code.jsonl');
const dirs = ['@types/node', '@typescript-eslint', 'eslint', 'react', 'react-dom', 'rxjs', 'svelte', 'type-fest', 'zod'];

function run(name, script, args, more) {
	return new Promise((done) => {
		const t = performance.now();
		const child = spawn(process.execPath, [join(here, script), ...args], { env: { ...env, ...more } });
		const out = [];
		for (const s of [child.stdout, child.stderr]) s.on('data', (d) => out.push(d));
		child.on('close', (code) => {
			console.log(`== ${name}: ${code === 0 ? 'fine' : `FAILED (${code})`}, ${((performance.now() - t) / 1000).toFixed(1)} s\n${Buffer.concat(out).toString().trim()}\n`);
			if (code !== 0) process.exitCode = 1;
			done();
		});
	});
}

try {
	await run('real code', 'corpus.mjs', [realCode, '200000', ...dirs.map((d) => join(modules, d))]);
	await Promise.all([
		run("ESLint's rule tests", 'conform.mjs', ['--show', '0']),
		run("oxlint's rule tests", 'ox.mjs', ['--show', '0']),
		run("rules' options", 'options.mjs', []),
		run('syntax errors', 'syntax-diff.mjs', []),
		run('syntax errors without JSX', 'syntax-diff.mjs', [], { NOJSX: '1' }),
		run("syntax trees of ESLint's cases", 'ast-diff.mjs', [eslintCases], { SUITE: 'ast' }),
		run('syntax trees of real code', 'ast-diff.mjs', [realCode], { SUITE: 'ast-code' }),
		run("scopes of ESLint's cases", 'scope-diff.mjs', [eslintCases, '--show', '0'], { SUITE: 'scope' }),
		run('scopes of real code', 'scope-diff.mjs', [realCode, '--show', '0'], { SUITE: 'scope-code' }),
	]);
} finally {
	rmSync(temp, { recursive: true, force: true });
}
