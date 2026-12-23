Pod::Spec.new do |s|
  s.name           = 'RiftAr'
  s.version        = '0.1.0'
  s.summary        = 'ARKit plane tracker and device telemetry for RIFT Lens'
  s.homepage       = 'https://github.com/PersiaF04/rift'
  s.license        = 'MIT'
  s.author         = 'RIFT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ARKit', 'AVFoundation', 'UIKit'
  s.source_files   = '**/*.{h,m,mm,swift}'
end
