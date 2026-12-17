#!/usr/bin/env bash
set -euo pipefail

: "${RELEASE_TAG:?}" "${GITHUB_SHA:?}" "${RUNNER_TEMP:?}"
version=$(node scripts/fork-release/windows-desktop.mjs configure . "$RELEASE_TAG" "$GITHUB_SHA")
pnpm exec turbo run package --filter=@bb/desktop --output-logs=errors-only

app=apps/desktop/release/mac-arm64/bb.app
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
lipo "$app/Contents/MacOS/bb" -verify_arch arm64
# Apple Silicon needs a valid local signature even without a Developer ID.
codesign --force --deep --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"
pnpm exec turbo run smoke:packaged --filter=@bb/desktop --force --output-logs=errors-only

stage=$(mktemp -d "$RUNNER_TEMP/bb-dmg.XXXXXX")
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/bb.app"
ln -s /Applications "$stage/Applications"
mkdir -p release
image="bb-${RELEASE_TAG}-macos-arm64-unsigned.dmg"
hdiutil create -volname bb -srcfolder "$stage" -format UDZO "release/$image"
hdiutil verify "release/$image"
cd release
shasum -a 256 "$image" > "$image.sha256"
printf '%s\n' "$GITHUB_SHA" > macos-source.txt
