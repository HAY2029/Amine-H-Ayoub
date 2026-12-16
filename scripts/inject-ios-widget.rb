#!/usr/bin/env ruby
# إضافة هدف WidgetKit («آية اليوم») إلى مشروع Xcode المولَّد بواسطة Tauri iOS.
# يُنفَّذ بعد `tauri ios init` وقبل `tauri ios build` على جهاز macOS.
# يحتاج الجوهرة xcodeproj: gem install xcodeproj --no-document

require 'json'
require 'fileutils'
require 'xcodeproj'

ROOT = File.expand_path('..', __dir__)
APPLE_DIR = File.join(ROOT, 'src-tauri', 'gen', 'apple')
SRC_DIR = File.join(ROOT, 'widgets', 'ios')
WIDGET_NAME = 'QuranWidgetExtension'

projects = Dir.glob(File.join(APPLE_DIR, '*.xcodeproj'))
if projects.empty?
  puts 'iOS project not found, skipping widget injection.'
  exit 0
end

project = Xcodeproj::Project.open(projects.first)

if project.targets.any? { |t| t.name == WIDGET_NAME }
  puts 'iOS widget already present, skipping.'
  exit 0
end

main_target = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' }
unless main_target
  puts 'Main application target not found, skipping widget injection.'
  exit 0
end

# اسم الحزمة: من إعدادات الهدف أو من tauri.conf.json
bundle_id = nil
main_target.build_configurations.each do |config|
  value = config.build_settings['PRODUCT_BUNDLE_IDENTIFIER']
  next if value.nil? || value.to_s.empty? || value.to_s.include?('$(')
  bundle_id = value.to_s
  break
end
if bundle_id.nil?
  begin
    tauri_conf = JSON.parse(File.read(File.join(ROOT, 'src-tauri', 'tauri.conf.json')))
    bundle_id = tauri_conf['identifier'].to_s
  rescue StandardError
    bundle_id = 'com.learnqurankids.desktop'
  end
end
bundle_id = 'com.learnqurankids.desktop' if bundle_id.empty?

# أقل إصدار مدعوم: iOS 14 على الأقل (شرط WidgetKit)
deployment = '14.0'
main_target.build_configurations.each do |config|
  value = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
  deployment = value.to_s if value && value.to_f >= 14.0
end

# نسخ ملفات الودجت داخل مجلد المشروع المولَّد
dest_dir = File.join(APPLE_DIR, WIDGET_NAME)
FileUtils.mkdir_p(dest_dir)
FileUtils.cp(File.join(SRC_DIR, 'QuranWidget.swift'), File.join(dest_dir, 'QuranWidget.swift'))
FileUtils.cp(File.join(SRC_DIR, 'Info.plist'), File.join(dest_dir, 'Info.plist'))

widget_target = project.new_target(:app_extension, WIDGET_NAME, :ios, deployment)

group = project.main_group.find_subpath(WIDGET_NAME, true)
group.set_source_tree('<group>')
group.path = WIDGET_NAME
group.name = WIDGET_NAME
swift_ref = group.new_reference('QuranWidget.swift')
widget_target.add_file_references([swift_ref])

main_settings = main_target.build_configurations.first&.build_settings || {}
widget_target.build_configurations.each do |config|
  bs = config.build_settings
  bs['PRODUCT_BUNDLE_IDENTIFIER'] = "#{bundle_id}.QuranWidget"
  bs['INFOPLIST_FILE'] = "#{WIDGET_NAME}/Info.plist"
  bs['GENERATE_INFOPLIST_FILE'] = 'NO'
  bs['SWIFT_VERSION'] = '5.0'
  bs['IPHONEOS_DEPLOYMENT_TARGET'] = deployment
  bs['TARGETED_DEVICE_FAMILY'] = main_settings['TARGETED_DEVICE_FAMILY'] || '1,2'
  bs['CODE_SIGN_STYLE'] = 'Automatic'
  bs['SKIP_INSTALL'] = 'YES'
  bs['LD_RUNPATH_SEARCH_PATHS'] = '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'
  team = main_settings['DEVELOPMENT_TEAM']
  bs['DEVELOPMENT_TEAM'] = team if team && !team.to_s.empty?
  bs['MARKETING_VERSION'] = main_settings['MARKETING_VERSION'] if main_settings['MARKETING_VERSION']
  bs['CURRENT_PROJECT_VERSION'] = main_settings['CURRENT_PROJECT_VERSION'] if main_settings['CURRENT_PROJECT_VERSION']
end

# ربط الودجت بالتطبيق الرئيسي وتضمينه داخل الحزمة (PlugIns)
main_target.add_dependency(widget_target)
embed_phase = main_target.copy_files_build_phases.find { |p| p.name == 'Embed Foundation Extensions' }
unless embed_phase
  embed_phase = main_target.new_copy_files_build_phase('Embed Foundation Extensions')
  embed_phase.dst_subfolder_spec = '13'
end
build_file = embed_phase.add_file_reference(widget_target.product_reference, true)
build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

attributes = project.root_object.attributes
attributes['TargetAttributes'] = {} unless attributes['TargetAttributes'].is_a?(Hash)
attributes['TargetAttributes'][widget_target.uuid] = { 'CreatedOnToolsVersion' => '15.0' }

project.save
puts "✅ iOS widget injected (#{bundle_id}.QuranWidget)"
