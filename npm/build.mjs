// Builds the native program into native/<platform>-<arch>/: for this machine, or for the platforms given.
// usage: node build.mjs [--train=DIR] [linux-x64] [linux-arm64] [linux-x64-musl] [linux-arm64-musl] [darwin-x64]
// With `--train`, a first build lints the JavaScript and TypeScript in DIR, and the programs are then compiled for what it
// spent its time on, which makes them about 10% faster. That needs `llvm-profdata` and clang's profiling runtime.
// The regular Linux programs need glibc 2.34; the slower `-musl` ones run on any Linux and processor. The README says what each needs to build.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGETS = {
	'linux-x64': 'linux-x64',
	'linux-arm64': 'linux-arm64',
	'linux-x64-musl': 'x86_64-unknown-linux-musl',
	'linux-arm64-musl': 'aarch64-unknown-linux-musl',
	// Only from another Mac, for Apple's libraries.
	...(process.platform === 'darwin' && { 'darwin-x64': 'macos-x64' }),
};
const here = `${process.platform}-${process.arch}`;
const args = process.argv.slice(2);
const train = args.find((a) => a.startsWith('--train='))?.slice('--train='.length);
const platforms = args.filter((a) => !a.startsWith('--train='));
if (!platforms.length) platforms.push(here);
const unknown = platforms.find((p) => p !== here && !TARGETS[p]);
if (unknown) throw new Error(`can't build for ${unknown} from here; run "npm run build" on such a machine`);
const root = fileURLToPath(new URL('..', import.meta.url));
const build = (more, env = process.env) => execFileSync('blood', ['build', 'bloodlint.main', ...more], { cwd: root, env, stdio: 'inherit' });
// The package's own copies of what goes with it.
for (const name of ['README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md']) copyFileSync(join(root, name), fileURLToPath(new URL(name, import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'bloodlint-'));
try {
	const profile = train ? ['--pgo', `use=${learn(resolve(train))}`] : [];
	for (const platform of platforms) {
		const dir = fileURLToPath(new URL(`native/${platform}/`, import.meta.url));
		mkdirSync(dir, { recursive: true });
		const out = dir + (platform.startsWith('win32') ? 'bloodlint.exe' : 'bloodlint');
		// Only this one needs another C compiler, on a machine of the other kind.
		const cc = platform === 'linux-arm64' && platform !== here && process.env.ARM64_CC;
		const env = { ...process.env, ...(cc && { BLOOD_CC: cc, BLOOD_RELEASE_CC: cc }) };
		// These also stand in where the processor is too old for the regular ones.
		if (platform.endsWith('-musl')) env.BLOOD_CPU = 'generic';
		// Blood 0.0.23 can't make this one in parts: "unsupported relocation with subtraction expression".
		const whole = platform === 'darwin-x64' ? ['--lto', 'full'] : [];
		build([...(platform === here ? [] : ['--target', TARGETS[platform]]), ...whole, ...profile, '-o', out], env);
	}
} finally {
	rmSync(temp, { recursive: true });
}

/** Lints a folder with a program that counts what it runs, and returns the file with the counts. */
function learn(folder) {
	const program = join(temp, 'counting');
	build(['--pgo', `generate=${temp}`, '-o', program]);
	const all = ['correctness', 'suspicious', 'pedantic', 'perf', 'style', 'restriction'];
	const configs = [
		{ categories: { correctness: 'off' } },
		{ categories: { correctness: 'error' } },
		{ categories: Object.fromEntries(all.map((name) => [name, 'error'])) },
	];
	for (const [i, config] of configs.entries()) {
		const file = join(temp, `${i}.json`);
		writeFileSync(file, JSON.stringify(config));
		const env = { ...process.env, BLOOD_THREADS: '1', LLVM_PROFILE_FILE: join(temp, `${i}.profraw`) };
		try {
			execFileSync(program, ['-c', file, '--no-ignore', '-f', 'unix', folder], { env, stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: Infinity });
		} catch (e) {
			// 1 says that it found problems.
			if (e.status !== 1) throw e;
		}
	}
	const counts = readdirSync(temp).filter((name) => name.endsWith('.profraw')).map((name) => join(temp, name));
	const merged = join(temp, 'merged.profdata');
	execFileSync(process.env.LLVM_PROFDATA ?? 'llvm-profdata', ['merge', '-o', merged, ...counts], { stdio: 'inherit' });
	return merged;
}
