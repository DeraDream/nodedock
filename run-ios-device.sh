#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/opt/homebrew/opt/ruby/bin:$PATH"
if [[ -z "${DEVICE_ID:-}" ]]; then
  echo "Usage: DEVICE_ID=<your-ios-device-udid> $0" >&2
  echo "Tip: Run 'xcrun devicectl list devices' to find your device identifier." >&2
  exit 1
fi
CONFIGURATION="${CONFIGURATION:-Release}"
DERIVED_DATA="${DERIVED_DATA:-ios/.build/DerivedData}"
BUNDLE_ID="${BUNDLE_ID:-com.dododook.nodedock}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "Building NodeDock ($CONFIGURATION) for device $DEVICE_ID..."
xcodebuild build \
  -workspace ios/NodeDock.xcworkspace \
  -scheme NodeDock \
  -configuration "$CONFIGURATION" \
  -destination "platform=iOS,id=$DEVICE_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  -allowProvisioningUpdates \
  COMPILER_INDEX_STORE_ENABLE=NO \
  ONLY_ACTIVE_ARCH=YES

APP_PATH="$DERIVED_DATA/Build/Products/${CONFIGURATION}-iphoneos/NodeDock.app"

echo "Installing $APP_PATH..."
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"

echo "Launching $BUNDLE_ID..."
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$BUNDLE_ID" || \
  echo "App installed! Unlock your iPhone and tap 'NodeDock' on the home screen to launch."
