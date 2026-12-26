// Compares bloodlint's syntax trees, tokens and comments with espree's and typescript-eslint's.
// usage: node test/ast-diff.mjs CASES.jsonl [--show N]   (NODE_PATH must reach both parsers)
import {createRequire} from 'module'; import {execFileSync} from 'child_process'; import {idOf,judge,readText} from './cases.mjs';
const req=createRequire(process.env.PARSERS_FROM||import.meta.url), tsReq=createRequire(process.env.TS_FROM||import.meta.url);
const espree=req('espree'), espreeKeys=req('eslint-visitor-keys').KEYS, tsp=tsReq('@typescript-eslint/parser');
const show=+(process.argv[process.argv.indexOf('--show')+1]||0)||12;
const seen=new Map();
for(const l of readText(process.argv[2]).split('\n')){ if(!l)continue; const c=JSON.parse(l); if(!c.code.isWellFormed())continue;
  const st=c.lo?.sourceType||'module', jsx=!!(c.jsx||c.lo?.ecmaFeatures?.jsx), ret=st==='commonjs'||!!c.lo?.ecmaFeatures?.globalReturn;
  const k=[c.lang,st,jsx,ret,c.code].join('\0'); if(!seen.has(k))seen.set(k,{code:c.code,ts:c.lang==='ts',st,jsx,ret,rule:c.rule}); }
const cases=[...seen.values()];
const recs=cases.map(c=>{const b=Buffer.from(c.code),h=Buffer.alloc(5);h.writeUInt32LE(b.length);h[4]=(c.ts?1:0)|(c.jsx?2:0)|(c.st==='module'?4:0)|(c.ret?8:0);return Buffer.concat([h,b])});
const t0=performance.now(); const out=execFileSync(process.env.BLOODLINT||'dist/bloodlint',['--dump-trees'],{input:Buffer.concat(recs),maxBuffer:1<<30}).toString().split(/^=\n/m); const ms=performance.now()-t0;
const norm=t=>t.replace(/^TS(Any|Unknown|Never|String|Number|Boolean|Symbol|Object|BigInt|Undefined|Void|Null|Intrinsic)Keyword$/,'TSKeywordType').replace(/^TSAbstract/,'').replace(/^(Number|String|Bool|Null|RegExp|BigInt)Lit$/,'Literal');
function expected(c){ let ast,keys=espreeKeys;
  if(c.ts){const r=tsp.parseForESLint(c.code,{range:true,tokens:true,comment:true,sourceType:c.st==='module'?'module':'script',ecmaFeatures:{jsx:c.jsx,globalReturn:c.ret}});ast=r.ast;keys=r.visitorKeys}
  else ast=espree.parse(c.code,{ecmaVersion:'latest',range:true,tokens:true,comment:true,sourceType:c.st,ecmaFeatures:{jsx:c.jsx,globalReturn:c.ret}});
  const b=[0];for(let i=0;i<c.code.length;i++){const u=c.code.charCodeAt(i);b.push(b[i]+(u<128?1:u<2048?2:u>=0xd800&&u<0xe000?2:3))}
  const o=[];(function walk(n){ if(!n||!n.type)return; if(n.type!=='Program')o.push(norm(n.type)+' '+b[n.range[0]]+' '+b[n.range[1]]);
    for(const k of keys[n.type]||[]){const v=n[k];Array.isArray(v)?v.forEach(walk):walk(v)} })(ast);
  for(const t of ast.tokens)o.push('Token '+b[t.range[0]]+' '+b[t.range[1]]); for(const t of ast.comments)o.push('Comment '+b[t.range[0]]+' '+b[t.range[1]]);
  return o.sort(); }
let ok=0,bothFail=0,theyFail=0;const bad=[],why={};
cases.forEach((c,i)=>{ let e; try{e=expected(c)}catch{ if(out[i].startsWith('!'))bothFail++; else theyFail++; return }
  if(out[i].startsWith('!')){{const at=+out[i].slice(1),b=Buffer.from(c.code);bad.push([{...c,code:b.subarray(Math.max(0,at-110),at)+'<<<HERE>>>'+b.subarray(at,at+60)},'PARSE '+out[i].trim()])}why['rejects valid code']=(why['rejects valid code']||0)+1;return}
  const g=out[i].trim().split('\n').filter(x=>x&&!x.startsWith('K.Program')).map(x=>{const[k,s,f]=x.replace('K.','').split(' ');return norm(k)+' '+s+' '+f}).sort();
  if(g.join()===e.join()){ok++;return}
  const G=new Set(g),E=new Set(e); const miss=e.filter(x=>!G.has(x)),extra=g.filter(x=>!E.has(x)); const key='-'+(miss[0]||'dup').split(' ')[0]+' +'+(extra[0]||'dup').split(' ')[0]; why[key]=(why[key]||0)+1; bad.push([c,'missing '+miss.slice(0,3)+' | extra '+extra.slice(0,3)]);});
console.log(`${cases.length} programs: ${ok} identical, ${bad.length} different, ${bothFail} rejected by both, ${theyFail} accepted only by us; ${ms.toFixed(0)} ms for all of ours`);
console.log(Object.entries(why).sort((a,b)=>b[1]-a[1]).slice(0,25));
for(const [c,w] of bad.slice(0,show))console.log('---',c.rule,c.ts?'ts':'js',c.st,c.jsx?'jsx':'','\n'+c.code.slice(0,220)+'\n  =>',w.slice(0,300));
judge(process.env.SUITE||'ast',bad.map(([c])=>({name:c.ts?'ts':'js',code:c.code,id:idOf(c.code,c.st,c.jsx)})));
