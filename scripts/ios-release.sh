#!/usr/bin/env bash
# Build from committed sources only; publishing is a separate, explicit action.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=DeraDream/nodedock
sha=$(git rev-parse HEAD)
version=$(git show HEAD:app.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["expo"]["version"])')
build=$(git show HEAD:app.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["expo"]["ios"]["buildNumber"])')
out="$PWD/dist/ios/$version"
ipa="NodeDock-$version-unsigned.ipa"

case "${1:-}" in
  build)
    [[ $(uname -s) == Darwin ]] || { echo '需要在安装 Xcode 的 Mac 上打包。' >&2; exit 1; }
    echo "Building NodeDock $version ($build) from $sha"
    work=$(mktemp -d "${TMPDIR:-/tmp}/nodedock.XXXXXXXX")
    trap 'rm -rf "$work"' EXIT
    mkdir -p "$work/project" "$work/Payload" "$out"
    git archive "$sha" | tar -x -C "$work/project"
    (
      cd "$work/project"
      export CI=1 EXPO_PRODUCTION_BUILD=1
      pnpm install --frozen-lockfile
      pnpm exec expo prebuild --platform ios --no-install
      (cd ios && pod install)
      xcodebuild -quiet -workspace ios/NodeDock.xcworkspace -scheme NodeDock \
        -configuration Release -destination 'generic/platform=iOS' \
        -derivedDataPath "$work/build" CODE_SIGNING_ALLOWED=NO build
    )
    ditto "$work/build/Build/Products/Release-iphoneos/NodeDock.app" "$work/Payload/NodeDock.app"
    (cd "$work" && /usr/bin/zip -qry "$ipa" Payload)
    cd "$work"
    python3 - "$ipa" "$repo" "$version" "$build" <<'PY'
import datetime, json, pathlib, plistlib, sys, zipfile
name, repo, version, build = sys.argv[1:]
ipa = pathlib.Path(name)
with zipfile.ZipFile(ipa) as archive:
    info = plistlib.loads(archive.read('Payload/NodeDock.app/Info.plist'))
if (info['CFBundleIdentifier'], info['CFBundleShortVersionString'], info['CFBundleVersion']) != ('com.dododook.nodedock', version, build):
    sys.exit('IPA bundle ID, version or build number mismatch')
entry = dict(version=version, buildVersion=build, size=ipa.stat().st_size,
             date=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
             downloadURL=f'https://github.com/{repo}/releases/download/v{version}/{name}')
if info.get('MinimumOSVersion'):
    entry['minOSVersion'] = info['MinimumOSVersion']
app = dict(name='NodeDock', bundleIdentifier=info['CFBundleIdentifier'], developerName=repo.split('/')[0],
           localizedDescription='NodeSeek 移动客户端。此 IPA 需自行签名。',
           iconURL=f'https://raw.githubusercontent.com/{repo}/main/assets/app-icons/dark-1.png',
           versions=[entry], appPermissions={'privacy': {k: v for k, v in info.items() if k.startswith('NS') and k.endswith('UsageDescription')}})
source = dict(name='NodeDock', identifier='com.dododook.nodedock.source', apps=[app], news=[])
pathlib.Path('source.json').write_text(json.dumps(source, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
PY
    echo "$sha" > commit.txt
    shasum -a 256 "$ipa" source.json commit.txt > SHA256SUMS
    mv "$ipa" source.json commit.txt SHA256SUMS "$out/"
    echo "Assets ready: $out"
    ;;
  publish)
    cd "$out"
    shasum -a 256 -c SHA256SUMS
    [[ $(<commit.txt) == "$sha" ]] || { echo '提交已变化，请重新打包。' >&2; exit 1; }
    gh release create "v$version" --repo "$repo" --target "$sha" --title "NodeDock $version" \
      --notes '未签名 IPA，需自行签名安装。source.json 为 AltStore 格式订阅源。' "$ipa" source.json
    ;;
  *) echo "Usage: bash scripts/ios-release.sh build|publish" >&2; exit 2 ;;
esac
