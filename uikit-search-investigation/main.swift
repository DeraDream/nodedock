import UIKit
import Darwin

final class PopAnimator: NSObject, UIViewControllerAnimatedTransitioning {
  func transitionDuration(using context: UIViewControllerContextTransitioning?) -> TimeInterval { 0.6 }
  func animateTransition(using context: UIViewControllerContextTransitioning) {
    guard let from = context.view(forKey: .from), let to = context.view(forKey: .to) else { context.completeTransition(false); return }
    let container = context.containerView
    container.insertSubview(to, belowSubview: from)
    to.frame = container.bounds
    UIView.animate(withDuration: 0.6, animations: { from.transform = CGAffineTransform(translationX: container.bounds.width, y: 0) }) { _ in
      from.transform = .identity
      context.completeTransition(!context.transitionWasCancelled)
    }
  }
}

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UINavigationControllerDelegate {
  var window: UIWindow?
  var scenario = 0
  var tabs: UITabBarController!
  var nav: UINavigationController!
  var search: UISearchController!
  let scenarios = ["B_keep_visible", "A_reveal_after_pop", "C_reveal_before_pop", "D_reveal_after_transition", "E_willShow", "F_willShow_async", "G_immediately_after_pop", "H_cancel_interactive", "I_nonanimated_pop", "J_reveal_before_setViewControllers"]
  var interaction: UIPercentDrivenInteractiveTransition?
  let animator = PopAnimator()

  func navigationController(_ navigationController: UINavigationController, animationControllerFor operation: UINavigationController.Operation, from fromVC: UIViewController, to toVC: UIViewController) -> UIViewControllerAnimatedTransitioning? {
    return scenario == 7 && operation == .pop ? animator : nil
  }
  func navigationController(_ navigationController: UINavigationController, interactionControllerFor animationController: UIViewControllerAnimatedTransitioning) -> UIViewControllerInteractiveTransitioning? {
    return animationController === animator ? interaction : nil
  }

  func navigationController(_ navigationController: UINavigationController, willShow viewController: UIViewController, animated: Bool) {
    guard scenario >= 4, tabs != nil, tabs.isTabBarHidden,
          viewController === navigationController.viewControllers.first else { return }
    if scenario == 4 || scenario == 7 || scenario == 8 {
      let coordinator = navigationController.transitionCoordinator ?? viewController.transitionCoordinator
      let from = coordinator?.viewController(forKey: .from)
      output("willShow coordinator=\(coordinator != nil) fromIsDetail=\(from != nil && from !== viewController) rootSearch=\(viewController.navigationItem.searchController != nil)")
      tabs.setTabBarHidden(false, animated: animated)
      let selectedTab = tabs.selectedTab
      coordinator?.animate(alongsideTransition: nil) { context in
        if context.isCancelled && self.tabs.selectedTab === selectedTab && navigationController.topViewController !== viewController {
          self.tabs.setTabBarHidden(true, animated: false)
        }
        self.output("willShow completion cancelled=\(context.isCancelled)")
      }
    } else if scenario == 5 {
      DispatchQueue.main.async { self.tabs.setTabBarHidden(false, animated: true) }
    }
  }

  func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    window = UIWindow(frame: UIScreen.main.bounds)
    runScenario()
    return true
  }
  func output(_ msg: String) { print("SEARCH_INVESTIGATION \(msg)"); fflush(stdout) }
  func snapshot(_ phase: String) {
    let bar = search.searchBar
    let rect = bar.window.map { bar.convert(bar.bounds, to: $0) }
    let pos: String
    if let rect, let window = bar.window, rect.height > 0 {
      pos = rect.midY < window.bounds.midY ? "top" : "bottom"
    } else { pos = "unattached" }
    output("\(scenarios[scenario]) \(phase) hidden=\(tabs.isTabBarHidden) depth=\(nav.viewControllers.count) selectedSearch=\(tabs.selectedTab is UISearchTab) active=\(search.isActive) editing=\(bar.searchTextField.isFirstResponder) position=\(pos) y=\(Int(rect?.minY ?? -1)) textPreserved=\(bar.text == "diagnostic")")
  }
  func runScenario() {
    guard scenario < scenarios.count else { output("DONE"); exit(0) }
    let root = UIViewController()
    root.title = "Search"
    root.view.backgroundColor = .systemBackground
    let scroll = UIScrollView(frame: root.view.bounds)
    scroll.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    scroll.contentSize = CGSize(width: 300, height: 1800)
    root.view.addSubview(scroll)
    search = UISearchController(searchResultsController: nil)
    search.obscuresBackgroundDuringPresentation = false
    root.navigationItem.searchController = search
    root.navigationItem.hidesSearchBarWhenScrolling = false
    root.definesPresentationContext = true
    nav = UINavigationController(rootViewController: root)
    nav.delegate = self
    tabs = UITabBarController()
    let home = UITab(title: "Home", image: UIImage(systemName: "house"), identifier: "home") { _ in UIViewController() }
    let searchTab = UISearchTab { [unowned self] _ in self.nav }
    searchTab.automaticallyActivatesSearch = true
    tabs.tabs = [home, searchTab]
    window?.rootViewController = tabs
    window?.makeKeyAndVisible()
    tabs.selectedTab = searchTab
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
      self.search.isActive = true
      self.search.searchBar.text = "diagnostic"
      self.search.searchBar.searchTextField.resignFirstResponder()
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
        self.snapshot("before-push")
        let detail = UIViewController()
        detail.title = "Detail"
        detail.view.backgroundColor = .systemBackground
        self.nav.pushViewController(detail, animated: true)
        if self.scenario != 0 { self.tabs.setTabBarHidden(true, animated: true) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
          self.snapshot("before-pop")
          if self.scenario == 2 || self.scenario == 9 { self.tabs.setTabBarHidden(false, animated: true) }
          if self.scenario == 7 { self.interaction = UIPercentDrivenInteractiveTransition() }
          if self.scenario == 9 {
            self.nav.setViewControllers([self.nav.viewControllers.first!], animated: false)
          } else {
            self.nav.popViewController(animated: self.scenario != 8)
          }
          if self.scenario == 7 {
            self.interaction?.update(0.3)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.interaction?.cancel() }
          }
          if self.scenario == 1 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.10) { self.tabs.setTabBarHidden(false, animated: true) }
          } else if self.scenario == 3 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { self.tabs.setTabBarHidden(false, animated: true) }
          } else if self.scenario == 6 {
            self.tabs.setTabBarHidden(false, animated: true)
          }
          DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            self.snapshot("after-pop")
            self.scenario += 1
            self.runScenario()
          }
        }
      }
    }
  }
}
