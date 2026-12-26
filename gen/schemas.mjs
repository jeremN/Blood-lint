// Writes src/schemas.blood: the options every rule takes, from the schemas of ESLint and oxlint themselves.
// usage: node gen/schemas.mjs [WORK]; it installs both in WORK, by default a new directory.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npmInstall } from '../test/cases.mjs';
import { random, refusedByOxlint } from '../test/options-random.mjs';

const work = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'bloodlint-schemas-'));
npmInstall(work, 'eslint@10.17.0', 'oxlint@1.99.0');
const need = createRequire(join(work, 'x.js'));

const NESTED = ['items', 'additionalItems', 'additionalProperties', 'not', 'if', 'then', 'else', 'anyOf', 'oneOf', 'allOf'];
const NAMED = ['properties', 'patternProperties', 'definitions', '$defs'];
const DROP = ['description', 'markdownDescription', 'title', 'examples', '$comment', '$schema', 'format', 'enumDescriptions', 'markdownEnumDescriptions', 'deprecated', 'deprecationMessage'];

/** A schema without what doesn't decide anything. */
function trim(s, drop = DROP) {
	if (Array.isArray(s)) return s.map((x) => trim(x, drop));
	if (!s || typeof s !== 'object') return s;
	return Object.fromEntries(Object.entries(s).filter(([k]) => !drop.includes(k)).map(([k, x]) =>
		[k, NESTED.includes(k) ? trim(x, drop) : NAMED.includes(k) ? Object.fromEntries(Object.entries(x).map(([n, y]) => [n, trim(y, drop)])) : x]));
}

// ESLint: as its Config class makes them.
const eslint = [...need('eslint/use-at-your-own-risk').builtinRules].map(([name, rule]) => {
	const { schema, defaultOptions } = rule.meta;
	const full = Array.isArray(schema) ? (schema.length ? { type: 'array', items: schema, minItems: 0, maxItems: schema.length } : null) : schema || null;
	return [name, full ? JSON.stringify(trim(full)) : '', defaultOptions?.length ? JSON.stringify(defaultOptions) : ''];
});

// oxlint: a definition per rule, which lists the level first.
const { definitions } = JSON.parse(readFileSync(join(work, 'node_modules/oxlint/configuration_schema.json'), 'utf8'));
const inline = (s) => {
	if (Array.isArray(s)) return s.map(inline);
	if (!s || typeof s !== 'object') return s;
	if (typeof s.$ref === 'string') return inline(definitions[s.$ref.split('/').pop()]);
	return Object.fromEntries(Object.entries(s).map(([k, x]) => [k, inline(x)]));
};
/** What oxlint takes but doesn't document. */
const MORE = {
	'import/no-duplicates': (o) => { o.items[0].properties['prefer-inline'] = { type: 'boolean' }; },
	'typescript/no-empty-interface': (o) => { o.items[0].properties.allow_single_extends = { type: 'boolean' }; },
	// These take an object with anything in it.
	'no-unused-vars': (o) => { o.items[0] = { anyOf: [o.items[0], { type: ['object', 'null'] }] }; },
	'curly': (o) => { o.items[1] = { anyOf: [o.items[1], { type: 'null' }] }; },
	'no-extra-boolean-cast': (o) => { o.items[0].properties.enforceForLogicalOperands = { type: 'boolean' }; },
	'typescript/no-this-alias': (o) => { o.items[0].properties.allowNames = o.items[0].properties.allowedNames; },
	'no-empty-function': (o) => {
		const names = o.items[0].properties.allow.items.oneOf;
		for (const { enum: [n] } of [...names]) {
			const other = (/^(functions|methods|getters|setters|constructors)$/.test(n) ? n.slice(0, -1) : n).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
			names.push({ type: 'string', enum: [other] });
		}
	},
	'import/no-nodejs-modules': (o) => { o.items[0] = { type: 'object' }; delete o.maxItems; },
	'no-restricted-properties': (o) => { delete o.maxItems; o.items = { type: 'object' }; },
	'react/jsx-fragments': (o) => { o.items[0] = { anyOf: [o.items[0], { type: 'object' }] }; },
};
const oxlint = {};
for (const [name, rule] of Object.entries(definitions.DummyRuleMap.properties)) {
	const lists = [];
	let any = false;
	(function look(s) {
		const ref = s.$ref?.split('/').pop();
		if (ref === 'DummyRule') any = true;
		if (ref === 'DummyRule' || ref === 'RuleNoConfig') return;
		if (ref) return look(definitions[ref]);
		if (s.type === 'array') lists.push(s);
		for (const x of [...(s.anyOf ?? []), ...(s.allOf ?? []), ...(s.oneOf ?? [])]) look(x);
	})(rule);
	const all = lists.map((l) => {
		const s = trim(inline(l), [...DROP, 'default', 'uniqueItems']);
		if (Array.isArray(s.items)) s.items = s.items.slice(1);
		if (s.minItems) s.minItems--;
		if (s.maxItems) s.maxItems--;
		return s;
	});
	oxlint[name] = any ? null : !all.length ? { type: 'array', maxItems: 0 } : all.length > 1 ? { anyOf: all } : all[0];
	if (oxlint[name]) MORE[name]?.(oxlint[name]);
}

// oxlint is less strict than its schemas, and nothing it accepts should be refused here. So the real one is asked.
const bin = join(work, 'node_modules/oxlint/bin/oxlint');
const named = () => Object.keys(oxlint).filter((n) => oxlint[n]);
const ask = (make) => refusedByOxlint(bin, Object.fromEntries(named().map((n) => [n, make(n)]).filter(([, o]) => o)));
const wrong = [['zzz'], [-1], [1.5], [true], [null], [{ zz: 1 }], [['zz']]];
const refused = await Promise.all(wrong.map((o) => ask(() => o)));
let free = 0;
for (const n of named()) if (!refused.some((r) => r.has(n))) { oxlint[n] = null; free++; }
// Whether it looks at more options than a rule takes.
const r = random(1);
const full = (s) => s.items.map((x) => r.make(x));
let loose = 0;
for (const right of Array.from({ length: 16 }, () => Object.fromEntries(named().filter((n) => Array.isArray(oxlint[n].items)).map((n) => [n, full(oxlint[n])])))) {
	const [plain, more] = await Promise.all([refusedByOxlint(bin, right), refusedByOxlint(bin, Object.fromEntries(Object.entries(right).map(([n, o]) => [n, [...o, 1]])))]);
	for (const n of Object.keys(right)) if (!plain.has(n) && !more.has(n) && 'maxItems' in oxlint[n]) { delete oxlint[n].maxItems; delete oxlint[n].additionalItems; loose++; }
}
console.log(`oxlint takes any options for ${free} rules, and ignores further ones for ${loose}`);

const quote = (s) => `"${s.replace(/["\\]/g, '\\$&').replace(/\$/g, '$$$$')}"`;
const table = (rows) => rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
const es = table(eslint);
const ox = table(Object.entries(oxlint).map(([n, s]) => [n, s ? JSON.stringify(s) : '']));
writeFileSync(fileURLToPath(new URL('../src/schemas.blood', import.meta.url)), `/// Generated by \`gen/schemas.mjs\` from ESLint 10.17.0 and oxlint 1.99.0; don't edit.
namespace bloodlint

/// The JSON schema of a rule's list of options, and the options it has by itself.
pub struct RuleSchema { pub name: str, pub schema: str, pub defaults: str = "" }

/// ESLint's rules by name; no schema means no options.
pub const ESLINT_SCHEMAS: [RuleSchema; ${es.length}] = [
${es.map(([n, s, d]) => `    RuleSchema { name: "${n}", schema: ${quote(s)}${d ? `, defaults: ${quote(d)}` : ''} },`).join('\n')}
]

/// oxlint's rules by name; no schema means that it doesn't look at the options.
pub const OXLINT_SCHEMAS: [RuleSchema; ${ox.length}] = [
${ox.map(([n, s]) => `    RuleSchema { name: "${n}", schema: ${quote(s)} },`).join('\n')}
]
`);
console.log(es.length, 'rules of ESLint,', ox.length, 'of oxlint,', readFileSync(new URL('../src/schemas.blood', import.meta.url)).length, 'bytes');
