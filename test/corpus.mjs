// Turns real source files into cases for ast-diff.mjs. usage: node test/corpus.mjs OUT.jsonl MAX_BYTES DIR...
// Stops at 14 MB per output, so that one shard compares in well under a minute.
import fs from 'fs'; import path from 'path';
const [out,max,...dirs]=process.argv.slice(2),o=[]; let bytes=0;
for(const d of dirs)for(const e of fs.readdirSync(d,{recursive:true,withFileTypes:true})){ if(!e.isFile())continue;
  const m=/(\.d)?\.([cm]?)(js|ts)(x?)$/.exec(e.name); if(!m||/\.min\./.test(e.name))continue; const f=path.join(e.parentPath,e.name), code=fs.readFileSync(f,'utf8'); if(code.length>+max||bytes>14e6)continue;
  const ts=m[3]==='ts', esm=m[2]==='m'||ts||/^\s*(import|export)\s/m.test(code); bytes+=code.length;
  o.push(JSON.stringify({rule:f,lang:ts?'ts':'js',jsx:!!m[4]||!ts,code,lo:{sourceType:esm?'module':'commonjs'}})); }
fs.writeFileSync(out,o.join('\n')); console.log(o.length,'files',(bytes/1e6).toFixed(1)+' MB');
