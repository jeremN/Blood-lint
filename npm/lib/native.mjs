import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The oldest glibc the regular Linux programs run with. */
const GLIBC = [2, 34];

/** Whether this Linux has a glibc that's new enough. Reading `ldd` is much faster than asking Node for a report. */
function recentGlibc() {
	let version;
	try {
		version = /\) (\d+)\.(\d+)'?$/m.exec(readFileSync('/usr/bin/ldd', 'utf8'))?.slice(1);
	} catch {
		// Some images have no ldd.
	}
	version ??= process.report.getReport().header.glibcVersionRuntime?.split('.');
	return !!version && (+version[0] - GLIBC[0] || +version[1] - GLIBC[1]) >= 0;
}

/**
 * Where the native program is: `BLOODLINT_BINARY`, or the one built for this platform. Linux has two:
 * the regular one is faster, the `-musl` one runs with any C library.
 */
export function binary() {
	if (process.env.BLOODLINT_BINARY) return process.env.BLOODLINT_BINARY;
	const platform = `${process.platform}-${process.arch}`;
	const find = (dir) => {
		const path = fileURLToPath(new URL(`../native/${dir}/bloodlint${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url));
		return existsSync(path) && path;
	};
	const regular = (process.platform !== 'linux' || recentGlibc()) && find(platform);
	const path = regular || (process.platform === 'linux' && find(`${platform}-musl`));
	if (!path) throw new Error(`bloodlint has no build for ${platform}; build one with "npm run build" in the package`);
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
