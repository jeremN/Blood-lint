// Writes src/regexp_data.blood from the tables inside @eslint-community/regexpp.
// usage: node test/regexp-data.mjs path/to/@eslint-community/regexpp/index.js > src/regexp_data.blood
import fs from 'fs';
const src=fs.readFileSync(process.argv[2],'utf8'), version=JSON.parse(fs.readFileSync(process.argv[2].replace(/index\.js$/,'package.json'))).version;
const m=src.match(/const latestEcmaVersion[\s\S]*?(?=const BACKSPACE)/)[0];
const f=new Function(m+';return {start:initLargeIdStartRanges.toString(),more:initLargeIdContinueRanges.toString(),gcValueSets,scValueSets,binPropertySets,binPropertyOfStringsSets}')();
// The editions regexpp consults for each table, up to ES2025.
const words=(set,...years)=>[...new Set(years.flatMap(y=>set['_raw'+y].split(' ')).filter(Boolean))].sort().join(' ');
let last=0,from=-1; const marks=[];
for(let i=0x80;i<=0x110000;i++){ const is=i<0x110000&&/^\p{M}$/u.test(String.fromCodePoint(i));
  if(is&&from<0)from=i; if(!is&&from>=0){for(const x of[from,i-1]){marks.push((x-last).toString(36)); last=x} from=-1} }
const table=(name,doc,text)=>{ const lines=['']; for(const w of text.split(' ')){const i=lines.length-1; if(lines[i].length+w.length>116)lines.push(w); else lines[i]+=(lines[i]&&' ')+w}
  console.log(`\n/// ${doc}\npub const ${name}: str = """\n${lines.map(l=>'    '+l).join('\n')}\n    """`)};
console.log(`/// Unicode data for \`regexp.blood\`, written by \`test/regexp-data.mjs\` from \`@eslint-community/regexpp\` ${version} and Unicode ${process.versions.unicode}.
///
/// A range table lists each range's first and last code point in base 36, as distances from the number before.
namespace bloodlint`);
table('ID_START_RANGES','The characters past ASCII that may start a name.',f.start.match(/"([^"]+)"/)[1]);
table('ID_PART_RANGES','The further ones that may follow.',f.more.match(/"([^"]+)"/)[1]);
table('MARK_RANGES','General category M: combining marks.',marks.join(' '));
table('GENERAL_CATEGORIES','The values of `General_Category`.',words(f.gcValueSets,2018));
table('SCRIPTS','The values of `Script` and `Script_Extensions`.',words(f.scValueSets,2018,2019,2020,2021,2022,2023));
table('BINARY_PROPERTIES','The properties that take no value.',words(f.binPropertySets,2018,2019,2021));
table('STRING_PROPERTIES','The properties of strings, for the `v` flag only.',words(f.binPropertyOfStringsSets,2024));
