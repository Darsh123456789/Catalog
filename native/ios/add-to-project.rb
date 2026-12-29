#!/usr/bin/env ruby
# Adds the notification, call and sharing files to the Xcode project, and the share extension
# as a second target. Run it from anywhere, as often as you like: what's already there is
# left alone, and the result is the same file every time.
#
#   gem install xcodeproj
#   ruby native/ios/add-to-project.rb
#
# It also adds two settings, for the whole project:
#   CATALOGS_SIGNED  NO, or YES once there's a paid Apple developer account. Until then the app
#                    builds without push, calls that ring, the share extension or link opening.
#   CATALOGS_CALLS   handover or stay. See AUDIO.md.
require "xcodeproj"

HERE = File.expand_path(ARGV[0] || File.join(__dir__, "App"))
APP_ID = "com.catabooklog.catalogs"
project = Xcodeproj::Project.open(File.join(HERE, "App.xcodeproj"))

# Our own IDs, counted up, so two people running this get the same project.
used = project.objects.map(&:uuid)
count = 0
project.define_singleton_method(:generate_uuid) do
  loop do
    count += 1
    id = format("CA7A1066%016X", count)
    next if used.include?(id)
    used << id
    break id
  end
end

app = project.targets.find { |target| target.name == "App" } or abort "There's no App target."

def group(parent, name)
  parent.children.find { |child| child.isa == "PBXGroup" && child.path == name } || parent.new_group(name, name)
end

def file(group, name)
  path = File.join(HERE, group.path, name)
  abort "#{path} is missing. Copy the files in first." unless File.exist?(path)
  group.files.find { |one| one.path == name } || group.new_reference(name)
end

def build(target, reference)
  phase = target.source_build_phase
  phase.add_file_reference(reference) unless phase.files_references.include?(reference)
end

app_group = group(project.main_group, "App")
share_group = group(project.main_group, "Share")

%w[CatalogsPhone.swift CatalogsCalls.swift CatalogsShare.swift CatalogsShortcuts.swift SharedItems.swift].each do |name|
  build(app, file(app_group, name))
end
file(app_group, "App.entitlements")

share = project.targets.find { |target| target.name == "Share" }
unless share
  share = project.new(Xcodeproj::Project::Object::PBXNativeTarget)
  share.name = share.product_name = "Share"
  share.product_type = Xcodeproj::Constants::PRODUCT_TYPE_UTI[:app_extension]
  share.build_configuration_list = project.new(Xcodeproj::Project::Object::XCConfigurationList)
  share.build_configuration_list.default_configuration_is_visible = "0"
  share.build_configuration_list.default_configuration_name = "Release"
  app.build_configurations.each do |like|
    made = project.new(Xcodeproj::Project::Object::XCBuildConfiguration)
    made.name = like.name
    made.build_settings = {}
    share.build_configuration_list.build_configurations << made
  end
  product = project.products_group.new_reference("Share.appex", :built_products)
  product.explicit_file_type = "wrapper.app-extension"
  product.last_known_file_type = nil
  product.include_in_index = "0"
  share.product_reference = product
  [Xcodeproj::Project::Object::PBXSourcesBuildPhase,
   Xcodeproj::Project::Object::PBXFrameworksBuildPhase,
   Xcodeproj::Project::Object::PBXResourcesBuildPhase].each { |kind| share.build_phases << project.new(kind) }
  project.targets << share
end
build(share, file(share_group, "ShareViewController.swift"))
build(share, file(app_group, "SharedItems.swift"))
file(share_group, "Info.plist")
file(share_group, "Share.entitlements")

app.add_dependency(share) unless app.dependencies.any? { |one| one.target == share }

name = "Embed Foundation Extensions"
embed = app.copy_files_build_phases.find { |phase| phase.name == name } || app.new_copy_files_build_phase(name)
embed.symbol_dst_subfolder_spec = :plug_ins
embed.dst_path = ""
unless embed.files_references.include?(share.product_reference)
  embed.add_file_reference(share.product_reference).settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }
end

# A choice someone has made since stays as they made it.
project.build_configurations.each do |one|
  one.build_settings["CATALOGS_SIGNED"] ||= "NO"
  one.build_settings["CATALOGS_CALLS"] ||= "handover"
end

app.build_configurations.each do |one|
  one.build_settings.merge!(
    # Whichever of the two matches CATALOGS_SIGNED is used.
    "CATALOGS_ENTITLEMENTS_NO" => "",
    "CATALOGS_ENTITLEMENTS_YES" => "App/App.entitlements",
    "CODE_SIGN_ENTITLEMENTS" => "$(CATALOGS_ENTITLEMENTS_$(CATALOGS_SIGNED))",
    # Without an App Group the extension could never pass anything on, so it isn't put in the app.
    "CATALOGS_LEAVE_OUT_NO" => "Share.appex",
    "CATALOGS_LEAVE_OUT_YES" => "",
    "EXCLUDED_SOURCE_FILE_NAMES" => "$(CATALOGS_LEAVE_OUT_$(CATALOGS_SIGNED))"
  )
end

share.build_configurations.each do |one|
  like = app.build_configurations.find { |other| other.name == one.name }.build_settings
  one.build_settings.merge!(
    "APPLICATION_EXTENSION_API_ONLY" => "YES",
    "CATALOGS_ENTITLEMENTS_NO" => "",
    "CATALOGS_ENTITLEMENTS_YES" => "Share/Share.entitlements",
    "CODE_SIGN_ENTITLEMENTS" => "$(CATALOGS_ENTITLEMENTS_$(CATALOGS_SIGNED))",
    "CODE_SIGN_STYLE" => like["CODE_SIGN_STYLE"],
    "INFOPLIST_FILE" => "Share/Info.plist",
    "IPHONEOS_DEPLOYMENT_TARGET" => like["IPHONEOS_DEPLOYMENT_TARGET"],
    "LD_RUNPATH_SEARCH_PATHS" => ["$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"],
    "PRODUCT_BUNDLE_IDENTIFIER" => "#{APP_ID}.share",
    "PRODUCT_NAME" => "$(TARGET_NAME)",
    "SKIP_INSTALL" => "YES",
    "SWIFT_VERSION" => like["SWIFT_VERSION"],
    "TARGETED_DEVICE_FAMILY" => like["TARGETED_DEVICE_FAMILY"],
    # Apple turns an app away if these two differ from the app's.
    "CURRENT_PROJECT_VERSION" => like["CURRENT_PROJECT_VERSION"],
    "MARKETING_VERSION" => like["MARKETING_VERSION"]
  )
  one.build_settings["DEVELOPMENT_TEAM"] = like["DEVELOPMENT_TEAM"] if like["DEVELOPMENT_TEAM"]
end

project.save
puts "Done. #{project.targets.map(&:name).join(' and ')} are in the project."
