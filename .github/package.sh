#!/bin/bash
# Makes what a release has, in release/: the npm package with the programs for every system, each program alone, and their sums.
# usage: package.sh, with all the programs in npm/native/
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p 'require("./npm/package.json").version')
for platform in linux-x64 linux-x64-musl linux-arm64 linux-arm64-musl darwin-arm64 darwin-x64 win32-x64; do
	file=npm/native/$platform/bloodlint
	[ $platform = win32-x64 ] && file+=.exe
	[ -s $file ] || { echo "there's no $file" >&2; exit 1; }
	chmod +x $file
done
grep -q "VERSION: str = \"$version\"" src/cli.blood || { echo "src/cli.blood has another version than npm/package.json" >&2; exit 1; }
rm -rf release
mkdir release
cp README.md LICENSE THIRD-PARTY-NOTICES.md npm/
(cd npm && npm pack --silent --pack-destination ../release)
for dir in npm/native/*/; do
	platform=$(basename "$dir")
	cp LICENSE THIRD-PARTY-NOTICES.md "$dir"
	if [ $platform = win32-x64 ]; then
		(cd "$dir" && zip -q "$OLDPWD/release/bloodlint-$version-$platform.zip" bloodlint.exe LICENSE THIRD-PARTY-NOTICES.md)
	else
		tar -C "$dir" --owner=0 --group=0 -czf "release/bloodlint-$version-$platform.tar.gz" bloodlint LICENSE THIRD-PARTY-NOTICES.md
	fi
	rm "$dir/LICENSE" "$dir/THIRD-PARTY-NOTICES.md"
done
(cd release && sha256sum -- * > SHA256SUMS)
ls -l release
