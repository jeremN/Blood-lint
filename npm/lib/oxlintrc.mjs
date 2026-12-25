import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonical, isOff } from './config.mjs';

const TYPE_AWARE = JSON.parse(readFileSync(new URL('type-aware.json', import.meta.url), 'utf8'));
const SCRIPTS = ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'];

/** Whether a JSON configuration asks for something that only Node can run. */
export const needsNode = (path, args) => args.includes('--type-aware') || /"?(jsPlugins|typeAware)"?\s*:/.test(readFileSync(path, 'utf8'));

/** The prefix oxlint gives a plugin's rules: `eslint-plugin-foo` is `foo`, `@a/eslint-plugin` is `@a`. */
function prefixOf(name) {
	const [, scope, rest] = /^(?:(@[^/]+)\/)?(.*)$/.exec(name);
	const short = rest.replace(/^(eslint|oxlint)-plugin(-|$)/, '');
	return scope ? (short ? `${scope}/${short}` : scope) : short;
}

/** Imports a module as the project would. */
async function load(base, specifier) {
	const mod = await import(pathToFileURL(createRequire(join(base, 'x.js')).resolve(specifier)));
	return mod.default ?? mod;
}

/** typescript-eslint, under either of the names it's installed by. */
async function loadTypescript(base) {
	try {
		const { plugin, parser } = await load(base, 'typescript-eslint');
		return { plugin, parser };
	} catch {
		try {
			return { plugin: await load(base, '@typescript-eslint/eslint-plugin'), parser: await load(base, '@typescript-eslint/parser') };
		} catch {
			return null;
		}
	}
}

/** The part of an `.oxlintrc.json`, with the files it extends, that ESLint has to run. */
export async function nodeSide({ base, docs }, args) {
	const typed = args.includes('--type-aware') || docs.some((d) => d.options?.typeAware);
	const plugins = {};
	for (const x of docs.flatMap((d) => [...(d.jsPlugins ?? []), ...(d.overrides ?? []).flatMap((o) => o.jsPlugins ?? [])])) {
		const specifier = typeof x === 'string' ? x : x.specifier;
		let plugin;
		try {
			plugin = await load(base, specifier);
		} catch (e) {
			throw new Error(`can't load the plugin ${specifier}: ${e.message.split('\n')[0]}`);
		}
		plugins[x.name ?? plugin.meta?.name?.replace(/.+/, prefixOf) ?? prefixOf(specifier)] = plugin;
	}
	const ts = await loadTypescript(base);
	if (typed && !ts) throw new Error('--type-aware needs typescript-eslint, which isn\'t installed');
	if (typed) plugins['@typescript-eslint'] ??= ts.plugin;

	const used = new Set();
	const rulesOf = (o) => {
		const rules = {};
		for (const [name, x] of Object.entries(o.rules ?? {})) {
			const at = name.lastIndexOf('/');
			let to = name;
			if (!(at > 0 && plugins[name.slice(0, at)]?.rules?.[name.slice(at + 1)])) {
				if (!typed || !TYPE_AWARE[canonical(name)]) continue;
				to = canonical(name).replace('typescript/', '@typescript-eslint/');
			}
			rules[to] = [{ allow: 'off', deny: 'error' }[level(x)] ?? level(x), ...(Array.isArray(x) ? x.slice(1) : [])];
			if (!isOff(rules[to])) used.add(to);
		}
		return rules;
	};
	const entries = [{ files: SCRIPTS, plugins, linterOptions: { reportUnusedDisableDirectives: 'off' } }];
	if (ts) {
		const parserOptions = typed ? { projectService: true, tsconfigRootDir: base } : {};
		entries.push({ files: SCRIPTS, languageOptions: { parser: ts.parser, parserOptions } });
	}
	for (const d of docs) {
		if (typed && (d.plugins ?? ['typescript']).some((p) => canonical(`${p}/`) === 'typescript/')) {
			const levels = d.categories ?? { correctness: 'warn' };
			entries.push({ files: SCRIPTS, rules: rulesOf({ rules: Object.fromEntries(Object.entries(TYPE_AWARE).filter(([, c]) => levels[c]).map(([name, c]) => [name, levels[c]])) }) });
		}
		const common = (o) => ({ rules: rulesOf(o), settings: o.settings ?? {}, languageOptions: { globals: globalsOf(o) } });
		entries.push({ files: SCRIPTS, ...common(d) });
		for (const o of d.overrides ?? []) {
			const glob = (g) => (g.includes('/') ? g.replace(/^\.\//, '') : `**/${g}`);
			entries.push({ files: [o.files].flat().map(glob), ignores: [o.excludeFiles ?? []].flat().map(glob), ...common(o) });
		}
	}
	return { native: { base }, node: used.size ? entries : null, rules: [...used] };
}

const level = (x) => (Array.isArray(x) ? x[0] : x);

function globalsOf(o) {
	return Object.fromEntries(Object.entries(o.globals ?? {}).map(([k, v]) => [k, v === 'writeable' ? 'writable' : v]));
}
