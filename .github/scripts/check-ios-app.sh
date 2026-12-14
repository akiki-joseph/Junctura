#!/bin/bash
# Checks a built Junctura.app for iPhone: the things native/ios/prepare.rb is meant to set really are
# in the finished app. Used on the simulator build, on the device archive and on the signed app.
#   check-ios-app.sh path/to/App.app VERSION BUILD
set -euo pipefail
APP="$1"; VERSION="$2"; BUILD="$3"
P="$APP/Info.plist"
fail() { echo "::error::$1"; exit 1; }
# prints the value at a key path, or nothing when it is not there (plutil writes its error text to the output)
get() { local v; if v=$(plutil -extract "$1" raw -o - "$P" 2>/dev/null); then echo "$v"; fi; }

[ -f "$P" ] || fail "No app was built at $APP."
[ "$(get CFBundleIdentifier)" = "com.junctura.app" ] || fail "Wrong app id: '$(get CFBundleIdentifier)'."
[ "$(get CFBundleDisplayName)" = "Junctura" ] || fail "The name under the icon is '$(get CFBundleDisplayName)', not Junctura."
[ "$(get CFBundleShortVersionString)" = "$VERSION" ] || fail "The version is '$(get CFBundleShortVersionString)', not $VERSION (package.json)."
[ "$(get CFBundleVersion)" = "$BUILD" ] || fail "The build number is '$(get CFBundleVersion)', not $BUILD."
[ "$(get CFBundleURLTypes.0.CFBundleURLSchemes.0)" = "junctura" ] \
  || fail "junctura:// links would not open the app, so the sign-in link in the email would not work."
[ "$(get ITSAppUsesNonExemptEncryption)" = "false" ] || fail "The encryption answer (ITSAppUsesNonExemptEncryption) is missing."
[ "$(get UIDeviceFamily.0)" = "1" ] && [ -z "$(get UIDeviceFamily.1)" ] || fail "The app is not iPhone-only."
[ "$(get CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName)" = "AppIcon" ] && [ -f "$APP/Assets.car" ] \
  || fail "The app has no icon."

# Permission texts: only the ones listed here. An unexpected one means a plugin or a change now asks for a
# permission; decide on purpose, write a clear text in native/ios/prepare.rb, then add its name here.
ALLOWED=""
for k in $(plutil -p "$P" | grep -o '"NS[A-Za-z]*UsageDescription"' | tr -d '"' || true); do
  case " $ALLOWED " in *" $k "*) ;; *) fail "The app declares the permission text $k, which Junctura for iPhone is not meant to need.";; esac
done

# Privacy manifest (Apple refuses uploads that use certain APIs without it)
M="$APP/PrivacyInfo.xcprivacy"
[ -f "$M" ] || fail "The privacy manifest (PrivacyInfo.xcprivacy) is not inside the app."
plutil -lint "$M" >/dev/null || fail "The privacy manifest is not a valid file."
grep -q "C617.1" "$M" && grep -q "CA92.1" "$M" || fail "The privacy manifest lost its reasons for file dates or UserDefaults."

# The web app and its plugins
[ -f "$APP/public/index.html" ] || fail "The web app (www) is not inside the app."
grep -q "PD_BUILD={version:\"$VERSION\",build:$BUILD}" "$APP/public/build.js" 2>/dev/null \
  || fail "build.js inside the app does not carry this build's version and number (shown in Settings)."
for c in AppPlugin FilesystemPlugin SharePlugin LocalNotificationsPlugin PurchasesPlugin; do
  grep -q "\"$c\"" "$APP/capacitor.config.json" || fail "The plugin $c is missing from the app."
done
# RevenueCat (subscriptions) must be linked in, not only listed
grep -rlq "RevenueCat" "$APP" 2>/dev/null || fail "RevenueCat (subscriptions) is not inside the app."

echo "ok: $(basename "$APP") is Junctura $VERSION ($BUILD) for iPhone"
