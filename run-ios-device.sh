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

TEAM_ID="${DEVELOPMENT_TEAM:-2SYQB4HWA2}"
EXTRA_SIGNING_ARGS=()

# Free Apple Personal Teams do not support the Push Notifications (aps-environment) entitlement;
# use a local-dev entitlements plist without mutating tracked App Store entitlements.
if [[ "$TEAM_ID" == "2SYQB4HWA2" ]]; then
  mkdir -p "$ROOT_DIR/$DERIVED_DATA"
  PERSONAL_ENTITLEMENTS="$ROOT_DIR/$DERIVED_DATA/PersonalTeam.entitlements"
  cat > "$PERSONAL_ENTITLEMENTS" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict/>
</plist>
EOF
  EXTRA_SIGNING_ARGS+=("APP_MAIN_ENTITLEMENTS=$PERSONAL_ENTITLEMENTS")
fi

echo "Building NodeDock ($CONFIGURATION, $BUNDLE_ID, team $TEAM_ID) for device $DEVICE_ID..."
xcodebuild build \
  -workspace ios/NodeDock.xcworkspace \
  -scheme NodeDock \
  -configuration "$CONFIGURATION" \
  -destination "platform=iOS,id=$DEVICE_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  -allowProvisioningUpdates \
  CODE_SIGN_STYLE=Automatic \
  DEVELOPMENT_TEAM="$TEAM_ID" \
  "CODE_SIGN_IDENTITY=Apple Development" \
  PROVISIONING_PROFILE_SPECIFIER="" \
  APP_BASE_BUNDLE_ID="$BUNDLE_ID" \
  "${EXTRA_SIGNING_ARGS[@]}" \
  COMPILER_INDEX_STORE_ENABLE=NO \
  ONLY_ACTIVE_ARCH=YES

APP_PATH="$DERIVED_DATA/Build/Products/${CONFIGURATION}-iphoneos/NodeDock.app"

echo "Installing $APP_PATH..."
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"

echo "Launching $BUNDLE_ID..."
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$BUNDLE_ID" || \
  echo "App installed! Unlock your iPhone and tap 'NodeDock' on the home screen to launch."
