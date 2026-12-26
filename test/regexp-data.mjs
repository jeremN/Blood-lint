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
const table=(name,doc,text,seen='pub')=>{ const lines=['']; for(const w of text.split(' ')){const i=lines.length-1; if(lines[i].length+w.length>116)lines.push(w); else lines[i]+=(lines[i]&&' ')+w}
  console.log(`\n/// ${doc}\n${seen} const ${name}: str = """\n${lines.map(l=>'    '+l).join('\n')}\n    """`)};
const ranges=[];
const steps=(name,doc,text)=>{ ranges.push([name,text.split(' ').length]); table(name+'_STEPS',doc,text,'priv') };
console.log(`/// Unicode data for \`regexp.blood\`, written by \`test/regexp-data.mjs\` from \`@eslint-community/regexpp\` ${version} and Unicode ${process.versions.unicode}.
///
/// A range table lists each range's first and last code point in base 36, as distances from the number before.
namespace bloodlint`);
steps('ID_START','The characters past ASCII that may start a name.',f.start.match(/"([^"]+)"/)[1]);
steps('ID_PART','The further ones that may follow.',f.more.match(/"([^"]+)"/)[1]);
steps('MARK','General category M: combining marks.',marks.join(' '));
table('GENERAL_CATEGORIES','The values of `General_Category`.',words(f.gcValueSets,2018));
table('SCRIPTS','The values of `Script` and `Script_Extensions`.',words(f.scValueSets,2018,2019,2020,2021,2022,2023));
table('BINARY_PROPERTIES','The properties that take no value.',words(f.binPropertySets,2018,2019,2021));
table('STRING_PROPERTIES','The properties of strings, for the `v` flag only.',words(f.binPropertyOfStringsSets,2024));
console.log(`
/// The bounds of ranges written as base-36 distances: each one's first code point, then its last.
priv fn read_bounds(steps: str, mut out: [u32]) {
    let t: [u8] = steps
    let at: u32 = 0
    let step: u32 = 0
    let n: u64 = 0
    let digits = false
    for b in t {
        if is_blank(b) {
            if digits {
                at += step
                out[n] = at
                n += 1
            }
            step = 0
            digits = false
        } else {
            step = step * 36 + if is_digit(b) { b - '0' } else { b - 'a' + 10 }.to_u32()
            digits = true
        }
    }
}`);
for(const [name,n] of ranges){ const f=`read_${name.toLowerCase()}_ranges`;
  console.log(`
priv fn ${f}() -> [u32; ${n}] {
    let out: [u32; ${n}] = [0; ${n}]
    read_bounds(${name}_STEPS, mut out)
    out
}

pub const ${name}_RANGES: [u32; ${n}] = ${f}()`) }
