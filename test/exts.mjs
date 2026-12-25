// Compares the `typescript/` versions of ESLint's rules with typescript-eslint's own.
// usage: node test/exts.mjs NODE_MODULES INPUT... [--rules a,b] [--show N] [--shard I/N] [--as-ts] [--all-options] [--mutate SEED]
// NODE_MODULES holds eslint, @typescript-eslint/eslint-plugin and its parser. An INPUT is a .jsonl of cases as for
// test/conform.mjs, or a source file or directory. A case of one of the rules runs with its own options; any other code
// runs every rule with each of its option sets below, and a source file with the default
// options only unless --all-options.
import {spawnSync} from 'child_process'; import fs from 'fs'; import path from 'path'; import {createRequire} from 'module';
const args=process.argv.slice(2), take=(f,d)=>{const i=args.indexOf(f); return i<0?d:args.splice(i,2)[1]};
const flag=f=>args.includes(f)&&!!args.splice(args.indexOf(f),1), asTs=flag('--as-ts'), allOptions=flag('--all-options'), show=+take('--show',3), [part,parts]=take('--shard','0/1').split('/').map(Number), seed=+take('--mutate',0);
const SETS={
  'class-methods-use-this':[[],[{enforceForClassFields:false}],[{ignoreOverrideMethods:true}],[{ignoreClassesThatImplementAnInterface:true}],[{ignoreClassesThatImplementAnInterface:'public-fields',exceptMethods:['foo','#bar','method']}]],
  'default-param-last':[[]],
  'init-declarations':[[],['never'],['never',{ignoreForLoopInit:true}]],
  'max-params':[[],[{max:0}],[{max:1,countVoidThis:true}],[{max:1}]],
  'no-array-constructor':[[]],
  'no-dupe-class-members':[[]],
  'no-empty-function':[[],[{allow:['private-constructors','protected-constructors','decoratedFunctions','overrideMethods']}],[{allow:['constructors','methods','arrowFunctions']}],[{allow:['functions','getters','asyncMethods']}]],
  'no-invalid-this':[[],[{capIsConstructor:false}]],
  'no-loop-func':[[]],
  'no-loss-of-precision':[[]],
  'no-magic-numbers':[[],[{ignoreEnums:true}],[{ignoreNumericLiteralTypes:true}],[{ignoreReadonlyClassProperties:true}],[{ignoreTypeIndexes:true,enforceConst:true}],[{ignore:[1,-1,'2n'],detectObjects:true,ignoreArrayIndexes:true}]],
  'no-redeclare':[[],[{builtinGlobals:false}],[{ignoreDeclarationMerge:false}]],
  'no-restricted-imports':[['foo','fs',{name:'bar',importNames:['Bar','default'],message:'No.'}],[{paths:[{name:'foo',allowTypeImports:true},{name:'bar',importNames:['x','Bar'],allowTypeImports:true}]}],[{patterns:[{group:['*o*'],allowTypeImports:true}]}],[{patterns:[{regex:'^[a-z]+$',importNames:['default','A','a'],allowTypeImports:true}]}]],
  'no-shadow':[[],[{builtinGlobals:true}],[{hoist:'all'}],[{hoist:'never'}],[{hoist:'types'}],[{hoist:'functions'}],[{ignoreTypeValueShadow:false}],[{ignoreFunctionTypeParameterNameValueShadow:false,ignoreTypeValueShadow:false,builtinGlobals:true}],[{ignoreOnInitialization:true,allow:['a']}]],
  'no-unused-expressions':[[],[{allowShortCircuit:true}],[{allowTernary:true}],[{allowTaggedTemplates:true,allowShortCircuit:true,allowTernary:true}],[{enforceForJSX:true}],[{ignoreDirectives:true}]],
  'no-unused-private-class-members':[[]],
  'no-unused-vars':[[],['local'],[{args:'all'}],[{args:'none',caughtErrors:'none',vars:'local'}],[{ignoreRestSiblings:true,ignoreClassWithStaticInitBlock:true,ignoreUsingDeclarations:true}],[{enableAutofixRemoval:{imports:true}}],[{argsIgnorePattern:'^_',varsIgnorePattern:'^_',caughtErrorsIgnorePattern:'^_',destructuredArrayIgnorePattern:'^_'}],[{argsIgnorePattern:'^[_a-c]',varsIgnorePattern:'[A-Z]',caughtErrorsIgnorePattern:'^e',destructuredArrayIgnorePattern:'^[a_]',reportUsedIgnorePattern:true}],[{enableAutofixRemoval:{imports:true},varsIgnorePattern:'^[AF]'}]],
  'no-use-before-define':[[],['nofunc'],[{functions:false,classes:false,variables:false}],[{ignoreTypeReferences:false}],[{ignoreTypeReferences:false,typedefs:false,enums:false}],[{allowNamedExports:true}]],
  'no-useless-constructor':[[]],
};
const only=take('--rules',''), names=Object.keys(SETS).filter(n=>!only||only.split(',').includes(n)), rounds=Math.max(...names.map(n=>SETS[n].length));
const [modules,...inputs]=args, load=createRequire(path.resolve(modules,'x.js')), {Linter}=load('eslint'), parser=load('@typescript-eslint/parser'), plugin=load('@typescript-eslint/eslint-plugin');

const jobs=[], seen=new Set(), add=j=>{const k=[j.lang,j.jsx,j.dts,j.code,j.names,j.round,JSON.stringify([j.options,j.lo])].join('\0'); if(!seen.has(k)){seen.add(k);jobs.push(j)}};
const everywhere=(o,n)=>{for(let round=0;round<n;round++)add({...o,names,round})};
for(const f of inputs){
  if(f.endsWith('.jsonl'))for(const l of fs.readFileSync(f,'utf8').split('\n')){ if(!l)continue; const c=JSON.parse(l), rule=c.rule?.replace(/^(eslint|typescript)\//,'');
    const file=c.filename??c.file??'', code=seed?mutate(c.code):c.code, o={code,lang:asTs?'ts':c.lang??'ts',jsx:c.jsx??/x$/.test(file),dts:/\.d\.[cm]?ts$/.test(file),lo:asTs?{}:c.lo??{}};
    if(!SETS[rule]||seed)everywhere(o,rounds); else if(names.includes(rule))add({...o,names:[rule],options:c.options}) }
  else for(const p of fs.statSync(f).isDirectory()?fs.readdirSync(f,{recursive:true}).filter(p=>/(?<!\.d)\.tsx?$/.test(p)).map(p=>path.join(f,p)):[f])everywhere({code:fs.readFileSync(p,'utf8'),lang:'ts',jsx:p.endsWith('x'),dts:/\.d\.ts$/.test(p),lo:{},file:p},allOptions?rounds:1);
}
// Swaps, drops or repeats a few tokens. What only bloodlint's parser rejects then isn't compared.
function mutate(code){ const t=code.split(/([A-Za-z_$][\w$]*|\s+|[^\w\s$])/).filter(Boolean), words=t.filter(x=>/^[A-Za-z_$]/.test(x)); let s=seed*7919+code.length; const r=n=>(s=(s*1103515245+12345)%2147483648)%Math.max(n,1);
  for(let k=0;k<2;k++){const i=r(t.length); if(/^[A-Za-z_$]/.test(t[i]))t[i]=words[r(words.length)]; else if(r(2))t.splice(i,1); else t.splice(i,0,t[r(t.length)])} return t.join('') }

const linter=new Linter({configType:'flat'}), lines=[], checks=[]; let bad=0, refused=0, crashed=0;
jobs.forEach((j,i)=>{ if(i%parts!==part||/(eslint|oxlint)-|\bexported\b/.test(j.code))return;
  const rules={}, filename=j.dts?'t.d.ts':j.lang==='ts'?(j.jsx?'t.tsx':'t.ts'):'t.js', languageOptions={...j.lo};
  for(const n of j.names){const o=j.options??SETS[n][j.round]; if(o)rules['t/'+n]=[2,...o]}
  if(j.lang==='ts')languageOptions.parser=parser; delete languageOptions.ecmaFeatures; languageOptions.parserOptions={ecmaFeatures:{...j.lo.ecmaFeatures,jsx:j.jsx}};
  let found; try{found=linter.verify(j.code,{files:['**/*','**/*.ts','**/*.tsx'],plugins:{t:plugin},languageOptions,linterOptions:{reportUnusedDisableDirectives:0},rules},{filename})}catch(e){if(/Key "rules"/.test(e.message))refused++; else {crashed++; if(crashed<4)console.log("plugin crashed:",e.message.split("\n")[0],JSON.stringify(j.code.slice(0,200)))} return}
  if(found.some(m=>m.fatal)){bad++;return} if(found.some(m=>!m.ruleId))throw Error(found.find(m=>!m.ruleId).message);
  for(const r in rules){ lines.push(JSON.stringify({rule:'typescript/'+r.slice(2),lang:j.lang,jsx:j.jsx,filename,code:j.code,options:rules[r].slice(1),lo:j.lo}));
    checks.push({rule:r.slice(2),j,options:rules[r].slice(1),want:found.filter(m=>m.ruleId===r).map(m=>[m.line,m.column,m.endLine??0,m.endColumn??0,m.message,...(m.fix?[...m.fix.range,m.fix.text]:[])])}) } });

const run=spawnSync(process.env.BLOODLINT||'dist/bloodlint',['--conform'],{input:lines.join('\n')+'\n',maxBuffer:1<<30,timeout:120000});
if(run.status!==0)console.log('bloodlint failed:',run.error?.code??run.signal??run.status,String(run.stderr).slice(0,1500));
const out=run.stdout.toString().split('\n'), stat={}; let strict=0;
checks.forEach((c,i)=>{ if(seed&&/^"syntax error/.test(out[i])){strict++;return} const s=stat[c.rule]??={cases:0,reports:0,bad:[]}; s.cases++; s.reports+=c.want.length; let got; try{got=JSON.parse(out[i])}catch{got=out[i]??'no output'}
  const a=c.want.map(x=>JSON.stringify(x)), b=Array.isArray(got)?got.map(x=>JSON.stringify(x)):[String(got)]; if([...a].sort().join('\n')!==[...b].sort().join('\n'))s.bad.push({c,want:a.filter(x=>!b.includes(x)),got:b.filter(x=>!a.includes(x))}) });
let total=0, wrong=0;
for(const [r,s] of Object.entries(stat).sort()){ total+=s.cases; wrong+=s.bad.length; console.log(`${s.bad.length?'####':'  ok'} ${r}: ${s.cases-s.bad.length}/${s.cases} cases, ${s.reports} reports`);
  for(const {c,want,got} of s.bad.slice(0,show)){ console.log('--',c.j.file??c.j.lang,c.j.jsx?'jsx':'',c.j.dts?'dts':'',JSON.stringify(c.options),JSON.stringify(c.j.lo)); if(!c.j.file)console.log(c.j.code.slice(0,900)); for(const w of want.slice(0,8))console.log('  want',w.slice(0,300)); for(const g of got.slice(0,8))console.log('  got ',g.slice(0,300)) } }
console.log(`${total-wrong}/${total} agree; ${bad} inputs ESLint can't parse, ${refused} with options the plugin refuses, ${crashed} it crashes on${seed?`, ${strict} only bloodlint can't parse`:''}`);
if(wrong||run.status!==0)process.exitCode=1;
