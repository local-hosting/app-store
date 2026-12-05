#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$ROOT/macos/build"
APP="$BUILD_DIR/Local App Store.app"

cd "$ROOT/macos"
swift build -c release

rm -rf "$BUILD_DIR"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$(swift build -c release --show-bin-path)/LocalAppStoreMenuBar" "$APP/Contents/MacOS/LocalAppStoreMenuBar"
cp "$ROOT/macos/resources/local-hosting.png" "$APP/Contents/Resources/local-hosting.png"
swift "$ROOT/macos/create-menu-icon.swift" "$ROOT/macos/resources/local-hosting.png" "$APP/Contents/Resources/menubar-template.png"
swift "$ROOT/macos/create-app-icon.swift" "$ROOT/macos/resources/local-hosting.png" "$BUILD_DIR/local-hosting-app-icon.png"

ICONSET="$BUILD_DIR/local-hosting.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$BUILD_DIR/local-hosting-app-icon.png" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
done
for size in 32 64 256 512 1024; do
  output_size=$((size / 2))
  sips -z "$size" "$size" "$BUILD_DIR/local-hosting-app-icon.png" --out "$ICONSET/icon_${output_size}x${output_size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Local App Store</string>
  <key>CFBundleDisplayName</key>
  <string>Local App Store</string>
  <key>CFBundleIdentifier</key>
  <string>hosting.local.app-store.macos</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>LocalAppStoreMenuBar</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon.icns</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
</dict>
</plist>
PLIST

cp -R "$ROOT/public" "$APP/Contents/Resources/public"
cp -R "$ROOT/catalog" "$APP/Contents/Resources/catalog"
cp -R "$ROOT/lib" "$APP/Contents/Resources/lib"
cp "$ROOT/server.js" "$APP/Contents/Resources/server.js"

echo "Built $APP"
