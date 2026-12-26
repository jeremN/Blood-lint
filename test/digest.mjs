// Lints real code with several configurations and prints a hash of each report, to compare machines and builds.
// usage: node test/digest.mjs [OUT.txt], after `npm ci` in test/packages. BLOODLINT names the program.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import start from '../npm/lib/start.cjs';

const program = process.env.BLOODLINT ? resolve(process.env.BLOODLINT) : start.binary();
const cwd = fileURLToPath(new URL('packages/node_modules', import.meta.url));
const dirs = ['@types/node', '@typescript-eslint', 'eslint', 'eslint-plugin-react-hooks', 'react', 'react-dom', 'rxjs', 'svelte', 'type-fest', 'zod'];
const categories = (...names) => ({ categories: { correctness: 'off', ...Object.fromEntries(names.map((n) => [n, 'error'])) } });
const plugins = ['typescript', 'react', 'unicorn', 'oxc', 'jsx-a11y', 'nextjs', 'react-perf', 'import', 'jsdoc', 'jest', 'vitest', 'promise', 'node', 'vue'];
const configs = {
	default: {},
	correctness: { plugins, ...categories('correctness') },
	common: { plugins, ...categories('correctness', 'suspicious', 'pedantic', 'perf', 'style', 'restriction') },
	all: { categories: { all: 'error' } },
};

const temp = mkdtempSync(join(tmpdir(), 'bloodlint-digest-'));
const lines = [];
let crashed = false;
try {
	for (const [name, config] of Object.entries(configs)) {
		const file = join(temp, `${name}.json`);
		writeFileSync(file, JSON.stringify(config));
		const t = performance.now();
		const r = spawnSync(program, ['-c', file, '--no-ignore', '-f', 'json', ...dirs], { cwd, encoding: 'utf8', maxBuffer: 2 ** 30 });
		const ms = Math.round(performance.now() - t);
		if (r.error || r.status > 1 || r.status === null) {
			crashed = true;
			console.error(`${name}: ${r.error ?? `exit code ${r.status} ${r.signal ?? ''}`}\n${r.stderr?.slice(0, 2000)}`);
			continue;
		}
		const files = JSON.parse(r.stdout).map((f) => ({ ...f, filePath: f.filePath.slice(cwd.length + 1).replaceAll('\\', '/') }));
		files.sort((a, b) => (a.filePath < b.filePath ? -1 : 1));
		const count = files.reduce((n, f) => n + f.messages.length, 0);
		// A hash per directory tells where to look when two machines differ.
		for (const dir of dirs) {
			const hash = createHash('sha256').update(JSON.stringify(files.filter((f) => f.filePath.startsWith(`${dir}/`)))).digest('hex');
			lines.push(`${name} ${dir} ${hash.slice(0, 16)}`);
		}
		lines.push(`${name}: ${files.length} files, ${count} problems`);
		console.log(`${lines.at(-1)}, ${ms} ms`);
	}
} finally {
	rmSync(temp, { recursive: true });
}
const text = `${lines.join('\n')}\n`;
if (process.argv[2]) writeFileSync(process.argv[2], text);
console.log(`digest ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`);
if (crashed) process.exitCode = 1;
