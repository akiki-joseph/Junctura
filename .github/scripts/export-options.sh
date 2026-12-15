#!/bin/bash
# Writes the options for "xcodebuild -exportArchive": sign for the App Store with Apple's cloud signing
# and write an .ipa file (the upload is a separate step, so a signing problem and an upload problem look different).
#   export-options.sh TEAM_ID path/to/ExportOptions.plist
set -euo pipefail
TEAM="$1"; O="$2"
rm -f "$O"
plutil -create xml1 "$O"
plutil -insert method -string app-store-connect "$O"
plutil -insert destination -string export "$O"
plutil -insert teamID -string "$TEAM" "$O"
# Apple creates and keeps the distribution certificate and the profile; nothing is stored in this repository.
plutil -insert signingStyle -string automatic "$O"
# The version and build number are ours (package.json and the run number); Xcode must not change them.
plutil -insert manageAppVersionAndBuildNumber -bool NO "$O"
plutil -insert uploadSymbols -bool YES "$O"
plutil -lint "$O"
