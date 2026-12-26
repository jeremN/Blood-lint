// Compares which sources bloodlint and espree accept, and where they say the error is. NOJSX=1 turns JSX off.
// usage: node test/syntax-diff.mjs [MORE.json]   (NODE_PATH must reach espree and test262-parser-tests; MORE is a list of sources)
import {createRequire} from 'module'; import {spawnSync} from 'child_process'; import fs from 'fs';
const req=createRequire(process.env.PARSERS_FROM||import.meta.url); const espree=req('espree');
const bl=process.env.BLOODLINT||'dist/bloodlint'; const dir=req.resolve('test262-parser-tests/package.json').slice(0,-12);
const J=process.env.NOJSX?0:2; const cases=[]; for(const d of ['pass','fail','early'])for(const f of fs.readdirSync(dir+d))cases.push({n:d+'/'+f,s:fs.readFileSync(dir+d+'/'+f,'utf8'),m:/\.module\.js$/.test(f)});
const extra=fs.existsSync(process.argv[2]??'')?JSON.parse(fs.readFileSync(process.argv[2])):[]; extra.forEach((s,i)=>{cases.push({n:'x'+i+'m',s,m:true},{n:'x'+i+'s',s,m:false},{n:'x'+i+'c',s,c:true})});
const bufs=[]; for(const c of cases){const b=Buffer.from(c.s),h=Buffer.alloc(5);h.writeUInt32LE(b.length);h[4]=J|(c.m?4:0)|(c.c?8:0);bufs.push(h,b)}
const out=spawnSync(bl,['--dump-trees'],{input:Buffer.concat(bufs),maxBuffer:1<<30,encoding:'utf8'}); if(out.status)console.log('exit',out.status,out.signal,out.stderr.slice(0,300));
const recs=out.stdout.split(/^=\n/m); let ok=0,pos=0,msg=0,rej=0; const bad=[];
cases.forEach((c,i)=>{let e=null;try{espree.parse(c.s.replace(/^#!/,"//"),{ecmaVersion:17,sourceType:c.m?'module':c.c?'commonjs':'script',ecmaFeatures:{jsx:!!J}})}catch(x){e=x} const r=(recs[i]??'').match(/^!(\d+) (.*)/m);
 if(!!e===!!r){ok++; if(e){rej++; const at=Buffer.byteLength(c.s.slice(0,e.index)); if(at==r[1])pos++; else if(process.env.POS)bad.push(`${c.n} pos ${r[1]}/${at} ${e.message} | ${r[2]} | ${JSON.stringify(c.s.slice(0,80))}`); if(e.message===r[2])msg++;else if(process.env.MSG)bad.push(`${c.n} msg ${e.message} | ${r[2]} | ${JSON.stringify(c.s.slice(0,80))}`)}}
 else bad.push(`${c.n} ${e?'espree rejects: '+e.message:'only mine rejects: '+r[2]} | ${JSON.stringify(c.s.slice(0,90))}`)});
console.log(bad.slice(0,+process.env.N||60).join('\n')); console.log(`${ok}/${cases.length} same verdict; of ${rej} rejected by both, ${pos} same place, ${msg} same message`);
if(out.status||bad.length||pos!==rej||msg!==rej)process.exitCode=1;
