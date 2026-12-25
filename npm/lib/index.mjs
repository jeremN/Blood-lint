import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lint } from './cli.mjs';

/**
 * Lints a source text and gives ESLint's messages.
 * `config` is what a `.bloodlintrc.json` holds; without it the nearest configuration file applies.
 */
export async function lintText(code, { filePath = 'input.js', config, cwd, fix = false } = {}) {
	const args = ['-f', 'json', '--stdin-filename', filePath, ...(fix ? ['--fix'] : [])];
	const dir = config && mkdtempSync(join(tmpdir(), 'bloodlint-'));
	try {
		if (dir) {
			writeFileSync(join(dir, '.bloodlintrc.json'), JSON.stringify(config));
			args.push('-c', join(dir, '.bloodlintrc.json'));
		}
		const r = checked(await lint(args, { input: code, cwd }));
		// With --fix the new text comes on standard output and the report on standard error.
		const [result] = JSON.parse(fix ? r.stderr.slice(r.stderr.indexOf('[{')) : r.stdout);
		return fix ? { ...result, output: r.stdout } : result;
	} finally {
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
}

/** Lints files and directories, and gives ESLint's result objects. */
export async function lintFiles(paths, { cwd, args = [] } = {}) {
	return JSON.parse(checked(await lint(['-f', 'json', ...args, '--', ...[paths].flat()], { cwd })).stdout);
}

function checked(r) {
	if (r.code === 2 || r.code === null) throw new Error(r.stderr.trim() || 'bloodlint stopped unexpectedly');
	return r;
}
