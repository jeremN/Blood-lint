// Builds the native program into native/<platform>-<arch>/: for this machine, or for the platforms given.
// usage: node build.mjs [linux-x64] [linux-arm64] [linux-x64-musl] [linux-arm64-musl]
// The regular Linux programs need glibc 2.34; the slower `-musl` ones run on any Linux. The README says what each needs to build.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TARGETS = {
	'linux-x64': 'linux-x64',
	'linux-arm64': 'linux-arm64',
	'linux-x64-musl': 'x86_64-unknown-linux-musl',
	'linux-arm64-musl': 'aarch64-unknown-linux-musl',
};
const here = `${process.platform}-${process.arch}`;
const platforms = process.argv.slice(2);
if (!platforms.length) platforms.push(here);
const unknown = platforms.find((p) => p !== here && !TARGETS[p]);
if (unknown) throw new Error(`can't build for ${unknown} from here; run "npm run build" on such a machine`);
for (const platform of platforms) {
	const dir = fileURLToPath(new URL(`native/${platform}/`, import.meta.url));
	mkdirSync(dir, { recursive: true });
	const out = dir + (platform.startsWith('win32') ? 'bloodlint.exe' : 'bloodlint');
	const target = platform === here ? [] : ['--target', TARGETS[platform]];
	execFileSync('blood', ['build', 'bloodlint.main', ...target, '-o', out], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' });
}
