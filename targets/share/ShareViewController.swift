import UIKit
import UniformTypeIdentifiers

/// NodeDock 分享扩展
///
/// 只做一件事：从分享内容里取出第一个网址（或文本里的网址），确认是 NodeSeek 链接后
/// 拼成 `nodedock://open?url=<编码后的链接>` 交给主 App，由 App 端的
/// `src/utils/deepLinks.ts` + `nodeseekLinks.ts` 解析帖子并跳转。
/// 不读写 App Group，也不保存任何内容。
final class ShareViewController: UIViewController {
  private var didStart = false

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !didStart else { return }
    didStart = true
    Task { @MainActor in
      await self.handleSharedItems()
    }
  }

  @MainActor
  private func handleSharedItems() async {
    guard let candidate = await Self.firstSharedString(from: extensionContext) else {
      presentNotice(message: "没有找到可以打开的链接。")
      return
    }
    guard let deepLink = Self.makeDeepLink(from: candidate) else {
      presentNotice(message: "这不是 NodeSeek 的帖子链接。")
      return
    }
    if openContainingApp(deepLink) {
      extensionContext?.completeRequest(returningItems: nil)
    } else {
      // 打不开主 App 时退回复制链接，App 回到前台后会提示打开
      UIPasteboard.general.string = candidate
      presentNotice(message: "已复制链接，请打开 NodeDock 查看。")
    }
  }

  /// 依次查找网址类型、纯文本类型的附件，返回第一个字符串。
  private static func firstSharedString(from context: NSExtensionContext?) async -> String? {
    let items = (context?.inputItems as? [NSExtensionItem]) ?? []
    let providers = items.flatMap { $0.attachments ?? [] }

    for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
      if let item = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) {
        if let url = item as? URL { return url.absoluteString }
        if let text = item as? String { return text }
      }
    }
    for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
      if let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String {
        return text
      }
    }
    for item in items {
      if let text = item.attributedContentText?.string, !text.isEmpty { return text }
    }
    return nil
  }

  /// 只放行 nodeseek.com 的链接；具体帖子号由 App 端解析。
  static func makeDeepLink(from text: String) -> URL? {
    let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    let range = NSRange(text.startIndex..<text.endIndex, in: text)
    let detected = detector?.firstMatch(in: text, options: [], range: range)?.url
    let rawURL = detected ?? URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines))
    guard let url = rawURL, let host = url.host?.lowercased(),
          host == "nodeseek.com" || host.hasSuffix(".nodeseek.com") else {
      return nil
    }
    var components = URLComponents()
    components.scheme = "nodedock"
    components.host = "open"
    components.queryItems = [URLQueryItem(name: "url", value: url.absoluteString)]
    return components.url
  }

  /// 扩展不能直接用 UIApplication.shared，沿响应链找到宿主的 UIApplication 再打开。
  @discardableResult
  private func openContainingApp(_ url: URL) -> Bool {
    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        return true
      }
      responder = current.next
    }
    return false
  }

  private func presentNotice(message: String) {
    let alert = UIAlertController(title: "NodeDock", message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "好", style: .default) { [weak self] _ in
      self?.extensionContext?.completeRequest(returningItems: nil)
    })
    present(alert, animated: true)
  }
}
