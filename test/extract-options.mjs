// Records what ESLint and oxlint say about random options for their rules, in test/cases/options.jsonl.br.
// usage: node test/extract-options.mjs [WORK] [OUT] [ROUNDS] [SEED]; it installs both in WORK, by default a new directory.
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { CASES, npmInstall, readText, writePacked } from './cases.mjs';
import { random, refusedByOxlint } from './options-random.mjs';

const [work = mkdtempSync(join(tmpdir(), 'bloodlint-options-')), out = `${CASES}options.jsonl.br`, rounds = '32', seed = '1'] = process.argv.slice(2);
npmInstall(work, 'eslint@10.17.0', 'oxlint@1.99.0');
const need = createRequire(join(work, 'x.js'));
const { Linter } = need('eslint');
const rules = need('eslint/use-at-your-own-risk').builtinRules;
const schemas = await tables();
const r = random(+seed);

/** The schemas as the program has them. */
async function tables() {
	const text = readText(new URL('../src/schemas.blood', import.meta.url).pathname);
	const [es, ox] = text.split('OXLINT_SCHEMAS').map((part) =>
		new Map([...part.matchAll(/RuleSchema \{ name: "([^"]+)", schema: "((?:\\.|[^"\\])*)"/g)].map(([, n, s]) => [n, s && JSON.parse(JSON.parse(`"${s.replaceAll('$$', '$')}"`))])));
	return { es, ox };
}

const pool = {};
for (const f of ['oxlint', 'eslint']) {
	for (const l of readText(`${CASES}${f}.jsonl.br`).split('\n')) {
		const c = l && JSON.parse(l);
		if (c.options?.length) (pool[c.rule] ??= new Set()).add(JSON.stringify(c.options));
	}
}
for (const k in pool) pool[k] = [...pool[k]].map((x) => JSON.parse(x));

const seen = new Set();
const fresh = (x) => !seen.has(x = JSON.stringify(x)) && !!seen.add(x);
const cases = [];
const linter = new Linter();
for (const [rule, schema] of schemas.es) {
	if (!rules.has(rule)) throw new Error(`no rule ${rule}`);
	for (let i = 0; i < (schema ? +rounds : 2); i++) {
		const options = schema ? r.options(schema, pool[rule]) : [r.junk()];
		if (!options.length || !fresh([rule, options])) continue;
		let says = '';
		try {
			linter.verify('', { rules: { [rule]: [2, ...options] } });
		} catch (e) {
			if (!e.message.includes(`Key "${rule}":\n`)) throw e;
			says = e.message.slice(e.message.indexOf(`Key "${rule}":\n`) + rule.length + 8).split('\nOccurred while')[0];
		}
		cases.push({ rule, options, says });
	}
}
const batches = Array.from({ length: +rounds }, () => {
	const batch = {};
	for (const [rule, schema] of schemas.ox) {
		const options = schema ? r.options(schema, pool[rule]) : [r.junk()];
		if (options.length && fresh(['ox', rule, options])) batch[rule] = options;
	}
	return batch;
});
const found = [];
let next = 0;
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
	while (next < batches.length) {
		const i = next++;
		found[i] = await refusedByOxlint(join(work, 'node_modules/oxlint/bin/oxlint'), batches[i]);
	}
}));
// Rules that take no options, or whose options nobody looks at, are worth two cases.
const plain = {};
batches.forEach((b, i) => {
	for (const [rule, options] of Object.entries(b)) {
		if (!schemas.ox.get(rule)?.items && !schemas.ox.get(rule)?.anyOf && (plain[rule] = (plain[rule] ?? 0) + 1) > 2) continue;
		cases.push({ rule, options, ox: true, ok: !found[i].has(rule) });
	}
});
writePacked(out, `${cases.map((c) => JSON.stringify(c)).join('\n')}\n`);
console.log(`${cases.length} cases, ${cases.filter((c) => c.says || c.ok === false).length} of them wrong`);
