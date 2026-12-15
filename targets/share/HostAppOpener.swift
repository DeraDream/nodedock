import UIKit

/// ⚠️ 全工程唯一一处「分享扩展打开主 App」的代码，改动或删除都只需要动这个文件。
///
/// 背景：Apple 没有为分享扩展提供打开主 App 的公开 API（`NSExtensionContext.open` 只对
/// 今日小组件等少数扩展类型有效）。社区常用的做法是沿响应链（UIResponder.next）找到宿主
/// 进程里的 UIApplication，再调用 `open(_:options:completionHandler:)`。
///
/// 风险：
/// 1. 这不是官方支持的用法，有被 App Store 审核拒绝的先例；
/// 2. 新版 iOS 可能让它失效（找不到 UIApplication，或 completionHandler 返回 false）。
///
/// 所以调用方必须处理失败：本工程的 ShareViewController 在失败时把链接复制到剪贴板并提示用户，
/// 主 App 回到前台后由 ClipboardLinkDetector 提示「剪贴板中有链接，打开帖子？」。
/// 如果上架审核被拒，直接把 `open` 改成永远调用 completion(false) 即可只保留复制链接的路径，
/// 不会影响其他功能。
enum HostAppOpener {
  /// 尝试打开主 App。completion 在主线程回调：true = 系统确认已打开；false = 没找到或被拒绝。
  @MainActor
  static func open(_ url: URL, from controller: UIViewController, completion: @escaping (Bool) -> Void) {
    var responder: UIResponder? = controller
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:]) { success in
          DispatchQueue.main.async { completion(success) }
        }
        return
      }
      responder = current.next
    }
    completion(false)
  }
}
