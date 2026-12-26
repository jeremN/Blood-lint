// What the comparisons share: the recorded cases in test/cases, and the list of the ones that are known to differ.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

export const CASES = fileURLToPath(new URL('cases/', import.meta.url));
const KNOWN = join(CASES, 'known.txt');

/** Reads a text file, which may be compressed. */
export const readText = (path) => (path.endsWith('.br') ? brotliDecompressSync(readFileSync(path)) : readFileSync(path)).toString();

export function writePacked(path, text) {
	const b = Buffer.from(text);
	writeFileSync(path, brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }));
}

/** Downloads one commit of a repository, or finds it already there; says whether it had to. */
export function checkout(url, commit, dir) {
	const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
	if (existsSync(join(dir, '.git')) && git('rev-parse', 'HEAD') === commit) return false;
	mkdirSync(dir, { recursive: true });
	git('init', '-q');
	git('fetch', '-q', '--depth', '1', url, commit);
	git('checkout', '-q', commit);
	return true;
}

export function npmInstall(dir, ...args) {
	mkdirSync(dir, { recursive: true });
	if (!existsSync(join(dir, 'package.json'))) writeFileSync(join(dir, 'package.json'), '{ "private": true }\n');
	execFileSync('npm', ['install', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund', '--no-package-lock', ...args], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
}

/** Unpacks the files that some of oxlint's cases import, and gives their directory; it's deleted when the process ends. */
export function unpackFixtures() {
	// macOS has its temporary directory behind a link, and neither program sees that an import leads back to a file named through one.
	const dir = mkdtempSync(join(realpathSync(tmpdir()), 'bloodlint-fixtures-'));
	process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
	for (const [path, data] of Object.entries(JSON.parse(readText(join(CASES, 'fixtures.json.br'))))) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), data, 'base64');
	}
	return dir;
}

/** Names a case by what it is, so that the list stays right when others come and go. */
export const idOf = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 10);

/**
 * Compares the cases that differ (`{name, id, code}`) with the list for this suite, and fails the process when one is new or
 * when a listed one is fine now. `ran` tells whether a name took part. With --write-known the list is replaced.
 */
export function judge(suite, failures, ran = () => true) {
	const lines = existsSync(KNOWN) ? readFileSync(KNOWN, 'utf8').split('\n').filter(Boolean) : [];
	const now = new Set(failures.map((f) => `${suite} ${f.name} ${f.id}`));
	if (process.argv.includes('--write-known')) {
		const others = lines.filter((l) => !l.startsWith(`${suite} `) || !ran(l.split(' ')[1]));
		writeFileSync(KNOWN, `${[...others, ...now].sort().join('\n')}\n`);
		console.log(`${suite}: ${now.size} known differences written`);
		return;
	}
	const known = new Set(lines.filter((l) => l.startsWith(`${suite} `) && ran(l.split(' ')[1])));
	const fresh = [...now].filter((l) => !known.has(l));
	const gone = [...known].filter((l) => !now.has(l));
	const code = new Map(failures.map((f) => [`${suite} ${f.name} ${f.id}`, f.code]));
	for (const l of fresh.slice(0, 40)) console.log(`NEW DIFFERENCE  ${l}  ${JSON.stringify(code.get(l) ?? '').slice(0, 300)}`);
	for (const l of gone.slice(0, 40)) console.log(`no longer differs, run with --write-known  ${l}`);
	console.log(`${suite}: ${fresh.length} new differences, ${known.size - gone.length} known ones`);
	if (fresh.length || gone.length) process.exitCode = 1;
}
