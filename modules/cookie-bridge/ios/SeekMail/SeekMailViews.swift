//
//  SeekMailViews.swift
//  CookieBridge (NodeDock)
//

import UIKit

//
//  SeekMailFont.swift
//  nodeseek
//


/// 邮箱文字统一跟随 App 的「字体大小」设置；基准字号对应系统默认档的文字样式。
enum SeekMailFont {
    static func of(_ style: UIFont.TextStyle, weight: UIFont.Weight = .regular,
                   pointOffset: CGFloat = AppTextSizeSettings.shared.pointOffset) -> UIFont {
        AppTypography.font(basePointSize: basePointSize(for: style), weight: weight, pointOffset: pointOffset)
    }

    static func system(_ basePointSize: CGFloat, weight: UIFont.Weight = .regular) -> UIFont {
        AppTypography.font(basePointSize: basePointSize, weight: weight)
    }

    static func digits(_ basePointSize: CGFloat, weight: UIFont.Weight) -> UIFont {
        AppTypography.monospacedDigitFont(basePointSize: basePointSize, weight: weight)
    }

    /// HTML 正文的字号（px），和纯文本正文一致。
    static var bodyPixelSize: Int { Int(AppTextSizeSettings.adjustedPointSize(basePointSize: 17)) }

    private static func basePointSize(for style: UIFont.TextStyle) -> CGFloat {
        switch style {
        case .title2: return 22
        case .subheadline: return 15
        case .footnote: return 13
        case .caption1: return 12
        default: return 17
        }
    }
}

//
//  SeekMailCells.swift
//  nodeseek
//


enum SeekMailFormat {
    /// 今天显示时间，昨天显示「昨天」，今年显示月日，更早带年份。
    static func listTime(_ date: Date?, now: Date = Date(), calendar: Calendar = .current) -> String {
        guard let date else { return "" }
        let formatter = DateFormatter()
        formatter.locale = .current
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        if calendar.isDate(date, inSameDayAs: now) {
            formatter.setLocalizedDateFormatFromTemplate("jm")
        } else if let yesterday = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(date, inSameDayAs: yesterday) {
            return SeekMailL10n.text("昨天")
        } else if calendar.component(.year, from: date) == calendar.component(.year, from: now) {
            formatter.setLocalizedDateFormatFromTemplate("MMMd")
        } else {
            formatter.setLocalizedDateFormatFromTemplate("yMMMd")
        }
        return formatter.string(from: date)
    }

    static func detailTime(_ date: Date?) -> String {
        guard let date else { return "" }
        let formatter = DateFormatter()
        formatter.locale = .current
        formatter.setLocalizedDateFormatFromTemplate("yMMMdjm")
        return formatter.string(from: date)
    }

    /// 只写「几分钟前收到」，不暗示验证码的有效期。
    static func receivedAgo(_ date: Date?, now: Date = Date()) -> String {
        guard let date else { return "" }
        let minutes = Int(max(0, now.timeIntervalSince(date)) / 60)
        return minutes < 1 ? SeekMailL10n.text("刚刚收到") : SeekMailL10n.format("%@ 分钟前收到", String(minutes))
    }

    static func bytes(_ value: Int64) -> String {
        ByteCountFormatter.string(fromByteCount: value, countStyle: .file)
    }

    /// 摘要只显示一行，把换行和连续空白压成一个空格。
    static func preview(_ text: String) -> String {
        text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    /// 搜索关键字在本地加粗高亮。
    static func highlighted(_ text: String, keyword: String, font: UIFont, color: UIColor) -> NSAttributedString {
        let result = NSMutableAttributedString(string: text, attributes: [.font: font, .foregroundColor: color])
        let trimmed = keyword.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.isEmpty == false else { return result }
        let nsText = text as NSString
        var range = NSRange(location: 0, length: nsText.length)
        while true {
            let found = nsText.range(of: trimmed, options: [.caseInsensitive, .diacriticInsensitive], range: range)
            guard found.location != NSNotFound else { break }
            result.addAttributes([
                .backgroundColor: UIColor.systemYellow.withAlphaComponent(0.35),
                .foregroundColor: UIColor.label
            ], range: found)
            let next = found.location + found.length
            range = NSRange(location: next, length: nsText.length - next)
        }
        return result
    }
}

/// 黑白主题的反色胶囊按钮：.label 底、.systemBackground 字。
@MainActor
enum SeekMailStyle {
    static var accent: UIColor = UIColor(red: 1, green: 0.27, blue: 0, alpha: 1)
    static let canvas = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.102, green: 0.102, blue: 0.106, alpha: 1)
            : UIColor(red: 0.965, green: 0.969, blue: 0.973, alpha: 1)
    }
    static let card = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.153, green: 0.153, blue: 0.161, alpha: 1)
            : .white
    }
    static let surface = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.204, green: 0.208, blue: 0.212, alpha: 1)
            : UIColor(red: 0.949, green: 0.953, blue: 0.961, alpha: 1)
    }

    static func setAccent(hex: String?) {
        let value = (hex ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard value.count == 6, let rgb = UInt32(value, radix: 16) else {
            accent = UIColor(red: 1, green: 0.27, blue: 0, alpha: 1)
            return
        }
        accent = UIColor(red: CGFloat((rgb >> 16) & 255) / 255,
                         green: CGFloat((rgb >> 8) & 255) / 255,
                         blue: CGFloat(rgb & 255) / 255, alpha: 1)
    }

    static func codeButtonConfiguration(_ title: String, compact: Bool) -> UIButton.Configuration {
        var configuration = UIButton.Configuration.filled()
        configuration.baseBackgroundColor = accent.withAlphaComponent(0.12)
        configuration.baseForegroundColor = accent
        configuration.cornerStyle = .capsule
        configuration.contentInsets = compact
            ? NSDirectionalEdgeInsets(top: 4, leading: 9, bottom: 4, trailing: 9)
            : NSDirectionalEdgeInsets(top: 7, leading: 14, bottom: 7, trailing: 14)
        var attributes = AttributeContainer()
        attributes.font = compact
            ? SeekMailFont.digits(14, weight: .semibold)
            : SeekMailFont.system(15, weight: .semibold)
        configuration.attributedTitle = AttributedString(title, attributes: attributes)
        return configuration
    }

    /// 复制后原位显示「已复制」约 2 秒，并给一下轻触觉反馈。
    static func copy(_ text: String, feedbackOn button: UIButton, compact: Bool) {
        UIPasteboard.general.string = text
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        let original = button.configuration
        button.configuration = codeButtonConfiguration(SeekMailL10n.text("已复制"), compact: compact)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak button] in
            guard let button, button.configuration?.title == SeekMailL10n.text("已复制") else { return }
            button.configuration = original
        }
    }
}

final class SeekMailCell: UITableViewCell {
    static let reuseIdentifier = "SeekMailCell"

    private let unreadDot = UIView()
    private let senderLabel = UILabel()
    private let flagView = UIImageView(image: UIImage(systemName: "star.fill"))
    private let attachmentView = UIImageView(image: UIImage(systemName: "paperclip"))
    private let timeLabel = UILabel()
    private let subjectLabel = UILabel()
    private let previewLabel = UILabel()
    private let codeButton = UIButton(type: .system)
    private var code: String?

    var onCopyCode: ((String) -> Void)?

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        setup()
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    private func setup() {
        unreadDot.backgroundColor = SeekMailStyle.accent
        unreadDot.layer.cornerRadius = 3
        unreadDot.translatesAutoresizingMaskIntoConstraints = false

        senderLabel.font = SeekMailFont.of(.body)
        senderLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        timeLabel.font = SeekMailFont.of(.footnote)
        timeLabel.textColor = .secondaryLabel
        timeLabel.setContentHuggingPriority(.required, for: .horizontal)
        timeLabel.setContentCompressionResistancePriority(.required, for: .horizontal)
        flagView.tintColor = .systemOrange
        flagView.preferredSymbolConfiguration = UIImage.SymbolConfiguration(textStyle: .caption1)
        attachmentView.tintColor = .secondaryLabel
        attachmentView.preferredSymbolConfiguration = UIImage.SymbolConfiguration(textStyle: .caption1)
        [flagView, attachmentView].forEach { $0.setContentHuggingPriority(.required, for: .horizontal) }

        subjectLabel.font = SeekMailFont.of(.subheadline)
        previewLabel.font = SeekMailFont.of(.subheadline)
        previewLabel.textColor = .secondaryLabel

        codeButton.accessibilityIdentifier = "seek-mail-row-code"
        codeButton.setContentHuggingPriority(.required, for: .horizontal)
        codeButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        codeButton.addAction(UIAction { [weak self] _ in
            guard let self, let code else { return }
            SeekMailStyle.copy(code, feedbackOn: codeButton, compact: true)
            onCopyCode?(code)
        }, for: .touchUpInside)

        let topRow = UIStackView(arrangedSubviews: [senderLabel, flagView, attachmentView, timeLabel])
        topRow.spacing = 6
        topRow.alignment = .firstBaseline
        let textStack = UIStackView(arrangedSubviews: [topRow, subjectLabel, previewLabel])
        textStack.axis = .vertical
        textStack.spacing = 2
        let row = UIStackView(arrangedSubviews: [textStack, codeButton])
        row.spacing = 10
        row.alignment = .center
        row.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(unreadDot)
        contentView.addSubview(row)
        NSLayoutConstraint.activate([
            unreadDot.widthAnchor.constraint(equalToConstant: 6),
            unreadDot.heightAnchor.constraint(equalToConstant: 6),
            unreadDot.centerXAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12),
            unreadDot.centerYAnchor.constraint(equalTo: senderLabel.centerYAnchor),
            row.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 24),
            row.trailingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.trailingAnchor),
            row.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12),
            row.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12)
        ])
        separatorInset = UIEdgeInsets(top: 0, left: 24, bottom: 0, right: 0)
    }

    func configure(mail: SeekMail, recipient: SeekMailboxDisplay?, keyword: String) {
        unreadDot.isHidden = mail.isRead
        let sender = mail.fromName ?? mail.fromAddress
        senderLabel.font = SeekMailFont.of(.subheadline).withWeight(mail.isRead ? .medium : .semibold)
        senderLabel.attributedText = SeekMailFormat.highlighted(sender, keyword: keyword, font: senderLabel.font, color: .label)
        flagView.isHidden = mail.isFlagged == false
        attachmentView.isHidden = mail.hasAttachments == false
        timeLabel.font = SeekMailFont.of(.footnote)
        timeLabel.text = SeekMailFormat.listTime(mail.receivedAt)

        let subject = mail.subject.isEmpty ? SeekMailL10n.text("（无主题）") : mail.subject
        let subjectFont = SeekMailFont.of(.subheadline).withWeight(mail.isRead ? .regular : .semibold)
        subjectLabel.attributedText = SeekMailFormat.highlighted(subject, keyword: keyword, font: subjectFont, color: .label)

        let previewFont = SeekMailFont.of(.footnote)
        let preview = NSMutableAttributedString()
        if let recipient {
            preview.append(NSAttributedString(string: "→ \(recipient.title) · ", attributes: [
                .font: previewFont, .foregroundColor: UIColor.secondaryLabel
            ]))
        }
        preview.append(SeekMailFormat.highlighted(SeekMailFormat.preview(mail.bodyText), keyword: keyword,
                                                  font: previewFont, color: .secondaryLabel))
        previewLabel.attributedText = preview

        code = mail.verificationCode
        codeButton.isHidden = code == nil
        if let code { codeButton.configuration = SeekMailStyle.codeButtonConfiguration(code, compact: true) }

        var parts = [mail.isRead ? nil : SeekMailL10n.text("未读"), sender, subject, mail.isFlagged ? SeekMailL10n.text("已加星标") : nil,
                     mail.hasAttachments ? SeekMailL10n.text("有附件") : nil, timeLabel.text]
        if let code { parts.append(SeekMailL10n.format("验证码 %@", code)) }
        accessibilityLabel = parts.compactMap { $0 }.joined(separator: "，")
    }
}

/// 首次加载时的骨架行。
final class SeekMailSkeletonCell: UITableViewCell {
    static let reuseIdentifier = "SeekMailSkeletonCell"

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        selectionStyle = .none
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true

        let container = UIView()
        container.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(container)

        let ratios: [CGFloat] = [0.45, 0.80, 0.65]
        for (index, ratio) in ratios.enumerated() {
            let bar = UIView()
            bar.backgroundColor = .secondarySystemFill
            bar.layer.cornerRadius = 5
            bar.layer.cornerCurve = .continuous
            bar.translatesAutoresizingMaskIntoConstraints = false
            container.addSubview(bar)
            NSLayoutConstraint.activate([
                bar.leadingAnchor.constraint(equalTo: container.leadingAnchor, constant: 24),
                bar.topAnchor.constraint(equalTo: container.topAnchor, constant: 14 + CGFloat(index) * 20),
                bar.widthAnchor.constraint(equalTo: container.widthAnchor, multiplier: ratio, constant: -24),
                bar.heightAnchor.constraint(equalToConstant: 11)
            ])
        }

        let heightConstraint = container.heightAnchor.constraint(equalToConstant: 79)
        heightConstraint.priority = .defaultHigh
        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            container.topAnchor.constraint(equalTo: contentView.topAnchor),
            container.bottomAnchor.constraint(equalTo: contentView.bottomAnchor),
            heightConstraint
        ])
        separatorInset = UIEdgeInsets(top: 0, left: 24, bottom: 0, right: 0)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
}

/// 顶部验证码卡片：只放当前范围最新的一条。
final class SeekMailCodeCell: UITableViewCell {
    static let reuseIdentifier = "SeekMailCodeCell"

    private let codeLabel = UILabel()
    private let detailLabel = UILabel()
    private let copyButton = UIButton(type: .system)
    private var code: String?

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        selectionStyle = .none
        backgroundColor = .clear
        let card = UIView()
        card.backgroundColor = .secondarySystemBackground
        card.layer.cornerRadius = 12
        card.layer.cornerCurve = .continuous
        card.translatesAutoresizingMaskIntoConstraints = false

        codeLabel.font = SeekMailFont.digits(26, weight: .bold)
        codeLabel.adjustsFontSizeToFitWidth = true
        codeLabel.minimumScaleFactor = 0.6
        codeLabel.accessibilityIdentifier = "seek-mail-code-card-code"
        detailLabel.font = SeekMailFont.of(.footnote)
        detailLabel.textColor = .secondaryLabel
        detailLabel.lineBreakMode = .byTruncatingMiddle
        copyButton.configuration = SeekMailStyle.codeButtonConfiguration(SeekMailL10n.text("复制"), compact: false)
        copyButton.accessibilityIdentifier = "seek-mail-code-card-copy"
        copyButton.setContentHuggingPriority(.required, for: .horizontal)
        copyButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        copyButton.addAction(UIAction { [weak self] _ in
            guard let self, let code else { return }
            SeekMailStyle.copy(code, feedbackOn: copyButton, compact: false)
        }, for: .touchUpInside)

        let text = UIStackView(arrangedSubviews: [codeLabel, detailLabel])
        text.axis = .vertical
        text.spacing = 2
        let row = UIStackView(arrangedSubviews: [text, copyButton])
        row.alignment = .center
        row.spacing = 12
        row.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(row)
        contentView.addSubview(card)
        NSLayoutConstraint.activate([
            card.leadingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.leadingAnchor),
            card.trailingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.trailingAnchor),
            card.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 8),
            card.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -8),
            row.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            row.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
            row.topAnchor.constraint(equalTo: card.topAnchor, constant: 10),
            row.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -10)
        ])
        separatorInset = UIEdgeInsets(top: 0, left: 10_000, bottom: 0, right: 0)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func configure(mail: SeekMail, recipient: SeekMailboxDisplay?) {
        code = mail.verificationCode
        // 每次配置时取当前字号，调整「字体大小」后刷新列表即可生效
        codeLabel.font = SeekMailFont.digits(26, weight: .bold)
        detailLabel.font = SeekMailFont.of(.footnote)
        codeLabel.text = mail.verificationCode
        let sender = mail.fromName ?? mail.fromAddress
        let target = recipient.map { " → \($0.title)" } ?? ""
        detailLabel.text = "\(sender)\(target) · \(SeekMailFormat.receivedAgo(mail.receivedAt))"
        copyButton.configuration = SeekMailStyle.codeButtonConfiguration(SeekMailL10n.text("复制"), compact: false)
        accessibilityElements = [codeLabel, detailLabel, copyButton]
        codeLabel.accessibilityLabel = SeekMailL10n.format("最新验证码 %@", mail.verificationCode ?? "")
    }
}

private extension UIFont {
    func withWeight(_ weight: UIFont.Weight) -> UIFont {
        let descriptor = fontDescriptor.addingAttributes([.traits: [UIFontDescriptor.TraitKey.weight: weight]])
        return UIFont(descriptor: descriptor, size: pointSize)
    }
}

//
//  SeekMailMailboxTagsView.swift
//  nodeseek
//


/// 一个邮箱标签；id 为 nil 表示「全部」。
struct SeekMailMailboxTag: Equatable {
    let id: Int64?
    let title: String
    let unread: Int
    /// 完整地址，长按标签可复制；「全部」没有。
    var address: String? = nil

    /// 「名称 (9)」里括号部分；没有未读时不显示。
    var countText: String? {
        guard unread > 0 else { return nil }
        return " (\(unread > 99 ? "99+" : String(unread)))"
    }
}

extension SeekMailInboxModel {
    var mailboxTags: [SeekMailMailboxTag] {
        guard mailboxes.isEmpty == false else { return [] }
        let all = SeekMailMailboxTag(id: nil, title: SeekMailL10n.text("全部"), unread: unreadTotal ?? 0)
        return [all] + mailboxOrder.compactMap { id in
            names[id].map { SeekMailMailboxTag(id: id, title: $0.title, unread: unreadByMailbox[id] ?? 0, address: $0.address) }
        }
    }
}

/// 邮箱标签平铺，固定在列表上方。超过两行默认折叠，选中的邮箱始终可见；展开后最多占半屏，再多就在区域内滚动。
final class SeekMailMailboxTagsView: UIView {
    var onSelect: ((Int64?) -> Void)?
    var onToggle: ((Bool) -> Void)?
    /// 注册网站时要填自己的地址，长按标签直接复制。
    var onCopyAddress: ((String) -> Void)?
    /// 行尾的邮箱设置入口，固定在第一行右侧，不随标签折叠或滚动。
    var onSettings: (() -> Void)?
    private(set) var isExpanded = false

    static let collapsedRows = 2
    /// 字号调大时标签跟着变高，默认档是 30。
    private static var rowHeight: CGFloat { max(30, ceil(SeekMailFont.system(14).lineHeight) + 12) }
    private static let spacing: CGFloat = 8
    private static let insets = UIEdgeInsets(top: 8, left: 16, bottom: 10, right: 16)

    private let scrollView = UIScrollView()
    private let toggleButton = UIButton(type: .system)
    private let settingsButton = UIButton(type: .system)
    private let settingsDivider = UIView()
    private static let settingsWidth: CGFloat = 44
    private var tags: [SeekMailMailboxTag] = []
    private var selectedID: Int64?
    private var needsSelectedScroll = true
    private var buttons: [UIButton] = []
    private var stableWidths: [CGFloat] = []
    private var measuredFontSize: CGFloat = 0
    private lazy var heightConstraint: NSLayoutConstraint = {
        let constraint = heightAnchor.constraint(equalToConstant: Self.insets.top + Self.rowHeight + Self.insets.bottom)
        constraint.priority = .defaultHigh
        return constraint
    }()

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        accessibilityIdentifier = "seek-mail-tags"
        scrollView.showsHorizontalScrollIndicator = false
        scrollView.alwaysBounceVertical = false
        addSubview(scrollView)
        toggleButton.accessibilityIdentifier = "seek-mail-tags-toggle"
        toggleButton.addAction(UIAction { [weak self] _ in self?.toggle() }, for: .touchUpInside)
        scrollView.addSubview(toggleButton)
        configureSettingsButton()
        let separator = UIView()
        separator.backgroundColor = .separator
        separator.translatesAutoresizingMaskIntoConstraints = false
        addSubview(separator)
        NSLayoutConstraint.activate([
            heightConstraint,
            separator.leadingAnchor.constraint(equalTo: leadingAnchor),
            separator.trailingAnchor.constraint(equalTo: trailingAnchor),
            separator.bottomAnchor.constraint(equalTo: bottomAnchor),
            separator.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale)
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func update(tags: [SeekMailMailboxTag], selectedID: Int64?, expanded: Bool) {
        if tags.map(\.id) != self.tags.map(\.id) {
            stableWidths = []
            buttons.forEach { $0.removeFromSuperview() }
            buttons = tags.map { tag in
                let button = UIButton(type: .system)
                button.accessibilityIdentifier = tag.id.map { "seek-mail-tag-\($0)" } ?? "seek-mail-tag-all"
                button.addAction(UIAction { [weak self] _ in self?.onSelect?(tag.id) }, for: .touchUpInside)
                scrollView.addSubview(button)
                return button
            }
        }
        if self.selectedID != selectedID || self.tags.map(\.id) != tags.map(\.id) {
            needsSelectedScroll = true
        }
        self.tags = tags
        self.selectedID = selectedID
        isExpanded = expanded
        styleSettingsButton()
        for (tag, button) in zip(tags, buttons) {
            UIView.performWithoutAnimation {
                style(button, tag: tag, selected: tag.id == selectedID)
            }
            button.menu = tag.address.map { address in
                UIMenu(title: address, children: [
                    UIAction(title: SeekMailL10n.text("复制地址"), image: UIImage(systemName: "doc.on.doc")) { [weak self] _ in
                        self?.onCopyAddress?(address)
                    }
                ])
            }
            button.accessibilityHint = tag.address == nil ? nil : SeekMailL10n.text("长按复制地址")
        }
        setNeedsLayout()
    }

    private func configureSettingsButton() {
        settingsDivider.backgroundColor = .separator
        addSubview(settingsDivider)
        settingsButton.accessibilityLabel = SeekMailL10n.text("邮箱设置")
        settingsButton.accessibilityIdentifier = "seek-mail-settings"
        settingsButton.addAction(UIAction { [weak self] _ in self?.onSettings?() }, for: .touchUpInside)
        addSubview(settingsButton)
        styleSettingsButton()
    }

    /// 和「全部已读」一样用次级文字色的图标，不抢标签的视觉重心。
    private func styleSettingsButton() {
        var configuration = UIButton.Configuration.plain()
        configuration.baseForegroundColor = .secondaryLabel
        configuration.image = UIImage(systemName: "gearshape")
        configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(font: SeekMailFont.system(16))
        configuration.contentInsets = .zero
        settingsButton.configuration = configuration
    }

    // MARK: - 布局

    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.width > 0 else { return }
        // 设置按钮占住右侧一列，标签只在左侧排布
        let settingsX = bounds.width - 6 - Self.settingsWidth
        settingsButton.frame = CGRect(x: settingsX, y: max(Self.insets.top - 7, 0), width: Self.settingsWidth, height: Self.rowHeight + 14)
        let dividerHeight = min(18, Self.rowHeight - 8)
        settingsDivider.frame = CGRect(x: settingsX - 1 / UIScreen.main.scale, y: Self.insets.top + (Self.rowHeight - dividerHeight) / 2,
                                       width: 1 / UIScreen.main.scale, height: dividerHeight)
        settingsDivider.isHidden = buttons.isEmpty
        scrollView.frame = CGRect(x: 0, y: 0, width: max(0, settingsDivider.frame.minX - 8), height: bounds.height)
        let available = max(1, scrollView.bounds.width - Self.insets.left)
        let fontSize = SeekMailFont.system(14).pointSize
        if measuredFontSize != fontSize {
            stableWidths = []
            measuredFontSize = fontSize
        }
        // 数字减少或归零时保留已占用宽度，避免标签反复换行、推动整张列表。
        let measured = buttons.map { ceil($0.sizeThatFits(CGSize(width: available, height: Self.rowHeight)).width) }
        stableWidths = measured.enumerated().map { index, width in
            max(width, stableWidths.indices.contains(index) ? stableWidths[index] : 0)
        }
        let widths = stableWidths.map { min($0, available) }

        var x = Self.insets.left
        for (index, button) in buttons.enumerated() {
            button.isHidden = false
            button.frame = CGRect(x: x, y: Self.insets.top, width: widths[index], height: Self.rowHeight)
            x += widths[index] + Self.spacing
        }
        toggleButton.isHidden = true
        let height = Self.insets.top + Self.rowHeight + Self.insets.bottom
        scrollView.contentSize = CGSize(width: x + Self.insets.right, height: height)
        scrollView.isScrollEnabled = scrollView.contentSize.width > scrollView.bounds.width
        if heightConstraint.constant != height { heightConstraint.constant = height }
        if needsSelectedScroll, let index = tags.firstIndex(where: { $0.id == selectedID }), buttons.indices.contains(index) {
            needsSelectedScroll = false
            scrollView.scrollRectToVisible(buttons[index].frame.insetBy(dx: -8, dy: 0), animated: false)
        }
    }

    /// 折叠时尽量多放标签，但要和「展开 N 个」一起挤进两行；选中的邮箱在被折叠的部分时，换到可见的最后一位。
    private func collapsedPlan(widths: [CGFloat], available: CGFloat) -> ([Int], String) {
        let selectedIndex = tags.firstIndex { $0.id == selectedID }
        for count in stride(from: widths.count - 1, through: 1, by: -1) {
            var indices = Array(0..<count)
            if let selectedIndex, selectedIndex >= count { indices[count - 1] = selectedIndex }
            let title = SeekMailL10n.format("展开 %@ 个", String(widths.count - count))
            styleToggle(title: title)
            let toggleWidth = ceil(toggleButton.sizeThatFits(CGSize(width: available, height: Self.rowHeight)).width)
            if flow(indices.map { widths[$0] } + [toggleWidth], available: available).rows <= Self.collapsedRows {
                return (indices, title)
            }
        }
        return ([selectedIndex ?? 0], SeekMailL10n.format("展开 %@ 个", String(widths.count - 1)))
    }

    private func flow(_ widths: [CGFloat], available: CGFloat) -> (frames: [CGRect], rows: Int) {
        var frames: [CGRect] = []
        var x: CGFloat = 0
        var row = 0
        for width in widths {
            if x > 0, x + width > available {
                row += 1
                x = 0
            }
            let y = Self.insets.top + CGFloat(row) * (Self.rowHeight + Self.spacing)
            frames.append(CGRect(x: Self.insets.left + x, y: y, width: width, height: Self.rowHeight))
            x += width + Self.spacing
        }
        return (frames, widths.isEmpty ? 0 : row + 1)
    }

    private func toggle() {
        isExpanded.toggle()
        onToggle?(isExpanded)
        setNeedsLayout()
        UIView.animate(withDuration: window == nil ? 0 : 0.25, delay: 0, options: [.beginFromCurrentState, .curveEaseOut]) {
            self.superview?.layoutIfNeeded()
        }
    }

    // MARK: - 样式

    private func style(_ button: UIButton, tag: SeekMailMailboxTag, selected: Bool) {
        var configuration = UIButton.Configuration.filled()
        configuration.cornerStyle = .capsule
        configuration.baseBackgroundColor = selected ? SeekMailStyle.accent.withAlphaComponent(0.12) : SeekMailStyle.surface
        let foreground: UIColor = selected ? SeekMailStyle.accent : .label
        configuration.baseForegroundColor = foreground
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12)
        configuration.titleLineBreakMode = .byTruncatingMiddle
        var title = AttributedString(tag.title)
        title.font = SeekMailFont.system(14, weight: selected ? .semibold : .regular)
        if let count = tag.countText {
            var suffix = AttributedString(count)
            suffix.font = SeekMailFont.system(14, weight: .regular)
            suffix.foregroundColor = foreground.withAlphaComponent(0.62)
            title += suffix
        }
        configuration.attributedTitle = title
        button.configuration = configuration
        button.accessibilityLabel = tag.unread > 0 ? SeekMailL10n.format("%@，%@ 封未读", tag.title, String(tag.unread)) : tag.title
        button.accessibilityTraits = selected ? [.button, .selected] : .button
    }

    private func styleToggle(title: String) {
        var configuration = UIButton.Configuration.plain()
        configuration.baseForegroundColor = .secondaryLabel
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 6)
        configuration.image = UIImage(systemName: isExpanded ? "chevron.up" : "chevron.down")
        configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold)
        configuration.imagePlacement = .trailing
        configuration.imagePadding = 3
        var text = AttributedString(title)
        text.font = SeekMailFont.system(14)
        configuration.attributedTitle = text
        toggleButton.configuration = configuration
    }
}
