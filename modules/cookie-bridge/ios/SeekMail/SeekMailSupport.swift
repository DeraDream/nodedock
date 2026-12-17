//
//  SeekMailSupport.swift
//  CookieBridge (NodeDock)
//
//  Ported & adapted from tyrad/nodeseek (MIT License).
//

import Foundation
import UIKit
import WebKit

enum SeekMailL10n {
  static func text(_ key: String, bundle _: Bundle = .main) -> String {
    key
  }

  static func format(_ key: String, _ arguments: String...) -> String {
    String(format: text(key), locale: Locale.current, arguments: arguments)
  }
}

enum SeekMailLog {
  static func info(_ message: @autoclosure () -> String) {
    #if DEBUG
      NSLog("[SeekMail] %@", message())
    #endif
  }

  static func warning(_ message: @autoclosure () -> String) {
    #if DEBUG
      NSLog("[SeekMail][WARN] %@", message())
    #endif
  }
}

enum SeekMailKeyNormalizer {
  static func normalized(_ rawValue: String) -> String {
    let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return "" }

    if let headerLine = trimmed
      .components(separatedBy: .newlines)
      .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
      .first(where: {
        let lower = $0.lowercased()
        return lower.hasPrefix("x-api-key") || lower.hasPrefix("authorization")
      }),
      let separatorIndex = headerLine.firstIndex(where: { $0 == ":" || $0 == "=" })
    {
      let rhs = String(headerLine[headerLine.index(after: separatorIndex)...])
        .trimmingCharacters(in: .whitespacesAndNewlines)
      if rhs.lowercased().hasPrefix("bearer ") {
        return strippedQuotes(String(rhs.dropFirst("Bearer ".count)))
      }
      return strippedQuotes(rhs)
    }

    if trimmed.lowercased().hasPrefix("bearer ") {
      return strippedQuotes(String(trimmed.dropFirst("Bearer ".count)))
    }

    return strippedQuotes(trimmed)
  }

  private static func strippedQuotes(_ value: String) -> String {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.count >= 2 else { return trimmed }
    if (trimmed.first == "\"" && trimmed.last == "\"")
      || (trimmed.first == "'" && trimmed.last == "'")
    {
      return String(trimmed.dropFirst().dropLast())
    }
    return trimmed
  }
}

final class AppTextSizeSettings {
  static let didChangeNotification = Notification.Name("AppTextSizeSettings.didChange")
  static let shared = AppTextSizeSettings()

  static let minimumPointOffset: CGFloat = -4
  static let maximumPointOffset: CGFloat = 8
  static let defaultPointOffset: CGFloat = 0

  private let userDefaults: UserDefaults
  private let storageKey: String

  init(
    userDefaults: UserDefaults = .standard,
    storageKey: String = "ns2.seekMail.textSizePointOffset"
  ) {
    self.userDefaults = userDefaults
    self.storageKey = storageKey
  }

  var pointOffset: CGFloat {
    guard userDefaults.object(forKey: storageKey) != nil else {
      return Self.defaultPointOffset
    }
    return Self.normalizedPointOffset(CGFloat(userDefaults.double(forKey: storageKey)))
  }

  static func normalizedPointOffset(_ rawValue: CGFloat) -> CGFloat {
    min(max(rawValue.rounded(), minimumPointOffset), maximumPointOffset)
  }

  static func adjustedPointSize(
    basePointSize: CGFloat,
    pointOffset: CGFloat = shared.pointOffset
  ) -> CGFloat {
    max(8, basePointSize + normalizedPointOffset(pointOffset))
  }
}

enum AppTypography {
  static func fixedContentSizeTraits(_ traits: UITraitCollection? = nil) -> UITraitCollection {
    let fixed = UITraitCollection(preferredContentSizeCategory: .large)
    guard let traits else { return fixed }
    return UITraitCollection(traitsFrom: [traits, fixed])
  }

  static func preferredFont(
    forTextStyle style: UIFont.TextStyle,
    compatibleWith traits: UITraitCollection? = nil
  ) -> UIFont {
    UIFont.preferredFont(forTextStyle: style, compatibleWith: fixedContentSizeTraits(traits))
  }

  static func font(
    _ style: UIFont.TextStyle,
    compatibleWith traits: UITraitCollection? = nil,
    pointOffset: CGFloat = AppTextSizeSettings.shared.pointOffset
  ) -> UIFont {
    let base = preferredFont(forTextStyle: style, compatibleWith: traits)
    return base.withSize(
      AppTextSizeSettings.adjustedPointSize(basePointSize: base.pointSize, pointOffset: pointOffset)
    )
  }

  static func monospacedDigitFont(
    basePointSize: CGFloat,
    weight: UIFont.Weight = .regular,
    pointOffset: CGFloat = AppTextSizeSettings.shared.pointOffset
  ) -> UIFont {
    UIFont.monospacedDigitSystemFont(
      ofSize: AppTextSizeSettings.adjustedPointSize(
        basePointSize: basePointSize,
        pointOffset: pointOffset
      ),
      weight: weight
    )
  }

  static func font(
    basePointSize: CGFloat,
    weight: UIFont.Weight = .regular,
    pointOffset: CGFloat = AppTextSizeSettings.shared.pointOffset
  ) -> UIFont {
    UIFont.systemFont(
      ofSize: AppTextSizeSettings.adjustedPointSize(
        basePointSize: basePointSize,
        pointOffset: pointOffset
      ),
      weight: weight
    )
  }

  static func monospacedFont(
    basePointSize: CGFloat,
    weight: UIFont.Weight = .regular,
    pointOffset: CGFloat = AppTextSizeSettings.shared.pointOffset
  ) -> UIFont {
    UIFont.monospacedSystemFont(
      ofSize: AppTextSizeSettings.adjustedPointSize(
        basePointSize: basePointSize,
        pointOffset: pointOffset
      ),
      weight: weight
    )
  }

  static func italicFont(basePointSize: CGFloat) -> UIFont {
    UIFont.italicSystemFont(
      ofSize: AppTextSizeSettings.adjustedPointSize(basePointSize: basePointSize)
    )
  }

  static func font(exactPointSize: CGFloat, weight: UIFont.Weight = .regular) -> UIFont {
    UIFont.systemFont(ofSize: exactPointSize, weight: weight)
  }

  static func monospacedFont(exactPointSize: CGFloat, weight: UIFont.Weight = .regular) -> UIFont {
    UIFont.monospacedSystemFont(ofSize: exactPointSize, weight: weight)
  }

  static func monospacedDigitFont(
    exactPointSize: CGFloat,
    weight: UIFont.Weight = .regular
  ) -> UIFont {
    UIFont.monospacedDigitSystemFont(ofSize: exactPointSize, weight: weight)
  }

  private static let semanticTextStyles: Set<UIFont.TextStyle> = [
    .largeTitle, .title1, .title2, .title3, .headline, .subheadline,
    .body, .callout, .footnote, .caption1, .caption2,
  ]

  static func appFont(matching font: UIFont) -> UIFont {
    guard let raw = font.fontDescriptor.object(forKey: .textStyle) as? String else { return font }
    let style = UIFont.TextStyle(rawValue: raw)
    guard semanticTextStyles.contains(style) else { return font }
    let base = preferredFont(forTextStyle: style)
    let traits = base.fontDescriptor.symbolicTraits.union(font.fontDescriptor.symbolicTraits)
    let descriptor = base.fontDescriptor.withSymbolicTraits(traits) ?? base.fontDescriptor
    return UIFont(
      descriptor: descriptor,
      size: AppTextSizeSettings.adjustedPointSize(basePointSize: base.pointSize)
    )
  }

  static func applyTextSize(to cell: UITableViewCell) {
    if var content = cell.contentConfiguration as? UIListContentConfiguration {
      content.textProperties.font = appFont(matching: content.textProperties.font)
      content.secondaryTextProperties.font = appFont(matching: content.secondaryTextProperties.font)
      cell.contentConfiguration = content
    } else if type(of: cell) == UITableViewCell.self, cell.contentConfiguration == nil {
      if let label = cell.textLabel { label.font = appFont(matching: label.font) }
      if let label = cell.detailTextLabel { label.font = appFont(matching: label.font) }
    }
  }
}

extension UIButton.Configuration {
  mutating func setTitleFont(_ font: @escaping @autoclosure () -> UIFont) {
    titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
      var outgoing = incoming
      outgoing.font = font()
      return outgoing
    }
  }
}

@MainActor
final class KeyboardDismissCoordinator: NSObject, UIGestureRecognizerDelegate {
  private weak var rootView: UIView?
  private let backgrounds: NSHashTable<UIView>
  private let tap = UITapGestureRecognizer()

  init(rootView: UIView, backgrounds: [UIView]) {
    self.rootView = rootView
    self.backgrounds = NSHashTable<UIView>.weakObjects()
    super.init()
    backgrounds.forEach { self.backgrounds.add($0) }
    tap.addTarget(self, action: #selector(dismissKeyboard))
    tap.cancelsTouchesInView = false
    tap.delaysTouchesBegan = false
    tap.delaysTouchesEnded = false
    tap.delegate = self
    rootView.addGestureRecognizer(tap)
  }

  func acceptsBackground(_ view: UIView) -> Bool {
    guard let rootView, backgrounds.contains(view),
      view === rootView || view.isDescendant(of: rootView),
      !(view is UIControl), !(view is UITextView)
    else { return false }
    return true
  }

  func register(_ background: UIView) {
    backgrounds.add(background)
  }

  func unregister(_ background: UIView) {
    backgrounds.remove(background)
  }

  func shouldDismiss(from view: UIView) -> Bool {
    guard acceptsBackground(view), let rootView else { return false }
    return focusedInput(in: rootView) != nil
  }

  func gestureRecognizer(_: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard let view = touch.view else { return false }
    return shouldDismiss(from: view)
  }

  private func focusedInput(in view: UIView) -> UITextInput? {
    guard !(view is WKWebView) else { return nil }
    if view.isFirstResponder, let input = view as? UITextInput { return input }
    for child in view.subviews {
      if let input = focusedInput(in: child) { return input }
    }
    return nil
  }

  @objc func dismissKeyboard() {
    guard let rootView, let input = focusedInput(in: rootView) else { return }
    input.unmarkText()
    rootView.endEditing(false)
  }
}

@MainActor
protocol TableStateBackgroundPresenting: AnyObject {
  var tableView: UITableView { get }
  var keyboardDismissCoordinator: KeyboardDismissCoordinator? { get }
}

extension TableStateBackgroundPresenting {
  func setStateBackground(_ background: UIView?) {
    if let old = tableView.backgroundView {
      keyboardDismissCoordinator?.unregister(old)
    }
    tableView.backgroundView = background
    if let background {
      keyboardDismissCoordinator?.register(background)
    }
  }
}

@MainActor
final class EmptyStateView: UIView {
  enum ActionStyle {
    case primary
    case secondary
  }

  private let stack = UIStackView()
  private var icon: UIImageView?
  private var symbolName: String?
  private(set) var titleLabel: UILabel?
  private(set) var messageLabel: UILabel?
  private(set) var button: UIButton?
  private lazy var centerConstraint = stack.centerYAnchor.constraint(equalTo: centerYAnchor)

  var verticalOffset: CGFloat {
    get { centerConstraint.constant }
    set { centerConstraint.constant = newValue }
  }

  convenience init(message: String, action: UIAction? = nil) {
    self.init(frame: .zero)
    let label = addMessage(message)
    if let action { addButton(action, style: .primary, below: label) }
  }

  convenience init(
    symbol: String,
    title: String,
    message: String? = nil,
    action: UIAction? = nil,
    actionStyle: ActionStyle = .primary
  ) {
    self.init(frame: .zero)
    let icon = UIImageView()
    icon.isAccessibilityElement = false
    icon.accessibilityElementsHidden = true
    stack.addArrangedSubview(icon)
    stack.setCustomSpacing(14, after: icon)
    self.icon = icon
    setSymbol(symbol)
    let label = makeLabel(title, color: .label)
    label.font = AppTypography.font(.headline)
    label.accessibilityTraits.insert(.header)
    titleLabel = label
    if let message { addMessage(message) }
    if let action { addButton(action, style: actionStyle, below: messageLabel ?? label) }
  }

  private override init(frame: CGRect) {
    super.init(frame: frame)
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 6
    stack.translatesAutoresizingMaskIntoConstraints = false
    addSubview(stack)
    centerConstraint.priority = .defaultHigh - 1
    NSLayoutConstraint.activate([
      stack.centerXAnchor.constraint(equalTo: centerXAnchor),
      centerConstraint,
      stack.topAnchor.constraint(greaterThanOrEqualTo: topAnchor, constant: 20),
      stack.bottomAnchor.constraint(lessThanOrEqualTo: bottomAnchor, constant: -20),
      stack.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 24),
      stack.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -24),
      stack.widthAnchor.constraint(lessThanOrEqualToConstant: 340),
    ])
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(refreshFonts),
      name: AppTextSizeSettings.didChangeNotification,
      object: nil
    )
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { fatalError() }

  func update(symbol: String, title: String, message: String? = nil, actionTitle: String? = nil) {
    setSymbol(symbol)
    titleLabel?.text = title
    if let message, messageLabel == nil { addMessage(message) }
    messageLabel?.text = message
    messageLabel?.isHidden = message?.isEmpty != false
    button?.configuration?.title = actionTitle
    button?.isHidden = actionTitle == nil
    if let titleLabel, button != nil {
      stack.setCustomSpacing(messageLabel?.isHidden == false ? 6 : 20, after: titleLabel)
    }
  }

  private func setSymbol(_ name: String) {
    guard name != symbolName else { return }
    symbolName = name
    let configuration = UIImage.SymbolConfiguration(pointSize: 38, weight: .regular)
      .applying(UIImage.SymbolConfiguration(hierarchicalColor: .secondaryLabel))
    icon?.image = UIImage(systemName: name, withConfiguration: configuration)
    icon?.isHidden = icon?.image == nil
  }

  private func makeLabel(_ text: String, color: UIColor) -> UILabel {
    let label = UILabel()
    label.text = text
    label.textColor = color
    label.textAlignment = .center
    label.numberOfLines = 0
    if button == nil {
      stack.addArrangedSubview(label)
    } else {
      stack.insertArrangedSubview(label, at: stack.arrangedSubviews.count - 1)
    }
    return label
  }

  @discardableResult
  private func addMessage(_ message: String) -> UILabel {
    let label = makeLabel(message, color: .secondaryLabel)
    label.font = AppTypography.font(.subheadline)
    label.isHidden = message.isEmpty
    messageLabel = label
    if button != nil { stack.setCustomSpacing(20, after: label) }
    return label
  }

  private func addButton(_ action: UIAction, style: ActionStyle, below label: UILabel) {
    var config: UIButton.Configuration
    switch style {
    case .primary:
      config = .filled()
      config.cornerStyle = .capsule
      config.baseBackgroundColor = .label
      config.baseForegroundColor = .systemBackground
      config.contentInsets = .init(top: 10, leading: 22, bottom: 10, trailing: 22)
      config.setTitleFont(AppTypography.font(basePointSize: 16, weight: .semibold))
    case .secondary:
      config = .tinted()
      config.baseBackgroundColor = .secondarySystemFill
      config.baseForegroundColor = .label
      config.setTitleFont(AppTypography.font(.body))
    }
    config.imagePadding = 6
    config.titleAlignment = .center
    config.titleLineBreakMode = .byWordWrapping
    let button = UIButton(configuration: config, primaryAction: action)
    button.titleLabel?.textAlignment = .center
    let minimum = button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
    minimum.priority = .defaultHigh
    minimum.isActive = true
    stack.setCustomSpacing(20, after: label)
    stack.addArrangedSubview(button)
    self.button = button
  }

  @objc private func refreshFonts() {
    titleLabel?.font = AppTypography.font(.headline)
    messageLabel?.font = AppTypography.font(.subheadline)
    button?.setNeedsUpdateConfiguration()
  }

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    guard let button, !button.isHidden else { return false }
    return button.point(inside: convert(point, to: button), with: event)
  }
}

@MainActor
final class ProbeSearchBarView: UIView, UITextFieldDelegate {
  var onCancel: (() -> Void)?
  var onChange: ((String) -> Void)?
  var onSubmit: ((String) -> Void)?
  var text: String { textField.text ?? "" }

  let textField = UITextField()
  private let capsule = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterial))
  private let cancelButton = UIButton(type: .system)
  private var cancelVisibleConstraint: NSLayoutConstraint!
  private var cancelHiddenConstraint: NSLayoutConstraint!
  static let height: CGFloat = 46

  init(textBasePointSize: CGFloat) {
    super.init(frame: .zero)
    capsule.layer.cornerRadius = Self.height / 2
    capsule.layer.cornerCurve = .continuous
    capsule.clipsToBounds = true
    capsule.layer.borderWidth = 1 / UIScreen.main.scale
    layer.shadowColor = UIColor.black.cgColor
    layer.shadowOpacity = 0.12
    layer.shadowRadius = 12
    layer.shadowOffset = CGSize(width: 0, height: 4)

    let icon = UIImageView(image: UIImage(systemName: "magnifyingglass"))
    icon.tintColor = .secondaryLabel
    icon.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 15, weight: .medium)
    icon.setContentHuggingPriority(.required, for: .horizontal)
    textField.placeholder = "搜索邮件"
    textField.font = AppTypography.font(basePointSize: textBasePointSize)
    textField.textColor = .label
    textField.clearButtonMode = .whileEditing
    textField.returnKeyType = .search
    textField.autocorrectionType = .no
    textField.autocapitalizationType = .none
    textField.delegate = self
    textField.accessibilityIdentifier = "probe-search-field"
    textField.addAction(UIAction { [weak self] _ in self?.notifyChange() }, for: .editingChanged)

    cancelButton.setTitle("取消", for: .normal)
    cancelButton.titleLabel?.font = AppTypography.font(basePointSize: 16, weight: .medium)
    cancelButton.tintColor = .label
    cancelButton.alpha = 0
    cancelButton.accessibilityIdentifier = "probe-search-cancel"
    cancelButton.setContentHuggingPriority(.required, for: .horizontal)
    cancelButton.setContentCompressionResistancePriority(.required, for: .horizontal)
    cancelButton.addAction(UIAction { [weak self] _ in self?.cancel() }, for: .touchUpInside)

    let row = UIStackView(arrangedSubviews: [icon, textField])
    row.alignment = .center
    row.spacing = 8
    row.translatesAutoresizingMaskIntoConstraints = false
    capsule.contentView.addSubview(row)
    [capsule, cancelButton].forEach {
      $0.translatesAutoresizingMaskIntoConstraints = false
      addSubview($0)
    }
    cancelVisibleConstraint = capsule.trailingAnchor.constraint(
      equalTo: cancelButton.leadingAnchor,
      constant: -12
    )
    cancelHiddenConstraint = capsule.trailingAnchor.constraint(equalTo: trailingAnchor)
    NSLayoutConstraint.activate([
      capsule.topAnchor.constraint(equalTo: topAnchor),
      capsule.bottomAnchor.constraint(equalTo: bottomAnchor),
      capsule.leadingAnchor.constraint(equalTo: leadingAnchor),
      capsule.heightAnchor.constraint(equalToConstant: Self.height),
      cancelHiddenConstraint,
      cancelButton.centerYAnchor.constraint(equalTo: capsule.centerYAnchor),
      cancelButton.trailingAnchor.constraint(equalTo: trailingAnchor),
      row.leadingAnchor.constraint(equalTo: capsule.contentView.leadingAnchor, constant: 16),
      row.trailingAnchor.constraint(equalTo: capsule.contentView.trailingAnchor, constant: -12),
      row.topAnchor.constraint(equalTo: capsule.contentView.topAnchor),
      row.bottomAnchor.constraint(equalTo: capsule.contentView.bottomAnchor),
    ])
    updateBorder()
  }

  required init?(coder _: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    updateBorder()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    layer.shadowPath = UIBezierPath(
      roundedRect: capsule.frame,
      cornerRadius: Self.height / 2
    ).cgPath
  }

  func cancel() {
    let hadText = !text.isEmpty
    textField.text = nil
    textField.resignFirstResponder()
    if hadText { notifyChange() }
    onCancel?()
  }

  func textFieldDidBeginEditing(_: UITextField) { setCancelVisible(true) }

  func textFieldDidEndEditing(_: UITextField) {
    setCancelVisible(!text.isEmpty)
  }

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    onSubmit?(text)
    textField.resignFirstResponder()
    return true
  }

  private func notifyChange() { onChange?(text) }

  private func setCancelVisible(_ visible: Bool) {
    guard cancelVisibleConstraint.isActive != visible else { return }
    cancelHiddenConstraint.isActive = !visible
    cancelVisibleConstraint.isActive = visible
    UIView.animate(
      withDuration: window == nil ? 0 : 0.25,
      delay: 0,
      options: [.beginFromCurrentState, .curveEaseOut]
    ) {
      self.cancelButton.alpha = visible ? 1 : 0
      self.layoutIfNeeded()
    }
  }

  private func updateBorder() {
    capsule.layer.borderColor = UIColor.separator.resolvedColor(with: traitCollection).cgColor
  }
}

@MainActor
final class SeekMailNavigationController: UINavigationController, UIAdaptivePresentationControllerDelegate {
  var onDismissed: (() -> Void)?
  private var didNotifyDismiss = false

  override func viewDidLoad() {
    super.viewDidLoad()
    presentationController?.delegate = self
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    if isBeingDismissed || parent == nil && presentingViewController == nil {
      notifyDismissIfNeeded()
    }
  }

  func presentationControllerDidDismiss(_: UIPresentationController) {
    notifyDismissIfNeeded()
  }

  func notifyDismissIfNeeded() {
    guard !didNotifyDismiss else { return }
    didNotifyDismiss = true
    onDismissed?()
  }
}
