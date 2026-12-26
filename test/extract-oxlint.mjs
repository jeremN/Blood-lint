// Records what oxlint reports for the cases in the tests of its rules, in test/cases/oxlint.jsonl.br, and packs the files they import.
// usage: node test/extract-oxlint.mjs [WORK]   WORK is a directory to download oxc and oxlint to, kept for the next time
// Another version: change COMMIT and OXLINT, run this, then `node test/ox.mjs --write-known` once the new differences are looked at.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASES, checkout, npmInstall, writePacked } from './cases.mjs';

const COMMIT = '5eb919e6cb671a8067009566234e2d44a87f060c'; // 2026-12-25
const OXLINT = '1.99.0';

const PART = process.env.BLOODLINT_PART;
const work = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), 'bloodlint-cases-')));
const oxc = join(work, 'oxc/crates/oxc_linter');
const fixtures = join(oxc, 'fixtures/import');
const oxlint = join(work, 'node_modules/oxlint/bin/oxlint');

/** The tokens of Rust source, as far as the tests need them: strings, characters, numbers, names and punctuation. */
function lex(s) {
	const out = [];
	const escapes = { n: '\n', r: '\r', t: '\t', 0: '\0' };
	for (let i = 0; i < s.length; ) {
		const c = s[i];
		let m;
		if (/\s/.test(c)) i++;
		else if (s.startsWith('//', i)) while (i < s.length && s[i] !== '\n') i++;
		else if (s.startsWith('/*', i)) {
			// These nest.
			for (let depth = 0; ; ) {
				if (s.startsWith('/*', i)) depth++;
				else if (s.startsWith('*/', i)) depth--;
				else {
					i++;
					continue;
				}
				i += 2;
				if (!depth) break;
			}
		}
		else if ((m = /^b?r(#*)"/.exec(s.slice(i, i + 12)))) {
			const from = i + m[0].length;
			const to = s.indexOf(`"${m[1]}`, from);
			out.push({ k: 's', v: s.slice(from, to) });
			i = to + 1 + m[1].length;
		} else if (c === '"') {
			let v = '';
			for (i++; s[i] !== '"'; ) {
				if (s[i] !== '\\') {
					v += s[i++];
					continue;
				}
				const d = s[i + 1];
				if (d === '\n') for (i += 2; /\s/.test(s[i]); ) i++;
				else if (d === 'u') {
					const end = s.indexOf('}', i);
					v += String.fromCodePoint(parseInt(s.slice(i + 3, end), 16));
					i = end + 1;
				} else if (d === 'x') {
					v += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
					i += 4;
				} else {
					v += escapes[d] ?? d;
					i += 2;
				}
			}
			i++;
			out.push({ k: 's', v });
		} else if ((m = /^'(\\.|[^'\\])'/.exec(s.slice(i, i + 5)))) {
			out.push({ k: 'c', v: m[1] });
			i += m[0].length;
		} else if ((m = /^-?\d[\d_]*(\.\d+)?/.exec(s.slice(i, i + 40)))) {
			out.push({ k: 'n', v: +m[0].replace(/_/g, '') });
			i += m[0].length;
		} else if ((m = /^[A-Za-z_][\w]*!?/.exec(s.slice(i, i + 80)))) {
			out.push({ k: 'i', v: m[0] });
			i += m[0].length;
		} else {
			out.push({ k: 'p', v: c });
			i++;
		}
	}
	return out;
}

/** Thrown for code that isn't a plain value, such as a call of a helper. */
class NotPlain extends Error {}

class Reader {
	constructor(tokens, i = 0) {
		this.t = tokens;
		this.i = i;
	}
	at(v) {
		return this.t[this.i] && this.t[this.i].k !== 's' && this.t[this.i].v === v;
	}
	need(v) {
		if (!this.at(v)) throw new NotPlain(v);
		this.i++;
	}
	/** Items up to a closing bracket, with commas between them. */
	list(close, item) {
		while (!this.at(close)) {
			item();
			if (this.at(',')) this.i++;
			else if (!this.at(close)) throw new NotPlain();
		}
		this.i++;
	}
	json() {
		const x = this.t[this.i];
		if (!x) throw new NotPlain();
		this.i++;
		if (x.k === 's' || x.k === 'n') return x.v;
		if (x.v === 'null') return null;
		if (x.v === 'true' || x.v === 'false') return x.v === 'true';
		if (x.v === '[') {
			const out = [];
			this.list(']', () => out.push(this.json()));
			return out;
		}
		if (x.v !== '{') throw new NotPlain();
		const out = {};
		this.list('}', () => {
			const key = this.t[this.i++];
			if (key.k !== 's') throw new NotPlain();
			this.need(':');
			out[key.v] = this.json();
		});
		return out;
	}
	value() {
		const x = this.t[this.i];
		if (!x) throw new NotPlain();
		let v;
		this.i++;
		if (x.k === 's') v = x.v;
		else if (x.v === 'None') v = null;
		else if (x.v === 'Some') {
			this.need('(');
			v = this.value();
			if (this.at(',')) this.i++;
			this.need(')');
		} else if (x.v === '(') {
			const items = [];
			this.list(')', () => items.push(this.value()));
			v = items.length === 1 ? items[0] : Object.assign(items, { tuple: true });
		} else if (x.v === 'json!') {
			this.i++;
			v = this.json();
			if (this.at(',')) this.i++;
			this.i++;
		} else if (['serde_json', 'std', 'path'].includes(x.v)) {
			this.need(':');
			this.need(':');
			return this.value();
		} else if (x.v === 'PathBuf' || x.v === 'Path') {
			this.need(':');
			this.need(':');
			this.i++;
			this.need('(');
			v = this.value();
			this.need(')');
		} else if (x.v === 'FixKind') {
			this.need(':');
			this.need(':');
			v = { kind: this.t[this.i++].v };
		} else throw new NotPlain(x.v);
		while (this.at('.') && ['to_string', 'into', 'to_owned', 'clone', 'as_str'].includes(this.t[this.i + 1]?.v)) {
			this.i += 2;
			this.need('(');
			this.need(')');
		}
		return v;
	}
}

const is = (x, v) => x?.k === 'p' && x.v === v;
const opens = (x) => x.k === 'p' && '([{'.includes(x.v);
const closes = (x) => x.k === 'p' && ')]}'.includes(x.v);

/** Where the item at `i` ends: at a comma or the list's closing bracket. */
function itemEnd(t, i) {
	for (let depth = 0; i < t.length; i++) {
		if (opens(t[i])) depth++;
		else if (closes(t[i]) && !depth--) return i;
		else if (!depth && is(t[i], ',')) return i;
	}
	return i;
}

/** The cases that a rule's `Tester::new(NAME, PLUGIN, pass, fail)` runs, for those written as plain values. */
function casesOf(file) {
	// Some have their tests in files of their own.
	const dir = file.endsWith('mod.rs') ? dirname(file) : null;
	const files = dir ? readdirSync(dir, { recursive: true }).filter((f) => f === 'mod.rs' || /^tests\b.*\.rs$/.test(f)).sort().map((f) => join(dir, f)) : [file];
	const t = files.flatMap((f) => {
		const src = readFileSync(f, 'utf8');
		const from = src.search(/#\[test\]/);
		return from < 0 ? [] : lex(src.slice(from));
	});
	const out = [];
	let vecs = {};
	for (let i = 0; i < t.length; i++) {
		if (t[i].k !== 'i') continue;
		if (t[i].v === 'fn') vecs = {};
		else if (t[i].v === 'let') {
			let j = i + 1;
			if (t[j].v === 'mut') j++;
			const name = t[j].v;
			while (j < t.length && !is(t[j], '=') && !is(t[j], ';')) j++;
			j++;
			if (t[j]?.v !== 'vec!' || t[j + 1]?.v !== '[') continue;
			const items = [];
			for (j += 2; j < t.length && !is(t[j], ']'); ) {
				const r = new Reader(t, j);
				try {
					const v = r.value();
					if (!is(t[r.i], ',') && !is(t[r.i], ']')) throw new NotPlain();
					items.push(v);
					j = r.i;
				} catch (e) {
					if (!(e instanceof NotPlain)) throw e;
					j = itemEnd(t, j);
				}
				if (is(t[j], ',')) j++;
			}
			vecs[name] = items;
			i = j;
		} else if (t[i].v === 'Tester' && t[i + 3]?.v === 'new') {
			const args = [];
			let j = i + 5;
			for (; ; j++) {
				const end = itemEnd(t, j);
				args.push(t.slice(j, end));
				j = end;
				if (!is(t[j], ',')) break;
			}
			// What's called on it: `.with_import_plugin(true).change_rule_path("x.js")` and the like.
			const mods = {};
			for (j++; j < t.length && !is(t[j], ';'); j++) if (is(t[j], '.')) mods[t[j + 1].v] = is(t[j + 3], ')') ? true : t[j + 3]?.v;
			const items = (arg) => {
				const name = arg?.find((x) => x.k === 'i')?.v;
				if (name !== 'vec!') return vecs[name] ?? [];
				const r = new Reader(arg, arg.findIndex((x) => x.v === 'vec!') + 2);
				const list = [];
				try {
					r.list(']', () => list.push(r.value()));
				} catch {
					// The ones before still count.
				}
				return list;
			};
			for (const arg of [args[2], args[3]]) {
				for (const c of items(arg)) {
					const [code, options, config, path] = c?.tuple ? c : [c];
					if (typeof code === 'string') out.push({ code, options: options ?? null, config: config ?? null, path: path ?? null, mods });
				}
			}
			for (const c of vecs[mods.expect_fix] ?? []) {
				if (c?.tuple && typeof c[0] === 'string' && typeof c[1] === 'string') out.push({ code: c[0], options: c[2]?.kind ? null : (c[2] ?? null), config: null, path: null, mods });
			}
		}
	}
	const seen = new Set();
	return out.filter((c) => {
		const key = JSON.stringify([c.code, c.options, c.config, c.path, c.mods]);
		return !seen.has(key) && seen.add(key);
	});
}

const asList = (options) => (options === null ? [] : Array.isArray(options) ? options : [options]);

/** Runs the cases of one rule in oxlint, as many at a time as can share a configuration file. */
function* record(plugin, name, file, dir) {
	const scope = plugin.replace('_', '-');
	const rule = scope === 'eslint' ? name : `${scope}/${name}`;
	// These look at the other files, or at their own name, so each case has to be alone.
	const alone = plugin === 'import' && ['no-cycle', 'no-self-import', 'export'].includes(name);
	const groups = Map.groupBy(casesOf(file), (c) => JSON.stringify([alone && [c.code, c.options, c.mods], c.config?.settings ?? null, c.mods.with_import_plugin, c.mods.with_jest_plugin, c.mods.with_vitest_plugin]));
	for (const group of groups.values()) {
		rmSync(dir, { recursive: true, force: true });
		mkdirSync(dir, { recursive: true });
		const { mods, config } = group[0];
		const plugins = [...new Set([scope, ...['import', 'jest', 'vitest'].filter((p) => mods[`with_${p}_plugin`])])];
		const isTest = plugins.includes('jest') || plugins.includes('vitest');
		const shared = plugins.includes('import');
		if (shared) cpSync(fixtures, dir, { recursive: true });
		const overrides = group.map((c, i) => {
			let path = typeof c.mods.change_rule_path === 'string' ? c.mods.change_rule_path : `${name.replaceAll('-', '_')}.tsx`;
			if (typeof c.mods.change_rule_path_extension === 'string') path = path.replace(/\.\w+$/, `.${c.mods.change_rule_path_extension}`);
			if (alone) c.at = path;
			else if (shared) c.at = `c${i}__${basename(path)}`;
			else c.at = `c${i}/${c.path ? c.path.replace(/^\.?\//, '') : isTest ? path.replace(/\.\w+$/, '.test.tsx') : path}`;
			mkdirSync(dirname(join(dir, c.at)), { recursive: true });
			writeFileSync(join(dir, c.at), c.code);
			return { files: [shared ? c.at : `c${i}/**`], rules: { [rule]: ['error', ...asList(c.options)] }, ...(c.config?.env && { env: c.config.env }), ...(c.config?.globals && { globals: c.config.globals }) };
		});
		writeFileSync(join(dir, '.oxlintrc.json'), JSON.stringify({ plugins, categories: { correctness: 'off' }, overrides, ...(config?.settings && { settings: config.settings }) }));
		const run = (...args) => spawnSync(process.execPath, [oxlint, '--no-ignore', '-c', '.oxlintrc.json', ...args, '.'], { cwd: dir, encoding: 'utf8', maxBuffer: 2 ** 28 });
		const r = run('-f', 'json');
		let report;
		try {
			report = JSON.parse(r.stdout);
		} catch {
			console.error(`${rule}: ${(r.stdout + r.stderr).slice(0, 300).replace(/\n/g, ' ')}`);
			continue;
		}
		const by = Map.groupBy(report.diagnostics, (d) => d.filename.replace(/^\.\//, ''));
		run('--fix');
		for (const c of group) {
			const found = by.get(c.at) ?? [];
			// One without a code says that the file doesn't parse.
			const broken = found.find((d) => !d.code);
			const fixed = existsSync(join(dir, c.at)) ? readFileSync(join(dir, c.at), 'utf8') : c.code;
			yield {
				rule, code: c.code, file: c.at.replace(/^c\d+(__|\/)/, ''), options: asList(c.options),
				settings: c.config?.settings, env: c.config?.env, globals: c.config?.globals, fixtures: shared || undefined, plugins,
				...(broken ? { error: broken.message } : { out: found.map((d) => ({ at: d.labels[0]?.span.offset ?? null, len: d.labels[0]?.span.length ?? null, msg: d.message, help: d.help })) }),
				...(fixed !== c.code && { fixed }),
			};
		}
	}
}

/** Every rule that oxlint has and runs without types. */
function rules() {
	const known = new Set(JSON.parse(spawnSync(process.execPath, [oxlint, '--rules', '-f', 'json'], { encoding: 'utf8' }).stdout).filter((r) => !r.type_aware).map((r) => `${r.scope}/${r.value}`));
	const out = [];
	const root = join(oxc, 'src/rules');
	for (const plugin of readdirSync(root).filter((d) => d !== 'shared' && statSync(join(root, d)).isDirectory())) {
		for (const entry of readdirSync(join(root, plugin))) {
			const file = entry.endsWith('.rs') ? join(root, plugin, entry) : join(root, plugin, entry, 'mod.rs');
			const name = entry.replace(/\.rs$/, '').replaceAll('_', '-');
			if (known.has(`${plugin}/${name}`) && existsSync(file)) out.push([plugin, name, file]);
		}
	}
	return out.sort((a, b) => (`${a[0]}/${a[1]}` < `${b[0]}/${b[1]}` ? -1 : 1));
}

if (PART) {
	const [part, parts] = PART.split('/').map(Number);
	const dir = join(work, `run${part}`);
	const lines = [];
	for (const [i, rule] of rules().entries()) if (i % parts === part) for (const c of record(...rule, dir)) lines.push(`${JSON.stringify(c)}\n`);
	rmSync(dir, { recursive: true, force: true });
	writeFileSync(join(work, `part${part}.jsonl`), lines.join(''));
} else {
	checkout('https://github.com/oxc-project/oxc', COMMIT, join(work, 'oxc'));
	npmInstall(work, `oxlint@${OXLINT}`);
	const parts = Math.min(availableParallelism(), 8);
	const codes = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise((done) => {
		spawn(process.execPath, [fileURLToPath(import.meta.url), work], { env: { ...process.env, BLOODLINT_PART: `${i}/${parts}` }, stdio: 'inherit' }).on('close', done);
	})));
	if (codes.some(Boolean)) throw new Error('a part failed');
	const lines = codes.flatMap((_, i) => readFileSync(join(work, `part${i}.jsonl`), 'utf8').split('\n').filter(Boolean));
	// The same order however many parts there were.
	const ruleOf = (l) => l.slice(9, l.indexOf('"', 9));
	lines.sort((a, b) => (ruleOf(a) < ruleOf(b) ? -1 : ruleOf(a) > ruleOf(b) ? 1 : 0));
	writePacked(join(CASES, 'oxlint.jsonl.br'), `${lines.join('\n')}\n`);
	const files = readdirSync(fixtures, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();
	writePacked(join(CASES, 'fixtures.json.br'), JSON.stringify(Object.fromEntries(files.map((f) => [f.slice(fixtures.length + 1).replaceAll('\\', '/'), readFileSync(f, 'base64')]))));
	console.log(`${lines.length} cases of ${new Set(lines.map(ruleOf)).size} rules, and ${files.length} files`);
}
