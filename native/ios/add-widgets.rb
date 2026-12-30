#!/usr/bin/env ruby
# Adds the Home Screen widgets to the Xcode project, after add-to-project.rb:
#   gem install xcodeproj && ruby native/ios/add-widgets.rb
# Running it again changes nothing.
require "xcodeproj"

NAME = "CatalogsWidgetsExtension"
root = File.join(__dir__, "App")
project = Xcodeproj::Project.open(File.join(root, "App.xcodeproj"))
app = project.targets.find { |target| target.name == "App" } or abort "There's no App target."
if project.targets.any? { |target| target.name == NAME }
  puts "The widgets are already in the project."
  exit
end

minimum = app.build_configurations.first.build_settings["IPHONEOS_DEPLOYMENT_TARGET"] || "16.0"
widgets = project.new_target(:app_extension, NAME, :ios, minimum, nil, :swift)
# WidgetKit and SwiftUI link themselves in. The gem adds Foundation with a path that ages badly.
widgets.frameworks_build_phase.files.to_a.each do |file|
  reference = file.file_ref
  file.remove_from_project
  reference&.remove_from_project
end
frameworks = project.main_group["Frameworks"]
if frameworks
  frameworks.recursive_children.reverse.each(&:remove_from_project)
  frameworks.remove_from_project
end

# The widgets' own files.
folder = project.main_group.new_group("Widgets", "Widgets")
sources = %w[CatalogsWidgets.swift CardViews.swift StreakViews.swift Look.swift WidgetStore.swift].map { |name| folder.new_file(name) }
widgets.add_file_references(sources)
fonts = folder.new_group("Fonts", "Fonts")
resources = [folder.new_file("sample.jpg")]
resources += %w[Light Regular Medium].map { |weight| fonts.new_file("AtkinsonHyperlegibleNext-#{weight}.ttf") }
resources << fonts.new_file("OFL.txt")
widgets.add_resources(resources)
%w[Info.plist Widgets.entitlements].each { |name| folder.new_file(name) }

# The app gets the plugin, and shares the file that both read and write.
inside = project.main_group["App"]
app.add_file_references([inside.new_file("CatalogsWidgets.swift"), sources.last])

app.build_configurations.each do |configuration|
  settings = configuration.build_settings
  own = widgets.build_configurations.find { |one| one.name == configuration.name }
  own.build_settings.replace(
    "APPLICATION_EXTENSION_API_ONLY" => "YES",
    # Only with a paid Apple account. See add-to-project.rb, which runs first.
    "CATALOGS_ENTITLEMENTS_NO" => "",
    "CATALOGS_ENTITLEMENTS_YES" => "Widgets/Widgets.entitlements",
    "CODE_SIGN_ENTITLEMENTS" => "$(CATALOGS_ENTITLEMENTS_$(CATALOGS_SIGNED))",
    "CODE_SIGN_STYLE" => "Automatic",
    # Apple refuses an extension whose version differs from its app's.
    "CURRENT_PROJECT_VERSION" => settings["CURRENT_PROJECT_VERSION"],
    "GENERATE_INFOPLIST_FILE" => "NO",
    "INFOPLIST_FILE" => "Widgets/Info.plist",
    "IPHONEOS_DEPLOYMENT_TARGET" => minimum,
    "LD_RUNPATH_SEARCH_PATHS" => ["$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"],
    "MARKETING_VERSION" => settings["MARKETING_VERSION"],
    "PRODUCT_BUNDLE_IDENTIFIER" => "#{settings["PRODUCT_BUNDLE_IDENTIFIER"]}.widgets",
    "PRODUCT_NAME" => "$(TARGET_NAME)",
    "SKIP_INSTALL" => "YES",
    "SWIFT_VERSION" => settings["SWIFT_VERSION"],
    "TARGETED_DEVICE_FAMILY" => settings["TARGETED_DEVICE_FAMILY"]
  )
end

# Puts the widgets inside the app.
app.add_dependency(widgets)
embed = app.copy_files_build_phases.find { |phase| phase.name == "Embed Foundation Extensions" } ||
  app.new_copy_files_build_phase("Embed Foundation Extensions")
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(widgets.product_reference).settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }

project.save
puts "Added #{NAME}."
