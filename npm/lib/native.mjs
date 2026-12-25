import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Where the native program is: `BLOODLINT_BINARY`, or the one built for this platform. */
export function binary() {
	if (process.env.BLOODLINT_BINARY) return process.env.BLOODLINT_BINARY;
	const exe = process.platform === 'win32' ? 'bloodlint.exe' : 'bloodlint';
	const path = fileURLToPath(new URL(`../native/${process.platform}-${process.arch}/${exe}`, import.meta.url));
	if (!existsSync(path)) {
		throw new Error(`bloodlint has no build for ${process.platform}-${process.arch}; build one with "npm run build" in the package`);
	}
	return path;
}

/** Runs the native program with its output going to ours; gives the exit code. */
export function run(args, { cwd, input } = {}) {
	const r = spawnSync(binary(), args, { cwd, input, stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] });
	if (r.error) throw r.error;
	return r.status ?? 2;
}

/** Runs the native program and gives what it printed. */
export function capture(args, { input, cwd } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(binary(), args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
		const out = [];
		const err = [];
		child.stdout.on('data', (d) => out.push(d));
		child.stderr.on('data', (d) => err.push(d));
		child.on('error', reject);
		child.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() }));
		child.stdin.on('error', () => {});
		child.stdin.end(input ?? '');
	});
}
