#!/bin/zsh
# Makes writeSimply for Mac: signed, checked by Apple (notarized), and packed as a
# disk image that opens without a warning.
#
#   scripts/release-mac.sh          the whole way
#   scripts/release-mac.sh --sign   only build and sign, nothing is sent to Apple
#
# Needs a "Developer ID Application" certificate in the keychain and, once per Mac:
#
#   xcrun notarytool store-credentials writesimply
set -euo pipefail
cd "${0:A:h}/.."

profile=${NOTARY_PROFILE:-writesimply}
export APPLE_SIGNING_IDENTITY=${APPLE_SIGNING_IDENTITY:-Developer ID Application}
version=$(plutil -extract version raw src-tauri/tauri.conf.json)
bundle=src-tauri/target/release/bundle
app=$bundle/macos/writesimply.app
dmg=$bundle/writeSimply_${version}_$(uname -m | sed s/arm64/aarch64/).dmg

npx tauri build --bundles app
codesign --verify --deep --strict --verbose=2 "$app"
[[ ${1:-} == --sign ]] && { echo "Signed: $app"; exit }

# Apple looks at the app, and its approval is attached so that it also opens offline.
work=$(mktemp -d)
ditto -c -k --keepParent "$app" "$work/app.zip"
xcrun notarytool submit "$work/app.zip" --keychain-profile "$profile" --wait
xcrun stapler staple "$app"

# The same for the disk image.
mkdir "$work/image"
ditto "$app" "$work/image/writesimply.app"
ln -s /Applications "$work/image/Applications"
hdiutil create -volname writeSimply -srcfolder "$work/image" -fs HFS+ -format UDZO -ov "$dmg"
codesign --sign "$APPLE_SIGNING_IDENTITY" --timestamp "$dmg"
xcrun notarytool submit "$dmg" --keychain-profile "$profile" --wait
xcrun stapler staple "$dmg"

spctl --assess --type open --context context:primary-signature --verbose "$dmg"
spctl --assess --type execute --verbose "$app"
echo "Ready: $dmg"
