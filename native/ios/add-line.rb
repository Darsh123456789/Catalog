#!/usr/bin/env ruby
# Adds the native voice calls to the Xcode project: the CatalogsLine files, and WebRTC through
# Swift Package Manager. Run it after add-to-project.rb, as often as you like. Changes nothing
# the second time.
#
#   gem install xcodeproj
#   ruby native/ios/add-line.rb
#
# Calls only use it when the CATALOGS_CALLS build setting is "stay". See AUDIO.md.
require "xcodeproj"

# https://github.com/stasel/WebRTC. Always one exact version, so nothing changes by itself.
PACKAGE = "https://github.com/stasel/WebRTC.git"
VERSION = "159.0.0"
FILES = %w[CatalogsLine.swift CatalogsLineTalk.swift CatalogsLineVoice.swift CatalogsLineTest.swift]

here = File.expand_path(ARGV[0] || File.join(__dir__, "App"))
project = Xcodeproj::Project.open(File.join(here, "App.xcodeproj"))
app = project.targets.find { |target| target.name == "App" } or abort "There's no App target."
group = project.main_group.children.find { |child| child.isa == "PBXGroup" && child.path == "App" } or abort "There's no App group."

# Our own IDs, counted up, so two people running this get the same project.
used = project.objects.map(&:uuid)
count = 0
project.define_singleton_method(:generate_uuid) do
  loop do
    count += 1
    id = format("CA7A1067%016X", count)
    next if used.include?(id)
    used << id
    break id
  end
end

FILES.each do |name|
  abort "#{name} is missing." unless File.exist?(File.join(here, "App", name))
  file = group.files.find { |one| one.path == name } || group.new_reference(name)
  app.source_build_phase.add_file_reference(file) unless app.source_build_phase.files_references.include?(file)
end

remote = Xcodeproj::Project::Object::XCRemoteSwiftPackageReference
package = project.root_object.package_references.find { |one| one.is_a?(remote) && one.repositoryURL == PACKAGE }
unless package
  package = project.new(remote)
  package.repositoryURL = PACKAGE
  project.root_object.package_references << package
end
package.requirement = { "kind" => "exactVersion", "version" => VERSION }

unless app.package_product_dependencies.any? { |one| one.product_name == "WebRTC" }
  product = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
  product.package = package
  product.product_name = "WebRTC"
  app.package_product_dependencies << product
  link = project.new(Xcodeproj::Project::Object::PBXBuildFile)
  link.product_ref = product
  app.frameworks_build_phase.files << link
end

project.save
puts "Native calls are in the project, with WebRTC #{VERSION}."
