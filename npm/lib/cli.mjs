import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { run, capture } from './native.mjs';
import { findConfig, isFlat } from './config.mjs';

/** The value of `-c`/`--config`, and the arguments without it. */
function takeConfig(args) {
	const rest = [];
	let config;
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (a === '--') return { config, rest: rest.concat(args.slice(i)) };
		if (a === '-c' || a === '--config') config = args[++i];
		else if (a.startsWith('--config=')) config = a.slice(9);
		else rest.push(a);
	}
	return { config, rest };
}

/** Runs the command line; gives the exit code. Only an `eslint.config.*` needs more than the native program. */
export async function main(args) {
	const { config, rest } = takeConfig(args);
	if (rest.some((a) => ['-h', '--help', '-V', '--version', '--rules', '--no-config'].includes(a))) return run(args);
	const found = config ? { path: resolve(config), flat: isFlat(config) } : findConfig(process.cwd());
	if (!found?.flat) return run(args);

	const [{ loadFlat, split }, { stdout }] = await Promise.all([import('./config.mjs'), capture(['--rules'])]);
	const names = stdout.split('\n').filter((l) => l.includes('\t')).map((l) => l.split('\t')[0]);
	const base = dirname(found.path);
	const parts = split(await loadFlat(found.path), names, base);
	const dir = mkdtempSync(join(tmpdir(), 'bloodlint-'));
	try {
		const flat = join(dir, 'config.json');
		writeFileSync(flat, JSON.stringify(parts.native));
		const extra = ['--flat-config', flat];
		const stdin = rest.some((a) => a.startsWith('--stdin-filename'));
		if (parts.node && stdin) console.error(`bloodlint: not checked on standard input: ${parts.rules.join(', ')}`);
		if (parts.node && !stdin && !rest.includes('--list-files')) {
			const { runEslint } = await import('./handoff.mjs');
			const listed = await capture([...extra, '--list-files', ...rest]);
			if (listed.code) {
				process.stderr.write(listed.stderr);
				return listed.code;
			}
			const files = listed.stdout.split('\n').filter(Boolean);
			const dryRun = rest.includes('--fix-dry-run');
			const problems = files.length
				? await runEslint({ entries: parts.node, rules: parts.rules, files, cwd: process.cwd(), base, fix: dryRun || rest.includes('--fix'), dryRun })
				: [];
			writeFileSync(join(dir, 'merge.json'), JSON.stringify(problems));
			extra.push('--merge', join(dir, 'merge.json'));
		}
		return run([...extra, ...rest]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
