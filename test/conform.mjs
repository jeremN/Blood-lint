// Compares bloodlint's reports with the ones ESLint gave for the same cases, rule by rule.
// usage: node test/conform.mjs [CASES.jsonl] [RULE...] [--show N] [--write-known]
// Without a file it takes test/cases/eslint.jsonl.br, and fails when a case differs that test/cases/known.txt doesn't list.
import {spawnSync} from 'child_process'; import {CASES,idOf,judge,readText} from './cases.mjs';
const args=process.argv.slice(2), at=args.indexOf('--show'), show=at<0?3:+args.splice(at,2)[1];
const given=/\.jsonl(\.br)?$/.test(args[0]??'')?args.shift():'', only=new Set(args.filter(a=>!a.startsWith('--')));
const lines=readText(given||CASES+'eslint.jsonl.br').split('\n').filter(l=>l&&(!only.size||only.has(l.slice(9,l.indexOf('"',9)))));
const cases=lines.map(l=>JSON.parse(l)); const t0=performance.now();
const lint=l=>spawnSync(process.env.BLOODLINT||'dist/bloodlint',['--conform'],{input:l.join('\n')+'\n',maxBuffer:1<<30,timeout:60000});
const run=lint(lines), ms=performance.now()-t0; if(run.error&&run.error.code!=='ETIMEDOUT')throw run.error;
if(run.status!==0){ let l=lines; while(l.length>1){const h=l.slice(0,l.length>>1); l=lint(h).status!==0?h:l.slice(l.length>>1)}
  console.log('bloodlint crashed or hung on:\n'+l[0].slice(0,1500)+'\n'+String(lint(l).stderr).slice(0,1500)); process.exit(1)}
const got=run.stdout.toString().split('\n'), stat={};
const key=m=>[m[0],m[1],m[2],m[3],m[4],m[5]??'',m[6]??'',m[7]??''].join('\u0001');
cases.forEach((c,i)=>{ const s=stat[c.rule]??={ok:0,bad:[],n:0}; if(got[i]==='null'){s.none=true;return} s.n++;
  let g;try{g=JSON.parse(got[i])}catch{g=got[i]||'no output'}
  const want=c.expect.map(e=>[e.line,e.column,e.endLine??0,e.endColumn??0,e.message,...(e.fix?[...e.fix.range,e.fix.text]:[])]);
  if(Array.isArray(g)&&g.map(key).sort().join('\n')===want.map(key).sort().join('\n'))s.ok++; else s.bad.push({c,g,want}); });
let done=0,all=0,pass=0,total=0; for(const[r,s]of Object.entries(stat).sort()){ all++; if(s.none)continue; total+=s.n; pass+=s.ok; if(!s.bad.length){done++;continue}
  console.log(`\n#### ${r}: ${s.ok}/${s.n}`); for(const b of s.bad.slice(0,show)){const j=x=>JSON.stringify(x), W=b.want.map(j),G=Array.isArray(b.g)?b.g.map(j):[b.g];
    console.log('--',b.c.lang,b.c.filename,j(b.c.options),j(b.c.lo),b.c.settings?j(b.c.settings):'','\n'+b.c.code.slice(0,700)); for(const w of W)if(!G.includes(w))console.log('  want',w.slice(0,400)); for(const g of G)if(!W.includes(g))console.log('  got ',String(g).slice(0,400));} }
const have=Object.values(stat).filter(s=>!s.none).length;
console.log(`\n${done}/${have} rules agree with ESLint on every case; ${pass}/${total} cases; ${all-have} rules missing; ${ms.toFixed(0)} ms`);
if(given){if(pass!==total)process.exitCode=1}
else judge('eslint',Object.entries(stat).flatMap(([name,s])=>s.none?[{name,id:'missing'}]:s.bad.map(({c})=>({name,code:c.code,id:idOf(c.code,c.options,c.lo,c.lang,c.filename)}))),n=>n in stat);
