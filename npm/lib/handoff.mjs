import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Opens the project's own ESLint with just the rules bloodlint doesn't have. */
export async function openEslint({ entries, rules, base }) {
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
		files: async (files) => (files.length ? problems(await eslint.lintFiles(files)) : []),
		text: async (code, filePath) => problems(await eslint.lintText(code, { filePath })),
		fixFiles: async (files) => {
			if (files.length) await ESLint.outputFixes(await open(true).lintFiles(files));
		},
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
