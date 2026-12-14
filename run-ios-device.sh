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
# Local USB builds default to com.dododook.ns2 on Personal Team 2SYQB4HWA2
# because com.dododook.nodedock is claimed on App Store Team QTS8ZG6XT5.
BUNDLE_ID="${BUNDLE_ID:-com.dododook.ns2}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "Building NodeDock ($CONFIGURATION, $BUNDLE_ID) for device $DEVICE_ID..."
xcodebuild build \
  -workspace ios/NodeDock.xcworkspace \
  -scheme NodeDock \
  -configuration "$CONFIGURATION" \
  -destination "platform=iOS,id=$DEVICE_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  -allowProvisioningUpdates \
  CODE_SIGN_STYLE=Automatic \
  DEVELOPMENT_TEAM="${DEVELOPMENT_TEAM:-2SYQB4HWA2}" \
  "CODE_SIGN_IDENTITY=Apple Development" \
  PROVISIONING_PROFILE_SPECIFIER="" \
  PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE_ID" \
  COMPILER_INDEX_STORE_ENABLE=NO \
  ONLY_ACTIVE_ARCH=YES

APP_PATH="$DERIVED_DATA/Build/Products/${CONFIGURATION}-iphoneos/NodeDock.app"

echo "Installing $APP_PATH..."
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"

echo "Launching $BUNDLE_ID..."
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$BUNDLE_ID" || \
  echo "App installed! Unlock your iPhone and tap 'NodeDock' on the home screen to launch."
