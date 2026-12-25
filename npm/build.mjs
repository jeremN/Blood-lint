// Builds the native program into native/<platform>-<arch>/: for this machine, or for the platforms given.
// usage: node build.mjs [linux-x64] [linux-arm64]     (these run on any Linux; they need musl's static C library, see the README)
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TRIPLES = { 'linux-x64': 'x86_64-unknown-linux-musl', 'linux-arm64': 'aarch64-unknown-linux-musl' };
const here = `${process.platform}-${process.arch}`;
const platforms = process.argv.slice(2);
const unknown = platforms.find((p) => !TRIPLES[p]);
if (unknown) throw new Error(`can't build for ${unknown} from here; run "npm run build" on such a machine`);

for (const platform of platforms.length ? platforms : [here]) {
	const dir = fileURLToPath(new URL(`native/${platform}/`, import.meta.url));
	mkdirSync(dir, { recursive: true });
	const out = dir + (platform.startsWith('win32') ? 'bloodlint.exe' : 'bloodlint');
	const target = platforms.length ? ['--target', TRIPLES[platform]] : [];
	execFileSync('blood', ['build', 'bloodlint.main', ...target, '-o', out], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' });
}
