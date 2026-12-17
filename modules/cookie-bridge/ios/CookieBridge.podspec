Pod::Spec.new do |s|
  s.name           = 'CookieBridge'
  s.version        = '1.0.0'
  s.summary        = 'Sync WKHTTPCookieStore and HTTPCookieStorage + Odysseus native Toast HUD'
  s.description    = 'Synchronizes WebKit WKWebsiteDataStore cookies with URLSession HTTPCookieStorage.shared and provides native SwiftUI ODToast.'
  s.author         = 'ns2'
  s.homepage       = 'https://www.nodeseek.com'
  s.platforms      = { :ios => '16.0' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WebKit', 'Foundation', 'UIKit', 'SwiftUI', 'Security', 'QuickLook', 'SafariServices', 'CryptoKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
