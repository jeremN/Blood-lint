import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Runs the project's own ESLint with just the rules bloodlint doesn't have. */
export async function runEslint({ entries, rules, files, cwd, base, fix, dryRun }) {
	let ESLint;
	try {
		({ ESLint } = await import(pathToFileURL(createRequire(join(base, 'x.js')).resolve('eslint'))));
	} catch {
		throw new Error(`these rules need ESLint, which isn't installed in ${base}: ${rules.slice(0, 8).join(', ')}${rules.length > 8 ? ', ...' : ''}`);
	}
	const mine = new Set(rules);
	const eslint = new ESLint({ cwd: base, overrideConfigFile: true, baseConfig: entries, fix, warnIgnored: false, errorOnUnmatchedPattern: false });
	const results = await eslint.lintFiles(files);
	if (fix && !dryRun) await ESLint.outputFixes(results);
	return results.map((r) => ({ path: r.filePath, messages: r.messages.filter((m) => ours(m, mine)) }));
}

/** Leaves out what the native side reports itself: syntax errors, and comments about its own rules. */
function ours(m, mine) {
	if (m.ruleId) return mine.has(m.ruleId);
	if (m.fatal) return true;
	const names = [...m.message.matchAll(/'([^']+)'/g)].map((x) => x[1]);
	return /^Unused eslint-/.test(m.message) && names.length > 0 && names.every((x) => mine.has(x));
}
