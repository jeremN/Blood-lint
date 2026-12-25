import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { capture, run } from './native.mjs';
import { findConfig, isFlat } from './config.mjs';

/** Takes `--name VALUE` or `--name=VALUE` out of the arguments. */
function take(args, names) {
	const rest = [];
	let value;
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (a === '--') return { value, rest: rest.concat(args.slice(i)) };
		const name = names.find((n) => a === n || (n.startsWith('--') && a.startsWith(`${n}=`)));
		if (!name) rest.push(a);
		else value = a === name ? args[++i] : a.slice(name.length + 1);
	}
	return { value, rest };
}

/**
 * Runs the linter with command-line arguments. A configuration written in JavaScript is read here, and rules that
 * only exist in JavaScript go to the project's own ESLint; everything else is the native program's work.
 *
 * With `inherit` the output goes to this process's own. `input` stands in for standard input.
 */
export async function lint(args, { cwd = process.cwd(), input, inherit = false } = {}) {
	const go = (a, text = input) => (inherit ? run(a, { cwd, input: text }) : capture(a, { cwd, input: text }));
	const { value: config, rest } = take(args, ['-c', '--config']);
	if (rest.some((a) => ['-h', '--help', '-V', '--version', '--rules', '--no-config'].includes(a))) return go(args);
	const found = config ? { path: resolve(cwd, config), flat: isFlat(config) } : findConfig(cwd);
	const json = found && !found.flat;
	if (json && (rest.includes('--list-files') || !(await import('./oxlintrc.mjs')).needsNode(found.path, args))) return go(args);

	const dir = mkdtempSync(join(tmpdir(), 'bloodlint-'));
	try {
		const { parts, native } = json ? await jsonParts(args, cwd) : await flatParts({ dir, found, config, rest, cwd });
		if (!parts) return await go(args);
		if (!parts.some((p) => p.node) || rest.includes('--list-files')) return await go(native);

		const { openEslint } = await import('./handoff.mjs');
		const eslint = await openEslint(parts);
		const merge = (problems) => {
			writeFileSync(join(dir, 'merge.json'), JSON.stringify(problems));
			return ['--merge', join(dir, 'merge.json')];
		};
		// Fixes go in turns, so that both sides report on the text that comes out.
		const fix = rest.includes('--fix');
		const name = take(rest, ['--stdin-filename']).value;
		if (name) {
			let text = input ?? readFileSync(0, 'utf8');
			if (fix) {
				text = await eslint.fixText(text, resolve(cwd, name));
				text = (await capture(native, { cwd, input: text })).stdout;
			}
			return await go([...merge(await eslint.text(text, resolve(cwd, name))), ...native], text);
		}
		const listed = await capture(['--list-files', ...native], { cwd });
		if (listed.code) return passOn(listed, inherit);
		const files = listed.stdout.split('\n').filter(Boolean);
		if (fix) {
			await eslint.fixFiles(files);
			await capture(native, { cwd });
		}
		return await go([...merge(await eslint.files(files)), ...native]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** For a JSON configuration, which the native program reads itself: what ESLint has to add. */
async function jsonParts(args, cwd) {
	const { nodeSide } = await import('./oxlintrc.mjs');
	const { code, stdout, stderr } = await capture(['--print-configs', ...args], { cwd, input: '' });
	if (code) throw new Error(stderr.trim().replace(/^bloodlint: /, ''));
	const parts = [];
	for (const x of JSON.parse(stdout)) parts.push(await nodeSide(x, args));
	return { parts, native: args };
}

/** Reads the `eslint.config.*` files and hands the native program its share; no `parts` when there are none. */
async function flatParts({ dir, found, config, rest, cwd }) {
	const flat = join(dir, 'config.json');
	const { loadFlat, readsNested, split } = await import('./config.mjs');
	const { stdout } = await capture(['--rules']);
	const names = stdout.split('\n').filter((l) => l.includes('\t')).map((l) => l.split('\t')[0]);
	const load = async (path) => split(await loadFlat(path), names, dirname(path));
	const parts = [found ? await load(found.path) : split([], names, cwd)];
	const save = () => writeFileSync(flat, JSON.stringify(parts.map((p) => p.native)));
	save();
	const native = ['--flat-config', flat, ...rest];
	if (!config && !rest.includes('--disable-nested-config') && readsNested(parts[0].native.base)) {
		const nested = await capture(['--find-configs', ...native], { cwd, input: '' });
		if (nested.code) throw new Error(nested.stderr.trim().replace(/^bloodlint: /, ''));
		const paths = nested.stdout.split('\n').filter(Boolean);
		if (!found && !paths.length) return {};
		for (const path of paths) parts.push(await load(path));
		save();
	}
	return { parts, native };
}

/** Ends the run with what the native program said. */
function passOn(r, inherit) {
	if (inherit) process.stderr.write(r.stderr);
	return inherit ? r.code : r;
}

/** Runs the command line; gives the exit code. */
export const main = (args) => lint(args, { inherit: true });
