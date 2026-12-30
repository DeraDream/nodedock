import ExpoModulesCore
import UIKit

public class TabBarScrollSyncModule: Module {
  @MainActor
  private static weak var lastSyncedTabVC: UIViewController?
  @MainActor
  private static weak var lastSyncedScreenVC: UIViewController?
  @MainActor
  private static weak var lastSyncedScrollView: UIScrollView?

  public func definition() -> ModuleDefinition {
    Name("TabBarScrollSync")

    AsyncFunction("searchDiameter") { (promise: Promise) in
      Task { @MainActor in
        promise.resolve(Self.searchDiameterOnMain())
      }
    }

    Function("syncActiveScrollView") {
      DispatchQueue.main.async {
        Self.syncActiveScrollViewOnMain(forceRebind: false)
      }
    }

    Function("forceSyncActiveScrollView") {
      DispatchQueue.main.async {
        Self.syncActiveScrollViewOnMain(forceRebind: true)
      }
    }

    Function("activateCurrentSearch") { (focus: Bool) in
      DispatchQueue.main.async {
        Self.activateCurrentSearchOnMain(focus: focus)
      }
    }
  }

  /// Restore the search controller only on the selected native search tab's root.
  /// Do not touch a pushed detail page or another tab while a transition is running.
  @MainActor
  private static func activateCurrentSearchOnMain(focus: Bool) {
    guard #available(iOS 26.0, *),
          let (_, tabs) = findActiveAppTabBarController(),
          !tabs.isTabBarHidden,
          tabs.selectedTab is UISearchTab,
          let selected = selectedTabViewController(in: tabs),
          let navigation = findNavigationController(from: selected),
          navigation.viewControllers.count == 1,
          let screen = navigation.topViewController,
          let search = screen.navigationItem.searchController,
          screen.viewIfLoaded?.window != nil else { return }

    let wasEditing = search.searchBar.searchTextField.isFirstResponder
    if !search.isActive {
      search.isActive = true
    }
    if focus {
      search.searchBar.becomeFirstResponder()
    } else if !wasEditing {
      // Restoring a results page must not summon the keyboard.
      search.searchBar.resignFirstResponder()
      search.searchBar.searchTextField.resignFirstResponder()
    }
  }

  // UIKit keeps the tab bar's outer frame stable while shrinking the standalone
  // search circle. Measure the largest concentric square, not its glyph or label.
  @MainActor
  private static func searchDiameterOnMain() -> Double {
    guard #available(iOS 26.0, *),
          let controller = lastSyncedTabVC?.tabBarController ?? findActiveAppTabBarController()?.1,
          !controller.isTabBarHidden, let window = controller.tabBar.window else { return 0 }
    let bar = controller.tabBar
    var diameter: CGFloat = 0
    var pending = bar.subviews
    while let view = pending.popLast() {
      guard !view.isHidden, view.alpha > 0.1 else { continue }
      let rect = view.convert(view.bounds, to: window)
      let inset = window.bounds.maxX - rect.midX
      if (40...64).contains(inset), (44...66).contains(rect.width),
         abs(rect.width - rect.height) <= 3,
         abs(window.bounds.maxY - rect.midY - 52) < 24 {
        diameter = max(diameter, rect.width)
      }
      pending.append(contentsOf: view.subviews)
    }
    return Double(diameter)
  }

  @MainActor
  private static func syncActiveScrollViewOnMain(forceRebind: Bool) {
    guard #available(iOS 15.0, *) else {
      return
    }

    guard let (window, tabBarController) = findActiveAppTabBarController() else {
      return
    }

    if #available(iOS 18.0, *) {
      guard !tabBarController.isTabBarHidden else {
        return
      }
    } else {
      guard !tabBarController.tabBar.isHidden else {
        return
      }
    }

    guard let selectedVC = selectedTabViewController(in: tabBarController) else {
      return
    }

    if let previousTabVC = lastSyncedTabVC, previousTabVC !== selectedVC {
      previousTabVC.setContentScrollView(nil, for: .bottom)
      if let previousScreenVC = lastSyncedScreenVC, previousScreenVC !== previousTabVC {
        previousScreenVC.setContentScrollView(nil, for: .bottom)
      }
      lastSyncedTabVC = nil
      lastSyncedScreenVC = nil
      lastSyncedScrollView = nil
    }

    let navVC = findNavigationController(from: selectedVC)
    if let navVC, navVC.viewControllers.count > 1 {
      return
    }

    let activeScreenVC = navVC?.topViewController ?? selectedVC
    guard let rootView = activeScreenVC.view else {
      return
    }

    guard let targetScrollView = findPrimaryVerticalScrollView(in: rootView, window: window) else {
      return
    }

    let isActivelyScrolling =
      targetScrollView.isTracking || targetScrollView.isDragging || targetScrollView.isDecelerating
    let didTargetChange =
      lastSyncedTabVC !== selectedVC || lastSyncedScrollView !== targetScrollView
    let lostSystemBinding =
      activeScreenVC.contentScrollView(for: .bottom) !== targetScrollView ||
      (selectedVC !== activeScreenVC && selectedVC.contentScrollView(for: .bottom) !== targetScrollView)
    let shouldResetBeforeBind = !isActivelyScrolling && (forceRebind || didTargetChange)

    if didTargetChange || lostSystemBinding || shouldResetBeforeBind {
      var cursor: UIViewController? = activeScreenVC
      var hops = 0
      while let vc = cursor, hops < 8 {
        if !(vc is UITabBarController) {
          bindContentScrollView(targetScrollView, to: vc, resetIfSame: shouldResetBeforeBind)
        }
        if vc === selectedVC {
          break
        }
        cursor = vc.parent
        hops += 1
      }
      if selectedVC !== activeScreenVC {
        bindContentScrollView(targetScrollView, to: selectedVC, resetIfSame: shouldResetBeforeBind)
      }
    }

    lastSyncedTabVC = selectedVC
    lastSyncedScreenVC = activeScreenVC
    lastSyncedScrollView = targetScrollView
  }

  @MainActor
  private static func selectedTabViewController(in tabBarController: UITabBarController) -> UIViewController? {
    if #available(iOS 18.0, *), let tabVC = tabBarController.selectedTab?.viewController {
      return tabVC
    }
    return tabBarController.selectedViewController
  }

  @MainActor
  @available(iOS 15.0, *)
  private static func bindContentScrollView(
    _ scrollView: UIScrollView,
    to viewController: UIViewController,
    resetIfSame: Bool
  ) {
    if resetIfSame && viewController.contentScrollView(for: .bottom) === scrollView {
      viewController.setContentScrollView(nil, for: .bottom)
    }
    viewController.setContentScrollView(scrollView, for: .bottom)
  }

  @MainActor
  private static func activeWindows() -> [UIWindow] {
    let scenes = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .filter { $0.activationState == .foregroundActive }

    let allWindows = scenes.flatMap { $0.windows }
    let keyWindows = allWindows.filter { $0.isKeyWindow }
    let otherWindows = allWindows.filter { !$0.isKeyWindow }
    return keyWindows + otherWindows
  }

  @MainActor
  private static func findActiveAppTabBarController() -> (UIWindow, UITabBarController)? {
    let windows = activeWindows()
    var fallbackMatch: (UIWindow, UITabBarController)?

    for window in windows {
      guard let rootVC = window.rootViewController else { continue }
      var controllers: [UITabBarController] = []
      var visited = Set<ObjectIdentifier>()
      collectTabBarControllers(from: rootVC, visited: &visited, into: &controllers)

      if let rnsMatch = controllers.first(where: { isRNSTabBarController($0) }) {
        return (window, rnsMatch)
      }

      if fallbackMatch == nil,
         let visibleNonHosting = controllers.first(where: { controller in
           !isHostingTabBarController(controller) &&
             controller.viewIfLoaded?.window != nil &&
             !(controller.viewIfLoaded?.isHidden ?? true)
         }) {
        fallbackMatch = (window, visibleNonHosting)
      }
    }

    return fallbackMatch
  }

  @MainActor
  private static func collectTabBarControllers(
    from viewController: UIViewController,
    visited: inout Set<ObjectIdentifier>,
    into results: inout [UITabBarController]
  ) {
    let identifier = ObjectIdentifier(viewController)
    guard visited.insert(identifier).inserted else {
      return
    }
    if let tabBarController = viewController as? UITabBarController {
      results.append(tabBarController)
    }
    for child in viewController.children {
      collectTabBarControllers(from: child, visited: &visited, into: &results)
    }
    if let presented = viewController.presentedViewController {
      collectTabBarControllers(from: presented, visited: &visited, into: &results)
    }
  }

  private static func isRNSTabBarController(_ controller: UITabBarController) -> Bool {
    NSStringFromClass(type(of: controller)).contains("RNSTabBarController")
  }

  private static func isHostingTabBarController(_ controller: UITabBarController) -> Bool {
    NSStringFromClass(type(of: controller)).contains("HostingController")
  }

  @MainActor
  private static func findNavigationController(from viewController: UIViewController) -> UINavigationController? {
    if let navVC = viewController as? UINavigationController {
      return navVC
    }
    for child in viewController.children {
      if let found = findNavigationController(from: child) {
        return found
      }
    }
    return nil
  }

  @MainActor
  private static func findPrimaryVerticalScrollView(in rootView: UIView, window: UIWindow) -> UIScrollView? {
    var candidates: [(scrollView: UIScrollView, rect: CGRect)] = []
    collectCandidateScrollViews(from: rootView, window: window, into: &candidates)

    if candidates.isEmpty {
      return nil
    }

    let candidateSet = Set(candidates.map { ObjectIdentifier($0.scrollView) })
    let leafCandidates = candidates.filter { entry in
      var hasDescendantCandidate = false
      for other in candidates where other.scrollView !== entry.scrollView {
        if other.scrollView.isDescendant(of: entry.scrollView) && candidateSet.contains(ObjectIdentifier(other.scrollView)) {
          hasDescendantCandidate = true
          break
        }
      }
      return !hasDescendantCandidate
    }

    let pool = leafCandidates.isEmpty ? candidates : leafCandidates
    let windowMidX = window.bounds.midX

    return pool.min { lhs, rhs in
      let lhsDist = abs(lhs.rect.midX - windowMidX)
      let rhsDist = abs(rhs.rect.midX - windowMidX)
      if abs(lhsDist - rhsDist) > 1.0 {
        return lhsDist < rhsDist
      }
      let lhsArea = lhs.rect.width * lhs.rect.height
      let rhsArea = rhs.rect.width * rhs.rect.height
      return lhsArea > rhsArea
    }?.scrollView
  }

  @MainActor
  private static func collectCandidateScrollViews(
    from view: UIView,
    window: UIWindow,
    into results: inout [(scrollView: UIScrollView, rect: CGRect)]
  ) {
    guard !view.isHidden, view.alpha > 0.01 else {
      return
    }

    if let scrollView = view as? UIScrollView, scrollView.window != nil, scrollView.isScrollEnabled {
      if !isHorizontalOnlyScrollView(scrollView) {
        let rectInWindow = scrollView.convert(scrollView.bounds, to: window)
        let visibleRect = rectInWindow.intersection(window.bounds)
        if !visibleRect.isNull,
           visibleRect.width >= window.bounds.width * 0.45,
           visibleRect.height >= window.bounds.height * 0.30 {
          results.append((scrollView: scrollView, rect: visibleRect))
        }
      }
    }

    for subview in view.subviews {
      collectCandidateScrollViews(from: subview, window: window, into: &results)
    }
  }

  @MainActor
  private static func isHorizontalOnlyScrollView(_ scrollView: UIScrollView) -> Bool {
    if let collectionView = scrollView as? UICollectionView,
       let flowLayout = collectionView.collectionViewLayout as? UICollectionViewFlowLayout,
       flowLayout.scrollDirection == .horizontal {
      return true
    }
    let isHorizontallyScrollable = scrollView.contentSize.width > scrollView.bounds.width + 1
    let isNotVerticallyScrollable = scrollView.contentSize.height <= scrollView.bounds.height + 1
    return isHorizontallyScrollable && isNotVerticallyScrollable && !scrollView.alwaysBounceVertical
  }
}
