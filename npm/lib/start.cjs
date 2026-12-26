// What a run needs before the native program takes over. It's CommonJS, and loads little, because Node starts that faster;
// the modules beside it use it too.
'use strict';
const { spawnSync } = require('node:child_process');
const { closeSync, existsSync, openSync, readFileSync, readSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

/** The oldest glibc the regular Linux programs run with. */
const GLIBC = [2, 34];

/** What the regular Linux programs need of the processor, as `/proc/cpuinfo` calls it: AVX2 and its like, or Armv8.2. */
const CPU = {
	x64: ['avx2', 'bmi1', 'bmi2', 'fma', 'f16c', 'movbe', 'abm'],
	arm64: ['atomics', 'asimddp', 'crc32', 'asimdrdm'],
};

const NATIVE = ['.bloodlintrc.json', '.oxlintrc.json', '.oxlintrc.jsonc', '.eslintrc.json'];
const FLAT = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((x) => `eslint.config.${x}`);

/** The native program's exit code for "there may be an `eslint.config` to read first". */
const FLAT_BELOW = 77;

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

/** Whether the processor has what the regular program uses. The file repeats itself for every core; its start will do. */
function recentCpu() {
	const text = Buffer.alloc(8192);
	let size = 0;
	try {
		const file = openSync('/proc/cpuinfo', 'r');
		for (let n; size < text.length && (n = readSync(file, text, size, text.length - size, null)); ) size += n;
		closeSync(file);
	} catch {
		return false;
	}
	const has = new Set(/^(?:flags|Features)\s*:(.*)$/m.exec(text.toString('latin1', 0, size))?.[1].trim().split(' '));
	return (CPU[process.arch] ?? []).every((x) => has.has(x));
}

/**
 * Where the native program is: `BLOODLINT_BINARY`, or the one built for this platform. Linux has two:
 * the regular one is faster, the `-musl` one runs with any C library and on older processors.
 */
function binary() {
	if (process.env.BLOODLINT_BINARY) return process.env.BLOODLINT_BINARY;
	const platform = `${process.platform}-${process.arch}`;
	const find = (dir) => {
		const path = join(__dirname, '..', 'native', dir, `bloodlint${process.platform === 'win32' ? '.exe' : ''}`);
		return existsSync(path) && path;
	};
	const linux = process.platform === 'linux';
	const path = ((!linux || (recentCpu() && recentGlibc())) && find(platform)) || (linux && find(`${platform}-musl`));
	if (!path) throw new Error(`bloodlint has no build for ${platform}; build one with "npm run build" in the package`);
	return path;
}

/** Why the system couldn't run the program, when that's what an exit code or a signal says. */
function refusal(code, signal) {
	// Windows' STATUS_DLL_NOT_FOUND and STATUS_ILLEGAL_INSTRUCTION.
	if (code === 0xc0000135) return "a library is missing: install Microsoft's Visual C++ Redistributable (https://aka.ms/vs/17/release/vc_redist.x64.exe)";
	if (code === 0xc000001d || signal === 'SIGILL') return 'this processor is too old: bloodlint needs one with AVX2 (x64) or Armv8.2 (arm64)';
	return '';
}

/** Runs the native program with its output going to ours; gives the exit code. */
function run(args, { cwd, input } = {}) {
	const r = spawnSync(binary(), args, { cwd, input, stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] });
	const why = refusal(r.status, r.signal);
	if (r.error || why) throw r.error ?? new Error(why);
	return r.status ?? 2;
}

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

/** The nearest configuration, looking up from a directory; a native one wins in the same directory. */
function findConfig(from) {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		for (const name of NATIVE) if (existsSync(join(dir, name))) return { path: join(dir, name), flat: false };
		for (const name of FLAT) if (existsSync(join(dir, name))) return { path: join(dir, name), flat: true };
		if (dir === dirname(dir)) return null;
	}
}

const isFlat = (path) => /\.[cm]?[jt]s$/.test(path);

/** Whether a JSON configuration asks for something that only Node can run. */
function needsNode(path, args) {
	if (args.includes('--type-aware') || args.includes('--react-compiler')) return true;
	const text = readFileSync(path, 'utf8');
	if (/"?(jsPlugins|typeAware)"?\s*:/.test(text)) return true;
	const names = [...text.matchAll(/["']react(?:-hooks)?\/([a-z-]+)["']\s*:/g)];
	return names.length > 0 && names.some(([, name]) => require('./node-rules.json').compiler[`react/${name}`]);
}

/** Whether the native program can do all that a command line asks for: `'maybe'` when only it can tell. */
function isNative(args, cwd) {
	const { value: config, rest } = take(args, ['-c', '--config']);
	if (rest.some((a) => ['-h', '--help', '-V', '--version', '--rules', '--no-config'].includes(a))) return true;
	const found = config ? { path: resolve(cwd, config), flat: isFlat(config) } : findConfig(cwd);
	if (!found) return !rest.some((a) => ['--type-aware', '--react-compiler', '--list-files'].includes(a) || a.startsWith('--stdin-filename')) && 'maybe';
	return !found.flat && (rest.includes('--list-files') || !needsNode(found.path, args));
}

/** Runs the command line. */
async function start(args) {
	const native = isNative(args, process.cwd());
	if (native === 'maybe') {
		const code = run(['--launched', ...args]);
		if (code !== FLAT_BELOW) return code;
	} else if (native) {
		// Takes this process's place, where Node can do that.
		if (process.execve && process.platform !== 'win32') {
			const path = binary();
			process.execve(path, [path, ...args], process.env);
		}
		return run(args);
	}
	return (await import('./cli.mjs')).main(args);
}

module.exports = { binary, refusal, run, take, findConfig, isFlat, isNative, start };
