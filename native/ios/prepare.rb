#!/usr/bin/env ruby
# Turns the iOS project that Capacitor has just created into Junctura's.
#
#   npx cap add ios && npx cap sync ios
#   VERSION=1.0.0 BUILD=42 ruby native/ios/prepare.rb      (from the top folder of the repository)
#
# The ios/ folder is never committed: .github/workflows/build-ios.yml creates it on every build and
# then runs this file, the same way build-apk.yml patches the Android project. It needs the
# "xcodeproj" Ruby gem, which comes with CocoaPods on GitHub's Mac runners.
#
#   VERSION        the version people see (package.json "version", three numbers such as 1.0.0)
#   BUILD          the build number (the workflow's run number); Apple wants it higher on every upload
#   APPLE_TEAM_ID  optional; only the build that is signed for TestFlight needs it
require 'xcodeproj'
require 'fileutils'

version = ENV.fetch('VERSION')
build   = ENV.fetch('BUILD')
team    = ENV['APPLE_TEAM_ID'].to_s.strip
abort "VERSION must look like 1.0.0, not '#{version}'" unless version =~ /\A\d+\.\d+\.\d+\z/
abort "BUILD must be a whole number, not '#{build}'" unless build =~ /\A\d+\z/

here = __dir__
root = File.expand_path('../..', here)
app  = File.join(root, 'ios', 'App', 'App')
abort "No iOS project at #{app}. Run: npx cap add ios && npx cap sync ios" unless File.directory?(app)

# ---------- Info.plist ----------
plist_path = File.join(app, 'Info.plist')
info = Xcodeproj::Plist.read_from_path(plist_path)
info['CFBundleDisplayName'] = 'Junctura'
info['CFBundleName'] = 'Junctura'
# Links like junctura://auth/callback (from the confirmation email) open the app
info['CFBundleURLTypes'] = [{
  'CFBundleURLName' => 'com.junctura.app',
  'CFBundleTypeRole' => 'Editor',
  'CFBundleURLSchemes' => ['junctura']
}]
# The app only uses the phone's own HTTPS and hashing, which Apple exempts from export paperwork.
# With this line App Store Connect stops asking the encryption question on every upload.
info['ITSAppUsesNonExemptEncryption'] = false
# iPhone only for the first release (see TARGETED_DEVICE_FAMILY below)
info.delete('UISupportedInterfaceOrientations~ipad')
# Permission texts: none. Notifications need no text, and the iPhone app has no calendar sync, SMS,
# camera, photos, contacts or location. Add an NS…UsageDescription here only together with a feature that
# really asks for that permission; the workflow fails if one appears that is not listed there.
Xcodeproj::Plist.write_to_path(info, plist_path)

# ---------- files ----------
FileUtils.cp(File.join(here, 'PrivacyInfo.xcprivacy'), File.join(app, 'PrivacyInfo.xcprivacy'))
# The app icon: one 1024x1024 picture without transparency (Xcode makes every other size from it)
FileUtils.cp(File.join(root, 'icons', 'app-store-1024.png'),
             File.join(app, 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png'))
# The launch screen, in place of Capacitor's
Dir.glob(File.join(app, 'Assets.xcassets', 'Splash.imageset', '*.png')).each do |png|
  FileUtils.cp(File.join(here, 'splash.png'), png)
end

# ---------- the Xcode project ----------
project = Xcodeproj::Project.open(File.join(root, 'ios', 'App', 'App.xcodeproj'))
target  = project.targets.find { |t| t.name == 'App' } or abort 'The project has no target called App.'
group   = project.main_group['App'] or abort 'The project has no group called App.'

# The privacy manifest only counts when it is copied into the app
unless group.files.any? { |f| f.path == 'PrivacyInfo.xcprivacy' }
  ref = group.new_file('PrivacyInfo.xcprivacy')
  ref.last_known_file_type = 'text.xml'
  target.resources_build_phase.add_file_reference(ref)
end

target.build_configurations.each do |config|
  s = config.build_settings
  s['MARKETING_VERSION'] = version          # Info.plist reads these two
  s['CURRENT_PROJECT_VERSION'] = build
  s['TARGETED_DEVICE_FAMILY'] = '1'         # iPhone only (iPads run it as an iPhone app)
  s['DEVELOPMENT_TEAM'] = team unless team.empty?
end
project.save

# One shared scheme, so "xcodebuild -scheme App" does not depend on Xcode inventing one
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.set_launch_target(target)
scheme.save_as(project.path, 'App', true)

puts "Junctura for iPhone: version #{version}, build #{build}#{team.empty? ? '' : ', team set'}"
