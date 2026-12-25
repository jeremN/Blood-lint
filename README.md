# bloodlint

A JavaScript and TypeScript linter written in [Blood](https://github.com/anomalyco/blood). It runs ESLint's and oxlint's rules natively, reads the configuration files of both, and works from Node.

It lints `.js`, `.jsx`, `.ts`, `.tsx` (and their `.c`/`.m` forms) and the scripts in `.svelte`, `.vue` and `.astro` files.

## Use

```sh
npx bloodlint                  # the current directory
npx bloodlint src --fix        # fix what can be fixed
npx bloodlint -D correctness -W suspicious src
npx bloodlint --help
```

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

`.eslintrc.json` files can extend `eslint:recommended`, `eslint:all` and other JSON files, but not packages.

## What runs where

| Rules | Run by |
| --- | --- |
| ESLint's own rules | bloodlint |
| oxlint's rules: typescript, unicorn, react, jsx-a11y, import, jest, vitest, vue, promise, node, nextjs, jsdoc, oxc | bloodlint |
| Rules that need types (`--type-aware`) | your project's ESLint, with typescript-eslint |
| The React Compiler's rules (`--react-compiler`) | your project's ESLint, with eslint-plugin-react-hooks |
| Any other plugin, and rules of your own | your project's ESLint |

When a configuration names rules of the last three kinds, `npx bloodlint` starts ESLint for just those and merges the results. Without such rules, ESLint needn't be installed.

## How it's checked

`test/` holds the scripts that compare bloodlint with the originals, on their own test cases:

- `conform.mjs`: every case from ESLint's rule tests: messages, positions and fixes
- `ox.mjs`: the same for oxlint's plugin rules
- `syntax-diff.mjs`: which programs are syntax errors, against espree, on Test262's parser tests
- `ast-diff.mjs`, `scope-diff.mjs`: syntax trees and scopes, against espree, typescript-eslint and eslint-scope

| Compared with | Result |
| --- | --- |
| ESLint 10.17's rule tests | 34,749 of 34,758 cases the same |
| oxlint 1.99's plugin rule tests, for the 246 rules ported so far | 13,794 of 13,821 cases the same |
| espree on Test262's parser tests | all 3,380 the same, messages and positions included |

The 9 ESLint cases that differ involve comments that configure a second rule, which the script doesn't run. Most of the oxlint cases that differ come from errors only oxlint's parser reports.

## Known gaps

- ESLint's suggestions (the fixes an editor offers but `--fix` doesn't apply) aren't reported.
- Rule options aren't checked against a schema, so a misspelt option is ignored.
- oxlint finds some mistakes in code that ESLint's parsers accept, such as a function signature without its body. bloodlint accepts that code too.
- Code nested more than 1,200 levels deep is a syntax error.
- Prebuilt programs exist for Linux only. On macOS and Windows, build on the machine itself. That is untested.

## Build

You need Blood 0.0.23.

```sh
blood build bloodlint.main -o dist/bloodlint   # the program alone
blood test                                     # its unit tests
cd npm && npm run build                        # the program for this machine, inside the npm package
npm test
```

To build the package for other Linux machines, name them: `node build.mjs linux-x64 linux-arm64 linux-x64-musl linux-arm64-musl`. The regular programs need glibc 2.34 or later. The `-musl` ones run on any Linux but are slower, so the launcher uses them only where glibc is missing or too old.

- `-musl` needs musl's static C library (`apt install musl-dev`). For the other processor type, unpack that architecture's `musl-dev` package and point `BLOOD_MUSL_SYSROOT` at it.
- `linux-arm64` on an x64 machine needs `gcc-aarch64-linux-gnu`, and `BLOOD_CC` and `BLOOD_RELEASE_CC` set to a script that runs clang with that toolchain's `-B` and `-L` directories.

## Adding a rule

1. Write `pub fn my_rule(c: Cx, o: Opts, mut out: Out)` in `src/rules/`.
2. Add `my-rule my_rule` to `gen/rules.txt`.
3. Run `node gen/registry.mjs` and build.
