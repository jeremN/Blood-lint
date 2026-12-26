// Random rule options, right and wrong ones, and what the real oxlint says about them.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLUGINS = ['oxc', 'typescript', 'react', 'unicorn', 'import', 'jsdoc', 'jest', 'vitest', 'jsx-a11y', 'nextjs', 'react-perf', 'promise', 'node', 'vue'];

/** Numbers from a seed, so that every run makes the same options. */
export function random(seed) {
	const next = () => {
		seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
		return (seed >> 8) / 0x800000;
	};
	const pick = (a) => a[Math.floor(next() * a.length)];
	const junk = () => structuredClone(pick([null, 'zzz', -1, 1.5, {}, [], { zz: 1 }, true, 0, ['a'], 'never']));

	/** A value that a schema allows, or nearly: `not`, `if` and patterns aren't looked at. */
	function make(s, root = s) {
		if (s?.$ref) return make(s.$ref.slice(2).split('/').reduce((o, k) => o[k], root), root);
		if (!s || !Object.keys(s).length) return structuredClone(pick(['a', 1, {}, [], true]));
		const some = s.anyOf ?? s.oneOf;
		if (some && !s.properties) return make(pick(some), root);
		if (s.allOf) return make(s.allOf[0], root);
		if ('const' in s) return s.const;
		if (s.enum) return pick(s.enum);
		const type = Array.isArray(s.type) ? pick(s.type) : (s.type ?? (s.items ? 'array' : undefined));
		if (type === 'object' || (!type && s.properties)) {
			const o = {};
			for (const k in s.properties ?? {}) if (s.required?.includes(k) || next() < 0.35) o[k] = make(s.properties[k], root);
			if (typeof s.additionalProperties === 'object' && next() < 0.6) o[`k${Math.floor(next() * 3)}`] = make(s.additionalProperties, root);
			return o;
		}
		if (type === 'array') {
			if (Array.isArray(s.items)) {
				return s.items.slice(0, Math.max(s.minItems ?? 0, Math.floor(next() * (s.items.length + 1)))).map((x) => make(x, root));
			}
			return Array.from({ length: (s.minItems ?? 0) + Math.floor(next() * 3) }, () => make(s.items, root));
		}
		if (type === 'boolean') return next() < 0.5;
		if (type === 'integer' || type === 'number') return Math.floor(next() * 6) + (s.minimum ?? 0);
		return type === 'null' ? null : pick(['a', '^b$', 'foo', 'always', 'é']);
	}

	/** The same value with something wrong in it, most of the time. */
	function damage(v) {
		if (next() < 0.25 || v === null || typeof v !== 'object') return junk();
		if (Array.isArray(v)) {
			if (!v.length || next() < 0.2) return [...v, junk()];
			const i = Math.floor(next() * v.length);
			return v.with(i, damage(v[i]));
		}
		const o = { ...v };
		const keys = Object.keys(o);
		if (!keys.length || next() < 0.35) {
			o[pick(['zz', 'max', 'ignore'])] = junk();
			return o;
		}
		const k = pick(keys);
		const way = next();
		if (way < 0.4) {
			if (way < 0.3) o[`${k}x`] = o[k];
			delete o[k];
		} else o[k] = damage(o[k]);
		return o;
	}

	/** One rule's list of options; `pool` holds real ones. */
	function options(schema, pool) {
		const o = pool?.length && next() < 0.4 ? structuredClone(pick(pool)) : [make(schema)].flat();
		if (next() < 0.6) {
			if (!o.length || next() < 0.1) o.push(junk());
			else {
				const i = Math.floor(next() * o.length);
				o[i] = damage(o[i]);
			}
		}
		return o;
	}
	return { next, pick, junk, make, options };
}

/** The rules whose options oxlint refuses, of `{rule: options}`. */
export function refusedByOxlint(oxlint, rules) {
	const dir = mkdtempSync(join(tmpdir(), 'bloodlint-options-'));
	writeFileSync(join(dir, 'a.js'), '');
	writeFileSync(join(dir, 'c.json'), JSON.stringify({ plugins: PLUGINS, rules: Object.fromEntries(Object.entries(rules).map(([k, o]) => [k, ['error', ...o]])) }));
	return new Promise((done, fail) => {
		const p = spawn(process.execPath, [oxlint, '-c', 'c.json', 'a.js'], { cwd: dir });
		let text = '';
		p.stdout.on('data', (x) => (text += x));
		p.stderr.on('data', (x) => (text += x));
		p.on('close', (code) => {
			rmSync(dir, { recursive: true });
			const bad = new Set([...text.matchAll(/Invalid configuration for rule `(?:eslint\/)?([^`]+)`/g)].map((m) => m[1]));
			if (code && !bad.size) fail(new Error(`oxlint failed: ${text.slice(0, 500)}`));
			else done(bad);
		});
	});
}
