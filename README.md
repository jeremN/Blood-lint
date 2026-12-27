# bloodlint

[![CI](https://github.com/jeremN/Blood-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/jeremN/Blood-lint/actions/workflows/ci.yml)

A JavaScript and TypeScript linter written in [Blood](https://github.com/anomalyco/blood). It runs ESLint's and oxlint's rules natively, reads the configuration files of both, and works from Node.

It lints `.js`, `.jsx`, `.ts`, `.tsx` (and their `.c`/`.m` forms) and the scripts in `.svelte`, `.vue` and `.astro` files.

## Install

The package isn't on npm yet; install it from its [release](https://github.com/jeremN/Blood-lint/releases):

```sh
npm install --save-dev https://github.com/jeremN/Blood-lint/releases/download/v0.1.0/bloodlint-0.1.0.tgz
```

It has the programs for Linux and macOS on x64 and arm64, and for Windows on x64. Without Node, take the program for your system from the same page: it does everything but read `eslint.config` files and run other plugins' rules. macOS holds back a program that a browser downloaded until you run `xattr -d com.apple.quarantine bloodlint`. `SHA256SUMS` has the sums of all the files.

## Use

```sh
npx bloodlint                  # the current directory
npx bloodlint src --fix        # fix what can be fixed
npx bloodlint --changed        # only files with changes that aren't committed
npx bloodlint --changed=main   # and those changed since leaving main, as for a pull request
npx bloodlint -D correctness -W suspicious src
npx bloodlint --help
```

`--changed` asks Git which files are new or different and reports what a full run would for those. It doesn't notice that a change breaks a file that didn't change, such as an import of something that's gone. In CI, `--changed=origin/main` needs the history: with `actions/checkout`, set `fetch-depth: 0`.

With `--cache`, a run only lints what changed since the last one. The results are kept in `.bloodlintcache`, or where `--cache-location` says; leave that file out of version control. A file is linted again when its text, its path, the configuration or bloodlint itself is different; dates don't count, so a cache also works in CI. When a configuration has rules that follow imports, a change to any module lints all the files under it again. Rules that ESLint runs aren't cached.

It exits with 0 when the code is clean, 1 when there are problems and 2 when the options or the configuration are wrong.

From Node:

```js
import { lintText, lintFiles } from 'bloodlint';

const { messages, output } = await lintText('var a = 1', { filePath: 'a.js', fix: true });
const results = await lintFiles(['src']);
```

The results have the shape of ESLint's.

## Configuration

Your existing configuration works as it is. Each file uses the nearest of these above it:

- `eslint.config.js` (also `.mjs`, `.cjs`, `.ts`)
- `.bloodlintrc.json` or `.oxlintrc.json`, in oxlint's format
- `.eslintrc.json`

With ESLint 9 installed, one `eslint.config` file applies to the whole run, as it does there.

`eslint-disable` and `oxlint-disable` comments work too. They follow the rules of the tool whose configuration format you use. In oxlint's format, for example, `// eslint-disable` works as a line comment, and `/* eslint no-var: 0 */` does nothing.

Symbolic links are followed as each tool does. Without a configuration or with one in oxlint's format, links to files and to directories both are; with ESLint's, a linked directory is only looked into when you name it. Links in `node_modules` aren't followed, and neither are those that lead back up. When two paths lead to the same file, both are reported, and `--fix` works on them one after the other.

The rules do too: oxlint has its own version of 186 of ESLint's rules, and in its format they report what oxlint reports, in the same places and words. `plugins`, `categories`, `extends` and `overrides` add up as they do there. Minified files (`*.min.js`) are left out. In Svelte, Vue and Astro files, oxlint reads each script alone; with ESLint's configuration, bloodlint also looks at the markup, and so it finds unused variables there.

A rule with a wrong level or wrong options stops the run, and the message lists all of them:

```
bloodlint: the configuration in /home/me/app/.oxlintrc.json has mistakes:
The rule "eqeqeq" has wrong options:
	Value "alwayz" should be one of "always", "smart".
```

What's wrong is what ESLint or oxlint refuses, whichever format you use. In oxlint's format, the options that only ESLint's version of a rule has aren't refused.

`.eslintrc.json` files can extend `eslint:recommended`, `eslint:all` and other JSON files, but not packages.

## What runs where

| Rules | Run by |
| --- | --- |
| ESLint's own rules (292) | bloodlint |
| oxlint's plugin rules (637): typescript, unicorn, react, jsx-a11y, import, jest, vitest, vue, promise, node, nextjs, jsdoc, oxc | bloodlint |
| Rules that need types (`--type-aware`) | your project's ESLint, with typescript-eslint |
| The React Compiler's rules (`--react-compiler`) | your project's ESLint, with eslint-plugin-react-hooks |
| Any other plugin, and rules of your own | your project's ESLint |

When a configuration names rules of the last three kinds, `npx bloodlint` starts ESLint for just those and merges the results. Without such rules, ESLint needn't be installed.

## Speed

Wall time in milliseconds on a 4-core Linux machine. bloodlint and oxlint 1.99 both start from Node and print one line per problem; each figure is the median of 11 runs (3 for the last one of oxlint).

| Linted | bloodlint | oxlint |
| --- | --- | --- |
| 6,902 JavaScript files, default rules | 313 | 330 |
| The same files, 137 of ESLint's rules | 631 | 947 |
| The same files, every rule both have | 1329 | 1978 |
| 583 TypeScript files, default rules | 57 | 74 |
| A project of 102 files, default rules | 35 | 45 |
| One file of 1,640 lines, default rules | 29 | 41 |
| One file of 9 MB, default rules | 291 | 325 |
| The same file, every rule both have | 736 | 4020 |

With `--cache`, linting the 6,902 files again when nothing changed takes 78 ms with the default rules, and 424 ms with every rule both have.

ESLint 10.17 takes 2.36 s for the 390 files of its own `lib/` with those 137 rules, where bloodlint takes 0.07 s and reports the same 11,798 problems.

Rules that ESLint runs for you take as long as they do in ESLint.

## How it's checked

`test/` holds the scripts that compare bloodlint with the originals, on their own test cases. `node test/all.mjs` runs them all in a few seconds, after `npm ci` in `test/packages`:

- `conform.mjs`: every case from ESLint's rule tests: messages, positions and fixes
- `ox.mjs`: the same for oxlint's rules, those of its plugins and its versions of ESLint's
- `options.mjs`: random right and wrong options for every rule, and what each tool says about them
- `syntax-diff.mjs`: which programs are syntax errors, against espree, on Test262's parser tests
- `ast-diff.mjs`, `scope-diff.mjs`: syntax trees and scopes, against espree, typescript-eslint and eslint-scope

`test/cases/` keeps the recorded cases, and `known.txt` lists the few that differ: a comparison fails when another one does. `extract-eslint.mjs`, `extract-oxlint.mjs` and `extract-options.mjs` record them again from a newer version, and `gen/schemas.mjs` reads which options the rules take.

Every push is also built and tested on Linux, macOS and Windows (`.github/workflows/ci.yml`). `digest.mjs` lints the same 4,564 files on each, and the reports have to be identical. The programs of each run can be downloaded from its page under [Actions](https://github.com/jeremN/Blood-lint/actions).

| Compared with | Result |
| --- | --- |
| ESLint 10.17's rule tests | 34,749 of 34,758 cases the same |
| oxlint 1.99's rule tests, for its plugins and its versions of ESLint's rules | 49,835 of 49,885 cases the same; 231 more are left out, as oxlint can't parse them |
| What ESLint says about 6,194 sets of options | all the same, word for word |
| Which of 9,006 sets of options oxlint takes | bloodlint takes all of those, and 222 of the 5,008 that oxlint refuses |
| espree on Test262's parser tests | all 3,380 the same, messages and positions included |

The 9 ESLint cases that differ involve comments that configure a second rule, which the script doesn't run. In a full run they agree. Most of the oxlint cases that differ come from errors only one of the two parsers reports.

On real code, bloodlint gives the same messages as ESLint, with all of ESLint's rules on, except about comments that name plugins the comparison didn't load. With oxlint's format, its versions of ESLint's rules give the same reports as oxlint, word for word, on 4,369 files (294,244 reports), and the plugin rules report the same places on 7,469 files, but for a few of the cases listed below.

## Known gaps

- `import/no-duplicates`, `import/export` and the two `prefer-importing-*-globals` rules may report another of several equal places than oxlint, whose choice depends on the order of its hash tables.
- ESLint's suggestions (the fixes an editor offers but `--fix` doesn't apply) aren't reported.
- In oxlint's format, a list where a rule wants an object isn't noticed. In `.eslintrc.json`, neither are wrong options for the rules of plugins.
- oxlint finds some mistakes in code that ESLint's parsers accept, such as a function signature without its body. bloodlint accepts that code too. It also accepts `function a() {} { var a }`, which is right but which oxlint refuses.
- Half of a surrogate pair in a message (`"\ud83d"` in a string, say) prints as `�`.
- Code nested more than 1,200 levels deep is a syntax error.

## Build

You need Blood 0.0.23.

```sh
blood pkg fetch                                # the two packages it uses, once
blood build bloodlint.main -o dist/bloodlint   # the program alone
blood test                                     # its unit tests
cd npm && npm run build                        # the program for this machine, inside the npm package
npm test
```

A tag such as `v0.1.0`, or a release made with one on GitHub, makes CI build, test and then add the files to that release; the version in `npm/package.json` and `src/cli.blood` has to be the same.

`node build.mjs --train=DIR` makes programs that are about 10% faster. It lints the code in `DIR` first and compiles for what that ran; any large `node_modules` will do. It needs `llvm-profdata` and clang's profiling runtime (`apt install llvm libclang-rt-18-dev`).

On macOS (15 or later) and Windows, Blood also needs Apple's or Microsoft's C++ build tools, and on Windows LLVM; its own [guide](https://github.com/anomalyco/blood) says how to install them. On an Apple Silicon Mac, `node build.mjs darwin-x64` makes the program for Intel Macs. On Windows the program needs Microsoft's Visual C++ Redistributable, which most machines have.

To build the package for other Linux machines, name them: `node build.mjs linux-x64 linux-arm64 linux-x64-musl linux-arm64-musl`. The regular programs need glibc 2.34 or later, and a processor with AVX2 (x64) or Armv8.2 (arm64). The `-musl` ones run on any Linux and any 64-bit processor but are slower, so the launcher uses them only where the regular one can't run.

- `-musl` needs musl's static C library (`apt install musl-dev`). For the other processor type, unpack that architecture's `musl-dev` package and point `BLOOD_MUSL_SYSROOT` at it.
- `linux-arm64` on an x64 machine needs `gcc-aarch64-linux-gnu`, and `ARM64_CC` set to a script that runs clang with that toolchain's `-B` and `-L` directories.

## Adding a rule

1. Write `pub fn my_rule(c: Cx, o: Opts, mut out: Out)` in `src/rules/`.
2. Add `my-rule my_rule` to `gen/rules.txt`.
3. Run `node gen/registry.mjs` and build.

A rule that follows imports between files takes `g: Graph` before `out`, and its line in `gen/rules.txt` ends with `graph`.

## License

[MIT](LICENSE). The rules are ported from other projects, whose licenses are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
