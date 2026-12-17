import { Platform } from 'react-native';

import { SUPPORT_FORM_URL } from '@/utils/moderationActions';

export interface SectionBlock {
  heading: string;
  body: string;
}

const SECURE_STORAGE_NAME =
  Platform.OS === 'ios'
    ? 'iOS Keychain'
    : Platform.OS === 'android'
      ? 'Android Keystore'
      : '系统安全存储';

export const PRIVACY_SECTIONS: SectionBlock[] = [
  {
    heading: '1. 客户端性质说明',
    body: 'NodeDock 是一款独立的非官方第三方 NodeSeek 社区客户端，与 NodeSeek 官方不存在隶属或合作关系。你在本应用中浏览、发布和交互的内容均直接来源于 NodeSeek 社区。',
  },
  {
    heading: '2. 我们如何处理你的数据',
    body: `NodeDock 不设立开发者自有的用户账号服务器，不收集、不追踪、不向任何第三方出售你的个人数据。你的 NodeSeek 网页会话凭证仅通过系统安全存储（${SECURE_STORAGE_NAME}）保存在你的本地设备中，并仅在向 NodeSeek 发起请求时使用。`,
  },
  {
    heading: '3. 本地偏好与缓存',
    body: '你的外观主题、字号、首页标签排序、搜索历史及内容屏蔽列表均仅保存在本机，你可随时在「设置 → 清理缓存」或「设置 → 屏蔽管理」中清除。',
  },
  {
    heading: '4. 相册与相机权限说明',
    body: '本应用仅在你主动为发帖或回复上传配图时请求相册或相机权限，不会在后台收集或上传任何本地照片。',
  },
  {
    heading: '5. 第三方与扩展服务',
    body: '• NodeSeek 社区（nodeseek.com / rss.nodeseek.com）：当你浏览、登录、搜索或参与社区互动时，请求将直接发送至 NodeSeek 服务器，受 NodeSeek 自身的隐私政策与服务条款约束。\n• NodeSeek 邮箱（seek.li）与 NodeImage 图床：仅在你主动配置 API Key 后启用，密钥仅加密保存在本机系统钥匙串中，所有收发邮件或图片上传请求均由设备直连对应官方接口，不经过任何开发者中转服务。\n• 封面生图服务：如启用内置或自定义封面生图服务（iOS 仅支持 HTTPS 地址），客户端仅传递公开的帖子 ID，不附带任何账号凭证或个人身份信息；你可随时在「设置 → 生图服务」中关闭或切换为纯文字模式。',
  },
];

export const TERMS_SECTIONS: SectionBlock[] = [
  {
    heading: '1. 协议接受',
    body: '下载、安装或使用 NodeDock 即表示你同意遵守本《用户协议与社区规范》（EULA）以及 NodeSeek 社区的使用条款。如你不同意本协议，请停止使用本应用。',
  },
  {
    heading: '2. 对不当内容的零容忍政策',
    body: '本应用对任何形式的违法违规内容、色情低俗信息、暴力血腥、人身攻击、骚扰霸凌、仇恨言论、欺诈钓鱼及垃圾广告采取零容忍政策。你承诺不在社区中发布或传播上述内容。',
  },
  {
    heading: '3. 内容举报与屏蔽机制',
    body: '如果你在浏览过程中发现令人不适或违反规范的主题、回复或用户，可通过主题页右上角「更多」、回复右侧菜单或用户主页菜单立即进行「举报」或「屏蔽」。举报或屏蔽后，对应内容及用户将立即从你的信息流、回复、通知及小组件中移除，你也可以进一步通过在线表单提交正式举报。',
  },
  {
    heading: '4. 第三方免责声明',
    body: 'NodeDock 仅为内容展示与交互工具，所有社区主题与回复均由 NodeSeek 注册用户自行发布，不代表本应用开发者立场。因站点接口变动、网络波动或社区账号限制导致的功能不可用，开发者不承担连带责任。',
  },
  {
    heading: '5. 联系与反馈',
    body: `如对本隐私政策、社区规范或违规内容处理有任何疑问与建议，欢迎通过在线反馈与举报表单（${SUPPORT_FORM_URL}）提交反馈或举报，我们将在 24 小时内响应处理。`,
  },
];
