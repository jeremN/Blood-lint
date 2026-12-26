import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Opens the projects' own ESLint with just the rules bloodlint doesn't have; takes the results of `split`. */
export async function openEslint(parts) {
	const sides = [];
	// The directory `/` or `C:\` ends in a separator; the others don't.
	for (const { node, rules, native } of parts) {
		// The native program gives drives a capital letter.
		const base = process.platform === 'win32' ? native.base.replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : native.base;
		sides.push({ base: base.replace(/[\\/]$/, ''), run: node && (await openOne(node, rules, base)) });
	}
	const [first] = sides;
	// The configuration nearest to a file is the one with the longest directory.
	sides.sort((a, b) => b.base.length - a.base.length);
	const side = (file) => sides.find((s) => file.startsWith(s.base + sep)) ?? first;
	const groups = (files) => {
		const by = new Map();
		for (const f of files) {
			const { run } = side(f);
			if (run) by.set(run, [...(by.get(run) ?? []), f]);
		}
		return [...by];
	};
	return {
		files: async (files) => {
			const out = [];
			for (const [run, list] of groups(files)) out.push(...(await run.files(list)));
			return out;
		},
		fixFiles: async (files) => {
			for (const [run, list] of groups(files)) await run.fixFiles(list);
		},
		text: async (code, path) => (await side(path).run?.text(code, path)) ?? [],
		fixText: async (code, path) => (await side(path).run?.fixText(code, path)) ?? code,
	};
}

async function openOne(entries, rules, base) {
	let ESLint;
	try {
		({ ESLint } = await import(pathToFileURL(createRequire(join(base, 'x.js')).resolve('eslint'))));
	} catch {
		throw new Error(`these rules need ESLint, which isn't installed in ${base}: ${rules.slice(0, 8).join(', ')}${rules.length > 8 ? ', ...' : ''}`);
	}
	const mine = new Set(rules);
	const open = (fix) =>
		new ESLint({ cwd: base, overrideConfigFile: true, baseConfig: entries, fix, warnIgnored: false, errorOnUnmatchedPattern: false });
	const eslint = open(false);
	const problems = (results) => results.map((r) => ({ path: r.filePath, messages: r.messages.filter((m) => ours(m, mine)) }));
	return {
		files: async (files) => problems(await eslint.lintFiles(files)),
		text: async (code, filePath) => problems(await eslint.lintText(code, { filePath })),
		fixFiles: async (files) => ESLint.outputFixes(await open(true).lintFiles(files)),
		fixText: async (code, filePath) => (await open(true).lintText(code, { filePath }))[0]?.output ?? code,
	};
}

/** Leaves out what the native side reports itself: syntax errors, and comments about its own rules. */
function ours(m, mine) {
	if (m.ruleId) return mine.has(m.ruleId);
	if (m.fatal) return true;
	const names = [...m.message.matchAll(/'([^']+)'/g)].map((x) => x[1]);
	return /^Unused eslint-/.test(m.message) && names.length > 0 && names.every((x) => mine.has(x));
}
