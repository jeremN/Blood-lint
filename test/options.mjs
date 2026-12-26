// Compares what bloodlint says about rules' options with what ESLint and oxlint said about the same ones.
// The options in the recorded tests of both have to be fine as well. ESLint's words have to be the same. Whatever oxlint accepts has to be fine; what it refuses may be, as bloodlint also takes ESLint's options.
// usage: node test/options.mjs [CASES.jsonl] [--show N] [--write-known]
import { spawnSync } from 'node:child_process';
import { CASES, idOf, judge, readText } from './cases.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--show');
const show = at < 0 ? 0 : +args.splice(at, 2)[1];
const file = args.find((a) => !a.startsWith('--')) ?? `${CASES}options.jsonl.br`;
const lines = readText(file).trim().split('\n');
if (file.endsWith('cases/options.jsonl.br')) {
	const real = new Set();
	for (const suite of ['eslint', 'oxlint']) {
		for (const l of readText(`${CASES}${suite}.jsonl.br`).split('\n')) {
			const { rule, options } = l ? JSON.parse(l) : {};
			if (options?.length) real.add(JSON.stringify(suite === 'eslint' ? { rule, options, says: '' } : { rule, options, ox: true, ok: true }));
		}
	}
	lines.push(...real);
}
const run = spawnSync(process.env.BLOODLINT || 'dist/bloodlint', ['--conform-options'], { input: `${lines.join('\n')}\n`, maxBuffer: 1 << 30 });
if (run.error || run.status !== 0) throw run.error ?? new Error(`bloodlint failed: ${run.stderr}`);
const got = run.stdout.toString().split('\n');
const failures = [];
const count = { eslint: 0, oxlint: 0, both: 0, taken: 0 };
const taken = {};
lines.forEach((l, i) => {
	const c = JSON.parse(l);
	const says = JSON.parse(got[i]);
	count[c.ox ? 'oxlint' : 'eslint']++;
	if (c.ox ? !c.ok || !says : says === c.says) {
		if (c.ox && !c.ok) {
			if (says) count.both++;
			else {
				count.taken++;
				(taken[c.rule] ??= []).push(JSON.stringify(c.options));
			}
		}
		return;
	}
	if (failures.length < show) console.log(`-- ${c.ox ? 'oxlint' : 'eslint'} ${c.rule} ${JSON.stringify(c.options)}\n want ${JSON.stringify(c.says ?? '')}\n got  ${JSON.stringify(says)}`);
	failures.push({ name: `${c.ox ? 'oxlint' : 'eslint'}/${c.rule}`, id: idOf(c.options), code: JSON.stringify(c.options) });
});
if (show) for (const [r, l] of Object.entries(taken)) console.log(`oxlint refuses ${r} ${l.length}  ${l.slice(0, 3).join('  ').slice(0, 200)}`);
console.log(`${lines.length - failures.length}/${lines.length} options judged the same: ${count.eslint} by ESLint's words; of ${count.oxlint} for oxlint, ${count.both} are refused by both and ${count.taken} by oxlint alone`);
judge('options', failures);
