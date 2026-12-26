// Compares bloodlint's reports and fixes with the ones oxlint gave for the same cases, rule by rule.
// usage: node test/ox.mjs [CASES.jsonl] [RULE...] [--show N] [--write-known]
// Without a file it takes test/cases/oxlint.jsonl.br, and fails when a case differs that test/cases/known.txt doesn't list.
import {spawnSync} from 'child_process'; import {CASES,idOf,judge,readText,unpackFixtures} from './cases.mjs';
const args=process.argv.slice(2), at=args.indexOf('--show'), show=at<0?3:+args.splice(at,2)[1];
const given=/\.jsonl(\.br)?$/.test(args[0]??'')?args.shift():'', only=new Set(args.filter(a=>!a.startsWith('--')));
const lines=readText(given||CASES+'oxlint.jsonl.br').split('\n').filter(l=>l&&(!only.size||only.has(l.slice(9,l.indexOf('"',9)))));
process.env.BLOODLINT_FIXTURES??=unpackFixtures();
const cases=lines.map(l=>JSON.parse(l)); const t0=performance.now();
const lint=l=>spawnSync(process.env.BLOODLINT||'dist/bloodlint',['--conform-ox'],{input:l.join('\n')+'\n',maxBuffer:1<<30,timeout:60000});
const run=lint(lines), ms=performance.now()-t0; if(run.error&&run.error.code!=='ETIMEDOUT')throw run.error;
if(run.status!==0){ let l=lines; while(l.length>1){const h=l.slice(0,l.length>>1); l=lint(h).status!==0?h:l.slice(l.length>>1)}
  console.log('bloodlint crashed or hung on:\n'+l[0].slice(0,1500)+'\n'+String(lint(l).stderr).slice(0,1500)); process.exit(1)}
const got=run.stdout.toString().split('\n'), stat={}; let skipped=0;
cases.forEach((c,i)=>{ const s=stat[c.rule]??={ok:0,bad:[],n:0}; if(got[i]==='null'){s.none=true;return} if(c.error){skipped++;return} s.n++;
  let g;try{g=JSON.parse(got[i])}catch{g={out:[got[i]||'no output']}}
  const want=c.out.map(e=>[e.at??0,e.len??0,e.msg,e.help??'']), k=l=>l.map(x=>JSON.stringify(x)).sort().join('\n');
  if(k(g.out)===k(want)&&(g.fixed??null)===(c.fixed??null))s.ok++; else s.bad.push({c,g,want}); });
let done=0,all=0,pass=0,total=0; for(const[r,s]of Object.entries(stat).sort()){ all++; if(s.none)continue; total+=s.n; pass+=s.ok; if(!s.bad.length){done++;continue}
  console.log(`\n#### ${r}: ${s.ok}/${s.n}`); for(const b of s.bad.slice(0,show)){const j=x=>JSON.stringify(x), W=b.want.map(j),G=b.g.out.map(j), {code,out,fixed,rule,...rest}=b.c;
    console.log('--',j(rest),'\n'+code.slice(0,700)); for(const w of W)if(!G.includes(w))console.log('  want',w.slice(0,400)); for(const g of G)if(!W.includes(g))console.log('  got ',g.slice(0,400));
    if((b.g.fixed??null)!==(fixed??null))console.log('  want fixed',j(fixed??null).slice(0,600),'\n  got fixed ',j(b.g.fixed??null).slice(0,600));} }
const have=Object.values(stat).filter(s=>!s.none).length;
console.log(`\n${done}/${have} rules agree with oxlint on every case; ${pass}/${total} cases; ${all-have} rules missing; ${skipped} skipped, oxlint can't parse them; ${ms.toFixed(0)} ms`);
if(given){if(pass!==total)process.exitCode=1}
else judge('oxlint',Object.entries(stat).flatMap(([name,s])=>s.none?[{name,id:'missing'}]:s.bad.map(({c})=>({name,code:c.code,id:idOf(c.code,c.options,c.file,c.settings,c.env,c.globals)}))),n=>n in stat);
