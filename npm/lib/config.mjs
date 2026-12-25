import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** What Svelte's parser defines in the files it reads. */
const RUNES = Object.fromEntries(['$state', '$derived', '$effect', '$props', '$bindable', '$inspect', '$host'].map((n) => [n, 'readonly']));

const NATIVE = ['.bloodlintrc.json', '.oxlintrc.json', '.oxlintrc.jsonc', '.eslintrc.json'];
const FLAT = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((x) => `eslint.config.${x}`);

/** The nearest configuration, looking up from a directory; a native one wins in the same directory. */
export function findConfig(from) {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		for (const name of NATIVE) if (existsSync(join(dir, name))) return { path: join(dir, name), flat: false };
		for (const name of FLAT) if (existsSync(join(dir, name))) return { path: join(dir, name), flat: true };
		if (dir === dirname(dir)) return null;
	}
}

export const isFlat = (path) => /\.[cm]?[jt]s$/.test(path);

/** Whether a project's ESLint uses the configuration nearest to each file: from version 10, which is also assumed without one. */
export function readsNested(base) {
	try {
		return Number.parseInt(createRequire(join(base, 'x.js'))('eslint/package.json').version, 10) >= 10;
	} catch {
		return true;
	}
}

/** Loads an `eslint.config.*` as a list of plain entries. */
export async function loadFlat(path) {
	let mod;
	try {
		mod = await import(pathToFileURL(path));
	} catch (e) {
		if (!/\.[cm]?ts$/.test(path)) throw e;
		// Node before 22.18 doesn't read TypeScript; ESLint uses jiti for it too.
		const { createJiti } = await import(pathToFileURL(createRequire(path).resolve('jiti')));
		mod = await createJiti(path).import(path);
	}
	const out = [];
	const add = async (x) => {
		x = await (typeof x === 'function' ? x({}) : x);
		if (Array.isArray(x)) for (const y of x) await add(y);
		else if (x) out.push(x);
	};
	await add(mod.default ?? mod);
	return out;
}

const PREFIXES = [
	['@typescript-eslint/', 'typescript/'], ['typescript-eslint/', 'typescript/'], ['ts/', 'typescript/'], ['eslint/', ''],
	['react-hooks/', 'react/'], ['react-refresh/', 'react/'], ['import-x/', 'import/'], ['n/', 'node/'],
	['jsx_a11y/', 'jsx-a11y/'], ['jsx-a11y-x/', 'jsx-a11y/'], ['react_perf/', 'react-perf/'], ['@next/next/', 'nextjs/'],
	['next/', 'nextjs/'], ['@vitest/', 'vitest/'], ['deepscan/', 'oxc/'], ['@eslint/', ''],
];

/** A rule's native name, whichever plugin prefix it's written with. */
export function canonical(name) {
	for (const [from, to] of PREFIXES) if (name.startsWith(from)) return to + name.slice(from.length);
	return name;
}

export const isOff = (x) => [0, 'off'].includes(Array.isArray(x) ? x[0] : x);

/** Whether a value survives being written as JSON. */
const isPlain = (x) =>
	x === null || ['string', 'number', 'boolean'].includes(typeof x) || x === undefined ||
	(Array.isArray(x) ? x.every(isPlain) : typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype && Object.values(x).every(isPlain));

/**
 * Splits a flat configuration in two: what the native program runs, as JSON, and what ESLint has to run because the
 * rule or one of its options only exists in JavaScript.
 */
export function split(entries, nativeRules, baseDir) {
	const has = new Set(nativeRules);
	// A rule goes to one side for the whole project, so that a later entry can still turn it off.
	const toNode = new Set();
	for (const e of entries) {
		for (const [name, x] of Object.entries(e.rules ?? {})) {
			if (!has.has(canonical(name)) ? !isOff(x) : !isPlain(x)) toNode.add(name);
		}
	}
	const native = [];
	const node = [];
	for (const e of entries) {
		const mine = {};
		const theirs = {};
		for (const [name, x] of Object.entries(e.rules ?? {})) {
			if (toNode.has(name)) theirs[name] = x;
			else if (has.has(canonical(name))) mine[name] = x;
		}
		const lang = e.languageOptions ?? {};
		const files = e.files?.map((f) => (Array.isArray(f) ? f : [f]));
		if ([files, e.ignores].some((x) => x?.flat().some((y) => typeof y !== 'string'))) {
			throw new Error(`the configuration "${e.name ?? '(unnamed)'}" matches files with a function, which bloodlint can't read`);
		}
		const plain = {
			files, ignores: e.ignores, linterOptions: e.linterOptions && pick(e.linterOptions, ['reportUnusedDisableDirectives']),
			languageOptions: e.languageOptions && {
				...pick(lang, ['ecmaVersion', 'sourceType', 'globals']),
				parserOptions: lang.parserOptions && pick(lang.parserOptions, ['ecmaFeatures', 'sourceType', 'ecmaVersion']),
			},
			settings: isPlain(e.settings) ? e.settings : undefined,
			rules: e.rules && mine, plugins: e.plugins && {},
		};
		if (lang.parser?.meta?.name === 'svelte-eslint-parser') plain.languageOptions.globals = { ...RUNES, ...lang.globals };
		if (plain.languageOptions?.ecmaVersion === 'latest') delete plain.languageOptions.ecmaVersion;
		native.push(plain);
		const other = { ...e };
		if (e.rules) other.rules = theirs;
		node.push(other);
	}
	const known = entries.flatMap((e) => Object.entries(e.plugins ?? {}).flatMap(([prefix, p]) => Object.keys(p?.rules ?? {}).map((r) => `${prefix}/${r}`)));
	return { native: { base: baseDir, entries: native, known: [...new Set(known)] }, node: toNode.size ? node : null, rules: [...toNode] };
}

const pick = (x, keys) => Object.fromEntries(keys.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
