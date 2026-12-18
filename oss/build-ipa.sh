#!/usr/bin/env bash
# Builds the unsigned iPhone app (.ipa) for the Open Source App Store. macOS with Xcode only.
#
#   oss/build-ipa.sh            -> oss/dist/gym-<version>.ipa
#
# SideStore / LiveContainer sign it on the phone with the user's own Apple ID, so no Apple
# certificate is needed here. Only the iPhone app target is built: the Watch app, widgets and
# Live Activity extension need a paid Apple account and don't run inside LiveContainer.
# On a failure only the compiler's error lines are printed (file:line: error: ...), never a log.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_JSON="$ROOT/oss/app.json"
SLUG="$(python3 -c "import json;print(json.load(open('$APP_JSON'))['slug'])")"
VERSION="$(node -p "require('$ROOT/frontend/package.json').version")"
OUT="$ROOT/oss/dist"
mkdir -p "$OUT"

# The on-device AI plugin (@oss/ai, oss/ai-plugin): when the native plugin brings a script that
# fetches its llama.cpp sources, it runs before anything installs or builds. The JS-only stub has none.
if [ -f "$ROOT/oss/ai-plugin/scripts/fetch-llama.sh" ]; then
  bash "$ROOT/oss/ai-plugin/scripts/fetch-llama.sh"
fi

cd "$ROOT/frontend"
npm ci --no-audit --no-fund

# cap sync runs pod install, which clones some pods from GitHub; a dropped connection is not a
# broken build, so it gets two more tries (same as upstream's own iOS workflow).
for i in 1 2 3; do
  if npm run build:mobile:oss >"$OUT/web-build.log" 2>&1; then break; fi
  if [ "$i" = 3 ]; then
    grep -E "error|Error|✗" "$OUT/web-build.log" | tail -40
    exit 1
  fi
  echo "web build attempt $i failed, retrying in 30s"; sleep 30
done
echo "web build OK"

cd "$ROOT/frontend/ios/App"
mkdir -p build
set +e
xcodebuild -workspace App.xcworkspace -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/App.xcarchive \
  MARKETING_VERSION="$VERSION" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" CODE_SIGN_ENTITLEMENTS="" \
  archive >build/archive.log 2>&1
rc=$?
set -e
if [ $rc -ne 0 ] || [ ! -d build/App.xcarchive/Products/Applications/App.app ]; then
  echo "xcodebuild failed ($rc). Compiler errors:"
  grep -E "error:|\*\* ARCHIVE FAILED" build/archive.log | sed -E "s#^$ROOT/##" | sort -u | head -60
  exit 1
fi
echo "archive OK"

STAGE="$(mktemp -d)"
mkdir -p "$STAGE/Payload"
cp -R build/App.xcarchive/Products/Applications/App.app "$STAGE/Payload/"
(cd "$STAGE" && zip -qry "$OUT/$SLUG-$VERSION.ipa" Payload)
rm -rf "$STAGE"
ls -la "$OUT/$SLUG-$VERSION.ipa"
echo "IPA=$OUT/$SLUG-$VERSION.ipa" >>"${GITHUB_ENV:-/dev/null}"
echo "VERSION=$VERSION" >>"${GITHUB_ENV:-/dev/null}"
echo "SLUG=$SLUG" >>"${GITHUB_ENV:-/dev/null}"
