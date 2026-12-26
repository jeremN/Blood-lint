// Compares bloodlint's scopes, variables and references with eslint-scope's and typescript-eslint's.
// usage: node test/scope-diff.mjs CASES.jsonl [--show N]
import {createRequire} from 'module'; import {execFileSync} from 'child_process'; import {idOf,judge,readText} from './cases.mjs';
const req=createRequire(process.env.PARSERS_FROM||import.meta.url), tsReq=createRequire(process.env.TS_FROM||import.meta.url);
const espree=req('espree'), keys=req('eslint-visitor-keys').KEYS, escope=req('eslint-scope'), tsp=tsReq('@typescript-eslint/parser');
const show=process.argv.includes('--show')?+process.argv[process.argv.indexOf('--show')+1]:12;
const seen=new Map();
for(const l of readText(process.argv[2]).split('\n')){ if(!l)continue; const c=JSON.parse(l); if(!c.code.isWellFormed())continue;
  const st=c.lo?.sourceType||'module', jsx=!!(c.jsx||c.lo?.ecmaFeatures?.jsx), ret=st==='commonjs'||!!c.lo?.ecmaFeatures?.globalReturn;
  const k=[c.lang,st,jsx,ret,c.code].join('\0'); if(!seen.has(k))seen.set(k,{code:c.code,ts:c.lang==='ts',st,jsx,ret,rule:c.rule}); }
const cases=[...seen.values()];
const recs=cases.map(c=>{const b=Buffer.from(c.code),h=Buffer.alloc(5);h.writeUInt32LE(b.length);h[4]=(c.ts?1:0)|(c.jsx?2:0)|(c.st==='module'?4:0)|(c.ret?8:0);return Buffer.concat([h,b])});
const t0=performance.now(); const out=execFileSync(process.env.BLOODLINT||'dist/bloodlint',['--dump-scopes'],{input:Buffer.concat(recs),maxBuffer:1<<30}).toString().split(/^=\n/m); const ms=performance.now()-t0;
const SK={global:'Global',module:'Module',function:'Function','function-expression-name':'FunctionName',block:'Block',catch:'Catch',for:'For',switch:'Switch',class:'Class','class-field-initializer':'ClassField','class-static-block':'ClassStaticBlock',with:'With',type:'Type',tsModule:'TsModule',tsEnum:'TsEnum',conditionalType:'ConditionalType',functionType:'FunctionType',mappedType:'MappedType'};
function expected(c){ let ast,sm;
  if(c.ts){const r=tsp.parseForESLint(c.code,{range:true,sourceType:c.st==='module'?'module':'script',ecmaFeatures:{jsx:c.jsx,globalReturn:c.ret}});ast=r.ast;sm=r.scopeManager}
  else {ast=espree.parse(c.code,{ecmaVersion:'latest',range:true,sourceType:c.st,ecmaFeatures:{jsx:c.jsx,globalReturn:c.ret}});
    sm=escope.analyze(ast,{ignoreEval:true,nodejsScope:c.ret,ecmaVersion:2026,sourceType:c.st==='commonjs'?'script':c.st,childVisitorKeys:keys,fallback:()=>[],jsx:c.jsx})}
  const b=[0];for(let i=0;i<c.code.length;i++){const u=c.code.charCodeAt(i);b.push(b[i]+(u<128?1:u<2048?2:u>=0xd800&&u<0xe000?2:3))}
  const o=[],un=[],g=sm.globalScope||sm.scopes[0]; const key=s=>SK[s.type]+(s.block.type==='Program'?'':' '+b[s.block.range[0]]+' '+b[s.block.range[1]]);
  const rf=r=>b[r.identifier.range[0]]+':'+((r.isRead()?1:0)|(r.isWrite()?2:0)); const extra=new Map();
  for(const s of sm.scopes){o.push('S '+key(s));for(const r of s.references){const res=r.resolved; if(res&&!(res.defs.length===0&&res.name!=='arguments'))continue; const v=g.set.get(r.identifier.name); if(v&&v.defs.length){if(!extra.has(v))extra.set(v,[]);extra.get(v).push(r)} else if(r.identifier.name!=='const')un.push('U '+rf(r))}}
  for(const s of sm.scopes)for(const v of s.variables){ if(!v.defs.length&&v.name!=='arguments')continue;
    o.push('V '+key(s)+' '+v.name+' |'+v.defs.map(d=>' '+d.type.replace('TSEnumMemberName','TSEnumMember')+'@'+b[d.name.range[0]]).sort().join('')+' |'+[...new Set([...v.references,...(extra.get(v)||[])])].map(r=>' '+rf(r)).sort().join(''))}
  return [...o,...un].sort(); }
function ours(txt){ const o=[],sc=[]; for(const l of txt.split('\n')){ if(!l)continue; if(l[0]==='S'){const[,k,s,e]=l.split(' ');const kk=k.replace('SK.','');const key=kk+(kk==='Global'||kk==='Module'||(kk==='Function'&&sc.length===1&&sc[0]==='Global'&&ours.ret)?'':' '+s+' '+e);sc.push(key);o.push('S '+key)}
    else if(l[0]==='V'){const m=/^V (\d+) (\S*) \|(.*) \|(.*)$/.exec(l);const srt=x=>x.replace(/DK\./g,'').split(' ').filter(Boolean).sort().map(y=>' '+y).join('');o.push('V '+sc[m[1]]+' '+m[2]+' |'+srt(m[3])+' |'+srt(m[4]))} else o.push(l) } return o.sort(); }
let ok=0,skip=0;const bad=[],why={};
cases.forEach((c,i)=>{ let e; try{e=expected(c)}catch(x){skip++;return} if(out[i].startsWith('!')){skip++;return} ours.ret=c.ret; const g=ours(out[i]);
  if(g.join('\n')===e.join('\n')){ok++;return} const G=new Set(g),E=new Set(e); const miss=e.filter(x=>!G.has(x)),extra=g.filter(x=>!E.has(x));
  const k='-'+(miss[0]||'dup').split(' ').slice(0,2).join(' ')+' +'+(extra[0]||'dup').split(' ').slice(0,2).join(' ')+(c.ts?' ts':' js'); why[k]=(why[k]||0)+1; bad.push([c,miss.slice(0,4),extra.slice(0,4),k]);});
console.log(`${cases.length} programs: ${ok} identical, ${bad.length} different, ${skip} skipped; ${ms.toFixed(0)} ms for all of ours`);
console.log(Object.entries(why).sort((a,b)=>b[1]-a[1]).slice(0,25)); const per={};
for(const [c,m,x,k] of bad.sort((a,b)=>a[0].code.length-b[0].code.length)){ if((per[k]=(per[k]||0)+1)>2||Object.keys(per).length>show)continue; console.log('---',String(c.rule).split('node_modules').pop(),c.ts?'ts':'js',c.st,c.jsx?'jsx':'','\n'+c.code.slice(0,300)+'\n  missing',m,'\n  extra  ',x);}
judge(process.env.SUITE||'scope',bad.map(([c])=>({name:c.ts?'ts':'js',code:c.code,id:idOf(c.code,c.st,c.jsx)})));
