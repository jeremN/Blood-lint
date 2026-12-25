// Snippets for every TypeScript construct that test/exts.mjs should see. usage: node test/exts-snippets.cjs OUT.jsonl
const S=String.raw; const dts=[],ts=[];
ts.push(
S`function f(a: string): void; function f(a: number): void; function f(a: any) { return a } f(1);`,
S`function g(a: string): void; function g(b: number): void; function g(c: any) {}`,
S`export function f(a: string): void; export function f(b: number): void; export function f(c: any) {}`,
S`export default function f(a: string): void; export default function f(b: number): void; export default function f(c: any) {}`,
S`class A { m(a: string): void; m(b: number): void; m(c: any) {} static m() {} static m() {} get x() { return 1 } set x(v) {} get x() { return 2 } ['y']() {} ['y']() {} 'z' = 1; z = 2; }`,
S`abstract class A { abstract m(a: string): void; abstract x: number; abstract get y(): number; private abstract z: string; m2() {} protected constructor() {} } class B extends A { override m2() {} private constructor() { super() } }`,
S`class A { constructor(private a: string, public b = 1, readonly c?: number, protected override d: string) {} } class B { constructor(private x) { this.x } private constructor() {} }`,
S`class A { constructor(@Inject() a: string, @Dec private b) {} } class B extends A { constructor(@Inject() a) { super(a) } } class C extends A { public constructor() { super() } } class D { public constructor() {} } class E extends A { constructor(a, b) { super(a, b) } }`,
S`class A { private a = 1; private b; private c() {} private get d() { return 1 } private set e(v) {} static private f = 1; #g = 2; static #h; private static i() {} private readonly j = this.b; m() { this.a = 2; this.c(); this.e = 1; A.f; this.#g++; A.#h ||= 1; } }`,
S`class A { private a; private b; private c; private d; private e; m(o: A) { o.a; const self = this; self.b; const { c } = this; let t = this; t = null; t.d; function k(this: A) { this.e } } }`,
S`class A { private a; private b; private c; private d; static private s; m = (o: A) => o.a; n = function q(o: A) { return o.b }; k(o: typeof A) { o.s; ({ x: this.c } = o); [this.d] = o; } }`,
S`class A { private 'a' = 1; private ['b'] = 1; private [${'`c`'}] = 1; private 1 = 2; m() { this['a']; this.b; this[${'`c`'}]; this[1] } } class B { private x; m() { class C { private x; k(b: B) { b.x; this.x = 1 } } } }`,
S`class A { private accessor a = 1; accessor #b = 1; private accessor c = 1; m() { this.a = 2 } } class B { private m(a: string): void; private m(a: any) {} private n; constructor() { this.n += 1; this.n ??= 1; for (this.n of []) ; } }`,
S`class A { private a; private b; private c; static { this.a; A.b } static x = this.c; static y = () => { this.a } }`,
S`declare module 'foo' { export interface A { a: string } interface B {} type C = string; const x: number; function f(): void; class D {} enum E { A } namespace N { const q: number } export default x; }`,
S`declare module 'foo' { interface B {} type C = string; const x: number; let y; var z = 1; function f(): void; class D {} enum E { A } namespace N { const q: number; let r } }`,
S`declare module 'foo' { interface B {} const x: number; export { x } } declare module 'bar' { interface B {} const x: number; export = x }`,
S`declare namespace N { const a: number; let b: string; namespace M { let c; interface I {} type T = 1 } export namespace O { let d } }`,
S`namespace N { const a = 1; export const b = 2; interface I {} export type T = 1; namespace M { let c; } declare namespace P { let q } } namespace N { N.b }`,
S`declare global { interface Window { a: string } var foo: string; let bar; namespace X { let y } } export {};`,
S`declare global { interface Array<T> { x: T } const Map: any } export const Array = 1; interface Promise<T> {} class Symbol {}`,
S`enum E { A, B = A, C = 1, D = 'x', 'F-G' = 2, H = -1, I = +3, J = 1 << 2, A2 = A | B } enum F { E = E.A } const A = 1; enum G { A = A } declare enum X { a = 1 } const enum Y { q }`,
S`enum E { A } enum E { B = 1 } namespace E { export const x = 1 } enum U { A = U.B, B }`,
S`export enum Foo { A } const A = 1; function f() { enum A { x } enum Foo { y } }`,
S`function f<T>(x: T): T { return x } function g<T, U extends T = T>(x: U) {} const h = <T,>(x: T) => x; class K<T> { m<T>() {} static n<T>() {} static o<T>(): T; static o<T>(): T { return null } } type A<T> = {}; interface I<T> { m<T>(a: T): T }`,
S`type M<T> = { [K in keyof T]: T[K] }; type M2<T> = { [K in keyof T as K]: 1 }; type M3<K> = { [K in 'a']: 1 }; type M4 = { readonly [P in string]?: number };`,
S`type C<T> = T extends Array<infer U> ? U : never; type D<T> = T extends (infer U)[] ? 1 : 2; type E<U> = U extends (a: infer U) => infer R ? R : U; type F<T> = T extends { a: infer A extends string, b: infer A } ? A : 1;`,
S`import type { A, B } from 'foo'; import { type C, D, type E } from 'foo'; import type F from 'bar'; import type * as G from 'bar'; export type { A }; export { type C }; let x: B; let y: typeof D; let z: G.H;`,
S`import A from 'foo'; import { B } from 'foo'; import * as C from 'foo'; import D, { E, F as G } from 'bar'; type X = A | B | C.D | D | E; class Y implements G {} let q: X = null; q as unknown as Y;`,
S`import A = require('foo'); import B = require('bar'); import type C = require('foo'); import D = A.x; import E = N.M; export import F = A.y; namespace N { export namespace M {} } const z: C = 1;`,
S`const x = 1; export = x;`, S`class Foo {} namespace Foo { export const a = 1 } export = Foo;`,
S`import foo, { a, b } from 'foo';
import bar, { Bar } from 'bar';
import * as ns from 'bar';
import def, * as ns2 from 'foo';
import 'fs';
import { c, d, } from 'x'; // tail
import e, { f } from "y"; import g from 'z';
  import { h } from 'fs'
import {
  i,
  j, // comment
  k,
} from 'foo';
use(a, Bar, d, e, j, def);`,
S`import foo, { a, b } from 'foo'; import bar, { Bar, Baz } from 'bar'; foo; bar;`,
S`import foo, { type a } from 'foo'; import { type a as c, type b } from 'foo'; import {} from 'foo'; import {} from 'bar'; export * from 'foo'; export type * from 'foo'; export type * as x from 'foo'; export { type x as y } from 'foo'; export { x as z, type w } from 'bar'; export * as foo2 from 'fs'; export {} from 'foo'; import x1 = require('foo'); import type x2 = require('foo'); import x3 = require('bar'); export { Bar, default as d2 } from 'bar'; import { default as q, x } from 'bar'`,
S`@Component({ selector: 'a' }) class A { @Input() x: string; @Output() y = 1; @HostListener('a') m() {} @Dec() static n() {} @Dec private readonly z = () => {}; @Dec(this) q() {} @Dec accessor w = 1; }`,
S`@A.dec class A { @A.dec x = A; } @dec(() => B) class B {} const dec = 1; @C class C { static x = C } `,
S`interface A { a: string } class A { b = 1 } namespace A { export const x = 1 } function A2() {} namespace A2 { export let y } interface A2 {} type T = 1; const T = 2; export type U = T; export { T };`,
S`export interface Foo {} const Foo = 1; interface Bar {} export const Bar = 1; export namespace Baz { export type T = 1 } interface Baz {}`,
S`class A {} class A {} interface A {} function f() {} function f() {} namespace f {} enum E {} enum E {} namespace E {} interface I {} interface I {} type T = 1; type T = 2; var a; var a; let b; let b; var Object; interface Array {} type NodeListOf = 1; class Promise {}`,
S`function f() { interface I {} interface I {} class A {} namespace X {} { type A = 1; interface A {} var q; var q; } switch (1) { case 1: let a; let a; } for (let i, i;;) {} } class S { static { var a; var a } }`,
S`function f(this: void, a, b, c) {} function g(this: Foo, a, b, c) {} const h = (a, b, c, d) => {}; type F = (this: void, a, b, c) => void; type G = (a, b, c, d) => void; declare function k(a, b, c, d): void; class A { m(a, b, c, d) {} n(this: void, a, b, c, d) {} } interface I { m(a, b, c, d): void; (a, b, c, d): void; new (a, b, c, d): I } type J = new (a, b, c, d) => J;`,
S`function f(a = 1, b: number, c?: string, d) {} class A { constructor(private a = 1, b: string) {} m(a?: number, ...rest) {} n(a?, b) {} } (a?, b) => {}; ({ a } = {}, [b], c) => {}; function g(this: void, a = 1, b) {}`,
S`let a: string, b: number = 1, c; var d: { x: 1 }; const e: string = ''; declare let f: string; declare const g: 1; for (let i: number; i < 1;) {} for (const x of y) {} for (let q in {}) {} let [k]: string[]; let \u0061b: string; namespace N { let a: string } declare namespace O { let a; namespace P { let b; } }`,
S`new Array(); new Array; Array(); Array(1, 2); new Array(...a); Array?.(1, 2); new Array<Foo>(1, 2); new Array<Foo>(); new (Array)(1, 2); (Array)(); new Array(/* c */); new Array /* a */ (1, 2 /* b */); Array(1); foo
(Array)(1, 2); function g(Array) { return new Array(1, 2) } new Array(1, 2,); Array(1, 2).x; new Array(f(), (2))`,
S`function foo() {} class A { a() {} private constructor() {} } class B { protected constructor() {} } class C { constructor(private x) {} } class D extends A { override a() {} @d b() {} c() { /* x */ } async d() {} get e() {} set e(v) {} *g() {} static h() {} i = () => {}; j = function () {} } const f = () => {}; ({ a() {}, b: () => {}, get c() {}, d: function () {} });`,
S`function f(this: Foo) { this.a; () => this; function g() { this.b } } class A { a = this.b; b = () => this; c = function () { return this }; static d = this; accessor e = this; accessor f = () => this; accessor g = function () { this }; [this.x] = 1; @d(this) h; static { this; function q() { this } } m() { this; function r() { this } } } this; function G() { this } const H = function () { this }; ({ m() { this }, n: function () { this }, o: () => this }); accessor;`,
S`class A { accessor x = 1; } function f() { this } class B { accessor y = this; z() { function k() { this } } } () => { this };`,
S`for (var i = 0; i < 10; i++) { function f() { i; i } arr.push(() => i); (() => i)(); (function g() { g; i })(); (function () { return () => i })(); (async () => i)(); let j = i; (() => j); var k; () => k; k = 1; }`,
S`let a = 1; for (const x of y) { () => a; () => x; () => { let t: Foo; t as Bar; typeof Foo } } a = 2; let b; while (b) { () => b; function f(z: typeof b): asserts z is Q {} } let c; do { c = 1; (function () { (function () { c })(); }) } while (c); for (using d of e) { () => d }`,
S`for (let i in o) { undeclared = 1; () => undeclared; () => Promise; } for (;;) { () => foo; (() => { () => arguments })(); class A { m() { return i } } } var i; i = 1; for (const q of (() => i)()) {} for (var z = () => i; ;) {}`,
S`type A = 1; type B = -1; type C = 1 | 2 | -3; type D = Foo[0]; type E = Foo[1 | 2]; type F = Foo[(1 & -2)]; type G = [1, 2]; type H = Array<3>; type I = (1); type J = (1 | (2)); interface K { a: 4; b: -5 } class L { readonly a = 1; readonly b = -2; readonly c = +3; static readonly d = 4; e = 5; private readonly f = 1 + 2; readonly g = 1n } let m: 6; const n = 1 as 7; type O = 1n | -2n; enum P { a = 1, b = -1, c = +1, d = 1 + 2, e = ~1, f = 2n } abstract class Q { abstract readonly x: 1 }`,
S`foo?.(); foo?.bar; a && b(); a && b?.(); a && import('x'); a ? b?.() : c(); a ? b : c; import('x'); foo as any; (foo() as any); foo!; foo()!; <any>foo; <any>foo(); foo<string>; foo satisfies Bar; (a && b()) as any; (a ? b() : c())!; (import('y')); 'use strict'; ('x' as any); a, b; new Foo; new Foo as any; void 0; (foo<string>)!; class A {} declare module 'q' { 'use x'; }`,
S`'use strict' as any; 'use foo'!; function f() { 'a'; 'b' as string; ('c'); namespace N { 'use d'; x } }`,
S`const x = 1; type x = 2; function f(x: string) { type x = 1; { interface x {} } } type T = (x: number) => string; interface I { m(x: string): void; new (x): I; (x): I } declare function g(x: string): void; class A { m(x): void; m(x) {} } abstract class B { abstract m(x): void } type Ctor = new (x: 1) => void;`,
S`type Foo = 1; { const Foo = 1; } const Bar = 1; { type Bar = 1; interface Bar {} } import type Baz from 'x'; { const Baz = 1; type Baz = 1 } import { type Qux } from 'x'; { const Qux = 1; } declare module 'x' { interface Baz {} type Qux = 1; const Baz: 1 } declare module foo { interface Baz {} }`,
S`function a() { const b = 1; const c = 1; type D = 1; interface E {} class F {} enum G {} function h() {} } const b = 1; let c; type D = 1; interface E {} class F {} enum G {} function h() {}`,
S`const a = [].find(a => a); const b = foo(b => b) || 1; const { c = foo(c => c) } = {}; const d = new Foo(d => d); const e = function e() {}; const f = x || class f {}; const g = wrap(function g() {}); const h = (() => { const h = 1 })(); for (const i of foo(i => i)) {} const j = a ? function j() {} : function j() {}; const k = (function k() {}) as any;`,
S`class A<T> { static m<T>(x: T) {} n<T>() {} static o = <T,>(x: T) => x; k() { class B<T> {} return class C { static m<T>() {} } } } function f<T>() { function g<T>() {} type X<T> = T; type Y = <T>() => T }`,
S`const Object = 1; function f(Promise, Array, Record, name, window) { const undefined = 1; type Partial = 1; const Pick = 2; type Map = 1; let Symbol; type Symbol = 1 } type G = (Promise, Record, Math) => void;`,
S`foo; const foo = 1; new Bar(); class Bar {} f(); function f() {} type A = B; type B = 1; let x: typeof y; const y = 1; let z: E; enum E { A } E2.A; enum E2 { A } function g() { late; E3.A; new Late() } const late = 1; enum E3 { A } class Late {} export { q }; const q = 1; export { nope }; export default r; const r = 1; let i: I; interface I {} NS.x; namespace NS { export const x = 1 }`,
S`const a = a; let { b = b } = {}; let c = () => c; let d: typeof d = 1; for (const e of e) {} class F extends F { static x = F; y = F; static { F } } type G = (h: typeof k, k) => void; interface J { m(x: typeof J2): void } const J2 = 1; function p(a = b2, b2) {} function s(x = x) {} enum T { A = T.B, B } var u = u; export { u as v }; let w = (w as any)!;`,
S`@Foo class Bar {} class Foo {} @((x) => Self) class Self { @dec(Self) m() {} @dec(Late) n } class Late {}`,
S`function f(a, _b, { c, ...d }, [e, _f], ...g) { try {} catch (err) {} try {} catch ({ message }) {} try {} catch { } return d } const { h, ...i } = x; const [j, _k] = y; let l = 1; l = 2; let m; m = 3; let n = 0; n++; n += 1; n ||= 1; const o = o2 => o; let p; (p) = 1; [p] = [1]; ({ p } = {}); f; i;`,
S`for (const a in b) return; for (const c of d) { return } for (const e of f) { return; foo } let g; for (g in h) return 1; for (const [i, j] of k) return; for (const l in m) { } var n; for (n of o) { return } for (const { p } of q) { return }`.replace(/^/,'function z() {').replace(/$/,'} z'),
S`let a: number; a = 1; a; const b = 1; type B = typeof b; export const c: B = 1; function isFoo(x): x is Foo { return true } function asserts1(y): asserts y {} function sig(z, w: typeof z) {} const q: typeof q = 1; interface Self { a: Self } type Rec = { a: Rec }; namespace Sn { Sn } class Sc { a: Sc } enum Se { a = Se.b, b } function Sf() { Sf() } const arrow = () => arrow();`,
S`import React from 'react'; import { Foo } from 'x'; import h from 'h'; export const x = 1;`,
S`export default class A { private x } export default interface B {} export abstract class C {} class D {} export { D as E }; export as namespace Foo; declare const G; export { G }; export const [h1, { i1 }] = x; export default function () {}`,
S`class _A {} const _b = 1; _b; function _c(_d, e_) { return _d + _c } type _T = 1; let _t: _T; enum _E { _x } _E; class Used { static { } } class Static { static { foo } } using u = x; await using _u = y; export { _A }`,
S`class A { set x(v) {} set y([a, b]) {} constructor(readonly z, private w = 1) {} m(@Dec p, @Dec() q: string) {} f = (r: string) => {} } ({ set k(v) {}, set l({ m }) {}, n(o) {} }); A;`,
S`type Fn = (a: string, b: typeof a) => void; let fn: Fn; abstract class A { abstract m(p: string): void; constructor(x: number); constructor(x) {} } A; interface I { (a): void; new (b): I; m(c): void; readonly [key: string]: any; [k in 'x']: 1 } declare function d(e): void; type U<T> = T extends (...args: infer Args) => void ? 1 : 2`,
S`function f(a: number, b: typeof a, c?: string): asserts a is 1 {} f; const x = { y: 1 } as const; let u: typeof x.y; let v = <const>['a']; const z = 1; let w: typeof import('foo'); w; v; export type Q = typeof z;`,
S`/* global Foo, Bar:writable, Promise, Record, baz */ /* globals Foo */ var Foo; Bar = 1; new baz; interface Record {} let q: Bar`,
S`/*global a, b*/ /*global a*/ var a; function f(b) { c } let c: Record<string, 1>`,
S`var Map = 1; type Record = 1; function Foo(Map) {} let Iterator; interface Window {} class HTMLElement {}`,
S`class Foo implements Bar { method() {} private p() {} protected q() {} public r() {} #s() {} private t = () => {}; get u() { return 1 } @dec() v() {} @dec w = () => {}; accessor x = () => {}; accessor y = function () {}; accessor z = function named() {}; async *aa() {} 'quoted'() {} 1() {} ['a' + 'b']() {} [foo]() {} override bb() {} static cc() {} }`,
S`class A { foo() {} #bar() {} method() { return super.x } a = () => this; b = function () { this }; c = (x) => x; d = (function () {}); e = ((x) => 1); f<T extends () => void>() {} g = async x => x; h = <T,>(x: T) => x; [(function () { return 'a' })()]() {} i() { class B { x = this; [this.y]() {} @d(this) k() {} } } j() { () => this } k() { function q() { this } } static { this } }`,
S`class A { 'a b'() {} [${'`t`'}]() {} [null]() {} [1n]() {} [/x/]() {} 0x10() {} 1_0() {} 'constructor'() {} ['constructor']() {} [a.b]() {} [\u0061]() {} \u0062() {} constructor() {} constructor() {} }`,
S`export {}; let a; { let a } function f(a?: string): void; function f(a: any) {} type A = { a: string; b(a): void }; const o = { a, m(a) { return a } }; label: for (;;) { break label }`,
S`type A = import('foo').B; type B2 = typeof import('foo'); const { a, b: { c } } = require('foo'); let t: ${'`${A}-x`'}; type Tup = [first: A, second?: B2, ...rest: A[]]; let u: unique symbol; let fn: abstract new () => void; let g: asserts;`,
S`function outer() { var x; function inner() { var x; let y: typeof x } class K { x = x; static x = 1; m(x) { return x } } namespace N { export var x } } var x;`,
);
dts.push(
S`interface A {} type B = 1; declare const c: string; declare function f(a: string): void; declare class D { private x: string; m(a): void } declare enum E { A } declare namespace N { const q: 1; namespace M { let w } } declare module 'x' { let y }`,
S`interface A {} type B = 1; declare const c: string; export {}; `, S`interface A {} declare const c: string; export { c }`, S`import X from 'x'; interface A {} declare const c: X; export default c;`,
S`declare const a: 1; declare function f(a): void; declare namespace N { const a: 1; type a = 1; class a {} enum a {} } namespace O { const a: 1; let zz } declare global { const a: 1 }`,
S`declare module 'a' { const x: 1; export = x } declare module 'b' { interface Q {} export * from 'c' } declare module 'c' { interface Q {} export default Q } declare var Map; declare let foo, bar;`,
S`namespace A { interface B {} export interface C {} } export namespace D { interface E {} export { E } } class F {} let [g, { h }] = x; const i = i2; abstract class J {}`,
);
const out=[]; for(const c of ts){out.push({code:c,filename:'t.ts'});out.push({code:c,filename:'t.tsx',jsx:true});out.push({code:c+'\n;export {}',filename:'t.ts',lo:{}});if(!c.includes('await using'))out.push({code:c,filename:'t.ts',lo:{sourceType:'script'}})}
for(const c of dts){for(const lo of [{},{sourceType:'script'}])out.push({code:c,filename:'t.d.ts',lo})} for(const c of ts.filter((_,i)=>i%3==0))out.push({code:c,filename:'t.d.ts'});
out.push(...[S`import React from 'react'; const a = <div />;`,S`import React, { Fragment } from 'react'; import { Foo, Bar } from 'x'; const a = <><Foo.X b={1} /><Bar<string> /></>;`,S`const React = 1; <a>{1}</a>; <></>`,S`function F() { return <F x={-5} /> }`,S`import * as React from 'react'; import h from 'h'; export const x = <a.b />; class A { m() { return <this.x /> } }`].map(code=>({code,filename:'t.tsx',jsx:true})));
require('fs').writeFileSync(process.argv[2],out.map(x=>JSON.stringify(x)).join('\n'));console.log(out.length);
