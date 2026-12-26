export const TELEGRAM_CLIENTS = {
  system: '跟随系统',
  telegram: 'Telegram',
  swiftgram: 'Swiftgram',
  nicegram: 'Nicegram',
  ime: 'iMe Messenger',
  browser: '浏览器打开',
} as const;

export type TelegramClient = keyof typeof TELEGRAM_CLIENTS;

export function resolveTelegramClient(value: string | null): TelegramClient {
  return value && Object.prototype.hasOwnProperty.call(TELEGRAM_CLIENTS, value)
    ? (value as TelegramClient)
    : 'system';
}

const schemes = { system: 'tg', swiftgram: 'sg', nicegram: 'ng', ime: 'tgapp' } as const;
const hosts = new Set(['t.me', 'www.t.me', 'telegram.me', 'www.telegram.me']);
const reserved = new Set([
  'addemoji',
  'addstickers',
  'addlist',
  'auth',
  'bg',
  'boost',
  'c',
  'confirmphone',
  'contact',
  'giftcode',
  'invoice',
  'iv',
  'joinchat',
  'login',
  'm',
  'nft',
  'proxy',
  's',
  'setlanguage',
  'share',
  'socks',
  'addtheme',
  'videochat',
]);

/** 仅转换常见的会话、邀请和消息链接，不将任意路径或参数转交给第三方协议。 */
function toConversationLink(url: URL): string | null {
  const path = url.pathname.replace(/\/$/, '');
  const invite = path.match(/^\/(?:\+|joinchat\/)([\w-]+)$/i);
  if (invite) {
    const token = invite[1];
    if (path.startsWith('/+') && /^\d+$/.test(token)) return `resolve?phone=${token}`;
    return `join?invite=${token}`;
  }

  const privatePost = path.match(/^\/c\/(\d+)\/(?:(\d+)\/)?(\d+)$/);
  const publicPost = path.match(/^\/(?:s\/)?([a-z][a-z\d_]{0,31})(?:\/(?:(\d+)\/)?(\d+))?$/i);
  const match = privatePost ?? publicPost;
  if (!match || (!privatePost && reserved.has(match[1].toLowerCase()))) return null;
  const params = new URLSearchParams();
  params.set(privatePost ? 'channel' : 'domain', match[1]);
  if (match[3]) params.set('post', match[3]);
  if (match[2]) params.set('thread', match[2]);
  for (const key of ['thread', 'comment', 'start', 'startgroup', 'startapp', 't', 'single']) {
    const value = url.searchParams.get(key);
    if (value !== null && !params.has(key)) params.set(key, value);
  }
  return `${privatePost ? 'privatepost' : 'resolve'}?${params.toString()}`;
}

export function telegramDestination(url: URL, client: TelegramClient) {
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !hosts.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.port
  )
    return null;

  const web = `https://t.me${url.pathname}${url.search}${url.hash}`;
  if (client === 'browser') return { web, app: null };
  if (client === 'telegram') return { web, app: web };
  const link = toConversationLink(url);
  return { web, app: link ? `${schemes[client]}://${link}` : null };
}
