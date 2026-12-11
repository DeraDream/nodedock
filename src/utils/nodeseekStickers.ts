import { DEFAULT_API_HOST } from '@/api/config';

export type NodeSeekStickerPackKey = 'xhj' | 'ac' | 'yct' | 'emoji';

export interface NodeSeekStickerItem {
  token: string;
  url: string;
}

export interface NodeSeekStickerPack {
  key: NodeSeekStickerPackKey;
  title: string;
  items: readonly NodeSeekStickerItem[];
}

export interface TextSelectionRange {
  start: number;
  end: number;
}

const STICKER_BASE_URL = `${DEFAULT_API_HOST}/static/image/sticker`;

const XHJ_PNG_CODES = new Set([
  '001',
  '002',
  '003',
  '005',
  '006',
  '007',
  '011',
  '022',
  '024',
  '025',
  '031',
  '032',
]);

function padDigits(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function buildXhjItems(): NodeSeekStickerItem[] {
  const items: NodeSeekStickerItem[] = [];
  for (let i = 1; i <= 32; i += 1) {
    const code = padDigits(i, 3);
    const ext = XHJ_PNG_CODES.has(code) ? 'png' : 'gif';
    items.push({
      token: `xhj${code}`,
      url: `${STICKER_BASE_URL}/xhj/${code}.${ext}`,
    });
  }
  return items;
}

function buildAcItems(): NodeSeekStickerItem[] {
  const codes: string[] = [];
  for (let i = 1; i <= 54; i += 1) {
    codes.push(padDigits(i, 2));
  }
  for (let i = 1001; i <= 1040; i += 1) {
    codes.push(String(i));
  }
  for (let i = 2001; i <= 2055; i += 1) {
    codes.push(String(i));
  }
  return codes.map((code) => ({
    token: `ac${code}`,
    url: `${STICKER_BASE_URL}/ac/${code}.png`,
  }));
}

function buildYctItems(): NodeSeekStickerItem[] {
  const items: NodeSeekStickerItem[] = [];
  for (let i = 1; i <= 22; i += 1) {
    const code = padDigits(i, 3);
    items.push({
      token: `yct${code}`,
      url: `${STICKER_BASE_URL}/yct/${code}.gif`,
    });
  }
  return items;
}

function buildEmojiItems(): NodeSeekStickerItem[] {
  const items: NodeSeekStickerItem[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const code = padDigits(i, 2);
    items.push({
      token: `emoji${code}`,
      url: `${STICKER_BASE_URL}/emoji/${code}.png`,
    });
  }
  return items;
}

export const NODESEEK_STICKER_PACKS: readonly NodeSeekStickerPack[] = [
  {
    key: 'xhj',
    title: '小黄鸡',
    items: buildXhjItems(),
  },
  {
    key: 'ac',
    title: 'AC娘',
    items: buildAcItems(),
  },
  {
    key: 'yct',
    title: '洋葱头',
    items: buildYctItems(),
  },
  {
    key: 'emoji',
    title: 'Fluent',
    items: buildEmojiItems(),
  },
];

export const NODESEEK_STICKER_PACK_OPTIONS = NODESEEK_STICKER_PACKS.map((pack) => ({
  key: pack.key,
  label: pack.title,
}));

/**
 * 将表情 token（如 `xhj001`）按 NodeSeek 网页版语法 `:xhj001:` 插入文本中：
 * 当与前后非空白字符相邻时自动补空格，避免贴连导致 Markdown 解析失效。
 */
export function insertNodeSeekStickerToken(
  currentText: string,
  rawToken: string,
  selection?: TextSelectionRange | null,
): { text: string; caretOffset: number } {
  const normalizedToken = rawToken.trim().replace(/^:+|:+$/g, '');
  if (!normalizedToken) {
    const fallbackCaret = Math.min(
      currentText.length,
      Math.max(0, selection?.end ?? currentText.length),
    );
    return { text: currentText, caretOffset: fallbackCaret };
  }

  const len = currentText.length;
  const rawStart = selection ? Math.min(selection.start, selection.end) : len;
  const rawEnd = selection ? Math.max(selection.start, selection.end) : len;
  const start = Math.min(len, Math.max(0, rawStart));
  const end = Math.min(len, Math.max(start, rawEnd));

  const prefix = currentText.slice(0, start);
  const suffix = currentText.slice(end);
  const tokenSegment = `:${normalizedToken}:`;

  const needsLeadingSpace = prefix.length > 0 && !/\s$/.test(prefix);
  const needsTrailingSpace = suffix.length > 0 && !/^\s/.test(suffix);

  const insertion = `${needsLeadingSpace ? ' ' : ''}${tokenSegment}${needsTrailingSpace ? ' ' : ''}`;
  const nextText = `${prefix}${insertion}${suffix}`;
  return {
    text: nextText,
    caretOffset: prefix.length + insertion.length,
  };
}
