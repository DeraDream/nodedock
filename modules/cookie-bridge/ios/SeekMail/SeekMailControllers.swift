//
//  SeekMailControllers.swift
//  CookieBridge (NodeDock)
//

import Foundation
import QuickLook
import SafariServices
import UIKit
import WebKit

//
//  SeekMailHomeViewController.swift
//  nodeseek
//


/// 邮箱入口：没有 Key 时显示绑定页，有 Key 时显示邮件页；Key 变化时自动切换。
/// 「我的」、侧边栏和底部栏都打开这一页。
final class SeekMailHomeViewController: UIViewController {
    private let keyStore: SeekMailAPIKeyStoring
    private let transport: SeekMailProvider<SeekMailAPI>.Transport?
    private var content: UIViewController?
    /// 当前邮件页用的 Key；更换 Key 后要用新 Key 重新加载。
    private var shownKey: String?
    /// Key 失效被清掉时，回到绑定页要说明原因。
    private var pendingBindMessage: String?
    private let selectionStore: SeekMailSelectionStore
    private let cache: SeekMailListCache?
    private let memoryCache: SeekMailMemoryCache?
    var onClose: (() -> Void)?

    /// transport 只在测试里替换，正常使用走 URLSession。
    init(keyStore: SeekMailAPIKeyStoring = SeekMailAPIKeyStore.shared,
         transport: SeekMailProvider<SeekMailAPI>.Transport? = nil,
         selectionStore: SeekMailSelectionStore = SeekMailSelectionStore(),
         cache: SeekMailListCache? = SeekMailListCache(),
         memoryCache: SeekMailMemoryCache? = .shared) {
        self.keyStore = keyStore
        self.transport = transport
        self.selectionStore = selectionStore
        self.cache = cache
        self.memoryCache = memoryCache
        super.init(nibName: nil, bundle: nil)
        title = SeekMailL10n.text("邮箱")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        if onClose != nil {
            navigationItem.leftBarButtonItem = UIBarButtonItem(
                title: SeekMailL10n.text("关闭"),
                primaryAction: UIAction { [weak self] _ in
                    self?.onClose?()
                }
            )
        }
        // 搜索框挂在导航栏上，结果直接显示在本页
        definesPresentationContext = true
        NotificationCenter.default.addObserver(
            self, selector: #selector(keyDidChange),
            name: SeekMailAPIKeyStore.didChangeNotification, object: nil
        )
        render()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        // 刚读过邮件，离开时让入口的未读数跟上
        if isMovingFromParent || navigationController?.isBeingDismissed == true {
            SeekMailUnreadMonitor.shared.check(force: true)
        }
    }

    @objc private func keyDidChange() {
        render()
    }

    private func render() {
        let key = keyStore.apiKey()
        if let key, content is SeekMailInboxViewController, key == shownKey { return }
        if key == nil, content is SeekMailBindViewController { return }

        shownKey = key
        let next: UIViewController
        if key != nil {
            let inbox = SeekMailInboxViewController(keyStore: keyStore, transport: transport,
                                                    selectionStore: selectionStore, cache: cache, memoryCache: memoryCache)
            inbox.onNavigationChange = { [weak self] in self?.configureNavigationItems(bound: true) }
            inbox.onOpenSettings = { [weak self] in self?.showSettings() }
            inbox.onUnauthorized = { [weak self] in
                self?.pendingBindMessage = SeekMailL10n.text("之前保存的 Key 已失效，请重新粘贴")
                self?.keyStore.clear()
            }
            next = inbox
        } else {
            let bind = SeekMailBindViewController(keyStore: keyStore)
            bind.initialErrorMessage = pendingBindMessage
            pendingBindMessage = nil
            next = bind
        }
        replaceContent(with: next)
        configureNavigationItems(bound: key != nil)
    }

    private func replaceContent(with next: UIViewController) {
        if let content {
            content.willMove(toParent: nil)
            content.view.removeFromSuperview()
            content.removeFromParent()
        }
        addChild(next)
        next.view.frame = view.bounds
        next.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(next.view)
        next.didMove(toParent: self)
        content = next
    }

    private weak var navigationInbox: SeekMailInboxViewController?
    private var navigationCanCompose: Bool?

    private func configureNavigationItems(bound: Bool) {
        let inbox = content as? SeekMailInboxViewController
        let canCompose = inbox?.model.canCompose
        // 未读数变化不影响导航操作，复用按钮以免系统重复过渡。
        if bound, let inbox, navigationInbox === inbox, navigationCanCompose == canCompose { return }
        navigationInbox = bound ? inbox : nil
        navigationCanCompose = bound ? canCompose : nil
        guard bound else {
            navigationItem.rightBarButtonItems = []
            return
        }
        // 设置入口在邮箱标签行，导航栏保留搜索和写信
        var items: [UIBarButtonItem] = []
        if let inbox = content as? SeekMailInboxViewController, inbox.model.canCompose {
            let compose = UIBarButtonItem(image: UIImage(systemName: "square.and.pencil"), primaryAction: UIAction { [weak inbox] _ in
                inbox?.presentCompose()
            })
            compose.accessibilityLabel = SeekMailL10n.text("写信")
            compose.accessibilityIdentifier = "seek-mail-compose"
            items.append(compose)
        }
        if let inbox = content as? SeekMailInboxViewController {
            let search = UIBarButtonItem(image: UIImage(systemName: "magnifyingglass"), primaryAction: UIAction { [weak inbox] _ in
                inbox?.showSearch()
            })
            search.accessibilityLabel = NSLocalizedString("搜索", tableName: "Search", comment: "")
            search.accessibilityIdentifier = "seek-mail-search-button"
            items.append(search)
        }
        navigationItem.rightBarButtonItems = items
    }

    private func showSettings() {
        guard let inbox = content as? SeekMailInboxViewController else { return }
        let actions = SeekMailSettingsViewController.Actions(
            makeCreateMailbox: { [weak inbox] onCreated in
                inbox?.makeCreateMailboxController(onCreated: onCreated) ?? UIViewController()
            },
            replaceKey: { [weak self] in self?.showReplaceKey() },
            removeKey: { [weak self] in self?.removeKey() }
        )
        let settings = SeekMailSettingsViewController(selectionStore: selectionStore, provider: inbox.model.provider, actions: actions)
        navigationController?.pushViewController(settings, animated: true)
    }

    /// 新 Key 验证通过才替换旧 Key，验证失败时旧 Key 继续可用。
    private func showReplaceKey() {
        let bind = SeekMailBindViewController(keyStore: keyStore, onBound: { [weak self] _ in
            guard let self else { return }
            navigationController?.popToViewController(self.navigationAnchor, animated: true)
        })
        bind.title = SeekMailL10n.text("更换 API Key")
        navigationController?.pushViewController(bind, animated: true)
    }

    /// 作为 Tab 根页面时，导航栈里的是外层 MainTabBarController。
    private var navigationAnchor: UIViewController {
        self
    }

    /// 设置页确认后调用：记住的邮箱属于旧账号，一起清掉，再回到邮箱页显示绑定页。
    private func removeKey() {
        navigationController?.popToViewController(navigationAnchor, animated: true)
        selectionStore.clear()
        cache?.clear()
        memoryCache?.clear()
        keyStore.clear()
    }
}

//
//  SeekMailBindViewController.swift
//  nodeseek
//


enum SeekMailLinks {
    static let developerConsole = URL(string: "https://seek.li/manage/developer")!
    static let manage = URL(string: "https://seek.li/manage")!
}

/// 绑定 seek.li API Key：粘贴后先请求一次邮箱列表验证，成功才写入钥匙串。
final class SeekMailBindViewController: UIViewController, UITextFieldDelegate {
    private var keyboardDismissCoordinator: KeyboardDismissCoordinator?
    typealias Verifier = @MainActor (String) async throws -> [SeekMailbox]

    private let keyStore: SeekMailAPIKeyStoring
    private let verify: Verifier
    private let onBound: @MainActor ([SeekMailbox]) -> Void
    private var verifyTask: Task<Void, Never>?
    /// 进入页面时就显示的提示，例如旧 Key 已失效。
    var initialErrorMessage: String?

    private let scrollView = UIScrollView()
    private let contentStack = UIStackView()
    private let keyField = UITextField()
    private let errorLabel = UILabel()
    private let bottomStack = UIStackView()

    private lazy var saveButton: UIButton = {
        var configuration = UIButton.Configuration.filled()
        configuration.title = SeekMailL10n.text("验证并保存")
        configuration.cornerStyle = .capsule
        configuration.baseBackgroundColor = .label
        configuration.baseForegroundColor = .systemBackground
        configuration.buttonSize = .large
        configuration.setTitleFont(AppTypography.font(.body))
        let button = UIButton(configuration: configuration)
        button.accessibilityIdentifier = "seek-mail-bind-save"
        button.configurationUpdateHandler = { [weak self] button in
            let verifying = self?.verifyTask != nil
            button.configuration?.showsActivityIndicator = verifying
            button.configuration?.title = verifying ? SeekMailL10n.text("正在验证") : SeekMailL10n.text("验证并保存")
        }
        button.addAction(UIAction { [weak self] _ in self?.saveTapped() }, for: .touchUpInside)
        return button
    }()

    init(
        keyStore: SeekMailAPIKeyStoring = SeekMailAPIKeyStore.shared,
        verify: Verifier? = nil,
        onBound: @escaping @MainActor ([SeekMailbox]) -> Void = { _ in }
    ) {
        self.keyStore = keyStore
        self.verify = verify ?? { key in
            try await SeekMailProvider<SeekMailAPI>(apiKey: { key }).mailboxes()
        }
        self.onBound = onBound
        super.init(nibName: nil, bundle: nil)
        title = SeekMailL10n.text("邮箱")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit { verifyTask?.cancel() }

    override func viewDidLoad() {
        super.viewDidLoad()
        keyboardDismissCoordinator = KeyboardDismissCoordinator(rootView: view, backgrounds: [view, scrollView, contentStack])
        view.backgroundColor = .systemGroupedBackground
        setupContent()
        setupBottomBar()
        showError(initialErrorMessage)
        updateSaveButton()
    }

    // MARK: - 布局

    private func setupContent() {
        scrollView.alwaysBounceVertical = true
        scrollView.keyboardDismissMode = .interactive
        scrollView.translatesAutoresizingMaskIntoConstraints = false
        contentStack.axis = .vertical
        contentStack.alignment = .fill
        contentStack.spacing = 8
        contentStack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(scrollView)
        scrollView.addSubview(contentStack)

        let iconView = UIImageView(image: UIImage(systemName: "envelope"))
        iconView.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 28, weight: .medium)
        iconView.tintColor = .systemBackground
        iconView.contentMode = .center
        let iconTile = UIView()
        iconTile.backgroundColor = .label
        iconTile.layer.cornerRadius = 16
        iconTile.layer.cornerCurve = .continuous
        iconTile.translatesAutoresizingMaskIntoConstraints = false
        iconView.translatesAutoresizingMaskIntoConstraints = false
        iconTile.addSubview(iconView)
        let iconRow = UIView()
        iconRow.addSubview(iconTile)
        NSLayoutConstraint.activate([
            iconTile.leadingAnchor.constraint(equalTo: iconRow.leadingAnchor, constant: 4),
            iconTile.topAnchor.constraint(equalTo: iconRow.topAnchor),
            iconTile.bottomAnchor.constraint(equalTo: iconRow.bottomAnchor),
            iconTile.widthAnchor.constraint(equalToConstant: 60),
            iconTile.heightAnchor.constraint(equalToConstant: 60),
            iconView.centerXAnchor.constraint(equalTo: iconTile.centerXAnchor),
            iconView.centerYAnchor.constraint(equalTo: iconTile.centerYAnchor)
        ])

        let titleLabel = UILabel()
        titleLabel.text = SeekMailL10n.text("连接 seek.li 邮箱")
        titleLabel.font = AppTypography.font(basePointSize: 26, weight: .heavy)
        titleLabel.numberOfLines = 0

        let descLabel = UILabel()
        descLabel.text = SeekMailL10n.text("用 seek.li 控制台里创建的 API Key 在 App 里收发邮件、看验证码。Key 只保存在本机钥匙串。")
        descLabel.font = AppTypography.font(.subheadline)
        descLabel.textColor = .secondaryLabel
        descLabel.numberOfLines = 0

        // 实测 OpenAPI 的已发送列表为空、按发信 id 也查不到，提前说明免得用户以为是 bug
        let sentNoteLabel = UILabel()
        sentNoteLabel.text = SeekMailL10n.text("目前 seek.li 接口查不到已发送的邮件，App 里只能收信和写信，看不到发件记录。")
        sentNoteLabel.font = AppTypography.font(.footnote)
        sentNoteLabel.textColor = .secondaryLabel
        sentNoteLabel.numberOfLines = 0
        sentNoteLabel.accessibilityIdentifier = "seek-mail-bind-sent-note"

        let fieldHeader = Self.makeSectionHeader("API KEY")

        keyField.placeholder = "sk_live_…"
        keyField.font = AppTypography.monospacedFont(basePointSize: 15)
        keyField.autocapitalizationType = .none
        keyField.autocorrectionType = .no
        keyField.spellCheckingType = .no
        keyField.smartQuotesType = .no
        keyField.returnKeyType = .done
        keyField.clearButtonMode = .whileEditing
        keyField.delegate = self
        keyField.accessibilityIdentifier = "seek-mail-bind-key-field"
        keyField.addAction(UIAction { [weak self] _ in self?.keyDidChange() }, for: .editingChanged)

        var pasteConfiguration = UIButton.Configuration.gray()
        pasteConfiguration.title = SeekMailL10n.text("粘贴")
        pasteConfiguration.cornerStyle = .capsule
        pasteConfiguration.baseForegroundColor = .label
        pasteConfiguration.buttonSize = .small
        pasteConfiguration.setTitleFont(AppTypography.font(.subheadline))
        let pasteButton = UIButton(configuration: pasteConfiguration)
        pasteButton.accessibilityIdentifier = "seek-mail-bind-paste"
        pasteButton.addAction(UIAction { [weak self] _ in self?.pasteTapped() }, for: .touchUpInside)
        pasteButton.setContentHuggingPriority(.required, for: .horizontal)
        // Key 有七十多个字符，输入框要让位，不能把「粘贴」挤出卡片
        pasteButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        keyField.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

        let fieldRow = UIStackView(arrangedSubviews: [keyField, pasteButton])
        fieldRow.spacing = 10
        fieldRow.alignment = .center
        let fieldCard = Self.makeCard(containing: fieldRow, insets: UIEdgeInsets(top: 10, left: 14, bottom: 10, right: 10))
        fieldRow.heightAnchor.constraint(greaterThanOrEqualToConstant: 36).isActive = true

        errorLabel.font = AppTypography.font(.footnote)
        errorLabel.textColor = .systemRed
        errorLabel.numberOfLines = 0
        errorLabel.isHidden = true
        errorLabel.accessibilityIdentifier = "seek-mail-bind-error"

        let helpButton = Self.makeDisclosureButton(title: SeekMailL10n.text("如何获取 Key、需要哪些权限"), symbolName: "key")
        helpButton.accessibilityIdentifier = "seek-mail-bind-help"
        helpButton.addAction(UIAction { [weak self] _ in self?.showHelp() }, for: .touchUpInside)
        let helpCard = Self.makeCard(containing: helpButton, insets: .zero)

        [iconRow, titleLabel, descLabel, sentNoteLabel, fieldHeader, fieldCard, errorLabel, helpCard].forEach(contentStack.addArrangedSubview)
        contentStack.setCustomSpacing(16, after: iconRow)
        contentStack.setCustomSpacing(6, after: titleLabel)
        contentStack.setCustomSpacing(6, after: descLabel)
        contentStack.setCustomSpacing(24, after: sentNoteLabel)
        contentStack.setCustomSpacing(6, after: fieldHeader)
        contentStack.setCustomSpacing(12, after: fieldCard)
        contentStack.setCustomSpacing(12, after: errorLabel)

        NSLayoutConstraint.activate([
            scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scrollView.topAnchor.constraint(equalTo: view.topAnchor),
            contentStack.leadingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.leadingAnchor, constant: 20),
            contentStack.trailingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.trailingAnchor, constant: -20),
            contentStack.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor, constant: 12),
            contentStack.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor, constant: -24)
        ])
    }

    private func setupBottomBar() {
        var linkConfiguration = UIButton.Configuration.plain()
        linkConfiguration.title = SeekMailL10n.text("去 seek.li 创建 Key")
        linkConfiguration.image = UIImage(systemName: "arrow.up.right")
        linkConfiguration.imagePlacement = .trailing
        linkConfiguration.imagePadding = 4
        linkConfiguration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold)
        linkConfiguration.baseForegroundColor = .label
        linkConfiguration.setTitleFont(AppTypography.font(.body))
        let linkButton = UIButton(configuration: linkConfiguration)
        linkButton.accessibilityIdentifier = "seek-mail-bind-open-console"
        linkButton.addAction(UIAction { [weak self] _ in self?.openConsole() }, for: .touchUpInside)

        bottomStack.axis = .vertical
        bottomStack.spacing = 6
        bottomStack.translatesAutoresizingMaskIntoConstraints = false
        bottomStack.addArrangedSubview(saveButton)
        bottomStack.addArrangedSubview(linkButton)
        view.addSubview(bottomStack)

        NSLayoutConstraint.activate([
            bottomStack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            bottomStack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            // 键盘弹出时按钮跟着上移，不会被挡住
            bottomStack.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor, constant: -8),
            bottomStack.bottomAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8),
            scrollView.bottomAnchor.constraint(equalTo: bottomStack.topAnchor, constant: -8)
        ])
        let preferredBottom = bottomStack.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8)
        preferredBottom.priority = .defaultHigh
        preferredBottom.isActive = true
    }

    // MARK: - 交互

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        saveTapped()
        return true
    }

    private var normalizedKey: String {
        SeekMailAPIKeyStore.normalized(keyField.text ?? "")
    }

    private func keyDidChange() {
        showError(nil)
        updateSaveButton()
    }

    private func pasteTapped() {
        guard let text = UIPasteboard.general.string else { return }
        applyPasted(text)
    }

    /// 粘贴的内容像 Key 就直接验证保存，省掉再点一次按钮；不像的只填进去，让用户自己检查。
    func applyPasted(_ text: String) {
        keyField.text = SeekMailAPIKeyStore.normalized(text)
        keyDidChange()
        if normalizedKey.hasPrefix("sk_") { saveTapped() }
    }

    private func updateSaveButton() {
        saveButton.isEnabled = normalizedKey.isEmpty == false && verifyTask == nil
        saveButton.setNeedsUpdateConfiguration()
    }

    private func showError(_ message: String?) {
        errorLabel.text = message
        errorLabel.isHidden = message == nil
    }

    private func saveTapped() {
        let key = normalizedKey
        guard key.isEmpty == false, verifyTask == nil else { return }
        keyField.resignFirstResponder()
        showError(nil)
        verifyTask = Task { [weak self] in
            guard let self else { return }
            do {
                let mailboxes = try await verify(key)
                verifyTask = nil
                guard keyStore.save(apiKey: key) else {
                    showError(SeekMailL10n.text("Key 有效，但没能保存到本机钥匙串，请重试"))
                    updateSaveButton()
                    return
                }
                onBound(mailboxes)
            } catch is CancellationError {
                verifyTask = nil
            } catch {
                verifyTask = nil
                showError(Self.message(for: error))
            }
            updateSaveButton()
        }
        updateSaveButton()
    }

    static func message(for error: Error) -> String {
        switch error as? SeekMailError {
        case .unauthorized?: return SeekMailL10n.text("Key 无效或已失效，请检查后重新粘贴")
        case let mailError?: return mailError.userMessage
        case nil: return SeekMailL10n.text("验证失败，请稍后重试")
        }
    }

    private func showHelp() {
        navigationController?.pushViewController(SeekMailKeyHelpViewController(), animated: true)
    }

    private func openConsole() {
        // 用系统浏览器：控制台需要登录，Safari 里通常已有登录态，也方便复制 Key 后切回来
        UIApplication.shared.open(SeekMailLinks.developerConsole)
    }

    // MARK: - 小组件

    private static func makeSectionHeader(_ text: String) -> UILabel {
        let label = UILabel()
        label.text = text
        label.font = AppTypography.font(.footnote)
        label.textColor = .secondaryLabel
        return label
    }

    private static func makeCard(containing content: UIView, insets: UIEdgeInsets) -> UIView {
        let card = UIView()
        card.backgroundColor = .secondarySystemGroupedBackground
        card.layer.cornerRadius = 14
        card.layer.cornerCurve = .continuous
        content.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(content)
        NSLayoutConstraint.activate([
            content.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: insets.left),
            content.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -insets.right),
            content.topAnchor.constraint(equalTo: card.topAnchor, constant: insets.top),
            content.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -insets.bottom)
        ])
        return card
    }

    /// 按钮默认标题字号是系统默认档的固定值，换成对应样式的 App 字号。
    private static func makeDisclosureButton(title: String, symbolName: String) -> UIButton {
        var configuration = UIButton.Configuration.plain()
        configuration.title = title
        configuration.image = UIImage(systemName: symbolName)
        configuration.imagePadding = 10
        configuration.baseForegroundColor = .label
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 14, bottom: 14, trailing: 36)
        configuration.setTitleFont(AppTypography.font(.body))
        let button = UIButton(configuration: configuration)
        button.contentHorizontalAlignment = .leading
        let chevron = UIImageView(image: UIImage(systemName: "chevron.right"))
        chevron.tintColor = .tertiaryLabel
        chevron.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 13, weight: .semibold)
        chevron.translatesAutoresizingMaskIntoConstraints = false
        chevron.isUserInteractionEnabled = false
        button.addSubview(chevron)
        NSLayoutConstraint.activate([
            chevron.trailingAnchor.constraint(equalTo: button.trailingAnchor, constant: -14),
            chevron.centerYAnchor.constraint(equalTo: button.centerYAnchor)
        ])
        return button
    }
}

/// 获取 Key 的步骤和需要勾选的权限，从绑定页推入。
final class SeekMailKeyHelpViewController: UITableViewController {
    private struct Scope {
        let title: String
        let scope: String
        let required: Bool
    }

    private let steps = [
        SeekMailL10n.text("登录 seek.li 控制台"),
        SeekMailL10n.text("进入「开发者」，新建 API Key"),
        SeekMailL10n.text("按下方勾选权限后创建，复制 sk_live_ 开头的 Key"),
        SeekMailL10n.text("回到 App 粘贴并保存")
    ]

    private let scopes = [
        Scope(title: SeekMailL10n.text("读取邮箱"), scope: "mailbox:read", required: true),
        Scope(title: SeekMailL10n.text("读取邮件"), scope: "mail:read", required: true),
        Scope(title: SeekMailL10n.text("已读、星标、移动、删除"), scope: "mail:manage", required: true),
        Scope(title: SeekMailL10n.text("下载附件"), scope: "attachment:read", required: true),
        Scope(title: SeekMailL10n.text("读取文件夹"), scope: "folder:read", required: true),
        Scope(title: SeekMailL10n.text("查看存储用量"), scope: "storage:read", required: true),
        Scope(title: SeekMailL10n.text("写信和回复（可选，只有 seek.li 地址能发信）"), scope: "mail:send", required: false),
        Scope(title: SeekMailL10n.text("新建邮箱（可选）"), scope: "mailbox:write", required: false)
    ]

    init() {
        super.init(style: .insetGrouped)
        title = SeekMailL10n.text("获取 API Key")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func numberOfSections(in tableView: UITableView) -> Int { 3 }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        switch section {
        case 0: return steps.count
        case 1: return scopes.count
        default: return 1
        }
    }

    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        switch section {
        case 0: return SeekMailL10n.text("步骤")
        case 1: return SeekMailL10n.text("需要勾选的权限")
        default: return nil
        }
    }

    override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
        section == 1 ? SeekMailL10n.text("不需要勾选全部权限。少勾的权限对应功能会提示无法使用，例如不勾 mail:send 只是不能写信；可随时在 seek.li 重新创建 Key。") : nil
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = makeCell(tableView, at: indexPath)
        AppTypography.applyTextSize(to: cell)
        return cell
    }

    private func makeCell(_ tableView: UITableView, at indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .value1, reuseIdentifier: nil)
        var content = UIListContentConfiguration.valueCell()
        switch indexPath.section {
        case 0:
            content = .cell()
            content.text = steps[indexPath.row]
            content.image = UIImage(systemName: "\(indexPath.row + 1).circle")
            content.imageProperties.tintColor = .label
            cell.selectionStyle = .none
        case 1:
            let scope = scopes[indexPath.row]
            content.text = scope.title
            content.secondaryText = scope.scope
            content.secondaryTextProperties.font = AppTypography.monospacedFont(basePointSize: 13)
            content.image = UIImage(systemName: scope.required ? "checkmark.circle.fill" : "circle")
            content.imageProperties.tintColor = scope.required ? .label : .tertiaryLabel
            content.textProperties.color = scope.required ? .label : .secondaryLabel
            cell.selectionStyle = .none
        default:
            content = .cell()
            content.text = SeekMailL10n.text("打开 seek.li 开发者页面")
            content.textProperties.color = .label
            content.textProperties.font = AppTypography.font(.headline)
            content.image = UIImage(systemName: "safari")
            content.imageProperties.tintColor = .label
            cell.accessoryType = .disclosureIndicator
        }
        cell.contentConfiguration = content
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard indexPath.section == 2 else { return }
        UIApplication.shared.open(SeekMailLinks.developerConsole)
    }
}

//
//  SeekMailInboxViewController.swift
//  nodeseek
//


/// 已绑定时的邮件列表。顶部平铺邮箱标签，搜索框由导航栏入口展开。
final class SeekMailInboxViewController: UIViewController, TableStateBackgroundPresenting {
    private(set) var keyboardDismissCoordinator: KeyboardDismissCoordinator?
    let model: SeekMailInboxModel
    /// 401 时回调，由入口页清掉 Key 并回到绑定页。
    var onUnauthorized: (() -> Void)?
    /// 邮箱列表变化后（例如能否写信），入口页要重新同步导航栏。
    var onNavigationChange: (() -> Void)?
    /// 邮箱标签行的设置按钮，由入口页推入设置页。
    var onOpenSettings: (() -> Void)?

    /// 不用系统 searchController：iOS 26 会把它放到底部并占用导航栈的底部安全区，返回时底部 Tab 会跳一下。
    let searchBar = ProbeSearchBarView(textBasePointSize: 16)
    private let searchContainer = UIView()

    let tableView = UITableView(frame: .zero, style: .plain)
    private let mailboxTags = SeekMailMailboxTagsView()
    private let folderTabs = SeekMailFolderTabsView()
    private let noticeLabel = UILabel()
    private let noticeBar = UIView()
    private let undoToast = SeekMailUndoToast()
    private var noticeTimer: Timer?
    private var lastDeletedID: Int64?
    private var autoRefreshTimer: Timer?
    /// 正在统计未读、等待确认时隐藏「全部已读」，避免重复点击。
    private var isPreparingMarkAll = false {
        didSet { updateMarkAllButton() }
    }
    /// 悬浮在键盘或底部安全区上方，不占列表高度。
    let progressBar = SeekMailProgressBar()
    private lazy var markJob: SeekMailMarkAllReadJob = {
        let job = SeekMailMarkAllReadJob(provider: model.provider)
        job.onChange = { [weak self] state in self?.renderMarkJob(state) }
        job.onMarked = { [weak self] mail in self?.model.applyMarkedRead(id: mail.id, mailboxID: mail.mailboxId) }
        return job
    }()

    private enum Section: Int, CaseIterable { case code, mails }
    // 行数与 cell 使用同一刷新快照，避免验证码在两次回调之间过期。
    private var renderedCodeMail: SeekMail?
    private let now: () -> Date

    init(keyStore: SeekMailAPIKeyStoring,
         transport: SeekMailProvider<SeekMailAPI>.Transport? = nil,
         selectionStore: SeekMailSelectionStore = SeekMailSelectionStore(),
         deleteDelay: TimeInterval = 4,
         cache: SeekMailListCache? = nil,
         memoryCache: SeekMailMemoryCache? = nil,
         now: @escaping () -> Date = Date.init) {
        self.now = now
        let provider: SeekMailProvider<SeekMailAPI>
        if let transport {
            provider = SeekMailProvider(apiKey: { [keyStore] in keyStore.apiKey() }, transport: transport)
        } else {
            provider = SeekMailProvider(apiKey: { [keyStore] in keyStore.apiKey() })
        }
        model = SeekMailInboxModel(provider: provider, selectionStore: selectionStore, deleteDelay: deleteDelay,
                                   cache: cache, cacheKey: { [keyStore] in keyStore.apiKey() },
                                   memoryCache: memoryCache)
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit {
        noticeTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        keyboardDismissCoordinator = KeyboardDismissCoordinator(rootView: view, backgrounds: [view, tableView])
        view.backgroundColor = .systemBackground
        setupLayout()
        model.onChange = { [weak self] in
            guard let self else { return }
            if let total = model.unreadTotal {
                SeekMailUnreadMonitor.shared.applyCounts(SeekMailUnreadCounts(byMailbox: model.unreadByMailbox, total: total))
            }
            render()
        }
        model.onUnauthorized = { [weak self] in self?.onUnauthorized?() }
        model.onMessage = { [weak self] message in self?.undoToast.showMessage(message, in: self?.view) }
        folderTabs.onSelect = { [weak self] scope in self?.model.selectScope(scope) }
        folderTabs.onMarkAllRead = { [weak self] in self?.markAllRead() }
        mailboxTags.onSelect = { [weak self] id in self?.model.selectMailbox(id) }
        mailboxTags.onToggle = { [weak self] expanded in self?.model.selectionStore.tagsExpanded = expanded }
        mailboxTags.onCopyAddress = { [weak self] address in self?.copyAddress(address) }
        mailboxTags.onSettings = { [weak self] in self?.onOpenSettings?() }
        NotificationCenter.default.addObserver(
            self, selector: #selector(appDidBecomeActive),
            name: UIApplication.didBecomeActiveNotification, object: nil
        )
        NotificationCenter.default.addObserver(
            self, selector: #selector(unreadCountsDidChange(_:)),
            name: SeekMailUnreadMonitor.didChangeNotification, object: nil
        )
        NotificationCenter.default.addObserver(
            self, selector: #selector(appWillResignActive),
            name: UIApplication.willResignActiveNotification, object: nil
        )
        NotificationCenter.default.addObserver(
            self, selector: #selector(textSizeDidChange),
            name: AppTextSizeSettings.didChangeNotification, object: nil
        )
        NotificationCenter.default.addObserver(
            self, selector: #selector(newMailArrived),
            name: SeekMailUnreadMonitor.newMailNotification, object: nil
        )
        render()
        model.start()
    }

    /// 调整「字体大小」后重设字体；单元格、标签和文件夹 tab 都在刷新时按当前字号配置。
    @objc private func textSizeDidChange() {
        noticeLabel.font = SeekMailFont.of(.footnote)
        undoToast.refreshFonts()
        render()
        mailboxTags.setNeedsLayout()
    }

    /// 回到前台检查到的未读数直接用在标签上，不再单独请求。
    @objc private func unreadCountsDidChange(_ notification: Notification) {
        guard let counts = (notification.object as? SeekMailUnreadMonitor)?.latestCounts else { return }
        model.applyUnreadCounts(counts)
    }

    /// 回到前台时发现新邮件，列表正停在这里就直接刷新。
    @objc private func newMailArrived() {
        guard model.phase == .loaded, model.isSearching == false else { return }
        model.reload()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        startAutoRefresh()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        stopAutoRefresh()
        // 推入详情页不算离开列表，只有真正离开才立即提交删除
        if isMovingFromParent || parent?.isMovingFromParent == true || navigationController?.isBeingDismissed == true {
            // 离开邮箱就停止逐封标已读，已处理的保留
            markJob.stop()
            model.commitPendingDeletes()
        }
    }

    @objc private func appWillResignActive() {
        model.commitPendingDeletes()
        undoToast.dismiss()
        stopAutoRefresh()
    }

    @objc private func appDidBecomeActive() {
        guard viewIfLoaded?.window != nil else { return }
        startAutoRefresh()
    }

    // MARK: - 自动刷新

    /// 只在列表显示且 App 在前台时计时；离开列表、进详情、切到后台都会停。
    private func startAutoRefresh() {
        stopAutoRefresh()
        let seconds = model.selectionStore.autoRefreshSeconds
        guard seconds > 0 else { return }
        autoRefreshTimer = Timer.scheduledTimer(withTimeInterval: TimeInterval(seconds), repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                // 逐封标已读时额度留给它，不自动刷新
                // 弹出新建邮箱等页面时不刷新，把额度留给用户正在做的事
                guard let self, self.markJob.isActive == false, self.presentedViewController == nil else { return }
                self.model.autoRefresh()
            }
        }
    }

    private func stopAutoRefresh() {
        autoRefreshTimer?.invalidate()
        autoRefreshTimer = nil
    }

    // MARK: - 全部标为已读

    /// 先只取未读 ID 算出数量，确认时写清楚要逐封处理、大概多久，避免用户以为卡住。
    private func markAllRead() {
        guard markJob.isActive == false, isPreparingMarkAll == false else { return }
        isPreparingMarkAll = true
        let mailboxID = model.selectedMailboxID
        let scopeTitle = model.selectionTitle
        progressBar.show(text: SeekMailL10n.text("正在统计未读…"), progress: nil)
        Task { [weak self] in
            guard let self else { return }
            do {
                let result = try await markJob.collect(mailboxID: mailboxID)
                progressBar.hide()
                guard result.mails.isEmpty == false else {
                    isPreparingMarkAll = false
                    undoToast.showMessage(SeekMailL10n.text("没有未读邮件"), in: view)
                    model.refreshUnreadCounts()
                    return
                }
                confirmMarkAllRead(result.mails, hasMore: result.total > result.mails.count, scopeTitle: scopeTitle)
            } catch {
                isPreparingMarkAll = false
                progressBar.hide()
                undoToast.showMessage((error as? SeekMailError)?.userMessage ?? SeekMailL10n.text("加载失败，请稍后重试"), in: view)
            }
        }
    }

    private func confirmMarkAllRead(_ mails: [SeekUnreadMail], hasMore: Bool, scopeTitle: String) {
        let seconds = SeekMailMarkAllReadJob.estimatedSeconds(count: mails.count)
        let duration = seconds < 60
            ? SeekMailL10n.format("%@ 秒", String(max(seconds, 1)))
            : SeekMailL10n.format("%@ 分钟", String(Int((Double(seconds) / 60).rounded(.up))))
        var lines = [
            SeekMailL10n.format("将把 %@ 的 %@ 封未读标为已读（不含垃圾邮件和回收站）。", scopeTitle, String(mails.count)),
            SeekMailL10n.format("seek.li 没有批量接口，会逐封处理，约 %@，期间可继续看邮件。", duration)
        ]
        if hasMore {
            lines.append(SeekMailL10n.format("超过 %@ 封，本次先处理 %@ 封，之后可再执行一次。",
                                             String(SeekMailMarkAllReadJob.maxPerRun), String(mails.count)))
        }
        let alert = UIAlertController(title: SeekMailL10n.text("全部标为已读"), message: lines.joined(separator: "\n"), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: SeekMailL10n.text("取消"), style: .cancel) { [weak self] _ in
            self?.isPreparingMarkAll = false
        })
        alert.addAction(UIAlertAction(title: SeekMailL10n.text("开始"), style: .default) { [weak self] _ in
            self?.markJob.start(mails)
            self?.isPreparingMarkAll = false
        })
        present(alert, animated: true)
    }

    private func renderMarkJob(_ state: SeekMailMarkAllReadJob.State) {
        switch state {
        case .idle:
            progressBar.hide()
        case .running(let done, let total):
            progressBar.show(text: SeekMailL10n.format("正在标为已读 %@/%@", String(done), String(total)),
                             progress: Float(done) / Float(max(total, 1)),
                             actionTitle: SeekMailL10n.text("停止")) { [weak self] in self?.markJob.stop() }
        case .waiting(let until, let done, let total):
            let seconds = max(Int(until.timeIntervalSinceNow.rounded(.up)), 1)
            progressBar.show(text: SeekMailL10n.format("额度用完，约 %@ 秒后继续 · %@/%@", String(seconds), String(done), String(total)),
                             progress: Float(done) / Float(max(total, 1)),
                             actionTitle: SeekMailL10n.text("停止")) { [weak self] in self?.markJob.stop() }
        case .finished(let succeeded, let failed):
            model.refreshUnreadCounts()
            if failed == 0 {
                progressBar.hide()
                undoToast.showMessage(SeekMailL10n.format("已标为已读 %@ 封", String(succeeded)), in: view)
            } else {
                progressBar.show(text: SeekMailL10n.format("%@ 封成功，%@ 封失败", String(succeeded), String(failed)), progress: nil,
                                 actionTitle: SeekMailL10n.text("重试")) { [weak self] in self?.markJob.retryFailed() }
            }
        case .stopped(let done, let total):
            progressBar.hide()
            model.refreshUnreadCounts()
            if viewIfLoaded?.window != nil {
                undoToast.showMessage(SeekMailL10n.format("已停止，已处理 %@/%@", String(done), String(total)), in: view)
            }
        }
        updateMarkAllButton()
        onNavigationChange?()
    }

    /// 设置页弹出新建邮箱；创建后更新标签并复制地址，提示由设置页显示。
    func makeCreateMailboxController(onCreated: @escaping (SeekMailbox) -> Void) -> UIViewController {
        let create = SeekMailCreateMailboxViewController(provider: model.provider) { [weak self] mailbox in
            guard let self else { return }
            model.addCreatedMailbox(mailbox)
            UIPasteboard.general.string = mailbox.address
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            onNavigationChange?()
            onCreated(mailbox)
        }
        let navigation = UINavigationController(rootViewController: create)
        if let sheet = navigation.sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.prefersGrabberVisible = true
        }
        return navigation
    }

    private func copyAddress(_ address: String) {
        UIPasteboard.general.string = address
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        undoToast.showMessage(SeekMailL10n.format("已复制 %@", address), in: view)
    }

    // MARK: - 布局

    private func setupLayout() {
        folderTabs.translatesAutoresizingMaskIntoConstraints = false

        noticeLabel.font = SeekMailFont.of(.footnote)
        noticeLabel.textColor = .secondaryLabel
        noticeLabel.numberOfLines = 0
        noticeLabel.textAlignment = .center
        noticeLabel.accessibilityIdentifier = "seek-mail-notice"
        noticeLabel.translatesAutoresizingMaskIntoConstraints = false
        noticeBar.backgroundColor = .secondarySystemBackground
        noticeBar.addSubview(noticeLabel)

        tableView.dataSource = self
        tableView.delegate = self
        tableView.estimatedRowHeight = 76
        tableView.rowHeight = UITableView.automaticDimension
        tableView.register(SeekMailCell.self, forCellReuseIdentifier: SeekMailCell.reuseIdentifier)
        tableView.register(SeekMailSkeletonCell.self, forCellReuseIdentifier: SeekMailSkeletonCell.reuseIdentifier)
        tableView.register(SeekMailCodeCell.self, forCellReuseIdentifier: SeekMailCodeCell.reuseIdentifier)
        tableView.accessibilityIdentifier = "seek-mail-list"
        tableView.keyboardDismissMode = .onDrag
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak self] _ in
            self?.model.reload()
            self?.model.refreshUnreadCounts()
        }, for: .valueChanged)
        tableView.refreshControl = refresh

        let stack = UIStackView(arrangedSubviews: [searchContainer, mailboxTags, folderTabs, noticeBar, tableView])
        stack.axis = .vertical
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            stack.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            folderTabs.heightAnchor.constraint(equalToConstant: 44),
            noticeLabel.leadingAnchor.constraint(equalTo: noticeBar.layoutMarginsGuide.leadingAnchor),
            noticeLabel.trailingAnchor.constraint(equalTo: noticeBar.layoutMarginsGuide.trailingAnchor),
            noticeLabel.topAnchor.constraint(equalTo: noticeBar.topAnchor, constant: 7),
            noticeLabel.bottomAnchor.constraint(equalTo: noticeBar.bottomAnchor, constant: -7)
        ])
        configureSearch()
        undoToast.onUndo = { [weak self] in
            guard let self, let id = lastDeletedID else { return }
            model.undoDelete(id)
            lastDeletedID = nil
        }
    }

    /// 搜索要请求接口，所以点键盘「搜索」才发；清空或取消时立即回到普通列表。
    func showSearch() {
        loadViewIfNeeded()
        searchContainer.isHidden = false
        view.layoutIfNeeded()
        searchBar.textField.becomeFirstResponder()
    }

    private func configureSearch() {
        searchBar.textField.accessibilityIdentifier = "seek-mail-search"
        searchBar.onCancel = { [weak self] in self?.searchContainer.isHidden = true }
        searchBar.onSubmit = { [weak self] text in self?.model.setSearchText(text) }
        searchBar.onChange = { [weak self] text in
            if text.isEmpty { self?.model.setSearchText("") }
        }
        searchBar.translatesAutoresizingMaskIntoConstraints = false
        searchContainer.isHidden = true
        searchContainer.addSubview(searchBar)
        let searchBottom = searchBar.bottomAnchor.constraint(equalTo: searchContainer.bottomAnchor, constant: -8)
        searchBottom.priority = .defaultHigh
        NSLayoutConstraint.activate([
            searchBar.leadingAnchor.constraint(equalTo: searchContainer.layoutMarginsGuide.leadingAnchor),
            searchBar.trailingAnchor.constraint(equalTo: searchContainer.layoutMarginsGuide.trailingAnchor),
            searchBar.topAnchor.constraint(equalTo: searchContainer.topAnchor, constant: 8),
            searchBottom,
        ])
        // 撤销提示与批量操作进度在底部避让。
        undoToast.bottomOffset = 12

        progressBar.translatesAutoresizingMaskIntoConstraints = false
        progressBar.onVisibilityChange = { [weak self] in
            self?.view.setNeedsLayout()
        }
        view.addSubview(progressBar)
        NSLayoutConstraint.activate([
            progressBar.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            progressBar.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            progressBar.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -8)
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // 列表底部避让键盘和进度条；安全区由系统自动加入。
        let floatingTop = progressBar.isShowing ? progressBar.frame.minY : view.keyboardLayoutGuide.layoutFrame.minY
        let bottom = max(view.bounds.maxY - floatingTop + 8 - view.safeAreaInsets.bottom, 0)
        // 进度条显示时提示往上让开，不叠在一起
        undoToast.updateBottomOffset(12 + (progressBar.isShowing ? progressBar.bounds.height + 8 : 0))
        if tableView.contentInset.bottom != bottom {
            tableView.contentInset.bottom = bottom
            tableView.verticalScrollIndicatorInsets.bottom = bottom
        }
    }

    // MARK: - 渲染

    private func render() {
        renderedCodeMail = model.phase == .loaded ? model.latestCodeMail(now: now()) : nil
        tableView.refreshControl?.endRefreshing()
        updateTags()
        onNavigationChange?()
        folderTabs.update(scopes: model.scopes, titles: model.scopes.map(model.title(for:)), selected: model.scope)
        updateMarkAllButton()
        searchBar.textField.placeholder = SeekMailL10n.format("搜索 %@ · %@", model.selectionTitle, model.scopeTitle)
        updateNotice()
        updateBackground()
        tableView.reloadData()
        if lastDeletedID != nil, model.hasPendingDeletes == false {
            lastDeletedID = nil
            undoToast.dismiss()
        }
    }

    /// 「全部已读」作用于当前邮箱（不含垃圾邮件和回收站），所以只在当前邮箱有未读、且不在这两个文件夹或搜索结果里时显示。
    private func updateMarkAllButton() {
        let unread = model.selectedMailboxID.map { model.unreadByMailbox[$0] ?? 0 } ?? (model.unreadTotal ?? 0)
        let visible = unread > 0 && markJob.isActive == false && isPreparingMarkAll == false && model.isSearching == false
            && model.scope != .spam && model.scope != .trash
        folderTabs.setMarkAllVisible(visible)
    }

    private func updateTags() {
        mailboxTags.update(tags: model.mailboxTags, selectedID: model.selectedMailboxID,
                           expanded: model.selectionStore.tagsExpanded)
    }

    private func updateNotice() {
        noticeTimer?.invalidate()
        noticeTimer = nil
        var text: String?
        if let until = model.rateLimitedUntil, until > Date() {
            let seconds = Int(until.timeIntervalSinceNow.rounded(.up))
            text = SeekMailL10n.format("请求太频繁，%@ 秒后可刷新", String(seconds))
            noticeTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: false) { [weak self] _ in
                MainActor.assumeIsolated { self?.updateNotice() }
            }
        } else if model.isSearching {
            text = SeekMailL10n.format("只搜索 %@ · %@", model.selectionTitle, model.scopeTitle)
        } else if model.isTrash {
            text = SeekMailL10n.text("回收站只能查看 · 网页中恢复")
        }
        noticeLabel.text = text
        noticeBar.isHidden = text == nil
    }

    private func updateBackground() {
        switch model.phase {
        case .loading:
            setStateBackground(nil)
            tableView.separatorStyle = .singleLine
        case .failed(let message):
            let retry = UIAction(title: SeekMailL10n.text("重试")) { [weak self] _ in self?.model.reload() }
            setStateBackground(makeState(message: message, action: retry))
            tableView.separatorStyle = .none
        case .loaded where model.mails.isEmpty:
            setStateBackground(makeState(message: emptyMessage))
            tableView.separatorStyle = .none
        case .loaded:
            setStateBackground(nil)
            tableView.separatorStyle = .singleLine
        }
    }

    private func makeState(message: String, action: UIAction? = nil) -> EmptyStateView {
        let state = EmptyStateView(message: message, action: action)
        state.verticalOffset = -40
        state.messageLabel?.accessibilityIdentifier = "seek-mail-state-message"
        state.button?.accessibilityIdentifier = "seek-mail-state-action"
        return state
    }

    private var emptyMessage: String {
        if model.isSearching { return SeekMailL10n.text("没有找到相关邮件") }
        switch model.scope {
        case .inbox: return SeekMailL10n.text("收件箱是空的\n新邮件到达后下拉刷新即可看到")
        case .spam: return SeekMailL10n.text("没有垃圾邮件")
        case .trash: return SeekMailL10n.text("回收站是空的")
        case .custom: return SeekMailL10n.text("这个文件夹里还没有邮件")
        }
    }

    // MARK: - 操作

    private func scheduleDelete(_ id: Int64) {
        model.scheduleDelete(id)
        lastDeletedID = id
        undoToast.showUndo(seconds: 4, in: view)
    }

    /// 写新信或回复；发送成功后在列表页提示。
    func presentCompose(_ content: SeekMailComposeContent = SeekMailComposeContent()) {
        var content = content
        if content.mailboxID == nil { content.mailboxID = model.selectedMailboxID }
        let compose = SeekMailComposeViewController(
            provider: model.provider, mailboxes: model.mailboxes, names: model.names, content: content
        ) { [weak self] in
            guard let self else { return }
            // 接口返回 queued 只代表进了发送队列，不代表已经送达
            undoToast.showMessage(SeekMailL10n.text("已提交发送"), in: view)
        }
        present(UINavigationController(rootViewController: compose), animated: true)
    }

    private func openMail(_ mail: SeekMail) {
        let detail = SeekMailDetailViewController(mailID: mail.id, model: model, onDelete: { [weak self] id in
            self?.scheduleDelete(id)
        }, onReply: { [weak self] content in
            self?.presentCompose(content)
        })
        navigationController?.pushViewController(detail, animated: true)
    }

    private func moveMenu(for mail: SeekMail) -> UIMenu {
        var targets: [(String, Int64?, SeekMailFolderScope)] = [(SeekMailL10n.text("收件箱"), nil, .inbox)]
        targets += model.folders.map { (model.title(for: .custom($0.id)), $0.id, .custom($0.id)) }
        let actions = targets.filter { $0.2 != model.scope }.map { title, folderID, _ in
            UIAction(title: title) { [weak self] _ in self?.model.move(mail.id, toFolderID: folderID) }
        }
        return UIMenu(title: SeekMailL10n.text("移动到…"), image: UIImage(systemName: "folder"), children: actions)
    }

    private func contextMenu(for mail: SeekMail) -> UIMenu {
        var sections: [UIMenuElement] = []
        if model.selectedMailboxID == nil, let display = model.names[mail.mailboxId] {
            sections.append(UIMenu(options: .displayInline, children: [
                UIAction(title: SeekMailL10n.format("只看 %@", display.title), subtitle: display.address, image: UIImage(systemName: "line.3.horizontal.decrease")) { [weak self] _ in
                    self?.model.selectMailbox(mail.mailboxId)
                }
            ]))
        }
        var actions: [UIMenuElement] = [
            UIAction(title: mail.isRead ? SeekMailL10n.text("标为未读") : SeekMailL10n.text("标为已读"),
                     image: UIImage(systemName: mail.isRead ? "envelope.badge" : "envelope.open")) { [weak self] _ in
                self?.model.setRead(mail.id, read: mail.isRead == false)
            },
            UIAction(title: mail.isFlagged ? SeekMailL10n.text("去掉星标") : SeekMailL10n.text("加星标"),
                     image: UIImage(systemName: mail.isFlagged ? "star.slash" : "star")) { [weak self] _ in
                self?.model.setFlagged(mail.id, flagged: mail.isFlagged == false)
            }
        ]
        // 回收站只读：不移动、不删除
        if model.isTrash == false {
            let move = moveMenu(for: mail)
            if move.children.isEmpty == false { actions.append(move) }
        }
        sections.append(UIMenu(options: .displayInline, children: actions))
        if model.isTrash == false {
            sections.append(UIAction(title: SeekMailL10n.text("删除"), image: UIImage(systemName: "trash"), attributes: .destructive) { [weak self] _ in
                self?.scheduleDelete(mail.id)
            })
        }
        return UIMenu(children: sections)
    }
}

// MARK: - 表格

extension SeekMailInboxViewController: UITableViewDataSource, UITableViewDelegate {
    func numberOfSections(in tableView: UITableView) -> Int { Section.allCases.count }

    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        switch Section(rawValue: section) {
        case .code: return renderedCodeMail != nil ? 1 : 0
        case .mails: return model.phase == .loading ? 6 : model.mails.count
        case nil: return 0
        }
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        if indexPath.section == Section.code.rawValue {
            guard let mail = renderedCodeMail else { return UITableViewCell() }
            let cell = tableView.dequeueReusableCell(withIdentifier: SeekMailCodeCell.reuseIdentifier, for: indexPath) as! SeekMailCodeCell
            cell.configure(mail: mail, recipient: model.showsRecipientMailbox ? model.names[mail.mailboxId] : nil)
            return cell
        }
        if model.phase == .loading {
            return tableView.dequeueReusableCell(withIdentifier: SeekMailSkeletonCell.reuseIdentifier, for: indexPath)
        }
        let mails = model.mails
        // 刷新后若仍收到旧行号，返回空行，避免越界或显示其他邮件。
        guard indexPath.section == Section.mails.rawValue, mails.indices.contains(indexPath.row) else {
            return UITableViewCell()
        }
        let mail = mails[indexPath.row]
        let cell = tableView.dequeueReusableCell(withIdentifier: SeekMailCell.reuseIdentifier, for: indexPath) as! SeekMailCell
        cell.configure(mail: mail,
                       recipient: model.showsRecipientMailbox ? model.names[mail.mailboxId] : nil,
                       keyword: model.isSearching ? model.searchText : "")
        cell.accessibilityIdentifier = "seek-mail-row-\(mail.id)"
        return cell
    }

    func tableView(_ tableView: UITableView, willDisplay cell: UITableViewCell, forRowAt indexPath: IndexPath) {
        guard indexPath.section == Section.mails.rawValue, model.phase == .loaded else { return }
        if indexPath.row >= model.mails.count - 4 { model.loadMoreIfNeeded() }
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard indexPath.section == Section.mails.rawValue, model.phase == .loaded,
              model.mails.indices.contains(indexPath.row) else { return }
        openMail(model.mails[indexPath.row])
    }

    private func mail(at indexPath: IndexPath) -> SeekMail? {
        guard indexPath.section == Section.mails.rawValue, model.phase == .loaded,
              model.mails.indices.contains(indexPath.row) else { return nil }
        return model.mails[indexPath.row]
    }

    /// 右滑只有已读/未读。
    func tableView(_ tableView: UITableView, leadingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        guard let mail = mail(at: indexPath) else { return nil }
        let action = UIContextualAction(style: .normal, title: mail.isRead ? SeekMailL10n.text("未读") : SeekMailL10n.text("已读")) { [weak self] _, _, done in
            self?.model.setRead(mail.id, read: mail.isRead == false)
            done(true)
        }
        action.image = UIImage(systemName: mail.isRead ? "envelope.badge" : "envelope.open")
        action.backgroundColor = .systemGray
        return UISwipeActionsConfiguration(actions: [action])
    }

    /// 左滑删除，回收站里没有。
    func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        guard let mail = mail(at: indexPath), model.isTrash == false else { return nil }
        let action = UIContextualAction(style: .destructive, title: SeekMailL10n.text("删除")) { [weak self] _, _, done in
            self?.scheduleDelete(mail.id)
            done(true)
        }
        action.image = UIImage(systemName: "trash")
        return UISwipeActionsConfiguration(actions: [action])
    }

    func tableView(_ tableView: UITableView, contextMenuConfigurationForRowAt indexPath: IndexPath, point: CGPoint) -> UIContextMenuConfiguration? {
        guard let mail = mail(at: indexPath) else { return nil }
        return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
            self?.contextMenu(for: mail)
        }
    }
}

// MARK: - 小组件

/// 列表上方的进度条：逐封标已读时显示进度，可停止或重试。
final class SeekMailProgressBar: UIView {
    /// 显示或隐藏后通知页面重新计算列表底部留白。
    var onVisibilityChange: (() -> Void)?
    private(set) var isShowing = false
    private let background = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
    private let label = UILabel()
    private let progressView = UIProgressView(progressViewStyle: .default)
    private let button = UIButton(type: .system)
    private var action: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        accessibilityIdentifier = "seek-mail-progress"
        isHidden = true
        alpha = 0
        // 阴影在外层，圆角裁切在材质层，两者才能同时生效
        layer.shadowColor = UIColor.black.cgColor
        layer.shadowOpacity = 0.12
        layer.shadowRadius = 12
        layer.shadowOffset = CGSize(width: 0, height: 4)
        background.layer.cornerRadius = 16
        background.layer.cornerCurve = .continuous
        background.clipsToBounds = true
        background.translatesAutoresizingMaskIntoConstraints = false
        addSubview(background)

        label.textColor = .label
        label.numberOfLines = 0
        label.accessibilityIdentifier = "seek-mail-progress-text"
        progressView.progressTintColor = .label
        progressView.trackTintColor = .tertiarySystemFill
        button.accessibilityIdentifier = "seek-mail-progress-action"
        button.setContentHuggingPriority(.required, for: .horizontal)
        button.setContentCompressionResistancePriority(.required, for: .horizontal)
        button.addAction(UIAction { [weak self] _ in self?.action?() }, for: .touchUpInside)
        let row = UIStackView(arrangedSubviews: [label, button])
        row.alignment = .center
        row.spacing = 8
        let column = UIStackView(arrangedSubviews: [row, progressView])
        column.axis = .vertical
        column.spacing = 8
        column.translatesAutoresizingMaskIntoConstraints = false
        background.contentView.addSubview(column)
        NSLayoutConstraint.activate([
            background.leadingAnchor.constraint(equalTo: leadingAnchor),
            background.trailingAnchor.constraint(equalTo: trailingAnchor),
            background.topAnchor.constraint(equalTo: topAnchor),
            background.bottomAnchor.constraint(equalTo: bottomAnchor),
            column.leadingAnchor.constraint(equalTo: background.contentView.leadingAnchor, constant: 16),
            column.trailingAnchor.constraint(equalTo: background.contentView.trailingAnchor, constant: -10),
            column.topAnchor.constraint(equalTo: background.contentView.topAnchor, constant: 10),
            column.bottomAnchor.constraint(equalTo: background.contentView.bottomAnchor, constant: -12),
            row.heightAnchor.constraint(greaterThanOrEqualToConstant: 28)
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    var text: String? { label.text }

    override func layoutSubviews() {
        super.layoutSubviews()
        layer.shadowPath = UIBezierPath(roundedRect: bounds, cornerRadius: 16).cgPath
    }

    func show(text: String, progress: Float?, actionTitle: String? = nil, action: (() -> Void)? = nil) {
        label.font = SeekMailFont.of(.footnote, weight: .medium)
        label.text = text
        progressView.isHidden = progress == nil
        progressView.setProgress(progress ?? 0, animated: isShowing)
        self.action = action
        button.isHidden = actionTitle == nil
        if let actionTitle {
            var configuration = UIButton.Configuration.plain()
            configuration.baseForegroundColor = .label
            configuration.contentInsets = NSDirectionalEdgeInsets(top: 4, leading: 8, bottom: 4, trailing: 6)
            var title = AttributedString(actionTitle)
            title.font = SeekMailFont.of(.footnote, weight: .semibold)
            configuration.attributedTitle = title
            button.configuration = configuration
        }
        guard isShowing == false else { return }
        isShowing = true
        isHidden = false
        superview?.bringSubviewToFront(self)
        transform = CGAffineTransform(translationX: 0, y: 12)
        onVisibilityChange?()
        UIView.animate(withDuration: window == nil ? 0 : 0.25, delay: 0, options: [.beginFromCurrentState, .curveEaseOut]) {
            self.alpha = 1
            self.transform = .identity
        }
    }

    func hide() {
        action = nil
        guard isShowing else { return }
        isShowing = false
        onVisibilityChange?()
        UIView.animate(withDuration: window == nil ? 0 : 0.2, delay: 0, options: [.beginFromCurrentState, .curveEaseIn], animations: {
            self.alpha = 0
            self.transform = CGAffineTransform(translationX: 0, y: 12)
        }, completion: { _ in
            if self.isShowing == false { self.isHidden = true }
        })
    }
}

/// 横向滚动的文件夹筛选栏，右侧固定「全部已读」。
final class SeekMailFolderTabsView: UIView {
    var onSelect: ((SeekMailFolderScope) -> Void)?
    var onMarkAllRead: (() -> Void)?
    private let scrollView = UIScrollView()
    /// 「全部已读」图标固定在右侧，不随文件夹横向滚动；隐藏时文件夹占满整行。
    private let markAllButton = UIButton(type: .system)
    private let row = UIStackView()
    private let stack = UIStackView()
    private var scopes: [SeekMailFolderScope] = []
    private var buttons: [UIButton] = []
    private var selectedIndex: Int?
    /// 选中下划线：邮箱标签已经用了反色胶囊，文件夹用文字加下划线区分层级。
    private let indicator = UIView()

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        scrollView.showsHorizontalScrollIndicator = false
        stack.spacing = 6
        stack.alignment = .fill
        stack.translatesAutoresizingMaskIntoConstraints = false
        scrollView.addSubview(stack)
        configureMarkAllButton()
        row.addArrangedSubview(scrollView)
        row.addArrangedSubview(markAllButton)
        row.alignment = .fill
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        indicator.backgroundColor = SeekMailStyle.accent
        scrollView.addSubview(indicator)
        let separator = UIView()
        separator.backgroundColor = .separator
        separator.translatesAutoresizingMaskIntoConstraints = false
        addSubview(separator)
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: topAnchor),
            row.bottomAnchor.constraint(equalTo: bottomAnchor),
            row.leadingAnchor.constraint(equalTo: leadingAnchor),
            row.trailingAnchor.constraint(equalTo: trailingAnchor),
            stack.leadingAnchor.constraint(equalTo: scrollView.contentLayoutGuide.leadingAnchor, constant: 12),
            stack.trailingAnchor.constraint(equalTo: scrollView.contentLayoutGuide.trailingAnchor, constant: -12),
            stack.topAnchor.constraint(equalTo: scrollView.frameLayoutGuide.topAnchor),
            stack.bottomAnchor.constraint(equalTo: scrollView.frameLayoutGuide.bottomAnchor),
            separator.leadingAnchor.constraint(equalTo: leadingAnchor),
            separator.trailingAnchor.constraint(equalTo: trailingAnchor),
            separator.bottomAnchor.constraint(equalTo: bottomAnchor),
            separator.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale)
        ])
        accessibilityIdentifier = "seek-mail-folder-tabs"
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func update(scopes: [SeekMailFolderScope], titles: [String], selected: SeekMailFolderScope) {
        if scopes != self.scopes {
            self.scopes = scopes
            buttons.forEach { $0.removeFromSuperview() }
            buttons = zip(scopes, titles).map { scope, title in
                let button = UIButton(type: .system)
                button.accessibilityIdentifier = "seek-mail-folder-\(scope.storageValue)"
                button.addAction(UIAction { [weak self] _ in self?.onSelect?(scope) }, for: .touchUpInside)
                return button
            }
            buttons.forEach(stack.addArrangedSubview)
        }
        selectedIndex = scopes.firstIndex(of: selected)
        applyMarkAllStyle()
        setNeedsLayout()
        for (index, button) in buttons.enumerated() {
            let isSelected = scopes[index] == selected
            var configuration = UIButton.Configuration.plain()
            configuration.baseForegroundColor = isSelected ? SeekMailStyle.accent : .secondaryLabel
            configuration.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 8)
            var title = AttributedString(titles[index])
            title.font = AppTypography.font(exactPointSize: 15, weight: isSelected ? .semibold : .regular)
            configuration.attributedTitle = title
            button.configuration = configuration
            button.accessibilityTraits = isSelected ? [.button, .selected] : .button
        }
    }

    func setMarkAllVisible(_ visible: Bool) {
        guard markAllButton.isHidden == visible else { return }
        let changes = {
            self.markAllButton.isHidden = !visible
            self.markAllButton.alpha = visible ? 1 : 0
            self.row.layoutIfNeeded()
        }
        if window == nil {
            changes()
        } else {
            UIView.animate(withDuration: 0.2, delay: 0, options: [.beginFromCurrentState, .curveEaseOut], animations: changes)
        }
        setNeedsLayout()
    }

    private func configureMarkAllButton() {
        markAllButton.accessibilityLabel = SeekMailL10n.text("全部标为已读")
        markAllButton.accessibilityIdentifier = "seek-mail-mark-all-read"
        markAllButton.setContentHuggingPriority(.required, for: .horizontal)
        markAllButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        markAllButton.isHidden = true
        markAllButton.alpha = 0
        markAllButton.addAction(UIAction { [weak self] _ in self?.onMarkAllRead?() }, for: .touchUpInside)
        applyMarkAllStyle()
    }

    /// 只用图标，和邮箱行的设置按钮同一风格；点后有确认框说明数量和耗时，不怕误解。
    /// 跟随 App 字号；update 每次刷新都会调用，字号变化后自动更新。
    private func applyMarkAllStyle() {
        var configuration = UIButton.Configuration.plain()
        configuration.baseForegroundColor = .secondaryLabel
        configuration.image = UIImage(systemName: "envelope.open")
        configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(font: SeekMailFont.system(16))
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 18)
        markAllButton.configuration = configuration
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let selectedIndex, buttons.indices.contains(selectedIndex) else {
            indicator.isHidden = true
            return
        }
        scrollView.layoutIfNeeded()
        let frame = buttons[selectedIndex].convert(buttons[selectedIndex].bounds, to: scrollView)
        indicator.isHidden = false
        indicator.frame = CGRect(x: frame.minX + 8, y: bounds.height - 2, width: max(frame.width - 16, 0), height: 2)
    }
}

/// 底部 toast：删除后倒计时可撤销，或者显示一句错误提示。
final class SeekMailUndoToast: UIView {
    var onUndo: (() -> Void)?
    /// 距离安全区底部的距离，第一次显示前设置才生效。
    var bottomOffset: CGFloat = 12
    private var bottomConstraint: NSLayoutConstraint?
    private let label = UILabel()
    private let undoButton = UIButton(type: .system)
    private var timer: Timer?
    private var remaining = 0

    init() {
        super.init(frame: .zero)
        backgroundColor = .label
        layer.cornerRadius = 14
        layer.cornerCurve = .continuous
        label.textColor = .systemBackground
        label.numberOfLines = 2
        label.accessibilityIdentifier = "seek-mail-toast-message"
        refreshFonts()
        undoButton.accessibilityIdentifier = "seek-mail-toast-undo"
        undoButton.setContentHuggingPriority(.required, for: .horizontal)
        undoButton.addAction(UIAction { [weak self] _ in
            self?.onUndo?()
            self?.dismiss()
        }, for: .touchUpInside)
        let row = UIStackView(arrangedSubviews: [label, undoButton])
        row.alignment = .center
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 16),
            row.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -6),
            row.topAnchor.constraint(equalTo: topAnchor, constant: 6),
            row.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -6),
            row.heightAnchor.constraint(greaterThanOrEqualToConstant: 36)
        ])
        accessibilityIdentifier = "seek-mail-toast"
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func refreshFonts() {
        label.font = SeekMailFont.of(.subheadline)
        var configuration = UIButton.Configuration.plain()
        configuration.baseForegroundColor = .systemBackground
        var title = AttributedString(SeekMailL10n.text("撤销"))
        title.font = SeekMailFont.system(15, weight: .semibold)
        configuration.attributedTitle = title
        undoButton.configuration = configuration
    }

    func showUndo(seconds: Int, in container: UIView?) {
        remaining = seconds
        undoButton.isHidden = false
        label.text = SeekMailL10n.format("已删除 · %@", String(remaining))
        present(in: container)
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
    }

    private func tick() {
        remaining -= 1
        if remaining <= 0 { dismiss() } else { label.text = SeekMailL10n.format("已删除 · %@", String(remaining)) }
    }

    func showMessage(_ message: String, in container: UIView?) {
        timer?.invalidate()
        undoButton.isHidden = true
        label.text = message
        present(in: container)
        timer = Timer.scheduledTimer(withTimeInterval: 2.5, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.dismiss() }
        }
    }

    /// 底部有其他悬浮内容时让开；已经显示的也跟着移动。
    func updateBottomOffset(_ offset: CGFloat) {
        guard offset != bottomOffset else { return }
        bottomOffset = offset
        bottomConstraint?.constant = -offset
    }

    func dismiss() {
        timer?.invalidate()
        timer = nil
        guard superview != nil else { return }
        UIView.animate(withDuration: 0.2, animations: { self.alpha = 0 }) { _ in
            if self.alpha == 0 { self.removeFromSuperview() }
        }
    }

    private func present(in container: UIView?) {
        guard let container else { return }
        if superview !== container {
            removeFromSuperview()
            translatesAutoresizingMaskIntoConstraints = false
            container.addSubview(self)
            let bottom = bottomAnchor.constraint(equalTo: container.safeAreaLayoutGuide.bottomAnchor, constant: -bottomOffset)
            bottomConstraint = bottom
            NSLayoutConstraint.activate([
                leadingAnchor.constraint(equalTo: container.safeAreaLayoutGuide.leadingAnchor, constant: 16),
                trailingAnchor.constraint(equalTo: container.safeAreaLayoutGuide.trailingAnchor, constant: -16),
                bottom
            ])
        }
        layer.removeAllAnimations()
        alpha = 1
        container.bringSubviewToFront(self)
    }
}

//
//  SeekMailDetailViewController.swift
//  nodeseek
//


/// 邮件详情：头部、正文（HTML 或纯文本）、附件；底部工具栏放移动、标为未读、删除。
final class SeekMailDetailViewController: UIViewController {
    private let mailID: Int64
    private let model: SeekMailInboxModel
    /// 删除交给列表页处理，回到列表后显示可撤销的 toast。
    private let onDelete: (Int64) -> Void
    /// 回复由列表页弹出写信页，发送结果也在列表页提示。
    private let onReply: ((SeekMailComposeContent) -> Void)?

    private var mail: SeekMail?
    private var attachments: [SeekMailAttachment] = []
    private var loadTask: Task<Void, Never>?
    private var previewURL: URL?
    private var allowsRemoteImages = false

    private let scrollView = UIScrollView()
    private let stack = UIStackView()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private let errorView = UIStackView()
    private var webView: WKWebView?
    private var webHeight: NSLayoutConstraint?
    private var contentSizeObservation: NSKeyValueObservation?
    private let imageBanner = UIButton(type: .system)
    private lazy var starItem = UIBarButtonItem(image: UIImage(systemName: "star"), primaryAction: UIAction { [weak self] _ in
        self?.toggleFlag()
    })

    init(mailID: Int64, model: SeekMailInboxModel, onDelete: @escaping (Int64) -> Void,
         onReply: ((SeekMailComposeContent) -> Void)? = nil) {
        self.mailID = mailID
        self.model = model
        self.onDelete = onDelete
        self.onReply = onReply
        super.init(nibName: nil, bundle: nil)
        mail = model.mail(id: mailID)
        hidesBottomBarWhenPushed = true
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit {
        loadTask?.cancel()
        if let previewURL { try? FileManager.default.removeItem(at: previewURL.deletingLastPathComponent()) }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        navigationItem.largeTitleDisplayMode = .never
        starItem.accessibilityIdentifier = "seek-mail-detail-star"
        navigationItem.rightBarButtonItem = starItem
        setupLayout()
        updateToolbar()
        NotificationCenter.default.addObserver(
            self, selector: #selector(textSizeDidChange),
            name: AppTextSizeSettings.didChangeNotification, object: nil
        )
        load()
    }

    /// 详情停在导航栈里时调整了字体大小，回来要按新字号重排。
    @objc private func textSizeDidChange() {
        (errorView.arrangedSubviews.first as? UILabel)?.font = SeekMailFont.of(.subheadline)
        guard let mail else { return }
        render(mail)
        renderAttachments()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        navigationController?.setToolbarHidden(false, animated: animated)
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        navigationController?.setToolbarHidden(true, animated: animated)
    }

    // MARK: - 加载

    /// 打开就标已读，失败不提示；一封邮件只发详情 + 标已读两个请求，有附件时再多一个。
    private func load() {
        spinner.startAnimating()
        errorView.isHidden = true
        model.markOpened(mailID)
        loadTask = Task { [weak self] in
            guard let self else { return }
            do {
                let detail = try await model.loadDetail(id: mailID)
                mail = detail.mail
                render(detail.mail)
                if detail.mail.hasAttachments {
                    attachments = (try? await model.loadAttachments(mailID: mailID))?.filter { $0.isInline != true } ?? []
                    renderAttachments()
                }
            } catch is CancellationError {
            } catch {
                spinner.stopAnimating()
                showError(error)
            }
        }
    }

    private func showError(_ error: Error) {
        if case .unauthorized? = error as? SeekMailError {
            model.onUnauthorized?()
            return
        }
        let label = errorView.arrangedSubviews.first as? UILabel
        label?.text = (error as? SeekMailError)?.userMessage ?? SeekMailL10n.text("加载失败，请稍后重试")
        errorView.isHidden = false
    }

    // MARK: - 布局

    private func setupLayout() {
        scrollView.alwaysBounceVertical = true
        scrollView.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(scrollView)
        scrollView.addSubview(stack)

        let errorLabel = UILabel()
        errorLabel.font = SeekMailFont.of(.subheadline)
        errorLabel.textColor = .secondaryLabel
        errorLabel.numberOfLines = 0
        errorLabel.textAlignment = .center
        errorLabel.accessibilityIdentifier = "seek-mail-detail-error"
        var retry = UIButton.Configuration.filled()
        retry.baseBackgroundColor = .label
        retry.baseForegroundColor = .systemBackground
        retry.cornerStyle = .capsule
        retry.title = SeekMailL10n.text("重试")
        let retryButton = UIButton(configuration: retry, primaryAction: UIAction { [weak self] _ in self?.load() })
        [errorLabel, retryButton].forEach(errorView.addArrangedSubview)
        errorView.axis = .vertical
        errorView.alignment = .center
        errorView.spacing = 12
        errorView.isHidden = true
        errorView.translatesAutoresizingMaskIntoConstraints = false
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(errorView)
        view.addSubview(spinner)

        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: view.topAnchor),
            scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            stack.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor, constant: 12),
            stack.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor, constant: -24),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            errorView.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            errorView.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor, constant: 24),
            errorView.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor, constant: -24)
        ])
    }

    private func render(_ mail: SeekMail) {
        spinner.stopAnimating()
        stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
        updateStar()
        updateToolbar()

        stack.addArrangedSubview(makeHeader(mail))
        if SeekMailDetailContent.hasAuthFailure(scoreDetails: mail.scoreDetails) {
            stack.addArrangedSubview(makeNotice(SeekMailL10n.text("发件人未通过验证，请留意邮件里的链接"), symbol: "exclamationmark.shield"))
        }
        if let code = mail.verificationCode {
            stack.addArrangedSubview(makeCodeBar(code))
        }
        let separator = UIView()
        separator.backgroundColor = .separator
        separator.heightAnchor.constraint(equalToConstant: 1 / max(view.traitCollection.displayScale, 1)).isActive = true
        stack.addArrangedSubview(separator)

        if mail.bodyHtml.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false {
            renderHTML(mail.bodyHtml)
        } else {
            stack.addArrangedSubview(makeTextBody(mail.bodyText))
        }
    }

    private func makeHeader(_ mail: SeekMail) -> UIView {
        let subject = UILabel()
        subject.text = mail.subject.isEmpty ? SeekMailL10n.text("（无主题）") : mail.subject
        subject.font = SeekMailFont.of(.title3).withSymbolicTraits(.traitBold)
        subject.numberOfLines = 0
        subject.accessibilityIdentifier = "seek-mail-detail-subject"

        let sender = UILabel()
        let name = mail.fromName ?? mail.fromAddress
        var senderText = AttributedString(name)
        senderText.font = SeekMailFont.of(.subheadline).withSymbolicTraits(.traitBold)
        senderText.foregroundColor = .label
        if mail.fromName != nil {
            var address = AttributedString("  \(mail.fromAddress)")
            address.font = SeekMailFont.of(.subheadline)
            address.foregroundColor = .secondaryLabel
            senderText += address
        }
        sender.attributedText = NSAttributedString(senderText)
        sender.numberOfLines = 0

        let time = UILabel()
        time.text = SeekMailFormat.detailTime(mail.receivedAt)
        time.font = SeekMailFont.of(.footnote)
        time.textColor = .secondaryLabel

        // 收件地址始终显示完整地址，长按复制
        let recipient = UILabel()
        let address = mail.toAddress ?? model.mailboxes.first { $0.id == mail.mailboxId }?.address ?? ""
        recipient.text = SeekMailL10n.format("发给 %@", address)
        recipient.font = SeekMailFont.of(.footnote)
        recipient.textColor = .secondaryLabel
        recipient.lineBreakMode = .byTruncatingMiddle
        recipient.isUserInteractionEnabled = true
        recipient.accessibilityIdentifier = "seek-mail-detail-recipient"
        recipient.accessibilityHint = SeekMailL10n.text("长按复制收件地址")
        recipient.addGestureRecognizer(SeekMailLongPress { [weak self] in
            UIPasteboard.general.string = address
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            self?.showToast(SeekMailL10n.text("已复制收件地址"))
        })

        let header = UIStackView(arrangedSubviews: [subject, sender, time, recipient])
        header.axis = .vertical
        header.spacing = 5
        header.setCustomSpacing(14, after: subject)
        return header
    }

    private func makeNotice(_ text: String, symbol: String) -> UIView {
        let icon = UIImageView(image: UIImage(systemName: symbol))
        icon.tintColor = .secondaryLabel
        icon.setContentHuggingPriority(.required, for: .horizontal)
        let label = UILabel()
        label.text = text
        label.font = SeekMailFont.of(.footnote)
        label.textColor = .secondaryLabel
        label.numberOfLines = 0
        let row = UIStackView(arrangedSubviews: [icon, label])
        row.spacing = 6
        row.alignment = .center
        row.accessibilityIdentifier = "seek-mail-detail-auth-warning"
        return row
    }

    /// 验证码使用项目强调色，一键复制。
    private func makeCodeBar(_ code: String) -> UIView {
        let bar = UIView()
        bar.backgroundColor = SeekMailStyle.accent.withAlphaComponent(0.10)
        bar.layer.cornerRadius = 12
        bar.layer.cornerCurve = .continuous
        let title = UILabel()
        title.text = SeekMailL10n.text("验证码")
        title.font = SeekMailFont.of(.footnote)
        title.textColor = .secondaryLabel
        let codeLabel = UILabel()
        codeLabel.text = code
        codeLabel.font = SeekMailFont.digits(22, weight: .semibold)
        codeLabel.textColor = SeekMailStyle.accent
        codeLabel.adjustsFontSizeToFitWidth = true
        codeLabel.accessibilityIdentifier = "seek-mail-detail-code"
        var configuration = UIButton.Configuration.filled()
        configuration.baseBackgroundColor = SeekMailStyle.accent.withAlphaComponent(0.12)
        configuration.baseForegroundColor = SeekMailStyle.accent
        configuration.cornerStyle = .capsule
        configuration.title = SeekMailL10n.text("复制")
        let copy = UIButton(configuration: configuration)
        copy.accessibilityIdentifier = "seek-mail-detail-copy-code"
        copy.setContentHuggingPriority(.required, for: .horizontal)
        copy.addAction(UIAction { [weak copy] _ in
            guard let copy else { return }
            UIPasteboard.general.string = code
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            copy.configuration?.title = SeekMailL10n.text("已复制")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak copy] in copy?.configuration?.title = SeekMailL10n.text("复制") }
        }, for: .touchUpInside)
        let text = UIStackView(arrangedSubviews: [title, codeLabel])
        text.axis = .vertical
        let row = UIStackView(arrangedSubviews: [text, copy])
        row.alignment = .center
        row.spacing = 12
        row.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(row)
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: bar.leadingAnchor, constant: 14),
            row.trailingAnchor.constraint(equalTo: bar.trailingAnchor, constant: -12),
            row.topAnchor.constraint(equalTo: bar.topAnchor, constant: 10),
            row.bottomAnchor.constraint(equalTo: bar.bottomAnchor, constant: -10)
        ])
        return bar
    }

    private func makeTextBody(_ text: String) -> UIView {
        let textView = UITextView()
        textView.text = text
        textView.font = SeekMailFont.of(.body)
        textView.textColor = .label
        textView.backgroundColor = .clear
        textView.isEditable = false
        textView.isScrollEnabled = false
        textView.dataDetectorTypes = [.link, .phoneNumber]
        textView.textContainerInset = .zero
        textView.textContainer.lineFragmentPadding = 0
        textView.accessibilityIdentifier = "seek-mail-detail-text"
        return textView
    }

    // MARK: - HTML 正文

    /// index 用于加载远程图片后原位替换，正文不能跑到附件后面。
    private func renderHTML(_ html: String, at index: Int? = nil) {
        let remoteImages = SeekMailDetailContent.remoteImageCount(in: html)
        if remoteImages > 0, allowsRemoteImages == false {
            var configuration = UIButton.Configuration.gray()
            configuration.baseBackgroundColor = SeekMailStyle.surface
            configuration.baseForegroundColor = .secondaryLabel
            configuration.cornerStyle = .medium
            configuration.image = UIImage(systemName: "photo")
            configuration.imagePadding = 6
            configuration.title = SeekMailL10n.format("已阻止 %@ 张远程图片 · 加载", String(remoteImages))
            configuration.titleLineBreakMode = .byTruncatingTail
            imageBanner.configuration = configuration
            imageBanner.contentHorizontalAlignment = .leading
            imageBanner.accessibilityIdentifier = "seek-mail-detail-load-images"
            imageBanner.removeTarget(nil, action: nil, for: .allEvents)
            imageBanner.addAction(UIAction { [weak self] _ in self?.loadRemoteImages() }, for: .touchUpInside)
            stack.addArrangedSubview(imageBanner)
        }

        let configuration = WKWebViewConfiguration()
        // 邮件里的脚本一律不执行
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        configuration.websiteDataStore = .nonPersistent()
        configuration.dataDetectorTypes = [.link, .phoneNumber]
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.navigationDelegate = self
        webView.accessibilityIdentifier = "seek-mail-detail-web"
        let height = webView.heightAnchor.constraint(equalToConstant: 200)
        height.isActive = true
        webHeight = height
        contentSizeObservation = webView.scrollView.observe(\.contentSize, options: [.new]) { [weak self] scrollView, _ in
            MainActor.assumeIsolated {
                let newHeight = max(scrollView.contentSize.height, 40)
                guard let self, abs((self.webHeight?.constant ?? 0) - newHeight) > 1 else { return }
                self.webHeight?.constant = newHeight
            }
        }
        if let index, index <= stack.arrangedSubviews.count {
            stack.insertArrangedSubview(webView, at: index)
        } else {
            stack.addArrangedSubview(webView)
        }
        self.webView = webView

        let wrapped = SeekMailDetailContent.wrappedHTML(html, fontSize: SeekMailFont.bodyPixelSize)
        guard allowsRemoteImages == false else {
            webView.loadHTMLString(wrapped, baseURL: nil)
            return
        }
        Self.remoteImageRule { [weak webView] rule in
            guard let webView else { return }
            if let rule { webView.configuration.userContentController.add(rule) }
            webView.loadHTMLString(wrapped, baseURL: nil)
        }
    }

    /// 只对这一封生效：重新渲染时不再加拦截规则。
    private func loadRemoteImages() {
        guard let mail else { return }
        allowsRemoteImages = true
        imageBanner.removeFromSuperview()
        let index = webView.flatMap { stack.arrangedSubviews.firstIndex(of: $0) }
        webView?.removeFromSuperview()
        contentSizeObservation = nil
        renderHTML(mail.bodyHtml, at: index)
    }

    private static var cachedRule: WKContentRuleList?

    private static func remoteImageRule(_ completion: @escaping @MainActor (WKContentRuleList?) -> Void) {
        if let cachedRule { return completion(cachedRule) }
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "seek-mail-block-remote-images",
            encodedContentRuleList: SeekMailDetailContent.blockRemoteImagesRule
        ) { rule, error in
            MainActor.assumeIsolated {
                if let error { SeekMailLog.warning("邮件远程图片拦截规则编译失败: \(error)") }
                cachedRule = rule
                completion(rule)
            }
        }
    }

    // MARK: - 附件

    private func renderAttachments() {
        guard attachments.isEmpty == false else { return }
        let header = UILabel()
        header.text = SeekMailL10n.format("附件 %@", String(attachments.count))
        header.font = SeekMailFont.of(.footnote)
        header.textColor = .secondaryLabel
        stack.addArrangedSubview(header)
        stack.setCustomSpacing(6, after: header)
        for attachment in attachments {
            var configuration = UIButton.Configuration.gray()
            configuration.baseForegroundColor = .label
            configuration.cornerStyle = .medium
            configuration.image = UIImage(systemName: Self.symbol(for: attachment))
            configuration.imagePadding = 10
            configuration.title = attachment.filename
            configuration.subtitle = attachment.size.map { SeekMailFormat.bytes($0) }
            configuration.titleLineBreakMode = .byTruncatingMiddle
            configuration.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12)
            let button = UIButton(configuration: configuration)
            button.contentHorizontalAlignment = .leading
            button.accessibilityIdentifier = "seek-mail-detail-attachment-\(attachment.index)"
            button.addAction(UIAction { [weak self, weak button] _ in
                guard let button else { return }
                self?.openAttachment(attachment, button: button)
            }, for: .touchUpInside)
            stack.addArrangedSubview(button)
            stack.setCustomSpacing(8, after: button)
        }
    }

    private static func symbol(for attachment: SeekMailAttachment) -> String {
        let type = attachment.contentType?.lowercased() ?? ""
        if type.hasPrefix("image/") { return "photo" }
        if type.contains("pdf") { return "doc.richtext" }
        if type.contains("zip") || type.contains("compressed") { return "doc.zipper" }
        return "doc"
    }

    /// 先下载到临时目录，再用系统预览打开，可以分享。
    private func openAttachment(_ attachment: SeekMailAttachment, button: UIButton) {
        button.configuration?.showsActivityIndicator = true
        button.isEnabled = false
        Task { [weak self] in
            defer {
                button.configuration?.showsActivityIndicator = false
                button.isEnabled = true
            }
            guard let self else { return }
            do {
                let file = try await model.provider.downloadAttachment(mailID: mailID, index: attachment.index)
                let url = try Self.writeTemporary(file, fallbackName: attachment.filename)
                if let previewURL { try? FileManager.default.removeItem(at: previewURL.deletingLastPathComponent()) }
                previewURL = url
                let preview = QLPreviewController()
                preview.dataSource = self
                present(preview, animated: true)
            } catch {
                showToast((error as? SeekMailError)?.userMessage ?? SeekMailL10n.text("附件下载失败"))
            }
        }
    }

    private static func writeTemporary(_ file: SeekMailFile, fallbackName: String) throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("seek-mail-attachments", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // 文件名来自服务端，去掉路径分隔符，防止写到目录外
        let rawName = (file.filename?.isEmpty == false ? file.filename! : fallbackName)
        let name = rawName.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_")
        let url = directory.appendingPathComponent(name.isEmpty ? "attachment" : name)
        try file.data.write(to: url, options: .atomic)
        return url
    }

    // MARK: - 工具栏和操作

    private func updateStar() {
        let flagged = model.mail(id: mailID)?.isFlagged ?? mail?.isFlagged ?? false
        starItem.image = UIImage(systemName: flagged ? "star.fill" : "star")
        starItem.tintColor = flagged ? .systemOrange : .label
        starItem.accessibilityLabel = flagged ? SeekMailL10n.text("去掉星标") : SeekMailL10n.text("加星标")
    }

    private func toggleFlag() {
        let flagged = model.mail(id: mailID)?.isFlagged ?? mail?.isFlagged ?? false
        model.setFlagged(mailID, flagged: flagged == false)
        updateStar()
    }

    private func updateToolbar() {
        let unread = UIBarButtonItem(image: UIImage(systemName: "envelope.badge"), primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            model.setRead(mailID, read: false)
            navigationController?.popViewController(animated: true)
        })
        unread.accessibilityLabel = SeekMailL10n.text("标为未读")
        unread.accessibilityIdentifier = "seek-mail-detail-unread"
        let flexible = UIBarButtonItem(systemItem: .flexibleSpace)
        var replyItems: [UIBarButtonItem] = []
        if let onReply, model.canCompose, let mail {
            let reply = UIBarButtonItem(image: UIImage(systemName: "arrowshape.turn.up.left"), primaryAction: UIAction { [weak self] _ in
                guard let self else { return }
                onReply(SeekMailComposeContent.reply(to: mail, mailboxes: model.mailboxes))
            })
            reply.accessibilityLabel = SeekMailL10n.text("回复")
            reply.accessibilityIdentifier = "seek-mail-detail-reply"
            replyItems = [flexible, reply]
        }
        // 回收站只读：不移动、不删除
        guard model.isTrash == false else {
            toolbarItems = [flexible, unread] + replyItems + [flexible]
            return
        }
        var targets: [(String, Int64?, SeekMailFolderScope)] = [(SeekMailL10n.text("收件箱"), nil, .inbox)]
        targets += model.folders.map { (model.title(for: .custom($0.id)), $0.id, .custom($0.id)) }
        let moveActions = targets.filter { $0.2 != model.scope }.map { title, folderID, _ in
            UIAction(title: title) { [weak self] _ in
                guard let self else { return }
                model.move(mailID, toFolderID: folderID)
                navigationController?.popViewController(animated: true)
            }
        }
        let move = UIBarButtonItem(image: UIImage(systemName: "folder"), menu: UIMenu(title: SeekMailL10n.text("移动到…"), children: moveActions))
        move.accessibilityLabel = SeekMailL10n.text("移动到")
        move.isEnabled = moveActions.isEmpty == false
        let delete = UIBarButtonItem(image: UIImage(systemName: "trash"), primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            navigationController?.popViewController(animated: true)
            onDelete(mailID)
        })
        delete.accessibilityLabel = SeekMailL10n.text("删除")
        delete.accessibilityIdentifier = "seek-mail-detail-delete"
        toolbarItems = [move, flexible, unread] + replyItems + [flexible, delete]
    }

    private func showToast(_ message: String) {
        SeekMailUndoToast().showMessage(message, in: view)
    }
}

extension SeekMailDetailViewController: WKNavigationDelegate {
    /// 点链接用系统方式打开：很多验证邮件给的是登录链接，这样才能跳回对应的 App。
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        // 只允许加载邮件正文本身，不让正文里的跳转把页面带走
        let isInitialLoad = navigationAction.request.url?.absoluteString == "about:blank"
        decisionHandler(isInitialLoad || navigationAction.targetFrame?.isMainFrame == false ? .allow : .cancel)
    }
}

extension SeekMailDetailViewController: QLPreviewControllerDataSource {
    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        (previewURL ?? URL(fileURLWithPath: "/")) as NSURL
    }
}

/// 收件地址的长按复制。
private final class SeekMailLongPress: UILongPressGestureRecognizer {
    private let handler: () -> Void

    init(handler: @escaping () -> Void) {
        self.handler = handler
        super.init(target: nil, action: nil)
        addTarget(self, action: #selector(fire))
    }

    @objc private func fire() {
        if state == .began { handler() }
    }
}

private extension UIFont {
    func withSymbolicTraits(_ traits: UIFontDescriptor.SymbolicTraits) -> UIFont {
        guard let descriptor = fontDescriptor.withSymbolicTraits(traits) else { return self }
        return UIFont(descriptor: descriptor, size: 0)
    }
}

//
//  SeekMailComposeViewController.swift
//  nodeseek
//


/// 写信和回复。只支持纯文本，接口不支持附件，所以不放附件按钮。
final class SeekMailComposeViewController: UIViewController {
    private var keyboardDismissCoordinator: KeyboardDismissCoordinator?
    private let provider: SeekMailProvider<SeekMailAPI>
    private let mailboxes: [SeekMailbox]
    private let names: [Int64: SeekMailboxDisplay]
    private var content: SeekMailComposeContent
    private let initialContent: SeekMailComposeContent
    /// 发送成功后回调，由列表页提示「已提交发送」。
    private let onSent: () -> Void
    private var sendTask: Task<Void, Never>?

    private let scrollView = UIScrollView()
    private let senderButton = UIButton(type: .system)
    private let toField = UITextField()
    private let ccField = UITextField()
    private let ccRow = UIView()
    private let ccToggle = UIButton(type: .system)
    private let subjectField = UITextField()
    private let bodyView = UITextView()
    private let bodyPlaceholder = UILabel()
    private let errorLabel = UILabel()
    private lazy var keyboardToolbar: UIToolbar = {
        let toolbar = UIToolbar()
        toolbar.tintColor = SeekMailStyle.accent
        let dismiss = UIBarButtonItem(
            image: UIImage(systemName: "keyboard.chevron.compact.down"),
            style: .plain, target: self, action: #selector(dismissComposeKeyboard)
        )
        dismiss.accessibilityLabel = SeekMailL10n.text("收起键盘")
        dismiss.accessibilityIdentifier = "seek-mail-compose-dismiss-keyboard"
        toolbar.items = [UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: nil, action: nil), dismiss]
        toolbar.sizeToFit()
        return toolbar
    }()
    private lazy var sendItem = UIBarButtonItem(title: SeekMailL10n.text("发送"), primaryAction: UIAction { [weak self] _ in self?.send() })

    init(provider: SeekMailProvider<SeekMailAPI>, mailboxes: [SeekMailbox], names: [Int64: SeekMailboxDisplay],
         content: SeekMailComposeContent, onSent: @escaping () -> Void) {
        self.provider = provider
        self.mailboxes = mailboxes
        self.names = names
        var content = content
        content.mailboxID = SeekMailComposeContent.defaultSender(in: mailboxes, preferred: content.mailboxID)
        self.content = content
        initialContent = content
        self.onSent = onSent
        super.init(nibName: nil, bundle: nil)
        title = content.subject.isEmpty ? SeekMailL10n.text("写信") : SeekMailL10n.text("回复")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit { sendTask?.cancel() }

    override func viewDidLoad() {
        super.viewDidLoad()
        keyboardDismissCoordinator = KeyboardDismissCoordinator(rootView: view, backgrounds: [view, scrollView])
        view.backgroundColor = SeekMailStyle.canvas
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in
            self?.cancelTapped()
        })
        navigationItem.leftBarButtonItem?.tintColor = SeekMailStyle.accent
        sendItem.style = .done
        sendItem.tintColor = SeekMailStyle.accent
        sendItem.accessibilityIdentifier = "seek-mail-compose-send"
        navigationItem.rightBarButtonItem = sendItem
        setupLayout()
        fill()
        updateSender()
        updateSendButton()
        // 有草稿时：回复把光标放在正文开头，写新信放在收件人
        if content.to.isEmpty { toField.becomeFirstResponder() } else { bodyView.becomeFirstResponder() }
        bodyView.selectedRange = NSRange(location: 0, length: 0)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        navigationController?.presentationController?.delegate = self
    }

    // MARK: - 布局

    private func setupLayout() {
        scrollView.alwaysBounceVertical = true
        scrollView.keyboardDismissMode = .interactive
        scrollView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(scrollView)

        var senderConfiguration = UIButton.Configuration.plain()
        senderConfiguration.baseForegroundColor = SeekMailStyle.accent
        senderConfiguration.image = UIImage(systemName: "chevron.up.chevron.down")
        senderConfiguration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold)
        senderConfiguration.imagePlacement = .trailing
        senderConfiguration.imagePadding = 4
        senderConfiguration.contentInsets = .zero
        senderConfiguration.titleLineBreakMode = .byTruncatingMiddle
        senderButton.configuration = senderConfiguration
        senderButton.showsMenuAsPrimaryAction = true
        senderButton.contentHorizontalAlignment = .leading
        senderButton.accessibilityIdentifier = "seek-mail-compose-sender"

        configure(toField, placeholder: SeekMailL10n.text("多个地址用逗号分隔"), identifier: "seek-mail-compose-to", keyboard: .emailAddress)
        configure(ccField, placeholder: SeekMailL10n.text("抄送地址"), identifier: "seek-mail-compose-cc", keyboard: .emailAddress)
        configure(subjectField, placeholder: SeekMailL10n.text("主题"), identifier: "seek-mail-compose-subject", keyboard: .default)
        subjectField.autocapitalizationType = .sentences

        var ccConfiguration = UIButton.Configuration.plain()
        ccConfiguration.title = SeekMailL10n.text("抄送")
        ccConfiguration.baseForegroundColor = SeekMailStyle.accent
        ccConfiguration.contentInsets = NSDirectionalEdgeInsets(top: 6, leading: 8, bottom: 6, trailing: 8)
        ccConfiguration.background.backgroundColor = SeekMailStyle.accent.withAlphaComponent(0.10)
        ccConfiguration.background.cornerRadius = 8
        ccToggle.configuration = ccConfiguration
        ccToggle.accessibilityIdentifier = "seek-mail-compose-cc-toggle"
        ccToggle.setContentHuggingPriority(.required, for: .horizontal)
        ccToggle.addAction(UIAction { [weak self] _ in self?.showCC() }, for: .touchUpInside)

        bodyView.inputAccessoryView = keyboardToolbar
        bodyView.font = SeekMailFont.of(.body)
        bodyView.textColor = .label
        bodyView.tintColor = SeekMailStyle.accent
        bodyView.backgroundColor = .clear
        bodyView.isScrollEnabled = false
        bodyView.textContainerInset = UIEdgeInsets(top: 16, left: 16, bottom: 16, right: 16)
        bodyView.textContainer.lineFragmentPadding = 0
        bodyView.delegate = self
        bodyView.accessibilityIdentifier = "seek-mail-compose-body"
        bodyView.accessibilityLabel = SeekMailL10n.text("正文")

        errorLabel.font = SeekMailFont.of(.footnote)
        errorLabel.textColor = .systemRed
        errorLabel.numberOfLines = 0
        errorLabel.isHidden = true
        errorLabel.accessibilityIdentifier = "seek-mail-compose-error"

        let senderRow = makeRow(title: SeekMailL10n.text("发件人"), content: senderButton)
        let toRow = makeRow(title: SeekMailL10n.text("收件人"), content: toField, trailing: ccToggle)
        let ccContent = makeRow(title: SeekMailL10n.text("抄送"), content: ccField)
        ccContent.translatesAutoresizingMaskIntoConstraints = false
        ccRow.addSubview(ccContent)
        NSLayoutConstraint.activate([
            ccContent.topAnchor.constraint(equalTo: ccRow.topAnchor),
            ccContent.bottomAnchor.constraint(equalTo: ccRow.bottomAnchor),
            ccContent.leadingAnchor.constraint(equalTo: ccRow.leadingAnchor),
            ccContent.trailingAnchor.constraint(equalTo: ccRow.trailingAnchor)
        ])
        ccRow.isHidden = true
        let subjectRow = makeRow(title: SeekMailL10n.text("主题"), content: subjectField)

        let fields = UIStackView(arrangedSubviews: [senderRow, toRow, ccRow, subjectRow])
        fields.axis = .vertical
        fields.backgroundColor = SeekMailStyle.card
        fields.layer.cornerRadius = 16
        fields.layer.cornerCurve = .continuous
        fields.clipsToBounds = true

        let bodyCard = UIView()
        bodyCard.backgroundColor = SeekMailStyle.card
        bodyCard.layer.cornerRadius = 16
        bodyCard.layer.cornerCurve = .continuous
        bodyView.translatesAutoresizingMaskIntoConstraints = false
        bodyCard.addSubview(bodyView)
        bodyPlaceholder.text = SeekMailL10n.text("写下邮件内容…")
        bodyPlaceholder.font = SeekMailFont.of(.body)
        bodyPlaceholder.textColor = .placeholderText
        bodyPlaceholder.isUserInteractionEnabled = false
        bodyPlaceholder.isAccessibilityElement = false
        bodyPlaceholder.translatesAutoresizingMaskIntoConstraints = false
        bodyCard.addSubview(bodyPlaceholder)
        NSLayoutConstraint.activate([
            bodyView.topAnchor.constraint(equalTo: bodyCard.topAnchor),
            bodyView.bottomAnchor.constraint(equalTo: bodyCard.bottomAnchor),
            bodyView.leadingAnchor.constraint(equalTo: bodyCard.leadingAnchor),
            bodyView.trailingAnchor.constraint(equalTo: bodyCard.trailingAnchor),
            bodyPlaceholder.topAnchor.constraint(equalTo: bodyCard.topAnchor, constant: 16),
            bodyPlaceholder.leadingAnchor.constraint(equalTo: bodyCard.leadingAnchor, constant: 16),
            bodyPlaceholder.trailingAnchor.constraint(lessThanOrEqualTo: bodyCard.trailingAnchor, constant: -16)
        ])

        let stack = UIStackView(arrangedSubviews: [fields, errorLabel, bodyCard])
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        scrollView.addSubview(stack)
        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: view.topAnchor),
            scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
            stack.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor, constant: 16),
            stack.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor, constant: -16),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            bodyView.heightAnchor.constraint(greaterThanOrEqualToConstant: 240)
        ])
    }

    private func configure(_ field: UITextField, placeholder: String, identifier: String, keyboard: UIKeyboardType) {
        field.inputAccessoryView = keyboardToolbar
        field.placeholder = placeholder
        field.font = SeekMailFont.of(.subheadline)
        field.tintColor = SeekMailStyle.accent
        field.keyboardType = keyboard
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.clearButtonMode = .whileEditing
        field.accessibilityIdentifier = identifier
        field.addAction(UIAction { [weak self] _ in self?.fieldsChanged() }, for: .editingChanged)
    }

    /// 一行：灰色标题 + 输入内容 + 底部细分割线。
    private func makeRow(title: String, content: UIView, trailing: UIView? = nil) -> UIView {
        let label = UILabel()
        label.text = title
        label.font = SeekMailFont.of(.subheadline)
        label.textColor = .secondaryLabel
        label.setContentHuggingPriority(.required, for: .horizontal)
        label.setContentCompressionResistancePriority(.required, for: .horizontal)
        content.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let row = UIStackView(arrangedSubviews: [label, content] + (trailing.map { [$0] } ?? []))
        row.spacing = 10
        row.alignment = .center
        row.isLayoutMarginsRelativeArrangement = true
        row.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 16)
        let separator = UIView()
        separator.backgroundColor = .separator
        separator.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(separator)
        NSLayoutConstraint.activate([
            separator.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 16),
            separator.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -16),
            separator.bottomAnchor.constraint(equalTo: row.bottomAnchor),
            separator.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
            row.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        return row
    }

    @objc private func dismissComposeKeyboard() {
        // 收起前先确认组合文字，避免丢字。
        for field in [toField, ccField, subjectField] where field.isFirstResponder {
            field.unmarkText()
        }
        if bodyView.isFirstResponder { bodyView.unmarkText() }
        view.endEditing(false)
        fieldsChanged()
    }

    private func fill() {
        toField.text = content.to
        ccField.text = content.cc
        subjectField.text = content.subject
        bodyView.text = content.body
        bodyPlaceholder.isHidden = !content.body.isEmpty
        if content.cc.isEmpty == false { showCC() }
    }

    private func showCC() {
        ccRow.isHidden = false
        ccToggle.isHidden = true
        ccField.becomeFirstResponder()
    }

    // MARK: - 发件邮箱

    /// nodeseek.org 的邮箱显示为禁用，并说明原因。
    private func updateSender() {
        let actions = mailboxes.map { mailbox in
            let display = names[mailbox.id]
            let title = display.map { $0.title + ($0.domainSuffix ?? "") } ?? mailbox.address
            return UIAction(
                title: title,
                subtitle: mailbox.canSendMail ? (display?.hasAlias == true ? mailbox.address : nil) : SeekMailL10n.text("该域名不支持发信"),
                attributes: mailbox.canSendMail ? [] : .disabled,
                state: mailbox.id == content.mailboxID ? .on : .off
            ) { [weak self] _ in
                self?.content.mailboxID = mailbox.id
                self?.updateSender()
                self?.updateSendButton()
            }
        }
        senderButton.menu = UIMenu(children: actions)
        let selected = mailboxes.first { $0.id == content.mailboxID }
        senderButton.configuration?.title = selected?.address ?? SeekMailL10n.text("没有可用的发件邮箱")
    }

    // MARK: - 发送

    private func fieldsChanged() {
        content.to = toField.text ?? ""
        content.cc = ccField.text ?? ""
        content.subject = subjectField.text ?? ""
        content.body = bodyView.text ?? ""
        bodyPlaceholder.isHidden = !content.body.isEmpty
        errorLabel.isHidden = true
        // 有改动时禁止下滑直接关掉，改为走放弃确认
        navigationController?.isModalInPresentation = hasEdits
        updateSendButton()
    }

    private func updateSendButton() {
        sendItem.isEnabled = sendTask == nil && content.mailboxID != nil
            && SeekMailComposeContent.addresses(from: content.to).isEmpty == false
    }

    private func showError(_ message: String) {
        errorLabel.text = message
        errorLabel.isHidden = false
    }

    private func send() {
        fieldsChanged()
        if let problem = content.problem {
            showError(problem.message)
            return
        }
        guard let draft = content.draft, sendTask == nil else { return }
        view.endEditing(true)
        // 发送中按钮变成菊花，防止重复提交
        let spinner = UIActivityIndicatorView(style: .medium)
        spinner.startAnimating()
        navigationItem.rightBarButtonItem = UIBarButtonItem(customView: spinner)
        sendTask = Task { [weak self] in
            guard let self else { return }
            do {
                _ = try await provider.send(draft)
                sendTask = nil
                onSent()
                dismiss(animated: true)
            } catch is CancellationError {
                sendTask = nil
            } catch {
                // 失败时保留草稿，显示服务端给的原因
                sendTask = nil
                navigationItem.rightBarButtonItem = sendItem
                updateSendButton()
                showError((error as? SeekMailError)?.userMessage ?? SeekMailL10n.text("发送失败，请稍后重试"))
            }
        }
        updateSendButton()
    }

    private var hasEdits: Bool {
        var current = content
        current.to = toField.text ?? ""
        current.cc = ccField.text ?? ""
        current.subject = subjectField.text ?? ""
        current.body = bodyView.text ?? ""
        return current != initialContent
    }

    private func cancelTapped() {
        guard hasEdits, sendTask == nil else {
            dismiss(animated: true)
            return
        }
        let sheet = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
        sheet.addAction(UIAlertAction(title: SeekMailL10n.text("放弃这封邮件"), style: .destructive) { [weak self] _ in
            self?.dismiss(animated: true)
        })
        sheet.addAction(UIAlertAction(title: SeekMailL10n.text("继续编辑"), style: .cancel))
        sheet.popoverPresentationController?.barButtonItem = navigationItem.leftBarButtonItem
        present(sheet, animated: true)
    }
}

extension SeekMailComposeViewController: UIAdaptivePresentationControllerDelegate {
    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) {
        cancelTapped()
    }
}

extension SeekMailComposeViewController: UITextViewDelegate {
    func textViewDidChange(_ textView: UITextView) {
        fieldsChanged()
    }
}

//
//  SeekMailCreateMailboxViewController.swift
//  nodeseek
//


/// 新建邮箱：输入前缀、选域名，点「检查」确认地址可用后才能创建。
/// 只在用户点检查时请求，不随输入自动检查：seek.li 额度很紧，逐字检查容易被限流。
/// 注册新网站时给它单独建一个地址，创建成功由列表页复制地址并切过去。
final class SeekMailCreateMailboxViewController: UIViewController, UITextFieldDelegate {
    private var keyboardDismissCoordinator: KeyboardDismissCoordinator?
    /// OpenAPI 没有域名列表接口，这两个域名实测可创建；nodeseek.org 不能发信。
    static let domains = ["seek.li", "nodeseek.org"]

    private let provider: SeekMailProvider<SeekMailAPI>
    private let onCreated: (SeekMailbox) -> Void

    private let prefixField = UITextField()
    private let checkButton = UIButton(type: .system)
    private let domainControl = UISegmentedControl(items: SeekMailCreateMailboxViewController.domains.map { "@\($0)" })
    private let statusLabel = UILabel()
    private let noteLabel = UILabel()
    private lazy var createItem = UIBarButtonItem(title: SeekMailL10n.text("创建"), primaryAction: UIAction { [weak self] _ in
        self?.create()
    })
    private var checkTask: Task<Void, Never>?
    private var createTask: Task<Void, Never>?
    /// 最近一次检查通过的地址；输入变了就作废。
    private var availableAddress: String?
    /// 显示的是检查结果（而不是格式提示）时，改输入才提示重新检查。
    private var showsCheckResult = false

    init(provider: SeekMailProvider<SeekMailAPI>, onCreated: @escaping (SeekMailbox) -> Void) {
        self.provider = provider
        self.onCreated = onCreated
        super.init(nibName: nil, bundle: nil)
        title = SeekMailL10n.text("新建邮箱")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit {
        checkTask?.cancel()
        createTask?.cancel()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        keyboardDismissCoordinator = KeyboardDismissCoordinator(rootView: view, backgrounds: [view])
        view.backgroundColor = .systemGroupedBackground
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in
            self?.dismiss(animated: true)
        })
        createItem.style = .done
        createItem.tintColor = .label
        createItem.isEnabled = false
        createItem.accessibilityIdentifier = "seek-mail-create-submit"
        navigationItem.rightBarButtonItem = createItem
        setupLayout()
        updateNote()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        prefixField.becomeFirstResponder()
    }

    var address: String? {
        let prefix = (prefixField.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard prefix.isEmpty == false, prefix.contains("@") == false else { return nil }
        return "\(prefix)@\(Self.domains[max(domainControl.selectedSegmentIndex, 0)])"
    }

    /// 粘贴完整地址时拆成前缀和域名；域名不在可选范围内返回 nil 域名。
    static func split(_ text: String) -> (prefix: String, domainIndex: Int?)? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let at = trimmed.firstIndex(of: "@") else { return nil }
        let domain = trimmed[trimmed.index(after: at)...].lowercased()
        return (String(trimmed[..<at]), domains.firstIndex(of: domain))
    }

    // MARK: - 布局

    private func setupLayout() {
        prefixField.placeholder = SeekMailL10n.text("地址前缀，例如 shop-2026")
        prefixField.font = SeekMailFont.of(.body)
        prefixField.autocapitalizationType = .none
        prefixField.autocorrectionType = .no
        prefixField.spellCheckingType = .no
        prefixField.keyboardType = .asciiCapable
        prefixField.clearButtonMode = .whileEditing
        prefixField.returnKeyType = .done
        prefixField.delegate = self
        prefixField.accessibilityIdentifier = "seek-mail-create-prefix"
        prefixField.addAction(UIAction { [weak self] _ in self?.inputChanged() }, for: .editingChanged)

        var checkConfiguration = UIButton.Configuration.plain()
        checkConfiguration.baseForegroundColor = .label
        var checkTitle = AttributedString(SeekMailL10n.text("检查"))
        checkTitle.font = SeekMailFont.of(.body, weight: .semibold)
        checkConfiguration.attributedTitle = checkTitle
        checkButton.configuration = checkConfiguration
        checkButton.isEnabled = false
        checkButton.accessibilityIdentifier = "seek-mail-create-check"
        checkButton.setContentHuggingPriority(.required, for: .horizontal)
        checkButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        checkButton.addAction(UIAction { [weak self] _ in self?.check() }, for: .touchUpInside)

        domainControl.selectedSegmentIndex = 0
        domainControl.selectedSegmentTintColor = .label
        domainControl.setTitleTextAttributes([.foregroundColor: UIColor.systemBackground], for: .selected)
        domainControl.accessibilityIdentifier = "seek-mail-create-domain"
        domainControl.addAction(UIAction { [weak self] _ in
            self?.updateNote()
            self?.inputChanged()
        }, for: .valueChanged)

        let card = UIView()
        card.backgroundColor = .secondarySystemGroupedBackground
        card.layer.cornerRadius = 12
        card.layer.cornerCurve = .continuous
        prefixField.translatesAutoresizingMaskIntoConstraints = false
        checkButton.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(prefixField)
        card.addSubview(checkButton)

        statusLabel.font = SeekMailFont.of(.footnote)
        statusLabel.numberOfLines = 0
        statusLabel.accessibilityIdentifier = "seek-mail-create-status"
        noteLabel.font = SeekMailFont.of(.footnote)
        noteLabel.textColor = .secondaryLabel
        noteLabel.numberOfLines = 0

        let stack = UIStackView(arrangedSubviews: [card, domainControl, statusLabel, noteLabel])
        stack.axis = .vertical
        stack.spacing = 12
        stack.setCustomSpacing(16, after: card)
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 20),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            prefixField.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 16),
            checkButton.leadingAnchor.constraint(equalTo: prefixField.trailingAnchor, constant: 4),
            checkButton.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -4),
            checkButton.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            prefixField.topAnchor.constraint(equalTo: card.topAnchor),
            prefixField.bottomAnchor.constraint(equalTo: card.bottomAnchor),
            prefixField.heightAnchor.constraint(greaterThanOrEqualToConstant: 48),
            domainControl.heightAnchor.constraint(greaterThanOrEqualToConstant: 32)
        ])
    }

    private func updateNote() {
        let domain = Self.domains[max(domainControl.selectedSegmentIndex, 0)]
        noteLabel.text = domain == "nodeseek.org"
            ? SeekMailL10n.text("nodeseek.org 地址只能收信，不能发信。创建后可在网页中设置别名。")
            : SeekMailL10n.text("创建后会自动复制地址并切换到这个邮箱，可在网页中设置别名。")
    }

    // MARK: - 检查与创建

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        check()
        return false
    }

    /// 输入变了只作废上次的检查结果，不发请求。
    private func inputChanged() {
        checkTask?.cancel()
        checkTask = nil
        let hadResult = showsCheckResult
        showsCheckResult = false
        availableAddress = nil
        if let parts = Self.split(prefixField.text ?? "") {
            guard let index = parts.domainIndex else {
                showStatus(SeekMailL10n.text("只能使用 seek.li 或 nodeseek.org"), color: .systemRed)
                updateButtons()
                return
            }
            prefixField.text = parts.prefix
            if domainControl.selectedSegmentIndex != index {
                domainControl.selectedSegmentIndex = index
                updateNote()
            }
        }
        showStatus(hadResult && address != nil ? SeekMailL10n.text("地址已修改，请重新检查") : nil)
        updateButtons()
    }

    private func check() {
        guard let address, checkTask == nil, createTask == nil else { return }
        // 重新检查期间及失败后，不得沿用旧的可用结果。
        availableAddress = nil
        createItem.isEnabled = false
        showStatus(SeekMailL10n.text("正在检查…"), color: .secondaryLabel)
        checkTask = Task { [weak self] in
            guard let self else { return }
            updateButtons()
            do {
                let result = try await provider.checkMailbox(address: address)
                guard Task.isCancelled == false, address == self.address else { return }
                showsCheckResult = true
                if result.available {
                    availableAddress = address
                    showStatus(SeekMailL10n.format("%@ 可以使用", address), color: .label)
                } else {
                    showStatus(result.message ?? SeekMailL10n.text("这个地址不可用"), color: .systemRed)
                }
            } catch {
                guard Task.isCancelled == false, address == self.address else { return }
                // 被限流也只提示，不自动重试，免得偷偷耗掉额度
                showStatus(SeekMailBindViewController.message(for: error), color: .systemRed)
            }
            checkTask = nil
            updateButtons()
        }
    }

    private func create() {
        guard let address = availableAddress, address == self.address, checkTask == nil, createTask == nil else { return }
        prefixField.resignFirstResponder()
        createTask = Task { [weak self] in
            guard let self else { return }
            setBusy(true)
            do {
                let mailbox = try await provider.createMailbox(address: address)
                onCreated(mailbox)
                dismiss(animated: true)
            } catch {
                createTask = nil
                setBusy(false)
                showStatus(SeekMailBindViewController.message(for: error), color: .systemRed)
            }
        }
    }

    private func setBusy(_ busy: Bool) {
        prefixField.isEnabled = busy == false
        domainControl.isEnabled = busy == false
        checkButton.isEnabled = busy == false && address != nil
        isModalInPresentation = busy
        if busy {
            let spinner = UIActivityIndicatorView(style: .medium)
            spinner.startAnimating()
            navigationItem.rightBarButtonItem = UIBarButtonItem(customView: spinner)
        } else {
            navigationItem.rightBarButtonItem = createItem
            updateButtons()
        }
    }

    private func updateButtons() {
        createItem.isEnabled = availableAddress != nil && availableAddress == address
        checkButton.isEnabled = address != nil && checkTask == nil && createTask == nil
    }

    private func showStatus(_ text: String?, color: UIColor = .secondaryLabel) {
        statusLabel.text = text
        statusLabel.textColor = color
        statusLabel.isHidden = text == nil
    }
}

//
//  SeekMailSettingsViewController.swift
//  nodeseek
//


/// 底部栏邮箱 Tab 是否显示未读数；只影响 Tab 角标，邮箱内的未读标记照常显示。
/// 默认关闭；属于 App 偏好，不随移除 Key 清掉。
enum SeekMailTabBadgeSetting {
    static let didChangeNotification = Notification.Name("SeekMailTabBadgeSetting.didChange")
    private static let key = "seekMail.tabBadgeEnabled"

    static func isEnabled(defaults: UserDefaults = .standard) -> Bool {
        (defaults.object(forKey: key) as? Bool) ?? true
    }

    static func setEnabled(_ enabled: Bool, defaults: UserDefaults = .standard) {
        defaults.set(enabled, forKey: key)
        NotificationCenter.default.post(name: didChangeNotification, object: nil)
    }
}

/// 邮箱设置：原来导航栏「更多」菜单里的偏好、邮箱管理和账号操作集中到这一页。
final class SeekMailSettingsViewController: UIViewController {
    struct Actions {
        /// 新建邮箱的弹窗；创建成功后回调，用于在本页提示。
        var makeCreateMailbox: (_ onCreated: @escaping (SeekMailbox) -> Void) -> UIViewController
        var replaceKey: () -> Void
        /// 用户确认后执行，由入口页清理数据并返回。
        var removeKey: () -> Void
    }

    private enum Section: Int, CaseIterable { case display, mailboxes, key, remove }
    private enum Row {
        case tabBadge, autoRefresh
        case createMailbox, storage, mailboxCount, manage
        case replaceKey
        case removeKey
    }

    private enum StorageState {
        case loading
        case loaded(SeekMailQuota)
        case failed
    }

    private let selectionStore: SeekMailSelectionStore
    private let provider: SeekMailProvider<SeekMailAPI>
    private let actions: Actions
    private let defaults: UserDefaults
    private let tableView = UITableView(frame: .zero, style: .insetGrouped)
    private let toast = SeekMailUndoToast()
    private var storageState: StorageState = .loading
    private var storageTask: Task<Void, Never>?

    init(selectionStore: SeekMailSelectionStore,
         provider: SeekMailProvider<SeekMailAPI>,
         defaults: UserDefaults = .standard,
         actions: Actions) {
        self.selectionStore = selectionStore
        self.provider = provider
        self.defaults = defaults
        self.actions = actions
        super.init(nibName: nil, bundle: nil)
        title = SeekMailL10n.text("邮箱设置")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    deinit {
        storageTask?.cancel()
        NotificationCenter.default.removeObserver(self)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = SeekMailStyle.canvas
        tableView.backgroundColor = SeekMailStyle.canvas
        tableView.dataSource = self
        tableView.delegate = self
        tableView.accessibilityIdentifier = "seek-mail-settings-list"
        tableView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(tableView)
        NSLayoutConstraint.activate([
            tableView.topAnchor.constraint(equalTo: view.topAnchor),
            tableView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            tableView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            tableView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        NotificationCenter.default.addObserver(
            self, selector: #selector(textSizeDidChange),
            name: AppTextSizeSettings.didChangeNotification, object: nil
        )
        loadStorage()
    }

    @objc private func textSizeDidChange() {
        toast.refreshFonts()
        tableView.reloadData()
    }

    private func rows(in section: Section) -> [Row] {
        switch section {
        case .display: return [.tabBadge, .autoRefresh]
        case .mailboxes: return [.createMailbox, .storage, .mailboxCount, .manage]
        case .key: return [.replaceKey]
        case .remove: return [.removeKey]
        }
    }

    // MARK: - 存储用量

    private func loadStorage() {
        storageTask?.cancel()
        storageState = .loading
        reloadQuotaRows()
        storageTask = Task { [weak self, provider] in
            let quota = try? await provider.quota()
            guard let self, Task.isCancelled == false else { return }
            if let quota {
                storageState = .loaded(quota)
            } else {
                storageState = .failed
            }
            reloadQuotaRows()
        }
    }

    private func reloadRow(_ row: Row) {
        guard isViewLoaded else { return }
        for section in Section.allCases {
            if let index = rows(in: section).firstIndex(of: row) {
                tableView.reloadRows(at: [IndexPath(row: index, section: section.rawValue)], with: .none)
            }
        }
    }

    private func reloadQuotaRows() {
        guard isViewLoaded else { return }
        let section = Section.mailboxes
        let paths = [Row.storage, .mailboxCount].compactMap { row in
            rows(in: section).firstIndex(of: row).map { IndexPath(row: $0, section: section.rawValue) }
        }
        tableView.reloadRows(at: paths, with: .none)
    }

    private func storageCell(_ storage: SeekMailQuota.Storage) -> UITableViewCell {
        let cell = UITableViewCell(style: .default, reuseIdentifier: nil)
        cell.backgroundColor = SeekMailStyle.card
        cell.selectionStyle = .none
        cell.accessibilityIdentifier = "seek-mail-settings-storage"
        let title = UILabel()
        title.text = SeekMailL10n.text("存储用量")
        title.font = SeekMailFont.of(.subheadline)
        let detail = UILabel()
        detail.font = SeekMailFont.of(.footnote)
        detail.textColor = .secondaryLabel
        detail.numberOfLines = 0
        let ratio = storage.quota > 0 ? max(0, Double(storage.used) / Double(storage.quota)) : 0
        let percent = storage.usagePercent.map { max(0, $0) } ?? Int(min(ratio * 100, Double(Int32.max)))
        detail.text = "\(SeekMailFormat.bytes(storage.used)) / \(SeekMailFormat.bytes(storage.quota)) · \(percent)%"
        let progress = UIProgressView(progressViewStyle: .default)
        progress.progressTintColor = SeekMailStyle.accent
        progress.trackTintColor = SeekMailStyle.surface
        progress.progress = Float(min(ratio, 1))
        progress.isAccessibilityElement = false
        let stack = UIStackView(arrangedSubviews: [title, detail, progress])
        stack.axis = .vertical
        stack.spacing = 8
        stack.translatesAutoresizingMaskIntoConstraints = false
        cell.contentView.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: cell.contentView.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: cell.contentView.layoutMarginsGuide.trailingAnchor),
            stack.topAnchor.constraint(equalTo: cell.contentView.topAnchor, constant: 12),
            stack.bottomAnchor.constraint(equalTo: cell.contentView.bottomAnchor, constant: -12)
        ])
        cell.isAccessibilityElement = true
        cell.accessibilityLabel = "\(title.text ?? ""), \(detail.text ?? "")"
        return cell
    }

    // MARK: - 自动刷新

    static func autoRefreshTitle(_ seconds: Int) -> String {
        seconds == 0 ? SeekMailL10n.text("关闭") : SeekMailL10n.format("每 %@ 秒", String(seconds))
    }

    /// 用弹出菜单直接选，不再进一层页面；列表回到前台时按新间隔重新计时。
    private func makeAutoRefreshButton() -> UIButton {
        let current = selectionStore.autoRefreshSeconds
        var configuration = UIButton.Configuration.plain()
        configuration.baseForegroundColor = .secondaryLabel
        configuration.image = UIImage(systemName: "chevron.up.chevron.down")
        configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold)
        configuration.imagePlacement = .trailing
        configuration.imagePadding = 4
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 0)
        var title = AttributedString(Self.autoRefreshTitle(current))
        title.font = SeekMailFont.of(.body)
        configuration.attributedTitle = title
        let button = UIButton(configuration: configuration)
        button.menu = UIMenu(children: SeekMailSelectionStore.autoRefreshOptions.map { seconds in
            UIAction(title: Self.autoRefreshTitle(seconds), state: seconds == current ? .on : .off) { [weak self] _ in
                self?.selectionStore.autoRefreshSeconds = seconds
                self?.reloadRow(.autoRefresh)
            }
        })
        button.showsMenuAsPrimaryAction = true
        button.accessibilityLabel = SeekMailL10n.text("自动刷新")
        button.accessibilityValue = Self.autoRefreshTitle(current)
        button.accessibilityIdentifier = "seek-mail-settings-auto-refresh"
        button.sizeToFit()
        return button
    }

    // MARK: - 操作

    @objc private func tabBadgeChanged(_ sender: UISwitch) {
        SeekMailTabBadgeSetting.setEnabled(sender.isOn, defaults: defaults)
    }

    private func presentCreateMailbox() {
        let controller = actions.makeCreateMailbox { [weak self] mailbox in
            guard let self else { return }
            toast.showMessage(SeekMailL10n.format("已创建并复制 %@", mailbox.address), in: view)
            loadStorage()
        }
        present(controller, animated: true)
    }

    private func confirmRemoveKey() {
        let alert = UIAlertController(
            title: SeekMailL10n.text("移除 API Key？"),
            message: SeekMailL10n.text("本机保存的 Key 会被删除，邮箱数据不受影响。之后需要重新粘贴 Key 才能查看邮件。"),
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: SeekMailL10n.text("取消"), style: .cancel))
        alert.addAction(UIAlertAction(title: SeekMailL10n.text("移除"), style: .destructive) { [weak self] _ in
            self?.actions.removeKey()
        })
        present(alert, animated: true)
    }
}

// MARK: - UITableViewDataSource / Delegate

extension SeekMailSettingsViewController: UITableViewDataSource, UITableViewDelegate {
    func numberOfSections(in tableView: UITableView) -> Int {
        Section.allCases.count
    }

    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        Section(rawValue: section).map { rows(in: $0).count } ?? 0
    }

    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        switch Section(rawValue: section) {
        case .display: return SeekMailL10n.text("显示与刷新")
        case .mailboxes: return SeekMailL10n.text("邮箱与存储")
        case .key: return "API Key"
        case .remove, .none: return nil
        }
    }

    func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
        Section(rawValue: section) == .display
            ? SeekMailL10n.text("关闭后只隐藏侧边抽屉栏与设置入口的未读数字，邮箱内的未读标记不受影响。")
            : nil
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        guard let section = Section(rawValue: indexPath.section) else { return UITableViewCell() }
        let row = rows(in: section)[indexPath.row]
        if row == .storage, case .loaded(let quota) = storageState, let storage = quota.storage {
            return storageCell(storage)
        }
        let cell = UITableViewCell(style: .default, reuseIdentifier: nil)
        var content = UIListContentConfiguration.valueCell()
        content.textProperties.font = SeekMailFont.of(.subheadline)
        content.textProperties.numberOfLines = 0
        content.secondaryTextProperties.font = SeekMailFont.of(.footnote)
        content.secondaryTextProperties.color = .secondaryLabel
        content.secondaryTextProperties.numberOfLines = 0

        switch row {
        case .tabBadge:
            content.text = SeekMailL10n.text("入口显示未读角标")
            let toggle = UISwitch()
            toggle.isOn = SeekMailTabBadgeSetting.isEnabled(defaults: defaults)
            toggle.onTintColor = SeekMailStyle.accent
            toggle.accessibilityIdentifier = "seek-mail-settings-tab-badge"
            toggle.addTarget(self, action: #selector(tabBadgeChanged(_:)), for: .valueChanged)
            cell.accessoryView = toggle
            cell.selectionStyle = .none
        case .autoRefresh:
            content.text = SeekMailL10n.text("自动刷新")
            cell.accessoryView = makeAutoRefreshButton()
            cell.selectionStyle = .none
        case .createMailbox:
            content.text = SeekMailL10n.text("新建邮箱")
            cell.accessoryType = .disclosureIndicator
        case .storage:
            content.text = SeekMailL10n.text("存储用量")
            switch storageState {
            case .loading:
                let spinner = UIActivityIndicatorView(style: .medium)
                spinner.startAnimating()
                cell.accessoryView = spinner
                cell.selectionStyle = .none
            case .loaded:
                content.secondaryText = SeekMailL10n.text("暂无数据")
                cell.selectionStyle = .none
            case .failed:
                content.secondaryText = SeekMailL10n.text("暂时无法获取，点按重试")
            }
        case .mailboxCount:
            content.text = SeekMailL10n.text("邮箱数量")
            switch storageState {
            case .loading:
                content.secondaryText = SeekMailL10n.text("加载中…")
            case .loaded(let quota):
                content.secondaryText = quota.mailboxes.map { SeekMailL10n.format("%@ 个", String($0.count)) }
                    ?? SeekMailL10n.text("暂无数据")
            case .failed:
                content.secondaryText = SeekMailL10n.text("暂时无法获取，点按重试")
            }
            if case .failed = storageState {} else { cell.selectionStyle = .none }
        case .manage:
            content.text = SeekMailL10n.text("在网页中管理")
            let icon = UIImageView(image: UIImage(systemName: "arrow.up.right.square"))
            icon.tintColor = .tertiaryLabel
            cell.accessoryView = icon
            cell.accessibilityTraits = .link
        case .replaceKey:
            content.text = SeekMailL10n.text("更换 API Key")
            cell.accessoryType = .disclosureIndicator
        case .removeKey:
            content = UIListContentConfiguration.cell()
            content.text = SeekMailL10n.text("移除 Key 并退出")
            content.textProperties.font = SeekMailFont.of(.subheadline)
            content.textProperties.color = .systemRed
            content.textProperties.alignment = .center
            content.textProperties.numberOfLines = 0
        }
        let symbol: String?
        switch row {
        case .tabBadge: symbol = "bell.badge"
        case .autoRefresh: symbol = "arrow.clockwise"
        case .createMailbox: symbol = "envelope.badge.plus"
        case .storage: symbol = "externaldrive"
        case .mailboxCount: symbol = "tray.2"
        case .manage: symbol = "safari"
        case .replaceKey: symbol = "key"
        case .removeKey: symbol = nil
        }
        if let symbol {
            content.image = UIImage(systemName: symbol)
            content.imageProperties.tintColor = SeekMailStyle.accent
            content.imageProperties.maximumSize = CGSize(width: 20, height: 20)
            content.imageToTextPadding = 12
        }
        cell.backgroundColor = SeekMailStyle.card
        cell.contentConfiguration = content
        cell.accessibilityIdentifier = "seek-mail-settings-\(row)"
        return cell
    }

    func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool {
        guard let section = Section(rawValue: indexPath.section) else { return false }
        switch rows(in: section)[indexPath.row] {
        case .tabBadge, .autoRefresh: return false
        case .storage, .mailboxCount:
            if case .failed = storageState { return true }
            return false
        default: return true
        }
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard let section = Section(rawValue: indexPath.section) else { return }
        switch rows(in: section)[indexPath.row] {
        case .createMailbox: presentCreateMailbox()
        case .storage, .mailboxCount: loadStorage()
        case .manage: present(SFSafariViewController(url: SeekMailLinks.manage), animated: true)
        case .replaceKey: actions.replaceKey()
        case .removeKey: confirmRemoveKey()
        case .tabBadge, .autoRefresh: break
        }
    }
}
