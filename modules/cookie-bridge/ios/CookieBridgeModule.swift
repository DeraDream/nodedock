import ExpoModulesCore
import Foundation
import ImageIO
import LocalAuthentication
import StoreKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import Vision
import WebKit

public class CookieBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CookieBridge")

    OnCreate {
      Task { @MainActor in
        NSAppPrivacyLockController.shared.bootstrapIfNeeded()
      }
    }

    AsyncFunction("syncWebViewCookiesToNative") { (domain: String, promise: Promise) in
      Task { @MainActor in
        let normalizedTarget = Self.normalizeDomain(domain)
        let store = WKWebsiteDataStore.default().httpCookieStore
        let cookies = await Self.getAllWebCookies(from: store)
        let sharedStorage = HTTPCookieStorage.shared
        var syncedCount = 0

        for cookie in cookies where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          // Drop stale same-name cookies stored under a different subdomain variant first.
          for stale in (sharedStorage.cookies ?? []) where stale.name == cookie.name
            && stale.domain != cookie.domain
            && Self.matches(cookie: stale, targetDomain: normalizedTarget) {
            sharedStorage.deleteCookie(stale)
          }
          sharedStorage.setCookie(cookie)
          syncedCount += 1
        }

        promise.resolve(syncedCount)
      }
    }

    AsyncFunction("syncNativeCookiesToWebView") { (domain: String, promise: Promise) in
      Task { @MainActor in
        let normalizedTarget = Self.normalizeDomain(domain)
        let store = WKWebsiteDataStore.default().httpCookieStore
        let cookies = HTTPCookieStorage.shared.cookies ?? []
        var syncedCount = 0

        for cookie in cookies where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          await Self.setWebCookie(cookie, in: store)
          syncedCount += 1
        }

        promise.resolve(syncedCount)
      }
    }

    AsyncFunction("getCookieHeader") { (domain: String, promise: Promise) in
      Task { @MainActor in
        let normalizedTarget = Self.normalizeDomain(domain)
        let store = WKWebsiteDataStore.default().httpCookieStore
        let webCookies = await Self.getAllWebCookies(from: store)
        let sharedStorage = HTTPCookieStorage.shared

        var byName: [String: String] = [:]
        for cookie in (sharedStorage.cookies ?? []) where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          byName[cookie.name] = cookie.value
        }
        for cookie in webCookies where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          sharedStorage.setCookie(cookie)
          byName[cookie.name] = cookie.value
        }

        let header = byName
          .sorted { $0.key < $1.key }
          .map { "\($0.key)=\($0.value)" }
          .joined(separator: "; ")

        promise.resolve(header)
      }
    }

    AsyncFunction("clearCookies") { (domain: String, promise: Promise) in
      Task { @MainActor in
        let normalizedTarget = Self.normalizeDomain(domain)
        let sharedStorage = HTTPCookieStorage.shared
        for cookie in (sharedStorage.cookies ?? []) where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          sharedStorage.deleteCookie(cookie)
        }

        let dataStore = WKWebsiteDataStore.default()
        let store = dataStore.httpCookieStore
        let webCookies = await Self.getAllWebCookies(from: store)
        for cookie in webCookies where Self.matches(cookie: cookie, targetDomain: normalizedTarget) {
          await Self.deleteWebCookie(cookie, from: store)
        }

        // 同时清理 WKWebsiteDataStore 中该域名的站点存储（LocalStorage / SessionStorage / IndexedDB / Cookies）
        // 以及 WebKit HTTP 磁盘与内存缓存，避免退出或删除账号后重新打开登录页时命中残留状态导致不渲染输入框。
        let allTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        let records = await Self.fetchWebsiteDataRecords(from: dataStore, types: allTypes)
        let matchingRecords = records.filter { record in
          guard !normalizedTarget.isEmpty else { return true }
          let name = record.displayName.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
          return name == normalizedTarget
            || name.hasSuffix(".\(normalizedTarget)")
            || normalizedTarget.hasSuffix(".\(name)")
        }
        if !matchingRecords.isEmpty {
          await Self.removeWebsiteData(from: dataStore, types: allTypes, records: matchingRecords)
        }

        let cacheTypes: Set<String> = [
          WKWebsiteDataTypeDiskCache,
          WKWebsiteDataTypeMemoryCache,
          WKWebsiteDataTypeFetchCache,
          WKWebsiteDataTypeOfflineWebApplicationCache,
        ]
        await Self.removeWebsiteDataModifiedSinceDistantPast(from: dataStore, types: cacheTypes)
        URLCache.shared.removeAllCachedResponses()

        promise.resolve(true)
      }
    }

    AsyncFunction("requestStoreReview") { (promise: Promise) in
      Task { @MainActor in
        let activeScene = UIApplication.shared.connectedScenes
          .compactMap { $0 as? UIWindowScene }
          .first { $0.activationState == .foregroundActive }
          ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first

        guard let scene = activeScene else {
          promise.resolve(false)
          return
        }

        if #available(iOS 18.0, *) {
          AppStore.requestReview(in: scene)
        } else {
          SKStoreReviewController.requestReview(in: scene)
        }
        promise.resolve(true)
      }
    }

    Function("showToast") { (options: [String: Any]) in
      let title = (options["title"] as? String) ?? ""
      let subtitle = options["message"] as? String
      let preset = ((options["preset"] as? String) ?? "success").lowercased()
      let customSymbol = options["systemImage"] as? String
      let customTintHex = options["tintHex"] as? String
      let sticky = (options["sticky"] as? Bool) ?? false

      let defaultDuration: Double
      let defaultSymbol: String
      let defaultTint: Color
      let defaultHaptic: ODToastHaptic

      switch preset {
      case "error":
        defaultDuration = 4.2
        defaultSymbol = "exclamationmark.triangle.fill"
        defaultTint = .red
        defaultHaptic = .error
      case "info":
        defaultDuration = 2.4
        defaultSymbol = "info.circle.fill"
        defaultTint = Color(uiColor: .systemBlue)
        defaultHaptic = .light
      default:
        defaultDuration = 2.4
        defaultSymbol = "checkmark.circle.fill"
        defaultTint = .green
        defaultHaptic = .success
      }

      let rawDuration = options["duration"] as? Double
      let duration: TimeInterval? = sticky ? nil : (rawDuration ?? defaultDuration)
      let symbol = (customSymbol?.isEmpty == false) ? customSymbol! : defaultSymbol
      let tint = Self.parseHexColor(customTintHex) ?? defaultTint
      let haptic: ODToastHaptic
      if let rawHaptic = (options["haptic"] as? String)?.lowercased(),
         let parsed = ODToastHaptic(rawValue: rawHaptic) {
        haptic = parsed
      } else {
        haptic = defaultHaptic
      }

      ODToastManager.shared.show(
        title: title,
        subtitle: subtitle,
        systemImage: symbol,
        tint: tint,
        haptic: haptic,
        duration: duration
      )
    }

    Function("dismissToast") {
      ODToastManager.shared.dismiss()
    }

    AsyncFunction("getPrivacyLockStateAsync") { (promise: Promise) in
      Task { @MainActor in
        NSAppPrivacyLockController.shared.bootstrapIfNeeded()
        promise.resolve(NSAppPrivacyLockController.shared.snapshotDictionary())
      }
    }

    AsyncFunction("togglePrivacyLock") { (enabling: Bool, promise: Promise) in
      Task { @MainActor in
        let result = await NSAppPrivacyLockController.shared.verifyAndSetLockEnabled(enabling)
        promise.resolve([
          "allowed": result.allowed,
          "errorMessage": result.errorMessage as Any,
          "state": NSAppPrivacyLockController.shared.snapshotDictionary(),
        ])
      }
    }

    AsyncFunction("setPrivacyLockGracePeriod") { (rawPeriod: String, promise: Promise) in
      Task { @MainActor in
        NSAppPrivacyLockController.shared.setGracePeriod(rawValue: rawPeriod)
        promise.resolve(NSAppPrivacyLockController.shared.snapshotDictionary())
      }
    }

    AsyncFunction("setBlurInAppSwitcher") { (enabled: Bool, promise: Promise) in
      Task { @MainActor in
        NSAppPrivacyLockController.shared.setBlurInAppSwitcher(enabled)
        promise.resolve(NSAppPrivacyLockController.shared.snapshotDictionary())
      }
    }

    AsyncFunction("uploadNodeImage") {
      (fileUri: String, fileName: String, mimeType: String, apiKey: String, endpoint: String, promise: Promise) in
      Task.detached(priority: .userInitiated) {
        do {
          let result = try await NSNodeImageNativeUploader.upload(
            fileUri: fileUri,
            fileName: fileName,
            mimeType: mimeType,
            apiKey: apiKey,
            endpointString: endpoint
          )
          promise.resolve(result)
        } catch {
          promise.reject("NODEIMAGE_UPLOAD_ERROR", error.localizedDescription)
        }
      }
    }

    AsyncFunction("prepareAvatarPngBase64") { (fileUri: String, promise: Promise) in
      Task.detached(priority: .userInitiated) {
        do {
          let data = try NSAvatarNativeUploader.prepareSquarePngData(fileUri: fileUri, side: 256)
          promise.resolve(data.base64EncodedString())
        } catch {
          promise.reject("AVATAR_PREPARE_ERROR", error.localizedDescription)
        }
      }
    }

    AsyncFunction("uploadNodeSeekAvatar") {
      (fileUri: String, cookieHeader: String, csrfToken: String, userAgent: String, endpoint: String, promise: Promise) in
      Task.detached(priority: .userInitiated) {
        do {
          let result = try await NSAvatarNativeUploader.upload(
            fileUri: fileUri,
            cookieHeader: cookieHeader,
            csrfToken: csrfToken,
            userAgent: userAgent,
            endpointString: endpoint
          )
          promise.resolve(result)
        } catch {
          promise.reject("AVATAR_UPLOAD_ERROR", error.localizedDescription)
        }
      }
    }

    AsyncFunction("ensureCookieHeaderInWebView") { (domain: String, cookieHeader: String?, promise: Promise) in
      Task { @MainActor in
        let count = await Self.seedCookiesIntoWebStore(domain: domain, cookieHeader: cookieHeader)
        promise.resolve(count)
      }
    }

    AsyncFunction("presentNodeImageAuth") { (userAgent: String, cookieHeader: String?, promise: Promise) in
      Task { @MainActor in
        _ = await Self.seedCookiesIntoWebStore(domain: "nodeseek.com", cookieHeader: cookieHeader)

        guard let presenter = Self.topViewController() else {
          promise.reject("NO_VIEW_CONTROLLER", "无法找到当前页面容器")
          return
        }

        var settled = false
        let finish: @MainActor (String) -> Void = { rawKey in
          guard !settled else { return }
          settled = true
          promise.resolve(rawKey)
        }

        let authVC = NodeImageAuthViewController(
          userAgent: userAgent,
          onComplete: { apiKey in
            Task { @MainActor in
              // Sync newly authenticated nodeimage.com cookies to HTTPCookieStorage as well
              let store = WKWebsiteDataStore.default().httpCookieStore
              let cookies = await Self.getAllWebCookies(from: store)
              for cookie in cookies where Self.matches(cookie: cookie, targetDomain: "nodeimage.com") {
                HTTPCookieStorage.shared.setCookie(cookie)
              }
              finish(apiKey)
            }
          },
          onCancel: {
            finish("")
          }
        )

        let nav = NodeImageAuthNavigationController(rootViewController: authVC)
        nav.onInteractiveDismiss = {
          finish("")
        }
        nav.modalPresentationStyle = .pageSheet
        presenter.present(nav, animated: true)
      }
    }

    AsyncFunction("copyImageToPasteboard") { (fileUri: String, isGif: Bool, promise: Promise) in
      Task.detached(priority: .userInitiated) {
        do {
          let trimmedUri = fileUri.trimmingCharacters(in: .whitespacesAndNewlines)
          let fileURL: URL
          if let parsed = URL(string: trimmedUri), parsed.isFileURL {
            fileURL = parsed
          } else {
            fileURL = URL(fileURLWithPath: trimmedUri)
          }
          let data = try Data(contentsOf: fileURL)
          await MainActor.run {
            if isGif {
              UIPasteboard.general.setData(data, forPasteboardType: UTType.gif.identifier)
              promise.resolve(true)
            } else if let image = UIImage(data: data) {
              UIPasteboard.general.image = image
              promise.resolve(true)
            } else {
              promise.reject("PASTEBOARD_DECODE_ERROR", "无法解码图片内容")
            }
          }
        } catch {
          promise.reject("PASTEBOARD_COPY_ERROR", error.localizedDescription)
        }
      }
    }

    AsyncFunction("detectImageQRCode") { (fileUri: String, promise: Promise) in
      Task.detached(priority: .utility) {
        let trimmedUri = fileUri.trimmingCharacters(in: .whitespacesAndNewlines)
        let fileURL: URL
        if let parsed = URL(string: trimmedUri), parsed.isFileURL {
          fileURL = parsed
        } else {
          fileURL = URL(fileURLWithPath: trimmedUri)
        }
        guard FileManager.default.fileExists(atPath: fileURL.path) else {
          promise.resolve("")
          return
        }
        let request = VNDetectBarcodesRequest()
        request.symbologies = [.qr]
        let handler = VNImageRequestHandler(url: fileURL, options: [:])
        do {
          try handler.perform([request])
          let payload = request.results?
            .compactMap { $0.payloadStringValue?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty } ?? ""
          promise.resolve(payload)
        } catch {
          promise.resolve("")
        }
      }
    }

    AsyncFunction("rasterizeSvgToPngFile") { (svgUrl: String, userAgent: String, promise: Promise) in
      Task { @MainActor in
        do {
          let result = try await NSSvgWebSnapshotRenderer.shared.render(
            svgUrlString: svgUrl,
            userAgent: userAgent
          )
          promise.resolve(result)
        } catch {
          promise.reject("SVG_RASTERIZE_ERROR", error.localizedDescription)
        }
      }
    }

    View(MediaContextMenuView.self) {
      Events("onMenuAction", "onMenuVisibilityChange")

      Prop("mediaKind") { (view: MediaContextMenuView, kind: String?) in
        view.mediaKind = kind ?? "image"
      }

      Prop("totalCount") { (view: MediaContextMenuView, count: Int?) in
        view.totalCount = max(1, count ?? 1)
      }

      Prop("qrText") { (view: MediaContextMenuView, qr: String?) in
        view.qrText = qr ?? ""
      }

      Prop("previewCornerRadius") { (view: MediaContextMenuView, radius: CGFloat?) in
        view.previewCornerRadius = max(0, radius ?? 10)
      }

      Prop("menuEnabled") { (view: MediaContextMenuView, enabled: Bool?) in
        view.menuEnabled = enabled ?? true
      }
    }
  }

  private static func parseHexColor(_ hex: String?) -> Color? {
    guard var cleaned = hex?.trimmingCharacters(in: .whitespacesAndNewlines), !cleaned.isEmpty else {
      return nil
    }
    if cleaned.hasPrefix("#") {
      cleaned.removeFirst()
    }
    guard cleaned.count == 6, let rgb = UInt64(cleaned, radix: 16) else {
      return nil
    }
    let r = Double((rgb >> 16) & 0xFF) / 255.0
    let g = Double((rgb >> 8) & 0xFF) / 255.0
    let b = Double(rgb & 0xFF) / 255.0
    return Color(.sRGB, red: r, green: g, blue: b, opacity: 1.0)
  }

  private static func normalizeDomain(_ raw: String) -> String {
    let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if let url = URL(string: trimmed), let host = url.host?.lowercased() {
      return host.trimmingCharacters(in: CharacterSet(charactersIn: "."))
    }
    return trimmed.trimmingCharacters(in: CharacterSet(charactersIn: "."))
  }

  private static func matches(cookie: HTTPCookie, targetDomain: String) -> Bool {
    guard !targetDomain.isEmpty else { return true }
    let cookieDomain = cookie.domain.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
    return cookieDomain == targetDomain
      || cookieDomain.hasSuffix(".\(targetDomain)")
      || targetDomain.hasSuffix(".\(cookieDomain)")
  }

  @MainActor
  private static func getAllWebCookies(from store: WKHTTPCookieStore) async -> [HTTPCookie] {
    await withCheckedContinuation { continuation in
      store.getAllCookies { cookies in
        continuation.resume(returning: cookies)
      }
    }
  }

  @MainActor
  private static func setWebCookie(_ cookie: HTTPCookie, in store: WKHTTPCookieStore) async {
    await withCheckedContinuation { continuation in
      store.setCookie(cookie) {
        continuation.resume(returning: ())
      }
    }
  }

  @MainActor
  private static func deleteWebCookie(_ cookie: HTTPCookie, from store: WKHTTPCookieStore) async {
    await withCheckedContinuation { continuation in
      store.delete(cookie) {
        continuation.resume(returning: ())
      }
    }
  }

  @MainActor
  private static func fetchWebsiteDataRecords(
    from dataStore: WKWebsiteDataStore,
    types: Set<String>
  ) async -> [WKWebsiteDataRecord] {
    await withCheckedContinuation { continuation in
      dataStore.fetchDataRecords(ofTypes: types) { records in
        continuation.resume(returning: records)
      }
    }
  }

  @MainActor
  private static func removeWebsiteData(
    from dataStore: WKWebsiteDataStore,
    types: Set<String>,
    records: [WKWebsiteDataRecord]
  ) async {
    await withCheckedContinuation { continuation in
      dataStore.removeData(ofTypes: types, for: records) {
        continuation.resume(returning: ())
      }
    }
  }

  @MainActor
  private static func removeWebsiteDataModifiedSinceDistantPast(
    from dataStore: WKWebsiteDataStore,
    types: Set<String>
  ) async {
    await withCheckedContinuation { continuation in
      dataStore.removeData(ofTypes: types, modifiedSince: .distantPast) {
        continuation.resume(returning: ())
      }
    }
  }

  @MainActor
  private static func seedCookiesIntoWebStore(domain: String, cookieHeader: String?) async -> Int {
    let normalizedTarget = normalizeDomain(domain)
    let store = WKWebsiteDataStore.default().httpCookieStore
    let existingWebCookies = await getAllWebCookies(from: store)
      .filter { matches(cookie: $0, targetDomain: normalizedTarget) }
    // Any cookie name the WebView already has (on any subdomain variant) is left alone,
    // so we never create a second same-name cookie on a different domain that could shadow a fresh session.
    var existingNames = Set(existingWebCookies.map { $0.name })
    var seeded = 0

    for cookie in (HTTPCookieStorage.shared.cookies ?? []) where matches(cookie: cookie, targetDomain: normalizedTarget) {
      if !existingNames.contains(cookie.name) {
        await setWebCookie(cookie, in: store)
        existingNames.insert(cookie.name)
        seeded += 1
      }
    }

    if let rawHeader = cookieHeader?.trimmingCharacters(in: .whitespacesAndNewlines), !rawHeader.isEmpty {
      let sharedNames = Set(
        (HTTPCookieStorage.shared.cookies ?? [])
          .filter { matches(cookie: $0, targetDomain: normalizedTarget) }
          .map { $0.name }
      )
      let cookieDomain = normalizedTarget.hasPrefix(".") ? normalizedTarget : ".\(normalizedTarget)"
      for part in rawHeader.split(separator: ";") {
        let pair = part.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let eqIdx = pair.firstIndex(of: "=") else { continue }
        let name = String(pair[..<eqIdx]).trimmingCharacters(in: .whitespacesAndNewlines)
        let value = String(pair[pair.index(after: eqIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
        // Only restore cookies that exist nowhere else; never override a live cookie with a stale saved one.
        guard !name.isEmpty, !value.isEmpty, !existingNames.contains(name), !sharedNames.contains(name) else { continue }

        let props: [HTTPCookiePropertyKey: Any] = [
          .domain: cookieDomain,
          .path: "/",
          .name: name,
          .value: value,
          .secure: "TRUE",
        ]
        if let cookie = HTTPCookie(properties: props) {
          await setWebCookie(cookie, in: store)
          HTTPCookieStorage.shared.setCookie(cookie)
          existingNames.insert(name)
          seeded += 1
        }
      }
    }

    return seeded
  }

    @MainActor
  private static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let activeScene =
      scenes.first(where: { $0.activationState == .foregroundActive })
      ?? scenes.first(where: { $0.activationState == .foregroundInactive })
      ?? scenes.first

    guard
      let window = activeScene?.windows.first(where: {
        !($0 is ODToastPassthroughWindow)
          && !($0 is NSPrivacyShieldWindow)
          && !$0.isHidden
          && $0.rootViewController != nil
      })
    else {
      return nil
    }

    var current = window.rootViewController
    while let presented = current?.presentedViewController, !presented.isBeingDismissed {
      current = presented
    }
    return current
  }
}

// MARK: - Native NodeImage OAuth WebView (with real WKUIDelegate popup window.opener support)

private final class NodeImageAuthNavigationController: UINavigationController, UIAdaptivePresentationControllerDelegate {
  var onInteractiveDismiss: (() -> Void)?

  override func viewDidLoad() {
    super.viewDidLoad()
    presentationController?.delegate = self
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    onInteractiveDismiss?()
  }
}

private final class WeakNodeImageScriptHandler: NSObject, WKScriptMessageHandler {
  weak var delegate: WKScriptMessageHandler?

  init(delegate: WKScriptMessageHandler) {
    self.delegate = delegate
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    delegate?.userContentController(userContentController, didReceive: message)
  }
}

private enum NodeImageNativeScripts {
  static let handlerName = "nodeImageAuthorization"

  /// Injected into `www.nodeimage.com` at document end:
  /// Watches for `ns-connect` postMessage from the `nodeseek.com/connect?target=NodeImage` popup,
  /// lets NodeImage complete `POST https://api.nodeimage.com/api/auth/verify`, and then reads
  /// `GET https://api.nodeimage.com/api/user/api-key` ONLY after `isAuthenticated === true`
  /// (never clicking `#apiBtn` while unauthenticated, avoiding the false "加载API密钥失败" toast!).
  static let bridge = """
  (() => {
    if (window.__ns2NativeNodeImageBridgeInstalled) return;
    window.__ns2NativeNodeImageBridgeInstalled = true;

    const post = (payload) => {
      try {
        window.webkit?.messageHandlers?.nodeImageAuthorization?.postMessage(payload);
      } catch (_) {}
    };

    let pollingTimer = null;
    const pollForAuthenticatedKey = () => {
      if (pollingTimer) clearInterval(pollingTimer);
      let attempts = 0;
      const checkOnce = async () => {
        attempts += 1;
        try {
          const statusRes = await fetch('https://api.nodeimage.com/api/user/status', { credentials: 'include' });
          const status = statusRes.ok ? await statusRes.json() : null;
          if (status && status.isAuthenticated) {
            if (pollingTimer) {
              clearInterval(pollingTimer);
              pollingTimer = null;
            }
            const keyRes = await fetch('https://api.nodeimage.com/api/user/api-key', { credentials: 'include' });
            const keyData = keyRes.ok ? await keyRes.json() : null;
            if (keyData && typeof keyData.api_key === 'string' && keyData.api_key.trim()) {
              post({ type: 'api-key', api_key: keyData.api_key.trim() });
              return true;
            }
            const input = document.getElementById('apiKeyInput');
            if (input && input.value && input.value.trim()) {
              post({ type: 'api-key', api_key: input.value.trim() });
              return true;
            }
          }
        } catch (_) {}
        if (attempts >= 22 && pollingTimer) {
          clearInterval(pollingTimer);
          pollingTimer = null;
        }
        return false;
      };
      void checkOnce();
      pollingTimer = setInterval(checkOnce, 450);
    };

    window.__ns2PollNodeImageApiKey = pollForAuthenticatedKey;

    window.addEventListener('message', (event) => {
      try {
        const data = event && event.data;
        if (data && typeof data === 'object' && data.source === 'ns-connect') {
          post({ type: 'ns-connect-received' });
          setTimeout(pollForAuthenticatedKey, 300);
        }
      } catch (_) {}
    });
  })();
  """

  static let probeOrStartAuth = """
  (async () => {
    const post = (payload) => {
      try {
        window.webkit?.messageHandlers?.nodeImageAuthorization?.postMessage(payload);
      } catch (_) {}
    };
    try {
      const host = String(window.location && window.location.hostname || '').toLowerCase();
      if (host !== 'nodeimage.com' && !host.endsWith('.nodeimage.com')) return '';

      const statusRes = await fetch('https://api.nodeimage.com/api/user/status', { credentials: 'include' });
      const status = statusRes.ok ? await statusRes.json() : null;

      if (status && status.isAuthenticated) {
        const keyRes = await fetch('https://api.nodeimage.com/api/user/api-key', { credentials: 'include' });
        const keyData = keyRes.ok ? await keyRes.json() : null;
        if (keyData && typeof keyData.api_key === 'string' && keyData.api_key.trim()) {
          post({ type: 'api-key', api_key: keyData.api_key.trim() });
          return keyData.api_key.trim();
        }
      }

      if (!window.__ns2AutoStartedConnect) {
        window.__ns2AutoStartedConnect = true;
        const startBtn = document.getElementById('startAuthBtn');
        if (startBtn && typeof startBtn.click === 'function') {
          startBtn.click();
          return 'clicked-startAuthBtn';
        }
      }
    } catch (_) {}
    return '';
  })();
  """

  static let manualExtractKey = """
  (async () => {
    const post = (payload) => {
      try {
        window.webkit?.messageHandlers?.nodeImageAuthorization?.postMessage(payload);
      } catch (_) {}
    };
    try {
      const input = document.getElementById('apiKeyInput');
      if (input && input.value && input.value.trim()) {
        post({ type: 'api-key', api_key: input.value.trim() });
        return input.value.trim();
      }
      const statusRes = await fetch('https://api.nodeimage.com/api/user/status', { credentials: 'include' });
      const status = statusRes.ok ? await statusRes.json() : null;
      if (status && status.isAuthenticated) {
        const keyRes = await fetch('https://api.nodeimage.com/api/user/api-key', { credentials: 'include' });
        const keyData = keyRes.ok ? await keyRes.json() : null;
        if (keyData && typeof keyData.api_key === 'string' && keyData.api_key.trim()) {
          post({ type: 'api-key', api_key: keyData.api_key.trim() });
          return keyData.api_key.trim();
        }
      } else {
        const startBtn = document.getElementById('startAuthBtn');
        if (startBtn && typeof startBtn.click === 'function') {
          startBtn.click();
        }
      }
    } catch (_) {}
    return '';
  })();
  """
}

private final class NodeImageAuthViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
  private let userAgent: String
  private let onComplete: @MainActor (String) -> Void
  private let onCancel: @MainActor () -> Void

  private lazy var webView: WKWebView = {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .default()
    config.preferences.javaScriptCanOpenWindowsAutomatically = true
    config.userContentController.add(
      WeakNodeImageScriptHandler(delegate: self),
      name: NodeImageNativeScripts.handlerName
    )
    config.userContentController.addUserScript(
      WKUserScript(
        source: NodeImageNativeScripts.bridge,
        injectionTime: .atDocumentEnd,
        forMainFrameOnly: true
      )
    )
    let wv = WKWebView(frame: .zero, configuration: config)
    if !userAgent.isEmpty {
      wv.customUserAgent = userAgent
    }
    wv.navigationDelegate = self
    wv.uiDelegate = self
    wv.translatesAutoresizingMaskIntoConstraints = false
    return wv
  }()

  private var popupWebView: WKWebView?
  private let loadingIndicator = UIActivityIndicatorView(style: .medium)
  private var didFinishFlow = false

  init(
    userAgent: String,
    onComplete: @escaping @MainActor (String) -> Void,
    onCancel: @escaping @MainActor () -> Void
  ) {
    self.userAgent = userAgent
    self.onComplete = onComplete
    self.onCancel = onCancel
    super.init(nibName: nil, bundle: nil)
    title = "授权 NodeImage"
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  deinit {
    webView.configuration.userContentController.removeScriptMessageHandler(
      forName: NodeImageNativeScripts.handlerName
    )
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground

    navigationItem.leftBarButtonItem = UIBarButtonItem(
      title: "填 Key",
      style: .plain,
      target: self,
      action: #selector(handleManualKeyTap)
    )

    let cancelItem = UIBarButtonItem(
      title: "取消",
      style: .plain,
      target: self,
      action: #selector(handleCancelTap)
    )
    let extractItem = UIBarButtonItem(
      title: "提取",
      style: .done,
      target: self,
      action: #selector(handleExtractTap)
    )
    navigationItem.rightBarButtonItems = [cancelItem, extractItem]

    loadingIndicator.hidesWhenStopped = true
    loadingIndicator.translatesAutoresizingMaskIntoConstraints = false

    view.addSubview(webView)
    view.addSubview(loadingIndicator)

    NSLayoutConstraint.activate([
      webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      webView.topAnchor.constraint(equalTo: view.topAnchor),
      webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      loadingIndicator.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      loadingIndicator.centerYAnchor.constraint(equalTo: view.centerYAnchor),
    ])

    loadingIndicator.startAnimating()
    if let url = URL(string: "https://www.nodeimage.com/") {
      webView.load(URLRequest(url: url))
    }
  }

  @objc private func handleCancelTap() {
    guard !didFinishFlow else { return }
    didFinishFlow = true
    dismiss(animated: true) { [onCancel] in
      Task { @MainActor in
        onCancel()
      }
    }
  }

  @objc private func handleExtractTap() {
    closePopupIfNeeded()
    webView.evaluateJavaScript(NodeImageNativeScripts.manualExtractKey, completionHandler: nil)
  }

  @objc private func handleManualKeyTap() {
    let alert = UIAlertController(
      title: "手动填写 API Key",
      message: "如果已在网页复制了 NodeImage 的 X-API-Key，可直接粘贴保存。",
      preferredStyle: .alert
    )
    alert.addTextField { tf in
      tf.placeholder = "X-API-Key"
      tf.autocapitalizationType = .none
      tf.autocorrectionType = .no
    }
    alert.addAction(UIAlertAction(title: "取消", style: .cancel))
    alert.addAction(
      UIAlertAction(title: "保存", style: .default) { [weak self, weak alert] _ in
        let raw = alert?.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard !raw.isEmpty else { return }
        self?.completeWithKey(raw)
      }
    )
    present(alert, animated: true)
  }

  private func closePopupIfNeeded() {
    guard let popup = popupWebView else { return }
    popup.removeFromSuperview()
    popupWebView = nil
    title = "授权 NodeImage"
  }

  private func completeWithKey(_ rawKey: String) {
    let trimmed = rawKey.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty, !didFinishFlow else { return }
    didFinishFlow = true
    dismiss(animated: true) { [onComplete] in
      Task { @MainActor in
        onComplete(trimmed)
      }
    }
  }

  // MARK: - WKNavigationDelegate

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loadingIndicator.stopAnimating()
    if webView === self.webView {
      self.webView.evaluateJavaScript(NodeImageNativeScripts.probeOrStartAuth, completionHandler: nil)
    } else if webView === popupWebView {
      let host = webView.url?.host?.lowercased() ?? ""
      if host == "nodeimage.com" || host.hasSuffix(".nodeimage.com") {
        closePopupIfNeeded()
        self.webView.evaluateJavaScript("window.__ns2PollNodeImageApiKey && window.__ns2PollNodeImageApiKey();", completionHandler: nil)
      }
    }
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    loadingIndicator.stopAnimating()
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    loadingIndicator.stopAnimating()
  }

  // MARK: - WKUIDelegate (Preserves window.opener for NodeSeek -> NodeImage OAuth postMessage)

  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    guard navigationAction.targetFrame == nil else { return nil }

    let popup = WKWebView(frame: .zero, configuration: configuration)
    if !userAgent.isEmpty {
      popup.customUserAgent = userAgent
    }
    popup.navigationDelegate = self
    popup.uiDelegate = self
    popup.translatesAutoresizingMaskIntoConstraints = false

    popupWebView?.removeFromSuperview()
    popupWebView = popup
    title = "NodeSeek 联合授权"

    view.insertSubview(popup, belowSubview: loadingIndicator)
    NSLayoutConstraint.activate([
      popup.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      popup.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      popup.topAnchor.constraint(equalTo: view.topAnchor),
      popup.bottomAnchor.constraint(equalTo: view.bottomAnchor),
    ])
    loadingIndicator.startAnimating()
    return popup
  }

  func webViewDidClose(_ webView: WKWebView) {
    guard webView === popupWebView else { return }
    closePopupIfNeeded()
    self.webView.evaluateJavaScript("window.__ns2PollNodeImageApiKey && window.__ns2PollNodeImageApiKey();", completionHandler: nil)
  }

  // MARK: - WKScriptMessageHandler

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == NodeImageNativeScripts.handlerName else { return }
    guard let dict = message.body as? [String: Any] else { return }
    let type = (dict["type"] as? String) ?? ""

    if type == "ns-connect-received" {
      closePopupIfNeeded()
      loadingIndicator.startAnimating()
      return
    }

    if let apiKey = dict["api_key"] as? String, !apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      completeWithKey(apiKey)
    }
  }
}
//
//  ODToast.swift
//  CookieBridge (ported 1:1 from Odysseus-master/Feather/Views/Odysseus/Design/ODToast.swift)
//

import SwiftUI
import UIKit

// MARK: - Model

public enum ODToastHaptic: String {
  case success
  case error
  case light
  case none

  @MainActor
  func fire() {
    switch self {
    case .success:
      let generator = UINotificationFeedbackGenerator()
      generator.notificationOccurred(.success)
    case .error:
      let generator = UINotificationFeedbackGenerator()
      generator.notificationOccurred(.error)
    case .light:
      let generator = UIImpactFeedbackGenerator(style: .light)
      generator.impactOccurred()
    case .none:
      break
    }
  }
}

public struct ODToastItem: Identifiable, Equatable {
  public let id = UUID()
  public let title: String
  public let subtitle: String?
  public let systemImage: String
  public let tint: Color
  public let haptic: ODToastHaptic
  /// Auto-dismiss delay in seconds; `nil` means sticky (dismiss only via swipe/tap).
  public let duration: TimeInterval?

  public static func == (lhs: ODToastItem, rhs: ODToastItem) -> Bool {
    lhs.id == rhs.id
  }

  var dedupKey: String {
    if let subtitle, !subtitle.isEmpty {
      return "\(title)\n\(subtitle)"
    }
    return title
  }
}

// MARK: - Manager

public final class ODToastManager: ObservableObject {
  public static let shared = ODToastManager()

  @Published private(set) var current: ODToastItem?

  /// Live banner frame — lets the toast window pass touches through except over the banner.
  var bannerFrame: CGRect = .zero

  private var _queue: [ODToastItem] = []
  private var _dismissWork: DispatchWorkItem?

  private init() {}

  public func show(
    title: String,
    subtitle: String? = nil,
    systemImage: String = "checkmark.circle.fill",
    tint: Color = .green,
    haptic: ODToastHaptic = .success,
    duration: TimeInterval? = 2.4
  ) {
    let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedTitle.isEmpty else { return }
    let trimmedSubtitle = subtitle?.trimmingCharacters(in: .whitespacesAndNewlines)
    let cleanSubtitle = (trimmedSubtitle?.isEmpty == false && trimmedSubtitle != trimmedTitle)
      ? trimmedSubtitle
      : nil

    let resolvedSymbol = Self.resolveSystemImage(systemImage)
    let item = ODToastItem(
      title: trimmedTitle,
      subtitle: cleanSubtitle,
      systemImage: resolvedSymbol,
      tint: tint,
      haptic: haptic,
      duration: duration
    )

    DispatchQueue.main.async {
      // Dedup: extend if already showing, drop if already queued next.
      if self.current?.dedupKey == item.dedupKey {
        if let secs = item.duration {
          self._scheduleDismiss(after: secs)
        }
        return
      }
      if self._queue.last?.dedupKey == item.dedupKey {
        return
      }

      self._queue.append(item)
      if self._queue.count > 4 {
        self._queue.removeFirst(self._queue.count - 4)
      }

      ODToastWindowManager.shared.ensure()
      // Hop a runloop so the host renders empty first — makes the first toast animate in.
      if self.current == nil {
        DispatchQueue.main.async {
          self._presentNext()
        }
      }
    }
  }

  public func dismiss() {
    DispatchQueue.main.async {
      self._dismissWork?.cancel()
      self._advance()
    }
  }

  private static func resolveSystemImage(_ candidate: String) -> String {
    let trimmed = candidate.trimmingCharacters(in: .whitespacesAndNewlines)
    if !trimmed.isEmpty, UIImage(systemName: trimmed) != nil {
      return trimmed
    }
    return "checkmark.circle.fill"
  }

  // MARK: Internal

  private func _presentNext() {
    guard current == nil, !_queue.isEmpty else { return }
    ODToastWindowManager.shared.syncAppearanceWithMainWindow()
    let item = _queue.removeFirst()
    withAnimation(.spring(response: 0.45, dampingFraction: 0.62)) {
      current = item
    }
    Task { @MainActor in
      item.haptic.fire()
    }
    if let secs = item.duration {
      _scheduleDismiss(after: secs)
    } else {
      _dismissWork?.cancel()
    }
  }

  private func _scheduleDismiss(after duration: TimeInterval) {
    _dismissWork?.cancel()
    let work = DispatchWorkItem { [weak self] in
      self?._advance()
    }
    _dismissWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + duration, execute: work)
  }

  private func _advance() {
    withAnimation(.spring(response: 0.32, dampingFraction: 0.9)) {
      current = nil
    }
    bannerFrame = .zero
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.22) { [weak self] in
      self?._presentNext()
    }
  }
}

// MARK: - View (1:1 Replica of Odysseus ToastBanner)

struct ODToastBanner: View {
  let item: ODToastItem
  var onDismiss: () -> Void

  @State private var _offset: CGSize = .zero
  @State private var _iconPop = false
  @State private var _textIn = false

  private var _dragOpacity: Double {
    let distance = hypot(_offset.width, _offset.height)
    return 1.0 - Double(min(distance / 220, 0.7))
  }

  var body: some View {
    HStack(spacing: 11) {
      Image(systemName: item.systemImage)
        .font(.system(size: 16, weight: .semibold))
        .foregroundStyle(.white)
        .frame(width: 30, height: 30)
        .background(item.tint.gradient, in: Circle())
        .shadow(color: item.tint.opacity(0.45), radius: 5, y: 2)
        .scaleEffect(_iconPop ? 1 : 0.3)
        .rotationEffect(.degrees(_iconPop ? 0 : -35))
        .opacity(_iconPop ? 1 : 0)

      if let subtitle = item.subtitle, !subtitle.isEmpty {
        VStack(alignment: .leading, spacing: 1.5) {
          Text(item.title)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.primary)
            .lineLimit(1)
          Text(subtitle)
            .font(.caption.weight(.medium))
            .foregroundStyle(.secondary)
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
        }
        .opacity(_textIn ? 1 : 0)
        .offset(x: _textIn ? 0 : -8)
      } else {
        Text(item.title)
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(.primary)
          .lineLimit(2)
          .fixedSize(horizontal: false, vertical: true)
          .opacity(_textIn ? 1 : 0)
          .offset(x: _textIn ? 0 : -8)
      }

      if item.duration == nil {
        Button(action: onDismiss) {
          Image(systemName: "xmark")
            .font(.system(size: 11, weight: .bold))
            .foregroundStyle(.secondary)
            .frame(width: 22, height: 22)
            .background(.quaternary, in: Circle())
        }
        .buttonStyle(.plain)
        .opacity(_textIn ? 1 : 0)
      }
    }
    .padding(.leading, 10)
    .padding(.trailing, item.duration == nil ? 10 : 18)
    .padding(.vertical, 9)
    .background(
      Capsule(style: .continuous)
        .fill(.ultraThinMaterial)
        .overlay(
          Capsule(style: .continuous)
            .strokeBorder(.white.opacity(0.14), lineWidth: 0.5)
        )
    )
    .shadow(color: .black.opacity(0.22), radius: 16, y: 6)
    .padding(.horizontal, 20)
    .contentShape(Capsule())
    .background(
      GeometryReader { geo in
        Color.clear
          .onAppear {
            ODToastManager.shared.bannerFrame = geo.frame(in: .global)
          }
          .onChange(of: geo.frame(in: .global)) { newFrame in
            ODToastManager.shared.bannerFrame = newFrame
          }
      }
    )
    .offset(_offset)
    .opacity(_dragOpacity)
    .onTapGesture {
      onDismiss()
    }
    .gesture(
      DragGesture()
        .onChanged { _offset = $0.translation }
        .onEnded { value in
          let distance = hypot(value.translation.width, value.translation.height)
          if distance > 44 {
            withAnimation(.easeOut(duration: 0.2)) {
              _offset = CGSize(
                width: value.translation.width * 4,
                height: value.translation.height * 4
              )
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) {
              onDismiss()
            }
          } else {
            withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) {
              _offset = .zero
            }
          }
        }
    )
    .onAppear {
      withAnimation(.spring(response: 0.5, dampingFraction: 0.5).delay(0.08)) {
        _iconPop = true
      }
      withAnimation(.easeOut(duration: 0.28).delay(0.12)) {
        _textIn = true
      }
    }
  }
}

private struct ODToastHostView: View {
  @ObservedObject private var manager = ODToastManager.shared

  var body: some View {
    VStack(spacing: 0) {
      if let item = manager.current {
        ODToastBanner(item: item, onDismiss: { manager.dismiss() })
          .padding(.top, 26)
          .transition(
            .asymmetric(
              insertion: .scale(scale: 0.82, anchor: .top)
                .combined(with: .offset(y: -34))
                .combined(with: .opacity),
              removal: .scale(scale: 0.92, anchor: .top)
                .combined(with: .offset(y: -16))
                .combined(with: .opacity)
            )
          )
          .id(item.id)
      }
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .animation(.spring(response: 0.45, dampingFraction: 0.62), value: manager.current?.id)
  }
}

private final class ODToastPassthroughWindow: UIWindow {
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let manager = ODToastManager.shared
    guard manager.current != nil, manager.bannerFrame.contains(point) else {
      return nil
    }
    return super.hitTest(point, with: event)
  }
}

final class ODToastWindowManager {
  static let shared = ODToastWindowManager()
  private var _window: UIWindow?
  private var _retries = 0

  private init() {}

  func ensure() {
    if _window != nil {
      syncAppearanceWithMainWindow()
      return
    }

    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard
      let scene = scenes.first(where: { $0.activationState == .foregroundActive })
        ?? scenes.first(where: { $0.activationState == .foregroundInactive })
        ?? scenes.first
    else {
      guard _retries < 20 else { return }
      _retries += 1
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
        self?.ensure()
      }
      return
    }

    _retries = 0

    let host = UIHostingController(rootView: ODToastHostView())
    host.view.backgroundColor = .clear
    host.view.isOpaque = false

    let window = ODToastPassthroughWindow(windowScene: scene)
    window.windowLevel = .alert + 1
    window.backgroundColor = .clear
    window.isOpaque = false
    window.rootViewController = host
    window.isHidden = false

    _window = window
    syncAppearanceWithMainWindow()
  }

  func syncAppearanceWithMainWindow() {
    guard let toastWindow = _window, let scene = toastWindow.windowScene else { return }
    if let appWindow = scene.windows.first(where: {
      $0 !== toastWindow && !($0 is NSPrivacyShieldWindow) && !$0.isHidden
    }) {
      toastWindow.overrideUserInterfaceStyle = appWindow.overrideUserInterfaceStyle
    }
  }
}

// MARK: - 1:1 Qingbo Face ID Privacy Lock & Multitasking Blur Shield

enum NSAppLockGracePeriod: String, CaseIterable {
  case immediate = "immediate"
  case after1Minute = "after1Minute"
  case after5Minutes = "after5Minutes"

  var title: String {
    switch self {
    case .immediate: return "切入后台立即锁定"
    case .after1Minute: return "离开 1 分钟后"
    case .after5Minutes: return "离开 5 分钟后"
    }
  }

  var requiredSeconds: TimeInterval {
    switch self {
    case .immediate: return 0
    case .after1Minute: return 60
    case .after5Minutes: return 300
    }
  }
}

private final class NSPrivacyShieldWindow: UIWindow {}

@MainActor
final class NSAppPrivacyLockController: ObservableObject {
  static let shared = NSAppPrivacyLockController()

  private enum Keys {
    static let enabled = "ns2_biometric_app_lock_enabled"
    static let gracePeriod = "ns2_app_lock_grace_period"
    static let blurInSwitcher = "ns2_blur_in_app_switcher"
  }

  @Published private(set) var isLocked: Bool = false
  @Published private(set) var isAppSwitcherBlurActive: Bool = false
  @Published private(set) var isEvaluatingBiometrics: Bool = false

  private var didBootstrap: Bool = false
  private var shouldAutoPromptOnNextActive: Bool = false
  private var enteredBackgroundAt: Date? = nil
  private var shieldWindow: NSPrivacyShieldWindow? = nil
  private var observersInstalled: Bool = false

  private init() {}

  var biometricAppLockEnabled: Bool {
    get { UserDefaults.standard.bool(forKey: Keys.enabled) }
    set { UserDefaults.standard.set(newValue, forKey: Keys.enabled) }
  }

  var appLockGracePeriod: NSAppLockGracePeriod {
    get {
      guard let raw = UserDefaults.standard.string(forKey: Keys.gracePeriod),
            let parsed = NSAppLockGracePeriod(rawValue: raw)
      else {
        return .immediate
      }
      return parsed
    }
    set {
      UserDefaults.standard.set(newValue.rawValue, forKey: Keys.gracePeriod)
    }
  }

  var blurInAppSwitcher: Bool {
    get { UserDefaults.standard.bool(forKey: Keys.blurInSwitcher) }
    set { UserDefaults.standard.set(newValue, forKey: Keys.blurInSwitcher) }
  }

  var detectedBiometrySymbol: String {
    let ctx = LAContext()
    _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    switch ctx.biometryType {
    case .faceID: return "faceid"
    case .touchID: return "touchid"
    case .opticID: return "opticid"
    case .none: return "lock.open.fill"
    @unknown default: return "lock.open.fill"
    }
  }

  var detectedBiometryTitle: String {
    let ctx = LAContext()
    _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    switch ctx.biometryType {
    case .faceID: return "面容 ID"
    case .touchID: return "触控 ID"
    case .opticID: return "Optic ID"
    case .none: return "设备密码"
    @unknown default: return "设备密码"
    }
  }

  func snapshotDictionary() -> [String: Any] {
    return [
      "enabled": biometricAppLockEnabled,
      "gracePeriod": appLockGracePeriod.rawValue,
      "blurInAppSwitcher": blurInAppSwitcher,
      "biometryTitle": detectedBiometryTitle,
      "biometrySymbol": detectedBiometrySymbol,
      "isLocked": isLocked,
    ]
  }

  func bootstrapIfNeeded() {
    installLifecycleObserversIfNeeded()
    guard !didBootstrap else {
      syncShieldWindow()
      return
    }
    didBootstrap = true
    if biometricAppLockEnabled {
      isLocked = true
      shouldAutoPromptOnNextActive = true
      syncShieldWindow()
      if UIApplication.shared.applicationState == .active {
        shouldAutoPromptOnNextActive = false
        Task { @MainActor in
          // Brief delay so main window scene is ready on cold start
          try? await Task.sleep(nanoseconds: 180_000_000)
          self.syncShieldWindow()
          await self.unlock()
        }
      }
    }
  }

  private func installLifecycleObserversIfNeeded() {
    guard !observersInstalled else { return }
    observersInstalled = true
    let nc = NotificationCenter.default

    nc.addObserver(
      forName: UIApplication.willResignActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Task { @MainActor in
        self?.handleWillResignActive()
      }
    }

    nc.addObserver(
      forName: UIApplication.didEnterBackgroundNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Task { @MainActor in
        self?.handleDidEnterBackground()
      }
    }

    nc.addObserver(
      forName: UIApplication.didBecomeActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Task { @MainActor in
        self?.handleDidBecomeActive()
      }
    }
  }

  private func handleWillResignActive() {
    if !isEvaluatingBiometrics && (biometricAppLockEnabled || blurInAppSwitcher) {
      isAppSwitcherBlurActive = true
      syncShieldWindow()
    }
  }

  private func handleDidEnterBackground() {
    guard !isEvaluatingBiometrics else { return }
    enteredBackgroundAt = Date()
    if biometricAppLockEnabled || blurInAppSwitcher {
      isAppSwitcherBlurActive = true
    }
    if biometricAppLockEnabled && appLockGracePeriod == .immediate {
      isLocked = true
      shouldAutoPromptOnNextActive = true
    }
    syncShieldWindow()
  }

  private func handleDidBecomeActive() {
    isAppSwitcherBlurActive = false
    if biometricAppLockEnabled, let bgDate = enteredBackgroundAt {
      enteredBackgroundAt = nil
      if Date().timeIntervalSince(bgDate) >= appLockGracePeriod.requiredSeconds {
        isLocked = true
        shouldAutoPromptOnNextActive = true
      }
    } else if !isEvaluatingBiometrics {
      enteredBackgroundAt = nil
    }

    if !biometricAppLockEnabled {
      isLocked = false
      shouldAutoPromptOnNextActive = false
    }
    syncShieldWindow()

    if isLocked && shouldAutoPromptOnNextActive && !isEvaluatingBiometrics {
      shouldAutoPromptOnNextActive = false
      Task { @MainActor in
        await self.unlock()
      }
    }
  }

  func unlock() async {
    guard isLocked, !isEvaluatingBiometrics else { return }
    let ctx = LAContext()
    ctx.localizedFallbackTitle = "输入密码"
    var authErr: NSError?
    guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authErr) else {
      isLocked = false
      isAppSwitcherBlurActive = false
      syncShieldWindow()
      return
    }

    isEvaluatingBiometrics = true
    syncShieldWindow()
    let ok = (try? await ctx.evaluatePolicy(
      .deviceOwnerAuthentication,
      localizedReason: "验证身份以解锁 ns2"
    )) ?? false
    isEvaluatingBiometrics = false

    if ok {
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
      isLocked = false
      isAppSwitcherBlurActive = false
    }
    syncShieldWindow()
  }

  func verifyAndSetLockEnabled(_ enabling: Bool) async -> (allowed: Bool, errorMessage: String?) {
    bootstrapIfNeeded()
    guard !isEvaluatingBiometrics else { return (false, nil) }
    let ctx = LAContext()
    ctx.localizedFallbackTitle = "输入密码"
    var authErr: NSError?
    guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authErr) else {
      ODToastManager.shared.show(
        title: "请先在系统设置中开启面容 ID 或锁屏密码",
        subtitle: nil,
        systemImage: "exclamationmark.triangle.fill",
        tint: .red,
        haptic: .error,
        duration: 3.4
      )
      return (false, "请先在系统设置中开启面容 ID 或锁屏密码")
    }

    isEvaluatingBiometrics = true
    let ok = (try? await ctx.evaluatePolicy(
      .deviceOwnerAuthentication,
      localizedReason: enabling ? "验证身份以开启 ns2 隐私锁" : "验证身份以关闭 ns2 隐私锁"
    )) ?? false
    isEvaluatingBiometrics = false

    guard ok else {
      return (false, "身份验证未完成")
    }

    biometricAppLockEnabled = enabling
    if !enabling {
      isLocked = false
      isAppSwitcherBlurActive = false
    }
    syncShieldWindow()

    if enabling {
      let biometryTitle = detectedBiometryTitle
      let spacer = (biometryTitle.last?.isASCII == true) ? " " : ""
      let rawSymbol = detectedBiometrySymbol
      let enableSymbol = (rawSymbol == "lock.open.fill") ? "lock.fill" : rawSymbol
      ODToastManager.shared.show(
        title: "已开启\(biometryTitle)\(spacer)隐私锁",
        subtitle: nil,
        systemImage: enableSymbol,
        tint: .green,
        haptic: .success,
        duration: 2.4
      )
    } else {
      ODToastManager.shared.show(
        title: "已关闭隐私锁",
        subtitle: nil,
        systemImage: "lock.open.fill",
        tint: .orange,
        haptic: .light,
        duration: 2.4
      )
    }

    return (true, nil)
  }

  func setGracePeriod(rawValue: String) {
    if let parsed = NSAppLockGracePeriod(rawValue: rawValue) {
      appLockGracePeriod = parsed
    }
  }

  func setBlurInAppSwitcher(_ enabled: Bool) {
    bootstrapIfNeeded()
    blurInAppSwitcher = enabled
    if !enabled && !biometricAppLockEnabled {
      isAppSwitcherBlurActive = false
      syncShieldWindow()
    }
  }

  func syncShieldWindow() {
    let shouldShow = isLocked || isAppSwitcherBlurActive
    if !shouldShow {
      shieldWindow?.isHidden = true
      shieldWindow?.isUserInteractionEnabled = false
      return
    }

    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let targetScene =
      scenes.first(where: { $0.activationState == .foregroundActive || $0.activationState == .foregroundInactive })
      ?? scenes.first

    guard let scene = targetScene else { return }

    let window: NSPrivacyShieldWindow
    if let existing = shieldWindow, existing.windowScene === scene {
      window = existing
    } else {
      shieldWindow?.isHidden = true
      let created = NSPrivacyShieldWindow(windowScene: scene)
      created.windowLevel = .alert - 1
      created.backgroundColor = .clear
      created.isOpaque = false
      let host = UIHostingController(rootView: NSAppPrivacyShieldRootView(controller: self))
      host.view.backgroundColor = .clear
      host.view.isOpaque = false
      created.rootViewController = host
      shieldWindow = created
      window = created
    }

    if let appWindow = scene.windows.first(where: {
      $0 !== window && !($0 is ODToastPassthroughWindow) && !$0.isHidden
    }) {
      window.overrideUserInterfaceStyle = appWindow.overrideUserInterfaceStyle
    }

    window.isUserInteractionEnabled = isLocked
    if window.isHidden {
      window.isHidden = false
    }
  }
}

private struct NSAppPrivacyShieldRootView: View {
  @ObservedObject var controller: NSAppPrivacyLockController

  var body: some View {
    ZStack {
      Color(uiColor: .systemBackground)
        .opacity(0.84)
        .ignoresSafeArea()

      Rectangle()
        .fill(.ultraThinMaterial)
        .ignoresSafeArea()

      if controller.isLocked {
        VStack(spacing: 20) {
          ZStack {
            Circle()
              .fill(Color(uiColor: .secondarySystemBackground))
              .frame(width: 72, height: 72)

            Image(systemName: "lock.fill")
              .font(.system(size: 28, weight: .semibold))
              .foregroundStyle(Color.primary)
          }

          VStack(spacing: 6) {
            Text("ns2 已锁定")
              .font(.system(size: 20, weight: .bold))
              .foregroundStyle(Color.primary)

            Text("通过\(controller.detectedBiometryTitle)解锁以继续浏览")
              .font(.system(size: 14))
              .foregroundStyle(Color.secondary)
          }

          Button {
            Task { @MainActor in
              await controller.unlock()
            }
          } label: {
            HStack(spacing: 8) {
              Image(systemName: controller.detectedBiometrySymbol)
                .font(.system(size: 16, weight: .semibold))
              Text("使用\(controller.detectedBiometryTitle)解锁")
                .font(.system(size: 15, weight: .semibold))
            }
            .foregroundStyle(Color(uiColor: .systemBackground))
            .padding(.horizontal, 24)
            .frame(height: 46)
            .background(Capsule().fill(Color.primary))
            .contentShape(Capsule())
          }
          .buttonStyle(.plain)
          .disabled(controller.isEvaluatingBiometrics)
          .padding(.top, 8)
        }
        .padding(.horizontal, 32)
      } else {
        // Pure App-Switcher Privacy Shield (shown in multitasking card switcher when App Lock itself is off)
        VStack(spacing: 12) {
          Image(systemName: "eye.slash.fill")
            .font(.system(size: 28, weight: .semibold))
            .foregroundStyle(Color.secondary)
          Text("ns2")
            .font(.system(size: 17, weight: .bold))
            .foregroundStyle(Color.primary)
        }
      }
    }
    // VoiceOver only reads the shield, never the hidden app content underneath.
    .accessibilityElement(children: .contain)
    .accessibilityAddTraits(.isModal)
  }
}

// MARK: - 1:1 nodeseek-main NodeImageUploadImageCompressor + URLSession Multipart Uploader

private enum NSNodeImageNativeUploader {
  static let maxUploadByteCount = 1_000_000

  static func upload(
    fileUri: String,
    fileName: String,
    mimeType: String,
    apiKey: String,
    endpointString: String
  ) async throws -> [String: Any] {
    let trimmedUri = fileUri.trimmingCharacters(in: .whitespacesAndNewlines)
    let fileURL: URL
    if let parsed = URL(string: trimmedUri), parsed.isFileURL {
      fileURL = parsed
    } else {
      fileURL = URL(fileURLWithPath: trimmedUri)
    }

    let rawData = try Data(contentsOf: fileURL)
    let prepared = compressedPayload(data: rawData, fileName: fileName, mimeType: mimeType)

    guard let endpoint = URL(string: endpointString) else {
      throw NSError(
        domain: "NSNodeImageNativeUploader",
        code: -1,
        userInfo: [NSLocalizedDescriptionKey: "无效的 NodeImage 上传地址"]
      )
    }

    let boundary = "NodeSeekBoundary-\(UUID().uuidString)"
    var request = URLRequest(url: endpoint, timeoutInterval: 35)
    request.httpMethod = "POST"
    request.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
    request.httpBody = buildMultipartBody(
      data: prepared.data,
      fieldName: "image",
      fileName: prepared.fileName,
      mimeType: prepared.mimeType,
      boundary: boundary
    )

    let (responseData, response) = try await URLSession.shared.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw NSError(
        domain: "NSNodeImageNativeUploader",
        code: -2,
        userInfo: [NSLocalizedDescriptionKey: "NodeImage 返回响应异常"]
      )
    }

    let bodyText = String(data: responseData, encoding: .utf8) ?? ""
    return [
      "status": http.statusCode,
      "body": bodyText,
    ]
  }

  private static func compressedPayload(
    data: Data,
    fileName: String,
    mimeType: String
  ) -> (data: Data, fileName: String, mimeType: String) {
    // Keep GIFs untouched so animated GIFs stay animated when <= 5MB; downsample oversized static images to <= 1MB
    if mimeType.lowercased() == "image/gif" && data.count <= 4_500_000 {
      return (data, fileName, mimeType)
    }
    guard data.count > maxUploadByteCount,
          let jpegData = compressedJPEGData(from: data)
    else {
      return (data, fileName, mimeType)
    }
    let baseName = URL(fileURLWithPath: fileName).deletingPathExtension().lastPathComponent
    let outName = "\(baseName.isEmpty ? "nodeseek-image" : baseName).jpg"
    return (jpegData, outName, "image/jpeg")
  }

  private static func compressedJPEGData(from data: Data) -> Data? {
    var bestData: Data?
    for maxDimension in [2048, 1600, 1280, 1024, 800, 640, 512] {
      guard let workingImage = downsampledImage(from: data, maxPixelSize: maxDimension) else { continue }
      for quality in stride(from: CGFloat(0.82), through: CGFloat(0.34), by: CGFloat(-0.08)) {
        guard let candidate = workingImage.jpegData(compressionQuality: quality) else { continue }
        if bestData == nil || candidate.count < bestData!.count {
          bestData = candidate
        }
        if candidate.count <= maxUploadByteCount {
          return candidate
        }
      }
    }
    return bestData
  }

  private static func downsampledImage(from data: Data, maxPixelSize: Int) -> UIImage? {
    let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions) else {
      return nil
    }
    let downsampleOptions = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: false,
      kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
    ] as CFDictionary
    guard let cgImg = CGImageSourceCreateThumbnailAtIndex(source, 0, downsampleOptions) else {
      return nil
    }
    return UIImage(cgImage: cgImg)
  }

  private static func buildMultipartBody(
    data: Data,
    fieldName: String,
    fileName: String,
    mimeType: String,
    boundary: String
  ) -> Data {
    var body = Data()
    body.append(Data("--\(boundary)\r\n".utf8))
    body.append(Data("Content-Disposition: form-data; name=\"\(fieldName)\"; filename=\"\(fileName)\"\r\n".utf8))
    body.append(Data("Content-Type: \(mimeType)\r\n\r\n".utf8))
    body.append(data)
    body.append(Data("\r\n--\(boundary)--\r\n".utf8))
    return body
  }
}

// MARK: - Native Square PNG Avatar Normalizer + URLSession Multipart Uploader

private enum NSAvatarNativeUploader {
  static func prepareSquarePngData(fileUri: String, side: CGFloat = 256) throws -> Data {
    let trimmedUri = fileUri.trimmingCharacters(in: .whitespacesAndNewlines)
    let fileURL: URL
    if let parsed = URL(string: trimmedUri), parsed.isFileURL {
      fileURL = parsed
    } else {
      fileURL = URL(fileURLWithPath: trimmedUri)
    }

    let rawData = try Data(contentsOf: fileURL)
    let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithData(rawData as CFData, sourceOptions) else {
      throw NSError(
        domain: "NSAvatarNativeUploader",
        code: -1,
        userInfo: [NSLocalizedDescriptionKey: "无法读取所选头像图片"]
      )
    }
    let thumbOptions = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: 640,
    ] as CFDictionary
    guard let cgImg = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbOptions) else {
      throw NSError(
        domain: "NSAvatarNativeUploader",
        code: -2,
        userInfo: [NSLocalizedDescriptionKey: "无法解码所选头像图片"]
      )
    }

    let srcW = CGFloat(cgImg.width)
    let srcH = CGFloat(cgImg.height)
    let cropSide = min(srcW, srcH)
    let cropRect = CGRect(
      x: floor((srcW - cropSide) / 2.0),
      y: floor((srcH - cropSide) / 2.0),
      width: cropSide,
      height: cropSide
    )
    let croppedCG = cgImg.cropping(to: cropRect) ?? cgImg
    let uiImage = UIImage(cgImage: croppedCG)

    let format = UIGraphicsImageRendererFormat()
    format.scale = 1.0
    format.opaque = false
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format)
    let rendered = renderer.image { _ in
      uiImage.draw(in: CGRect(x: 0, y: 0, width: side, height: side))
    }
    guard let pngData = rendered.pngData() else {
      throw NSError(
        domain: "NSAvatarNativeUploader",
        code: -3,
        userInfo: [NSLocalizedDescriptionKey: "无法生成 PNG 头像数据"]
      )
    }
    return pngData
  }

  static func upload(
    fileUri: String,
    cookieHeader: String,
    csrfToken: String,
    userAgent: String,
    endpointString: String
  ) async throws -> [String: Any] {
    let pngData = try prepareSquarePngData(fileUri: fileUri, side: 256)
    guard let endpoint = URL(string: endpointString),
          let scheme = endpoint.scheme,
          let host = endpoint.host else {
      throw NSError(
        domain: "NSAvatarNativeUploader",
        code: -4,
        userInfo: [NSLocalizedDescriptionKey: "无效的头像上传地址"]
      )
    }

    let origin = "\(scheme)://\(host)"
    let boundary = "NodeDockAvatarBoundary-\(UUID().uuidString)"
    var request = URLRequest(url: endpoint, timeoutInterval: 30)
    request.httpMethod = "POST"
    request.httpShouldHandleCookies = true
    request.setValue("application/json, text/plain, */*", forHTTPHeaderField: "Accept")
    request.setValue(origin, forHTTPHeaderField: "Origin")
    request.setValue("\(origin)/setting", forHTTPHeaderField: "Referer")
    request.setValue("simple-token", forHTTPHeaderField: "x-csrf-challenge")
    if !userAgent.isEmpty {
      request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    }
    if !csrfToken.isEmpty {
      request.setValue(csrfToken, forHTTPHeaderField: "csrf-token")
    }
    if !cookieHeader.isEmpty {
      request.setValue(cookieHeader, forHTTPHeaderField: "Cookie")
    }
    request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

    var body = Data()
    let fields: [(String, String)] = [
      ("token", "123456798"),
      ("name", "avatar"),
    ]
    for (name, value) in fields {
      body.append(Data("--\(boundary)\r\n".utf8))
      body.append(Data("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".utf8))
      body.append(Data("\(value)\r\n".utf8))
    }
    body.append(Data("--\(boundary)\r\n".utf8))
    body.append(Data("Content-Disposition: form-data; name=\"img\"; filename=\"avatar.png\"\r\n".utf8))
    body.append(Data("Content-Type: image/png\r\n\r\n".utf8))
    body.append(pngData)
    body.append(Data("\r\n--\(boundary)--\r\n".utf8))
    request.httpBody = body

    let (responseData, response) = try await URLSession.shared.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw NSError(
        domain: "NSAvatarNativeUploader",
        code: -5,
        userInfo: [NSLocalizedDescriptionKey: "头像上传返回响应异常"]
      )
    }

    let bodyText = String(data: responseData, encoding: .utf8) ?? ""
    return [
      "status": http.statusCode,
      "body": bodyText,
    ]
  }
}

// MARK: - 1:1 Qingbo Native iOS `UIContextMenuInteraction` Media Press-and-Hold View

public final class MediaContextMenuView: ExpoView, UIContextMenuInteractionDelegate {
  let onMenuAction = EventDispatcher()
  let onMenuVisibilityChange = EventDispatcher()

  var mediaKind: String = "image"
  var totalCount: Int = 1
  var qrText: String = ""
  var previewCornerRadius: CGFloat = 10
  var menuEnabled: Bool = true

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let interaction = UIContextMenuInteraction(delegate: self)
    addInteraction(interaction)
  }

  public func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configurationForMenuAtLocation location: CGPoint
  ) -> UIContextMenuConfiguration? {
    guard menuEnabled else { return nil }
    return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
      self?.buildNativeUIMenu()
    }
  }

  public func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configuration: UIContextMenuConfiguration,
    highlightPreviewForItemWithIdentifier identifier: any NSCopying
  ) -> UITargetedPreview? {
    guard bounds.width > 0, bounds.height > 0, window != nil else { return nil }
    let params = UIPreviewParameters()
    params.backgroundColor = .clear
    if previewCornerRadius > 0 {
      params.visiblePath = UIBezierPath(
        roundedRect: bounds,
        byRoundingCorners: .allCorners,
        cornerRadii: CGSize(width: previewCornerRadius, height: previewCornerRadius)
      )
    }
    return UITargetedPreview(view: self, parameters: params)
  }

  public func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    onMenuVisibilityChange(["visible": true])
  }

  public func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    if let animator {
      animator.addCompletion { [weak self] in
        self?.onMenuVisibilityChange(["visible": false])
      }
    } else {
      onMenuVisibilityChange(["visible": false])
    }
  }

  private func buildNativeUIMenu() -> UIMenu {
    var saveGroup: [UIMenuElement] = []

    if mediaKind == "video" {
      saveGroup.append(
        UIAction(
          title: "保存视频到相册",
          image: UIImage(systemName: "film")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "save"])
        }
      )
    } else if mediaKind == "gif" {
      saveGroup.append(
        UIAction(
          title: "保存动图到相册",
          image: UIImage(systemName: "square.and.arrow.down")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "save"])
        }
      )
    } else {
      saveGroup.append(
        UIAction(
          title: "保存图片到相册",
          image: UIImage(systemName: "square.and.arrow.down")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "save"])
        }
      )
    }

    if totalCount > 1 && mediaKind != "video" {
      saveGroup.append(
        UIAction(
          title: "保存全部 \(totalCount) 张",
          image: UIImage(systemName: "square.and.arrow.down.on.square")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "saveAll"])
        }
      )
    }

    var shareAndToolsGroup: [UIMenuElement] = []

    if mediaKind != "video" {
      shareAndToolsGroup.append(
        UIAction(
          title: mediaKind == "gif" ? "复制动图" : "复制图片",
          image: UIImage(systemName: "doc.on.doc")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "copy"])
        }
      )
    }

    let shareTitle: String
    if mediaKind == "video" {
      shareTitle = "分享视频"
    } else if mediaKind == "gif" {
      shareTitle = "分享动图"
    } else {
      shareTitle = "分享图片"
    }
    shareAndToolsGroup.append(
      UIAction(
        title: shareTitle,
        image: UIImage(systemName: "square.and.arrow.up")
      ) { [weak self] _ in
        self?.onMenuAction(["action": "share"])
      }
    )

    let trimmedQR = qrText.trimmingCharacters(in: .whitespacesAndNewlines)
    if !trimmedQR.isEmpty {
      shareAndToolsGroup.append(
        UIAction(
          title: "识别图中二维码",
          image: UIImage(systemName: "qrcode.viewfinder")
        ) { [weak self] _ in
          self?.onMenuAction(["action": "qr", "qrText": trimmedQR])
        }
      )
    }

    shareAndToolsGroup.append(
      UIAction(
        title: "在浏览器中打开",
        image: UIImage(systemName: "safari")
      ) { [weak self] _ in
        self?.onMenuAction(["action": "openBrowser"])
      }
    )

    let section1 = UIMenu(title: "", options: .displayInline, children: saveGroup)
    let section2 = UIMenu(title: "", options: .displayInline, children: shareAndToolsGroup)
    return UIMenu(title: "", children: [section1, section2])
  }
}

// MARK: - Native WebKit `@3x` SVG Report Snapshot Rasterizer (`Report.Check.Place` / CSS `<style>` + `ch`/`em` + `@font-face`)

@MainActor
private final class NSSvgWebSnapshotRenderer: NSObject {
  static let shared = NSSvgWebSnapshotRenderer()

  private var inflight: [String: Task<[String: Any], Error>] = [:]

  private static func cacheDir() throws -> URL {
    let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
      ?? FileManager.default.temporaryDirectory
    let dir = base.appendingPathComponent("nodedock-svg-snapshots", isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    return dir
  }

  private static func fnv1aHex(_ input: String) -> String {
    var hash: UInt64 = 14695981039346656037
    for byte in input.utf8 {
      hash ^= UInt64(byte)
      hash &*= 1099511628211
    }
    return String(format: "%016llx", hash)
  }

  func render(svgUrlString: String, userAgent: String) async throws -> [String: Any] {
    let key = svgUrlString.trimmingCharacters(in: .whitespacesAndNewlines)
    if let existing = inflight[key] {
      return try await existing.value
    }

    let task = Task<[String: Any], Error> { @MainActor in
      defer { self.inflight.removeValue(forKey: key) }
      return try await Self.renderInternal(svgUrlString: key, userAgent: userAgent)
    }
    inflight[key] = task
    return try await task.value
  }

  private static func renderInternal(svgUrlString: String, userAgent: String) async throws -> [String: Any] {
    let dir = try cacheDir()
    let hash = fnv1aHex(svgUrlString)
    let pngURL = dir.appendingPathComponent("svg-\(hash).png")
    let metaURL = dir.appendingPathComponent("svg-\(hash).json")

    if FileManager.default.fileExists(atPath: pngURL.path),
       let metaData = try? Data(contentsOf: metaURL),
       let meta = try? JSONSerialization.jsonObject(with: metaData) as? [String: Any],
       let w = meta["width"] as? Int,
       let h = meta["height"] as? Int,
       w > 0, h > 0 {
      return [
        "uri": pngURL.absoluteString,
        "width": w,
        "height": h,
      ]
    }

    guard let remoteURL = URL(string: svgUrlString) else {
      throw NSError(
        domain: "NSSvgWebSnapshotRenderer",
        code: -1,
        userInfo: [NSLocalizedDescriptionKey: "无效的 SVG 地址"]
      )
    }

    let (rawData, _) = try await Task.detached(priority: .userInitiated) { () throws -> (Data, URLResponse) in
      var req = URLRequest(url: remoteURL, timeoutInterval: 14)
      req.setValue("image/svg+xml,image/*,*/*;q=0.8", forHTTPHeaderField: "Accept")
      if !userAgent.isEmpty {
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
      }
      return try await URLSession.shared.data(for: req)
    }.value

    // 若服务端实际返回了普通 PNG/JPEG/WebP 位图，直接保存返回
    if let directImg = UIImage(data: rawData),
       directImg.size.width > 1,
       directImg.size.height > 1,
       !(String(data: rawData.prefix(512), encoding: .utf8)?.lowercased().contains("<svg") ?? false),
       let pngData = directImg.pngData() {
      let pxW = Int(round(directImg.size.width * directImg.scale))
      let pxH = Int(round(directImg.size.height * directImg.scale))
      try pngData.write(to: pngURL, options: .atomic)
      let metaBytes = try JSONSerialization.data(withJSONObject: ["width": pxW, "height": pxH])
      try? metaBytes.write(to: metaURL, options: .atomic)
      return ["uri": pngURL.absoluteString, "width": pxW, "height": pxH]
    }

    guard var svgText = String(data: rawData, encoding: .utf8),
          let svgRange = svgText.range(of: "<svg", options: .caseInsensitive) else {
      throw NSError(
        domain: "NSSvgWebSnapshotRenderer",
        code: -2,
        userInfo: [NSLocalizedDescriptionKey: "SVG 内容解析失败"]
      )
    }

    svgText = String(svgText[svgRange.lowerBound...])
      .replacingOccurrences(of: "\r\n", with: "\n")
      .replacingOccurrences(of: "\r", with: "")
      .replacingOccurrences(of: "&#13;", with: "")
      .replacingOccurrences(of: "&#x0d;", with: "", options: .caseInsensitive)

    let isCheckPlaceReport = (remoteURL.host?.lowercased().contains("check.place") == true)
    let cardStyle = isCheckPlaceReport
      ? "display:inline-block;margin:0;padding:14px 16px;background:#20252e;box-sizing:border-box;line-height:0;"
      : "display:inline-block;margin:0;padding:0;background:transparent;line-height:0;"
    // 对 check.place 报告把内部纯黑底统一替换为与截图一致的柔和深岩灰底色 #20252e
    if isCheckPlaceReport {
      svgText = svgText.replacingOccurrences(
        of: "style=\"fill: #000000\"",
        with: "style=\"fill: #20252e\""
      )
    }

    let html = """
    <!doctype html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
        #root { \(cardStyle) }
        svg { display: block; }
      </style>
    </head>
    <body><div id="root">\(svgText)</div></body>
    </html>
    """

    let snapshot = try await NSSvgSingleLoadJob.run(
      html: html,
      baseURL: remoteURL.deletingLastPathComponent(),
      userAgent: userAgent
    )

    guard let pngData = snapshot.pngData() else {
      throw NSError(
        domain: "NSSvgWebSnapshotRenderer",
        code: -3,
        userInfo: [NSLocalizedDescriptionKey: "SVG 快照编码失败"]
      )
    }

    let pxW = max(1, Int(round(snapshot.size.width * snapshot.scale)))
    let pxH = max(1, Int(round(snapshot.size.height * snapshot.scale)))
    try pngData.write(to: pngURL, options: .atomic)
    if let metaBytes = try? JSONSerialization.data(withJSONObject: ["width": pxW, "height": pxH]) {
      try? metaBytes.write(to: metaURL, options: .atomic)
    }

    return [
      "uri": pngURL.absoluteString,
      "width": pxW,
      "height": pxH,
    ]
  }
}

@MainActor
private final class NSSvgSingleLoadJob: NSObject, WKNavigationDelegate {
  private var continuation: CheckedContinuation<Void, Error>?
  private var settled = false

  static func run(html: String, baseURL: URL?, userAgent: String) async throws -> UIImage {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let webView = WKWebView(frame: CGRect(x: -20000, y: -20000, width: 960, height: 960), configuration: config)
    webView.isOpaque = false
    webView.backgroundColor = .clear
    webView.scrollView.backgroundColor = .clear
    webView.scrollView.isScrollEnabled = false
    webView.isUserInteractionEnabled = false
    webView.alpha = 0.01
    if !userAgent.isEmpty {
      webView.customUserAgent = userAgent
    }

    let hostWindow = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { !$0.isHidden && !($0 is ODToastPassthroughWindow) && !($0 is NSPrivacyShieldWindow) }
    hostWindow?.addSubview(webView)
    defer {
      webView.navigationDelegate = nil
      webView.stopLoading()
      webView.removeFromSuperview()
    }

    let job = NSSvgSingleLoadJob()
    webView.navigationDelegate = job

    try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
      job.continuation = cont
      webView.loadHTMLString(html, baseURL: baseURL)
      Task { @MainActor in
        try? await Task.sleep(nanoseconds: 8_000_000_000)
        job.finish(with: .failure(NSError(
          domain: "NSSvgSingleLoadJob",
          code: -10,
          userInfo: [NSLocalizedDescriptionKey: "SVG 渲染超时"]
        )))
      }
    }

    // 等待 WebFont (如 xyBarMono.woff) 就绪并测量 #root 精确尺寸
    let measureJS = """
    (async () => {
      try {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([
            document.fonts.ready,
            new Promise((r) => setTimeout(r, 1800))
          ]);
        }
      } catch (_) {}
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const root = document.getElementById('root');
      const rect = root ? root.getBoundingClientRect() : { width: 0, height: 0 };
      return [Math.ceil(rect.width), Math.ceil(rect.height)];
    })();
    """

    var targetW: CGFloat = 720
    var targetH: CGFloat = 680
    if let dims = try? await webView.callAsyncJavaScript(
      "return await \(measureJS)",
      arguments: [:],
      in: nil,
      contentWorld: .page
    ) as? [NSNumber], dims.count == 2 {
      let w = CGFloat(dims[0].doubleValue)
      let h = CGFloat(dims[1].doubleValue)
      if w > 4, h > 4 {
        targetW = min(max(w, 16), 2400)
        targetH = min(max(h, 16), 6000)
      }
    }

    webView.frame = CGRect(x: -20000, y: -20000, width: targetW, height: targetH)
    webView.layoutIfNeeded()
    try? await Task.sleep(nanoseconds: 60_000_000)

    let snapConfig = WKSnapshotConfiguration()
    snapConfig.rect = CGRect(x: 0, y: 0, width: targetW, height: targetH)
    snapConfig.snapshotWidth = NSNumber(value: Double(min(targetW, 1080)))
    snapConfig.afterScreenUpdates = true

    return try await withCheckedThrowingContinuation { (snapCont: CheckedContinuation<UIImage, Error>) in
      webView.takeSnapshot(with: snapConfig) { image, error in
        if let image {
          snapCont.resume(returning: image)
        } else {
          snapCont.resume(throwing: error ?? NSError(
            domain: "NSSvgSingleLoadJob",
            code: -11,
            userInfo: [NSLocalizedDescriptionKey: "SVG 截图生成失败"]
          ))
        }
      }
    }
  }

  private func finish(with result: Result<Void, Error>) {
    guard !settled else { return }
    settled = true
    let cont = continuation
    continuation = nil
    switch result {
    case .success:
      cont?.resume(returning: ())
    case .failure(let err):
      cont?.resume(throwing: err)
    }
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    finish(with: .success(()))
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    finish(with: .failure(error))
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    finish(with: .failure(error))
  }
}
