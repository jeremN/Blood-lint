import { capture } from './native.mjs';

/**
 * Lints a source text and gives ESLint's messages.
 * `config` is what a `.bloodlintrc.json` holds; without it the nearest configuration file applies.
 */
export async function lintText(code, { filePath = 'input.js', config, cwd, fix = false } = {}) {
	const args = ['-f', 'json', '--stdin-filename', filePath];
	let clean = () => {};
	if (config) {
		const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
		const { tmpdir } = await import('node:os');
		const { join } = await import('node:path');
		const dir = mkdtempSync(join(tmpdir(), 'bloodlint-'));
		writeFileSync(join(dir, '.bloodlintrc.json'), JSON.stringify(config));
		args.push('-c', join(dir, '.bloodlintrc.json'));
		clean = () => rmSync(dir, { recursive: true, force: true });
	}
	if (fix) args.push('--fix');
	try {
		const r = await capture(args, { input: code, cwd });
		if (r.code === 2 || r.code === null) throw new Error(r.stderr.trim() || 'bloodlint stopped unexpectedly');
		// With --fix the new text comes on standard output and the report on standard error.
		const [result] = JSON.parse(fix ? r.stderr.slice(r.stderr.indexOf('[{')) : r.stdout);
		return fix ? { ...result, output: r.stdout } : result;
	} finally {
		clean();
	}
}

/** Lints files and directories, and gives ESLint's result objects. */
export async function lintFiles(paths, { cwd, args = [] } = {}) {
	const r = await capture(['-f', 'json', ...args, '--', ...[paths].flat()], { cwd });
	if (r.code === 2 || r.code === null) throw new Error(r.stderr.trim() || 'bloodlint stopped unexpectedly');
	return JSON.parse(r.stdout);
}
