import { parseNodeSeekTopicLink, resolveTopicLinkInitialFloor } from '@/utils/nodeseekLinks';

/**
 * 把外部打开 App 的地址（系统分享扩展、快捷指令、其他 App）换成 App 内路由。
 * 返回 null 表示不认识，交给 Expo Router 按原样处理。
 *
 * 支持：
 * - nodedock://open?url=<编码后的 NodeSeek 链接>   分享扩展使用
 * - https://go.yforward7.top/topic/123             iOS Universal Link（Telegram 等）
 * - nodedock://topic/123                           打开主题
 * - nodedock://search?q=关键词                      打开搜索
 * - nodedock://create-topic                        发新主题
 * - nodedock://read-later                          稍后阅读
 * - nodedock://?checkin=1                          签到（由 autoCheckin 处理，这里只回到首页）
 */
export const APP_SCHEME = 'nodedock';

export interface ShortcutLink {
  title: string;
  url: string;
  description: string;
}

export const SHORTCUT_LINKS: ShortcutLink[] = [
  { title: '签到', url: 'nodedock://?checkin=1', description: '打开 App 并立即签到' },
  { title: '搜索', url: 'nodedock://search', description: '打开搜索页，可附加 ?q=关键词' },
  { title: '发新主题', url: 'nodedock://create-topic', description: '直接打开发帖页' },
  { title: '稍后阅读', url: 'nodedock://read-later', description: '打开稍后阅读列表' },
];

function splitAppUrl(raw: string): { host: string; path: string; params: URLSearchParams } | null {
  const trimmed = raw.trim();
  const match = trimmed.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/i);
  if (match) {
    if (match[1].toLowerCase() === 'https' && match[2].toLowerCase() === 'go.yforward7.top') {
      if (!match[3].startsWith('/topic/')) return null;
      return {
        host: 'topic',
        path: match[3].slice('/topic'.length),
        params: new URLSearchParams(match[4] ?? ''),
      };
    }
    if (match[1].toLowerCase() !== APP_SCHEME) return null;
    return {
      host: decodeSafe(match[2]).toLowerCase(),
      path: match[3] ?? '',
      params: new URLSearchParams(match[4] ?? ''),
    };
  }
  // Expo Router 有时只给路径部分（例如 "/open?url=..."）
  if (trimmed.startsWith('/')) {
    const [pathPart, query = ''] = trimmed.split('?');
    const segments = pathPart.split('/').filter(Boolean);
    return {
      host: (segments[0] ?? '').toLowerCase(),
      path: segments.length > 1 ? `/${segments.slice(1).join('/')}` : '',
      params: new URLSearchParams(query),
    };
  }
  return null;
}

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function resolveDeepLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parts = splitAppUrl(raw);
  if (!parts) return null;
  const { host, path, params } = parts;

  switch (host) {
    case 'open': {
      const target = params.get('url') ?? params.get('text') ?? '';
      const link = parseNodeSeekTopicLink(target);
      if (!link) return null;
      const floor = resolveTopicLinkInitialFloor(link);
      return floor ? `/topic/${link.topicId}?floor=${floor}` : `/topic/${link.topicId}`;
    }
    case 'topic':
    case 'post': {
      const match = /^\/(\d{1,10})(?:-(\d{1,6}))?\/?$/.exec(path);
      if (!match || Number(match[1]) === 0 || Number(match[2]) === 0) return null;
      const id = Number(match[1]);
      const rawFloor = params.get('floor');
      const floor = resolveTopicLinkInitialFloor({
        page: match[2] ? Number(match[2]) : undefined,
        floor: rawFloor && /^\d{1,6}$/.test(rawFloor) ? Number(rawFloor) : undefined,
      });
      return floor ? `/topic/${id}?floor=${floor}` : `/topic/${id}`;
    }
    case 'search': {
      const q = (params.get('q') ?? '').trim().slice(0, 100);
      return q ? `/search?q=${encodeURIComponent(q)}` : '/search';
    }
    case 'create-topic':
      return '/create-topic';
    case 'read-later':
      return '/read-later';
    default:
      return null;
  }
}
