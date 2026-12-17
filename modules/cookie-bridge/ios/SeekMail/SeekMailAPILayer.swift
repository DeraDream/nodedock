//
//  SeekMailAPILayer.swift
//  CookieBridge (NodeDock)
//

import CryptoKit
import Foundation
import Security
import UIKit

//
//  SeekMailTargetType.swift
//  nodeseek
//


/// 仿 Moya 的接口描述：每个接口是一个 case，由 Provider 统一转成 URLRequest。
/// 只覆盖邮箱模块用到的能力，没有引入 Moya 是为了不让包体积增加约 10%。
protocol SeekMailTargetType {
    var baseURL: URL { get }
    var path: String { get }
    var method: SeekMailHTTPMethod { get }
    var task: SeekMailTask { get }
    var headers: [String: String]? { get }
    /// 是否需要带 Bearer Key，默认需要。
    var requiresAuthorization: Bool { get }
    /// 接口需要的 Key 权限，403 时用来提示用户缺哪一项。
    var requiredScope: String? { get }
}

extension SeekMailTargetType {
    var headers: [String: String]? { nil }
    var requiresAuthorization: Bool { true }
    var requiredScope: String? { nil }
}

enum SeekMailHTTPMethod: String {
    case get = "GET"
    case post = "POST"
    case put = "PUT"
    case delete = "DELETE"
}

enum SeekMailTask {
    case requestPlain
    /// 参数拼在 URL query 上，值为 nil 的参数会被省略。
    case requestParameters([String: String?])
    /// JSON 请求体，可同时带 query。
    case requestJSON(any Encodable, query: [String: String?] = [:])
}

extension SeekMailTargetType {
    func makeURLRequest(timeoutInterval: TimeInterval) throws -> URLRequest {
        let url = baseURL.appendingPathComponent(path)
        guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            throw SeekMailError.invalidRequest
        }

        let query: [String: String?]
        var body: Data?
        switch task {
        case .requestPlain:
            query = [:]
        case .requestParameters(let parameters):
            query = parameters
        case .requestJSON(let encodable, let parameters):
            query = parameters
            body = try JSONEncoder().encode(encodable)
        }

        // 按 key 排序，保证同一请求生成的 URL 稳定，方便测试和日志比对
        let items = query.compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
            .sorted { $0.name < $1.name }
        components.queryItems = items.isEmpty ? nil : items
        guard let finalURL = components.url else { throw SeekMailError.invalidRequest }

        var request = URLRequest(url: finalURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeoutInterval)
        request.httpMethod = method.rawValue
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        headers?.forEach { request.setValue($1, forHTTPHeaderField: $0) }
        return request
    }
}

//
//  SeekMailAPI.swift
//  nodeseek
//


/// seek.li 邮箱 OpenAPI。字段和参数以 2026-11-16 实测为准，与官方文档不一致处见
/// docs/plans/2026-11-16-seekli-mail-design.md「已核实的数据契约」。
enum SeekMailAPI {
    static let baseURL = URL(string: "https://seek.li/openapi/v1")!

    // 邮箱
    case mailboxes
    case mailbox(id: Int64)
    /// 地址要放在 query 上，放在 JSON 里服务端会报「缺少 address 参数」。
    case checkMailbox(address: String)
    case createMailbox(address: String)

    // 邮件
    case mails(SeekMailListQuery)
    case unreadMails(limit: Int = 50, cursor: String? = nil, afterID: Int64? = nil)
    case mail(id: Int64)
    case mailCounts
    case markRead(id: Int64, read: Bool)
    case markFlagged(id: Int64, flagged: Bool)
    /// folderID 为 nil 表示移回收件箱。
    case moveMail(id: Int64, folderID: Int64?)
    /// 只会移到回收站，服务端没有彻底删除。
    case deleteMail(id: Int64)
    case rawMail(id: Int64)

    // 附件
    case attachments(mailID: Int64)
    case downloadAttachment(mailID: Int64, index: Int)

    // 文件夹、存储
    case folders
    case quotas

    // 发信
    case send(SeekMailDraft)
}

extension SeekMailAPI: SeekMailTargetType {
    var baseURL: URL { Self.baseURL }

    var path: String {
        switch self {
        case .mailboxes, .createMailbox: return "/mailboxes"
        case .checkMailbox: return "/mailboxes/check"
        case .mailbox(let id): return "/mailboxes/\(id)"
        case .mails: return "/mails"
        case .unreadMails: return "/mails/unread"
        case .mail(let id), .deleteMail(let id): return "/mails/\(id)"
        case .mailCounts: return "/mails/counts"
        case .markRead(let id, _): return "/mails/\(id)/read"
        case .markFlagged(let id, _): return "/mails/\(id)/flag"
        case .moveMail(let id, _): return "/mails/\(id)/folder"
        case .rawMail(let id): return "/mails/\(id)/raw"
        case .attachments(let mailID): return "/mails/\(mailID)/attachments"
        case .downloadAttachment(let mailID, let index): return "/mails/\(mailID)/attachments/\(index)"
        case .folders: return "/folders"
        case .quotas: return "/quotas"
        case .send: return "/send"
        }
    }

    var method: SeekMailHTTPMethod {
        switch self {
        case .markRead, .markFlagged, .moveMail: return .put
        case .deleteMail: return .delete
        case .send, .checkMailbox, .createMailbox: return .post
        default: return .get
        }
    }

    var requiredScope: String? {
        switch self {
        case .mailboxes, .mailbox: return "mailbox:read"
        case .checkMailbox, .createMailbox: return "mailbox:write"
        case .mails, .unreadMails, .mail, .mailCounts, .rawMail: return "mail:read"
        case .markRead, .markFlagged, .moveMail, .deleteMail: return "mail:manage"
        case .attachments, .downloadAttachment: return "attachment:read"
        case .folders: return "folder:read"
        case .quotas: return "storage:read"
        case .send: return "mail:send"
        }
    }

    var task: SeekMailTask {
        switch self {
        case .mails(let query):
            return .requestParameters(query.parameters)
        case .unreadMails(let limit, let cursor, let afterID):
            return .requestParameters([
                "limit": String(limit),
                "cursor": cursor.flatMap { $0.isEmpty ? nil : $0 },
                "after_id": afterID.map(String.init)
            ])
        case .markRead(_, let read):
            return .requestJSON(["read": read])
        case .markFlagged(_, let flagged):
            return .requestJSON(["flagged": flagged])
        case .moveMail(_, let folderID):
            return .requestJSON(SeekMailMoveBody(folderId: folderID))
        case .send(let draft):
            return .requestJSON(draft)
        case .checkMailbox(let address):
            return .requestParameters(["address": address])
        case .createMailbox(let address):
            return .requestJSON(["address": address])
        default:
            return .requestPlain
        }
    }
}

/// 邮件列表筛选条件，对应 `GET /mails` 的 query。
struct SeekMailListQuery: Equatable, Sendable {
    enum Folder: String {
        case inbox, sent, trash, spam
    }

    var mailboxID: Int64?
    var folder: Folder?
    var folderID: Int64?
    var tagID: Int64?
    var search: String?
    var limit: Int = 20
    var offset: Int = 0

    var parameters: [String: String?] {
        let keyword = search?.trimmingCharacters(in: .whitespacesAndNewlines)
        return [
            "mailbox_id": mailboxID.map(String.init),
            "folder": folder?.rawValue,
            "folder_id": folderID.map(String.init),
            "tag_id": tagID.map(String.init),
            "search": keyword?.isEmpty == false ? keyword : nil,
            "limit": String(limit),
            "offset": String(offset)
        ]
    }
}

/// 发信内容。收件人在请求里要拼成逗号分隔的字符串，按文档传数组会被拒绝。
struct SeekMailDraft: Encodable, Equatable, Sendable {
    var mailboxID: Int64
    var to: [String]
    var cc: [String] = []
    var bcc: [String] = []
    var subject: String
    var bodyText: String
    var bodyHTML: String?

    private enum CodingKeys: String, CodingKey {
        case mailboxId, to, cc, bcc, subject, bodyText, bodyHtml
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(mailboxID, forKey: .mailboxId)
        try container.encode(Self.joined(to), forKey: .to)
        if cc.isEmpty == false { try container.encode(Self.joined(cc), forKey: .cc) }
        if bcc.isEmpty == false { try container.encode(Self.joined(bcc), forKey: .bcc) }
        try container.encode(subject, forKey: .subject)
        try container.encode(bodyText, forKey: .bodyText)
        if let bodyHTML, bodyHTML.isEmpty == false { try container.encode(bodyHTML, forKey: .bodyHtml) }
    }

    private static func joined(_ addresses: [String]) -> String {
        addresses
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { $0.isEmpty == false }
            .joined(separator: ",")
    }
}

/// 移回收件箱必须显式传 `"folderId": null`，合成的 Encodable 会直接省略 nil。
private struct SeekMailMoveBody: Encodable {
    let folderId: Int64?

    private enum CodingKeys: String, CodingKey { case folderId }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        if let folderId {
            try container.encode(folderId, forKey: .folderId)
        } else {
            try container.encodeNil(forKey: .folderId)
        }
    }
}

//
//  SeekMailModels.swift
//  nodeseek
//


struct SeekMailbox: Codable, Equatable, Sendable {
    let id: Int64
    let address: String
    let alias: String?
    let domainId: Int64?
    let status: Int?
    let sendDisabled: Bool?
    let isPinned: Bool?
    let sortOrder: Int?

    /// nodeseek.org 域实测禁止发信，没有接口能查询，只能按后缀预判，最终以服务端返回为准。
    var canSendMail: Bool {
        sendDisabled != true && address.lowercased().hasSuffix("@nodeseek.org") == false
    }
}

/// `POST /mailboxes/check`：不可用时服务端给出可直接展示的原因，例如地址过短被系统预留。
struct SeekMailboxAvailability: Decodable, Equatable, Sendable {
    let available: Bool
    let message: String?
    let reason: String?
}

struct SeekMail: Codable, Equatable, Sendable {
    let id: Int64
    let mailboxId: Int64
    let folderId: Int64?
    let fromAddress: String
    let fromName: String?
    let toAddress: String?
    let cc: String?
    let subject: String
    /// 列表里只是约 200 字的摘要，详情里才是全文。
    let bodyText: String
    /// 列表里为空字符串，详情里才有。
    let bodyHtml: String
    let verificationCode: String?
    var isRead: Bool
    var isFlagged: Bool
    let isPinned: Bool
    let hasAttachments: Bool
    let status: String?
    let receivedAt: Date?
    let size: Int64?
    /// JSON 字符串，含 spf/dkim/dmarc 结果。
    let scoreDetails: String?

    private enum CodingKeys: String, CodingKey {
        case id, mailboxId, folderId, fromAddress, fromName, toAddress, cc, subject, bodyText, bodyHtml
        case verificationCode, isRead, isFlagged, isPinned, hasAttachments, status, receivedAt, size, scoreDetails
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int64.self, forKey: .id)
        mailboxId = try container.decode(Int64.self, forKey: .mailboxId)
        folderId = try container.decodeIfPresent(Int64.self, forKey: .folderId)
        fromAddress = try container.decodeIfPresent(String.self, forKey: .fromAddress) ?? ""
        fromName = try container.decodeIfPresent(String.self, forKey: .fromName).flatMap { $0.isEmpty ? nil : $0 }
        toAddress = try container.decodeIfPresent(String.self, forKey: .toAddress)
        cc = try container.decodeIfPresent(String.self, forKey: .cc).flatMap { $0.isEmpty ? nil : $0 }
        subject = try container.decodeIfPresent(String.self, forKey: .subject) ?? ""
        bodyText = try container.decodeIfPresent(String.self, forKey: .bodyText) ?? ""
        bodyHtml = try container.decodeIfPresent(String.self, forKey: .bodyHtml) ?? ""
        verificationCode = try container.decodeIfPresent(String.self, forKey: .verificationCode)
            .flatMap { $0.isEmpty ? nil : $0 }
        isRead = try container.decodeIfPresent(Bool.self, forKey: .isRead) ?? false
        isFlagged = try container.decodeIfPresent(Bool.self, forKey: .isFlagged) ?? false
        isPinned = try container.decodeIfPresent(Bool.self, forKey: .isPinned) ?? false
        hasAttachments = try container.decodeIfPresent(Bool.self, forKey: .hasAttachments) ?? false
        status = try container.decodeIfPresent(String.self, forKey: .status)
        receivedAt = try container.decodeIfPresent(Date.self, forKey: .receivedAt)
        size = try container.decodeIfPresent(Int64.self, forKey: .size)
        scoreDetails = try container.decodeIfPresent(String.self, forKey: .scoreDetails)
    }
}

struct SeekMailTag: Decodable, Equatable, Sendable {
    let id: Int64
    let name: String
    let color: String?
}

/// `GET /mails/{id}` 实际返回 `data.mail` + `data.tags`，文档写的是直接返回邮件。
struct SeekMailDetail: Decodable, Equatable, Sendable {
    var mail: SeekMail
    let tags: [SeekMailTag]

    private enum CodingKeys: String, CodingKey { case mail, tags }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        mail = try container.decode(SeekMail.self, forKey: .mail)
        tags = try container.decodeIfPresent([SeekMailTag].self, forKey: .tags) ?? []
    }
}

struct SeekMailPagination: Decodable, Equatable, Sendable {
    let total: Int
    let limit: Int
    let offset: Int

    var hasMore: Bool { offset + limit < total }
}

/// `GET /mails` 的完整响应；没有邮件时 `data` 为 null。
struct SeekMailList: Decodable, Equatable, Sendable {
    let mails: [SeekMail]
    let pagination: SeekMailPagination?

    private enum CodingKeys: String, CodingKey {
        case mails = "data"
        case pagination
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        mails = try container.decodeIfPresent([SeekMail].self, forKey: .mails) ?? []
        pagination = try container.decodeIfPresent(SeekMailPagination.self, forKey: .pagination)
    }
}

struct SeekUnreadMail: Decodable, Equatable, Sendable {
    let id: Int64
    let mailboxId: Int64
    let mailboxAddress: String?
    let fromAddress: String
    let fromName: String?
    let subject: String?
    /// 服务端高置信度提取的验证码，未识别时缺省。
    let verificationCode: String?
    let receivedAt: Date?
}

/// `GET /mails/unread` 的完整响应，用游标分页。
struct SeekUnreadMailPage: Decodable, Equatable, Sendable {
    struct Page: Decodable, Equatable, Sendable {
        let limit: Int
        let hasMore: Bool
        /// hasMore 为 false 时服务端返回空字符串，这里转成 nil。
        let nextCursor: String?

        private enum CodingKeys: String, CodingKey { case limit, hasMore, nextCursor }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            limit = try container.decodeIfPresent(Int.self, forKey: .limit) ?? 0
            hasMore = try container.decodeIfPresent(Bool.self, forKey: .hasMore) ?? false
            nextCursor = try container.decodeIfPresent(String.self, forKey: .nextCursor).flatMap { $0.isEmpty ? nil : $0 }
        }
    }

    let mails: [SeekUnreadMail]
    let page: Page?

    private enum CodingKeys: String, CodingKey {
        case mails = "data"
        case page
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        mails = try container.decodeIfPresent([SeekUnreadMail].self, forKey: .mails) ?? []
        page = try container.decodeIfPresent(Page.self, forKey: .page)
    }
}

/// `GET /mails/counts` 只给各邮箱的未读数。
struct SeekMailUnreadCounts: Decodable, Equatable, Sendable {
    let byMailbox: [Int64: Int]
    let total: Int

    private enum CodingKeys: String, CodingKey {
        case mailboxes, total
    }

    init(byMailbox: [Int64: Int], total: Int) {
        self.byMailbox = byMailbox
        self.total = total
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let raw = try container.decodeIfPresent([String: Int].self, forKey: .mailboxes) ?? [:]
        byMailbox = raw.reduce(into: [:]) { result, item in
            if let id = Int64(item.key) { result[id] = item.value }
        }
        total = try container.decodeIfPresent(Int.self, forKey: .total) ?? 0
    }
}

struct SeekMailAttachment: Decodable, Equatable, Sendable {
    let id: Int64
    let mailId: Int64
    let filename: String
    let contentType: String?
    let size: Int64?
    let isInline: Bool?
    let index: Int
}

struct SeekMailFolder: Codable, Equatable, Sendable {
    let id: Int64
    let name: String
    let color: String?
    /// 服务端用 emoji 作为图标。
    let icon: String?
    let sortOrder: Int?
    let mailCount: Int?
    let unreadCount: Int?
}

struct SeekMailQuota: Decodable, Equatable, Sendable {
    struct Storage: Decodable, Equatable, Sendable {
        let used: Int64
        let quota: Int64
        let usagePercent: Int?
    }

    struct Mailboxes: Decodable, Equatable, Sendable {
        let count: Int
    }

    let storage: Storage?
    let mailboxes: Mailboxes?
}

/// 发信成功后返回的已入队邮件，只取用得到的字段。
struct SeekMailSendResult: Decodable, Equatable, Sendable {
    let id: Int64
    let status: String?
    let messageId: String?
}

/// 下载附件、原始邮件这类非 JSON 响应。
struct SeekMailFile: Equatable, Sendable {
    let data: Data
    let filename: String?
    let contentType: String?
}

//
//  SeekMailError.swift
//  nodeseek
//


enum SeekMailError: Error, Equatable, Sendable {
    /// 本机还没有保存 API Key。
    case missingAPIKey
    /// Key 无效或已失效（401）。
    case unauthorized(message: String?)
    /// Key 有效但没勾选这个接口需要的权限（403）；scope 为接口对应的权限名。
    case forbidden(scope: String?, message: String?)
    /// 429 或认证限流；resetAt 来自 x-ratelimit-reset。
    case rateLimited(resetAt: Date?)
    case notFound(message: String?)
    case badRequest(message: String?)
    /// 发信被服务端拒绝，例如「该域名已禁止发信」。
    case sendFailed(message: String?)
    case server(statusCode: Int, code: String?, message: String?)
    case invalidRequest
    case decoding(description: String)
    case network(URLError)

    var userMessage: String {
        switch self {
        case .missingAPIKey: return SeekMailL10n.text("请先绑定 seek.li API Key")
        case .unauthorized: return SeekMailL10n.text("API Key 无效或已失效，请重新绑定")
        case .forbidden(let scope, _):
            return scope.map { SeekMailL10n.format("API Key 缺少 %@ 权限，请在 seek.li 重新创建 Key", $0) } ?? SeekMailL10n.text("API Key 权限不足")
        case .rateLimited: return SeekMailL10n.text("请求太频繁，请稍后再试")
        case .notFound(let message): return message ?? SeekMailL10n.text("邮件不存在或已被删除")
        case .badRequest(let message): return message ?? SeekMailL10n.text("请求参数有误")
        case .sendFailed(let message): return message ?? SeekMailL10n.text("发送失败，请稍后重试")
        case .server(_, _, let message): return message ?? SeekMailL10n.text("seek.li 服务暂时不可用")
        case .invalidRequest: return SeekMailL10n.text("请求参数有误")
        case .decoding: return SeekMailL10n.text("邮箱数据格式异常")
        case .network: return SeekMailL10n.text("网络连接失败，请检查网络")
        }
    }

    /// 服务端错误体有两种：`{"error":{"code","message"}}` 和 `{"error":"文本"}`。
    static func from(statusCode: Int, data: Data, resetAt: Date?, scope: String? = nil) -> SeekMailError {
        let body = try? JSONDecoder().decode(SeekMailErrorBody.self, from: data)
        let code = body?.code
        let message = body?.message

        if statusCode == 429 || code == "AUTH_RATE_LIMITED" || code == "RATE_LIMITED" {
            return .rateLimited(resetAt: resetAt)
        }
        if code == "SEND_FAILED" { return .sendFailed(message: message) }
        switch statusCode {
        case 401: return .unauthorized(message: message)
        case 403: return .forbidden(scope: scope, message: message)
        case 404: return .notFound(message: message)
        case 400: return .badRequest(message: message)
        default: return .server(statusCode: statusCode, code: code, message: message)
        }
    }
}

private struct SeekMailErrorBody: Decodable {
    let code: String?
    let message: String?

    private enum CodingKeys: String, CodingKey { case error }
    private enum DetailKeys: String, CodingKey { case code, message }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        if let text = try? container.decode(String.self, forKey: .error) {
            code = nil
            message = text
            return
        }
        let detail = try container.nestedContainer(keyedBy: DetailKeys.self, forKey: .error)
        code = try detail.decodeIfPresent(String.self, forKey: .code)
        message = try detail.decodeIfPresent(String.self, forKey: .message)
    }
}

//
//  SeekMailProvider.swift
//  nodeseek
//


struct SeekMailResponse {
    let statusCode: Int
    let data: Data
    let response: HTTPURLResponse
}

/// 每分钟 60 次，取自响应头 x-ratelimit-*。
struct SeekMailRateLimit: Equatable, Sendable {
    let limit: Int
    let remaining: Int
    let resetAt: Date?
    /// 额度按分钟窗口计算，太久之前的剩余数已经不准。
    let observedAt: Date

    init?(response: HTTPURLResponse, observedAt: Date = Date()) {
        guard let limit = response.value(forHTTPHeaderField: "x-ratelimit-limit").flatMap(Int.init),
              let remaining = response.value(forHTTPHeaderField: "x-ratelimit-remaining").flatMap(Int.init) else {
            return nil
        }
        self.limit = limit
        self.remaining = remaining
        resetAt = Self.resetDate(response)
        self.observedAt = observedAt
    }

    static func resetDate(_ response: HTTPURLResponse) -> Date? {
        response.value(forHTTPHeaderField: "x-ratelimit-reset")
            .flatMap(TimeInterval.init)
            .map(Date.init(timeIntervalSince1970:))
    }
}

/// 仿 Moya 插件：请求发出前可改写 URLRequest，收到结果后可做记录。
protocol SeekMailPlugin {
    func prepare(_ request: URLRequest, target: any SeekMailTargetType) -> URLRequest
    func didReceive(_ result: Result<SeekMailResponse, Error>, target: any SeekMailTargetType)
}

extension SeekMailPlugin {
    func prepare(_ request: URLRequest, target: any SeekMailTargetType) -> URLRequest { request }
    func didReceive(_ result: Result<SeekMailResponse, Error>, target: any SeekMailTargetType) {}
}

/// 只记方法、路径和状态码，不记请求头，避免 Key 进日志。
struct SeekMailLoggerPlugin: SeekMailPlugin {
    func didReceive(_ result: Result<SeekMailResponse, Error>, target: any SeekMailTargetType) {
        switch result {
        case .success(let response):
            SeekMailLog.info("seek.li \(target.method.rawValue) \(target.path) status=\(response.statusCode)")
        case .failure(let error):
            SeekMailLog.warning("seek.li \(target.method.rawValue) \(target.path) failed: \(error)")
        }
    }
}

@MainActor
final class SeekMailProvider<Target: SeekMailTargetType> {
    // 显式隔离避免旧版 Swift 转换异步闭包时破坏 URLRequest 参数。
    typealias Transport = @MainActor (URLRequest) async throws -> (Data, URLResponse)

    private let apiKey: () -> String?
    private let transport: Transport
    private let plugins: [SeekMailPlugin]
    private let timeoutInterval: TimeInterval

    /// 最近一次响应里的限流信息，界面可据此暂停自动刷新。
    private(set) var rateLimit: SeekMailRateLimit?

    init(
        apiKey: @escaping () -> String?,
        plugins: [SeekMailPlugin] = [SeekMailLoggerPlugin()],
        timeoutInterval: TimeInterval = 15,
        transport: @escaping Transport = { try await URLSession.shared.data(for: $0) }
    ) {
        self.apiKey = apiKey
        self.plugins = plugins
        self.timeoutInterval = timeoutInterval
        self.transport = transport
    }


    /// 发出请求并校验状态码，非 2xx 统一转成 SeekMailError。
    func request(_ target: Target) async throws -> SeekMailResponse {
        let result: Result<SeekMailResponse, Error>
        do {
            result = .success(try await perform(target))
        } catch {
            result = .failure(error)
        }
        plugins.forEach { $0.didReceive(result, target: target) }
        return try result.get()
    }

    /// 解出 `{"data": ...}` 里的数据；`data` 为 null 时，数组按空数组处理。
    func request<T: Decodable>(_ target: Target, as type: T.Type) async throws -> T {
        let response = try await request(target)
        let envelope: SeekMailEnvelope<T> = try Self.decode(response.data)
        if let value = envelope.data { return value }
        if let empty = T.self as? SeekMailEmptyRepresentable.Type, let value = empty.emptyValue as? T {
            return value
        }
        throw SeekMailError.decoding(description: "缺少 data 字段")
    }

    /// 直接按整个响应体解码，用于带分页信息的列表。
    func requestRoot<T: Decodable>(_ target: Target, as type: T.Type) async throws -> T {
        try Self.decode(try await request(target).data)
    }

    private func perform(_ target: Target) async throws -> SeekMailResponse {
        var request = try target.makeURLRequest(timeoutInterval: timeoutInterval)
        if target.requiresAuthorization {
            guard let key = apiKey()?.trimmingCharacters(in: .whitespacesAndNewlines), key.isEmpty == false else {
                throw SeekMailError.missingAPIKey
            }
            request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        }
        request = plugins.reduce(request) { $1.prepare($0, target: target) }

        let data: Data
        let urlResponse: URLResponse
        do {
            (data, urlResponse) = try await transport(request)
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch let error as URLError {
            throw SeekMailError.network(error)
        }
        try Task.checkCancellation()

        guard let http = urlResponse as? HTTPURLResponse else {
            throw SeekMailError.network(URLError(.badServerResponse))
        }
        if let limit = SeekMailRateLimit(response: http) { rateLimit = limit }
        guard (200..<300).contains(http.statusCode) else {
            throw SeekMailError.from(
                statusCode: http.statusCode, data: data,
                resetAt: SeekMailRateLimit.resetDate(http), scope: target.requiredScope
            )
        }
        return SeekMailResponse(statusCode: http.statusCode, data: data, response: http)
    }

    static func decode<T: Decodable>(_ data: Data) throws -> T {
        do {
            return try SeekMailJSON.decoder.decode(T.self, from: data)
        } catch {
            throw SeekMailError.decoding(description: String(describing: error))
        }
    }
}

/// 常用接口的类型化入口，调用方不用关心每个接口的响应形状。
extension SeekMailProvider where Target == SeekMailAPI {
    func mailboxes() async throws -> [SeekMailbox] {
        try await request(.mailboxes, as: [SeekMailbox].self)
    }

    func checkMailbox(address: String) async throws -> SeekMailboxAvailability {
        try await request(.checkMailbox(address: address), as: SeekMailboxAvailability.self)
    }

    func createMailbox(address: String) async throws -> SeekMailbox {
        try await request(.createMailbox(address: address), as: SeekMailbox.self)
    }

    func mails(_ query: SeekMailListQuery) async throws -> SeekMailList {
        try await requestRoot(.mails(query), as: SeekMailList.self)
    }

    func unreadMails(limit: Int = 50, cursor: String? = nil, afterID: Int64? = nil) async throws -> SeekUnreadMailPage {
        try await requestRoot(.unreadMails(limit: limit, cursor: cursor, afterID: afterID), as: SeekUnreadMailPage.self)
    }

    func mail(id: Int64) async throws -> SeekMailDetail {
        try await request(.mail(id: id), as: SeekMailDetail.self)
    }

    func unreadCounts() async throws -> SeekMailUnreadCounts {
        try await request(.mailCounts, as: SeekMailUnreadCounts.self)
    }

    func markRead(id: Int64, read: Bool) async throws {
        _ = try await request(.markRead(id: id, read: read))
    }

    func markFlagged(id: Int64, flagged: Bool) async throws {
        _ = try await request(.markFlagged(id: id, flagged: flagged))
    }

    func moveMail(id: Int64, folderID: Int64?) async throws {
        _ = try await request(.moveMail(id: id, folderID: folderID))
    }

    func deleteMail(id: Int64) async throws {
        _ = try await request(.deleteMail(id: id))
    }

    func rawMail(id: Int64) async throws -> String {
        String(decoding: try await request(.rawMail(id: id)).data, as: UTF8.self)
    }

    func attachments(mailID: Int64) async throws -> [SeekMailAttachment] {
        try await request(.attachments(mailID: mailID), as: [SeekMailAttachment].self)
    }

    func downloadAttachment(mailID: Int64, index: Int) async throws -> SeekMailFile {
        let response = try await request(.downloadAttachment(mailID: mailID, index: index))
        return SeekMailFile(
            data: response.data,
            filename: response.response.suggestedFilename,
            contentType: response.response.mimeType
        )
    }

    func folders() async throws -> [SeekMailFolder] {
        try await request(.folders, as: [SeekMailFolder].self)
    }

    func quota() async throws -> SeekMailQuota {
        try await request(.quotas, as: SeekMailQuota.self)
    }

    func send(_ draft: SeekMailDraft) async throws -> SeekMailSendResult {
        try await request(.send(draft), as: SeekMailSendResult.self)
    }
}

private struct SeekMailEnvelope<T: Decodable>: Decodable {
    let data: T?
}

/// 服务端在列表为空时返回 `data: null`，这些类型按空值处理。
private protocol SeekMailEmptyRepresentable {
    static var emptyValue: Any { get }
}

extension Array: SeekMailEmptyRepresentable {
    fileprivate static var emptyValue: Any { [Element]() }
}

enum SeekMailJSON {
    static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            guard let date = date(from: text) else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "无法解析时间：\(text)")
            }
            return date
        }
        return decoder
    }

    /// 服务端时间可能带 9 位纳秒，ISO8601DateFormatter 只认 3 位，先截到毫秒。
    static func date(from rawValue: String) -> Date? {
        var text = rawValue
        if let dot = text.firstIndex(of: ".") {
            let start = text.index(after: dot)
            let end = text[start...].firstIndex { $0.isNumber == false } ?? text.endIndex
            if text.distance(from: start, to: end) > 3 {
                text.replaceSubrange(start..<end, with: text[start..<end].prefix(3))
            }
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: text)
    }
}

//
//  SeekMailAPIKeyStore.swift
//  nodeseek
//


protocol SeekMailAPIKeyStoring: AnyObject {
    func apiKey() -> String?
    /// 返回是否写入成功；失败时绑定页要告诉用户，不能装作已保存。
    @discardableResult
    func save(apiKey: String) -> Bool
    func clear()
}

extension SeekMailAPIKeyStoring {
    var hasAPIKey: Bool { apiKey() != nil }
}

enum SeekMailAPIKeyStore {
    /// Key 保存或移除后发出，邮箱页据此在绑定页和邮件列表之间切换。
    static let didChangeNotification = Notification.Name("SeekMailAPIKeyStore.didChange")
    static let shared: SeekMailAPIKeyStoring = KeychainSeekMailAPIKeyStore()

    /// 粘贴内容可能带 `Bearer ` 前缀或引号，规则与 NodeImage 一致。
    static func normalized(_ rawValue: String) -> String {
        SeekMailKeyNormalizer.normalized(rawValue)
    }
}

final class KeychainSeekMailAPIKeyStore: SeekMailAPIKeyStoring {
    private let service: String
    private let account = "api-key"
    private let notificationCenter: NotificationCenter

    init(service: String = "com.dododook.nodedock.seekmail", notificationCenter: NotificationCenter = .default) {
        self.service = service
        self.notificationCenter = notificationCenter
    }

    func apiKey() -> String? {
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data,
              let value = String(data: data, encoding: .utf8) else {
            return nil
        }
        let normalized = SeekMailAPIKeyStore.normalized(value)
        return normalized.isEmpty ? nil : normalized
    }

    @discardableResult
    func save(apiKey: String) -> Bool {
        let normalized = SeekMailAPIKeyStore.normalized(apiKey)
        guard normalized.isEmpty == false else {
            clear()
            return false
        }
        // 先删后加，保证访问级别每次都按下面的设置写入
        SecItemDelete(baseQuery() as CFDictionary)
        var query = baseQuery()
        query[kSecValueData as String] = Data(normalized.utf8)
        // 只在本机可用，不随 iCloud 钥匙串或备份同步到其他设备
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            SeekMailLog.warning("seek.li Key 写入钥匙串失败 status=\(status)")
            return false
        }
        notificationCenter.post(name: SeekMailAPIKeyStore.didChangeNotification, object: self)
        return true
    }

    func clear() {
        SecItemDelete(baseQuery() as CFDictionary)
        notificationCenter.post(name: SeekMailAPIKeyStore.didChangeNotification, object: self)
    }

    private func baseQuery() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }
}

//
//  SeekMailListCache.swift
//  nodeseek
//


/// 列表快照：进入邮箱时先显示上次的第一页，再在后台刷新。
/// 按 Key 指纹隔离，换了账号的旧快照直接作废；只存在 Caches，系统清理也无妨。
final class SeekMailListCache {
    private struct Snapshot: Codable {
        var keyFingerprint: String
        var mailboxes: [SeekMailbox]
        var folders: [SeekMailFolder]
        /// 键是「邮箱 + 文件夹」，例如 "all|inbox"、"12|folder:3"。
        var pages: [String: [SeekMail]]
    }

    /// 每个范围只留第一页，范围太多时丢掉最早的，避免文件无限变大。
    static let maxPages = 20

    private let fileURL: URL
    private var snapshot: Snapshot?
    private var pageOrder: [String] = []

    init(directory: URL? = nil) {
        let base = directory ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        fileURL = base.appendingPathComponent("seek-mail-list.json")
    }

    static func fingerprint(of key: String) -> String {
        SHA256.hash(data: Data(key.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    static func pageKey(mailboxID: Int64?, scope: SeekMailFolderScope) -> String {
        "\(mailboxID.map(String.init) ?? "all")|\(scope.storageValue)"
    }

    func mailboxes(for key: String) -> (mailboxes: [SeekMailbox], folders: [SeekMailFolder])? {
        guard let snapshot = load(for: key), snapshot.mailboxes.isEmpty == false else { return nil }
        return (snapshot.mailboxes, snapshot.folders)
    }

    func mails(for key: String, page: String) -> [SeekMail]? {
        load(for: key)?.pages[page]
    }

    func saveMailboxes(_ mailboxes: [SeekMailbox], folders: [SeekMailFolder], for key: String) {
        var snapshot = load(for: key) ?? Snapshot(keyFingerprint: Self.fingerprint(of: key), mailboxes: [], folders: [], pages: [:])
        snapshot.mailboxes = mailboxes
        snapshot.folders = folders
        write(snapshot)
    }

    func saveMails(_ mails: [SeekMail], for key: String, page: String) {
        var snapshot = load(for: key) ?? Snapshot(keyFingerprint: Self.fingerprint(of: key), mailboxes: [], folders: [], pages: [:])
        snapshot.pages[page] = Array(mails.prefix(SeekMailInboxModel.pageSize))
        pageOrder.removeAll { $0 == page }
        pageOrder.append(page)
        while snapshot.pages.count > Self.maxPages, let oldest = pageOrder.first {
            pageOrder.removeFirst()
            snapshot.pages[oldest] = nil
        }
        write(snapshot)
    }

    func clear() {
        snapshot = nil
        pageOrder = []
        try? FileManager.default.removeItem(at: fileURL)
    }

    private func load(for key: String) -> Snapshot? {
        let fingerprint = Self.fingerprint(of: key)
        if let snapshot, snapshot.keyFingerprint == fingerprint { return snapshot }
        guard let data = try? Data(contentsOf: fileURL),
              let decoded = try? SeekMailJSON.decoder.decode(Snapshot.self, from: data),
              decoded.keyFingerprint == fingerprint else {
            return nil
        }
        snapshot = decoded
        pageOrder = Array(decoded.pages.keys)
        return decoded
    }

    private func write(_ snapshot: Snapshot) {
        self.snapshot = snapshot
        guard let data = try? Self.encoder.encode(snapshot) else { return }
        // 快照里有邮件摘要，写入时加文件保护
        try? data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    /// 时间按 ISO8601 带毫秒写入，和 SeekMailJSON.decoder 的解析规则对齐。
    private static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .custom { date, encoder in
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            var container = encoder.singleValueContainer()
            try container.encode(formatter.string(from: date))
        }
        return encoder
    }
}

//
//  SeekMailMemoryCache.swift
//  nodeseek
//


/// 只放内存的短期缓存，用来少发请求：seek.li 每个请求实际扣 2 次额度，每分钟约 30 次就会被限流。
/// - 邮箱和文件夹 5 分钟内复用，重新进入邮箱只拉邮件。
/// - 邮件详情和附件列表 2 分钟内复用，只缓存加载成功的结果。
/// App 退出、换 Key、系统内存紧张时都会清掉。
@MainActor
final class SeekMailMemoryCache {
    static let shared = SeekMailMemoryCache()

    static let mailboxLifetime: TimeInterval = 5 * 60
    static let detailLifetime: TimeInterval = 2 * 60
    static let maxEntryCount = 32
    static let maxBodyBytes = 4 * 1024 * 1024

    private struct Stamped<Value> {
        let value: Value
        let savedAt: Date
    }

    private let now: () -> Date
    /// 缓存属于哪个 Key；Key 变了整份作废，避免看到别的账号的数据。
    private var owner: String?
    private var mailboxes: Stamped<(mailboxes: [SeekMailbox], folders: [SeekMailFolder])>?
    private var details: [Int64: Stamped<SeekMailDetail>] = [:]
    private var attachments: [Int64: Stamped<[SeekMailAttachment]>] = [:]

    init(now: @escaping () -> Date = Date.init, notificationCenter: NotificationCenter = .default) {
        self.now = now
        notificationCenter.addObserver(self, selector: #selector(clear),
                                       name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
    }

    func mailboxes(for key: String) -> (mailboxes: [SeekMailbox], folders: [SeekMailFolder])? {
        guard prepare(for: key), let entry = mailboxes, isFresh(entry.savedAt, lifetime: Self.mailboxLifetime) else { return nil }
        return entry.value
    }

    func saveMailboxes(_ mailboxes: [SeekMailbox], folders: [SeekMailFolder], for key: String) {
        prepare(for: key)
        self.mailboxes = Stamped(value: (mailboxes, folders), savedAt: now())
    }

    func detail(id: Int64, for key: String) -> SeekMailDetail? {
        guard prepare(for: key), let entry = details[id], isFresh(entry.savedAt, lifetime: Self.detailLifetime) else { return nil }
        return entry.value
    }

    func saveDetail(_ detail: SeekMailDetail, for key: String) {
        prepare(for: key)
        details[detail.mail.id] = nil
        guard bodyBytes(detail) <= Self.maxBodyBytes else { return }
        details[detail.mail.id] = Stamped(value: detail, savedAt: now())
        while details.count > Self.maxEntryCount || details.values.reduce(0, { $0 + bodyBytes($1.value) }) > Self.maxBodyBytes {
            guard let oldest = details.min(by: { $0.value.savedAt < $1.value.savedAt })?.key else { break }
            details[oldest] = nil
        }
    }

    func attachments(mailID: Int64, for key: String) -> [SeekMailAttachment]? {
        guard prepare(for: key), let entry = attachments[mailID], isFresh(entry.savedAt, lifetime: Self.detailLifetime) else { return nil }
        return entry.value
    }

    func saveAttachments(_ list: [SeekMailAttachment], mailID: Int64, for key: String) {
        prepare(for: key)
        attachments[mailID] = Stamped(value: list, savedAt: now())
        while attachments.count > Self.maxEntryCount {
            guard let oldest = attachments.min(by: { $0.value.savedAt < $1.value.savedAt })?.key else { break }
            attachments[oldest] = nil
        }
    }

    /// 邮件删除或移走后不再从缓存打开。
    func removeMail(id: Int64) {
        details[id] = nil
        attachments[id] = nil
    }

    @objc func clear() {
        mailboxes = nil
        details = [:]
        attachments = [:]
    }

    /// 返回缓存是否属于这个 Key；换了 Key 时先清空，再归到新 Key 名下。
    @discardableResult
    private func prepare(for key: String) -> Bool {
        let fingerprint = SeekMailListCache.fingerprint(of: key)
        guard owner == fingerprint else {
            clear()
            owner = fingerprint
            return false
        }
        // 每次读写清理整份过期数据，避免只返回 nil 却一直保留正文。
        let date = now()
        details = details.filter { date.timeIntervalSince($0.value.savedAt) < Self.detailLifetime }
        attachments = attachments.filter { date.timeIntervalSince($0.value.savedAt) < Self.detailLifetime }
        if let entry = mailboxes, date.timeIntervalSince(entry.savedAt) >= Self.mailboxLifetime { mailboxes = nil }
        return true
    }

    private func bodyBytes(_ detail: SeekMailDetail) -> Int {
        detail.mail.bodyHtml.utf8.count + detail.mail.bodyText.utf8.count
    }

    private func isFresh(_ date: Date, lifetime: TimeInterval) -> Bool {
        now().timeIntervalSince(date) < lifetime
    }
}

//
//  SeekMailboxNaming.swift
//  nodeseek
//


/// 一个邮箱在界面上的名字。邮箱很多时只显示 @ 前面的部分，读起来更快。
struct SeekMailboxDisplay: Equatable {
    /// 主名字：别名，或 @ 前面的部分；重名时是完整地址。
    let title: String
    /// 跟在主名字后面的浅灰域名，例如 “@seek.li”；主名字已含域名或用了别名时为 nil。
    let domainSuffix: String?
    let address: String
    let hasAlias: Bool
}

enum SeekMailboxNaming {
    /// 异常响应或旧缓存可能重复返回同一邮箱，保留首次记录以稳定名称和排序。
    static func uniqueMailboxes(_ mailboxes: [SeekMailbox]) -> [SeekMailbox] {
        var seen = Set<Int64>()
        return mailboxes.filter { seen.insert($0.id).inserted }
    }

    /// 是否重名要和全部邮箱比较，所以输入是整个列表。
    static func displays(for mailboxes: [SeekMailbox]) -> [Int64: SeekMailboxDisplay] {
        let mailboxes = uniqueMailboxes(mailboxes)
        var localCounts: [String: Int] = [:]
        for mailbox in mailboxes where alias(of: mailbox) == nil {
            localCounts[localPart(of: mailbox.address).lowercased(), default: 0] += 1
        }

        var result: [Int64: SeekMailboxDisplay] = [:]
        for mailbox in mailboxes {
            if let alias = alias(of: mailbox) {
                result[mailbox.id] = SeekMailboxDisplay(title: alias, domainSuffix: nil, address: mailbox.address, hasAlias: true)
                continue
            }
            let local = localPart(of: mailbox.address)
            let domain = domainPart(of: mailbox.address)
            if localCounts[local.lowercased(), default: 0] > 1 || domain == nil {
                // 不同域名下 @ 前部分相同，只显示前半段就分不清了
                result[mailbox.id] = SeekMailboxDisplay(title: mailbox.address, domainSuffix: nil, address: mailbox.address, hasAlias: false)
            } else {
                result[mailbox.id] = SeekMailboxDisplay(title: local, domainSuffix: domain.map { "@\($0)" }, address: mailbox.address, hasAlias: false)
            }
        }
        return result
    }

    private static func alias(of mailbox: SeekMailbox) -> String? {
        let text = mailbox.alias?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return text.isEmpty ? nil : text
    }

    static func localPart(of address: String) -> String {
        guard let at = address.lastIndex(of: "@") else { return address }
        return String(address[..<at])
    }

    static func domainPart(of address: String) -> String? {
        guard let at = address.lastIndex(of: "@") else { return nil }
        let domain = address[address.index(after: at)...]
        return domain.isEmpty ? nil : String(domain)
    }
}

/// 邮箱选择面板的分组。逻辑和界面分开，方便单测。
struct SeekMailboxPickerSections: Equatable {
    struct Row: Equatable {
        let mailboxID: Int64
        let unreadCount: Int
    }

    var recents: [Row] = []
    var pinned: [Row] = []
    var unread: [Row] = []
    var others: [Row] = []
    /// 搜索时不显示「最近」和「全部邮箱」，只显示匹配结果。
    var isSearching = false

    static func make(
        mailboxes: [SeekMailbox],
        names: [Int64: SeekMailboxDisplay],
        counts: [Int64: Int],
        recentIDs: [Int64],
        query: String
    ) -> SeekMailboxPickerSections {
        let mailboxes = SeekMailboxNaming.uniqueMailboxes(mailboxes)
        let keyword = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let matched = mailboxes.filter { mailbox in
            guard keyword.isEmpty == false else { return true }
            return mailbox.address.lowercased().contains(keyword)
                || (mailbox.alias?.lowercased().contains(keyword) ?? false)
        }
        let sorted = matched.sorted { lhs, rhs in
            switch (lhs.sortOrder, rhs.sortOrder) {
            case let (l?, r?) where l != r: return l < r
            case (_?, nil): return true
            case (nil, _?): return false
            default:
                let l = names[lhs.id]?.title ?? lhs.address
                let r = names[rhs.id]?.title ?? rhs.address
                return l.localizedStandardCompare(r) == .orderedAscending
            }
        }
        func row(_ mailbox: SeekMailbox) -> Row { Row(mailboxID: mailbox.id, unreadCount: counts[mailbox.id] ?? 0) }

        var sections = SeekMailboxPickerSections(isSearching: keyword.isEmpty == false)
        if keyword.isEmpty {
            let byID = Dictionary(uniqueKeysWithValues: mailboxes.map { ($0.id, $0) })
            sections.recents = recentIDs.compactMap { byID[$0] }.prefix(3).map(row)
        }
        for mailbox in sorted {
            if mailbox.isPinned == true {
                sections.pinned.append(row(mailbox))
            } else if (counts[mailbox.id] ?? 0) > 0 {
                sections.unread.append(row(mailbox))
            } else {
                sections.others.append(row(mailbox))
            }
        }
        return sections
    }
}
