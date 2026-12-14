#!/bin/bash
# Chooses the newest finished (not beta) Xcode 26 on GitHub's Mac runner.
# Capacitor 8 needs Xcode 26, and since 28 April 2026 Apple only accepts uploads built with Xcode 26 or later.
set -euo pipefail
X=$(ls -d /Applications/Xcode_26*.app 2>/dev/null | grep -vi beta | sort -V | tail -n 1 || true)
if [ -z "$X" ]; then
  echo "::error::This Mac runner has no Xcode 26. Check which Xcode versions GitHub's macos-26 image carries and update .github/scripts/select-xcode.sh."
  ls /Applications | grep -i xcode || true
  exit 1
fi
sudo xcode-select -s "$X/Contents/Developer"
xcodebuild -version
