// Builds the native program for this machine into native/<platform>-<arch>/.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL(`native/${process.platform}-${process.arch}/`, import.meta.url));
mkdirSync(dir, { recursive: true });
const exe = process.platform === 'win32' ? 'bloodlint.exe' : 'bloodlint';
execFileSync('blood', ['build', 'bloodlint.main', '-o', dir + exe], {
	cwd: fileURLToPath(new URL('..', import.meta.url)),
	stdio: 'inherit',
});
