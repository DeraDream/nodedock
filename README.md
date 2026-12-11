# ns2

基于 Expo + React Native 构建的跨平台第三方 **NodeSeek (`https://www.nodeseek.com/`)** 社区客户端（由 V2Pal 架构改造迁移）。

## 核心特性

- **全板块与双排序信息流**：内置 NodeSeek 15 个官方板块、自定义首页标签栏、`新回复` / `新帖子` 切换，以及官方开放 RSS（`https://rss.nodeseek.com/`）免验证兜底。
- **帖子详情与终端测评美化**：解析 `#temp-script` 与服务端 HTML，自动净化 VPS 硬件/网络测评报告中的 ANSI 控制字符，支持多页评论加载、楼层引用跳转与 Base64 一键解码。
- **官方网页登录与原生 Cookie 桥接**：通过可见 WebView 完成登录与人机验证，利用原生 `CookieBridge` 模块双向同步 `WKHTTPCookieStore` / `CookieManager` 会话凭证。
- **每日鸡腿自动签到**：按北京时间 `00:00` 自动签到领鸡腿，默认开启「随机试试手气」，可在设置中随时切换「固定保底 5 个鸡腿」。
- **完整社区互动**：原生表单发布 Markdown 新主题、发表评论、收藏帖子、免费点赞与投喂鸡腿，以及后台消息轮询本地通知与三款 iOS/Android 桌面小组件。
