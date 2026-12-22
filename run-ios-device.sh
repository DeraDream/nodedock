#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/opt/homebrew/opt/ruby/bin:$PATH"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

# Load local signing overrides from gitignored .env.local if present
if [[ -f "$ROOT_DIR/.env.local" ]]; then
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env.local"
fi

if [[ -z "${DEVICE_ID:-}" ]]; then
  echo "Usage: DEVELOPMENT_TEAM=<YOUR_APPLE_TEAM_ID> DEVICE_ID=<YOUR_IOS_UDID> $0" >&2
  echo "Tip: Run 'xcrun devicectl list devices' to find your device identifier," >&2
  echo "     or save DEVELOPMENT_TEAM / BUNDLE_ID in .env.local." >&2
  exit 1
fi

if [[ -z "${DEVELOPMENT_TEAM:-}" ]]; then
  echo "Error: DEVELOPMENT_TEAM is required (e.g. DEVELOPMENT_TEAM=XXXXXXXXXX)." >&2
  echo "Tip: Set DEVELOPMENT_TEAM in .env.local (and PERSONAL_TEAM=1 if using a free Apple ID)." >&2
  exit 1
fi

CONFIGURATION="${CONFIGURATION:-Release}"
DERIVED_DATA="${DERIVED_DATA:-ios/.build/DerivedData}"
BUNDLE_ID="${BUNDLE_ID:-com.example.nodedock}"
TEAM_ID="$DEVELOPMENT_TEAM"
PERSONAL_TEAM="${PERSONAL_TEAM:-0}"
EXTRA_SIGNING_ARGS=()

# Free Apple Personal Teams do not support the Push Notifications (aps-environment) entitlement;
# set PERSONAL_TEAM=1 to use a clean local-dev entitlements plist without mutating tracked files.
if [[ "$PERSONAL_TEAM" == "1" ]]; then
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
