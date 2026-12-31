import { decodeHtmlEntities, DEFAULT_API_HOST, replaceNodeSeekStickerTokens } from '@/api';
import { linkifyMentions } from '@/components/rich-content/mentions';
import { isNodeSeekStickerUrl } from '@/utils/nodeseekImage';

/**
 * 「纯文字 + 表情」轻量渲染通道。
 *
 * EnrichedMarkdown 的内联图片是 NSTextAttachment，只显示 GIF 第一帧，导致小黄鸡 / 洋葱头等
 * 动态表情发布后不会动。对于只包含纯文字、链接和 NodeSeek 表情的内容（绝大多数短回复），
 * 改用 RN `<Text>` + 内联 expo-image 渲染，GIF 可以正常播放。
 * 其余含标题、列表、引用、代码、普通图片等复杂 Markdown 的内容仍走 EnrichedMarkdown。
 */
export type StickerInlineToken =
  | { type: 'text'; value: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'sticker'; url: string; alt: string };

export interface StickerInlineLine {
  tokens: StickerInlineToken[];
  /** 该行只有表情（无文字），可以显示得稍大一些 */
  stickerOnly: boolean;
}

// 复杂 Markdown / HTML 结构：出现即放弃轻量通道
const COMPLEX_MARKDOWN_REGEX =
  /```|~~~|`|\*\*|__|~~|<[a-z!/]|^\s{0,3}(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\||-{3,}\s*$|={3,}\s*$|:{3,})/im;

const INLINE_TOKEN_REGEX =
  /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|(https?:\/\/[^\s<>()\u3000-\u303f\uff00-\uffef]+)/g;

const HTML_IMG_SRC_REGEX = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

function resolveUrl(raw: string): string {
  const decoded = decodeHtmlEntities(raw.trim());
  if (decoded.startsWith('//')) return `https:${decoded}`;
  if (decoded.startsWith('/')) return `${DEFAULT_API_HOST}${decoded}`;
  return decoded;
}

function renderedHasNonStickerImage(contentRendered?: string | null): boolean {
  if (!contentRendered || !contentRendered.includes('<img')) return false;
  HTML_IMG_SRC_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_IMG_SRC_REGEX.exec(contentRendered)) !== null) {
    const src = resolveUrl(match[1] ?? match[2] ?? '');
    if (src && !isNodeSeekStickerUrl(src)) return true;
  }
  return false;
}

export function buildStickerInlineLines(
  content?: string | null,
  contentRendered?: string | null,
): StickerInlineLine[] | null {
  const raw = content?.trim();
  if (!raw || raw.length > 4000) return null;
  if (renderedHasNonStickerImage(contentRendered)) return null;

  const source = replaceNodeSeekStickerTokens(raw, contentRendered).replace(/\r\n/g, '\n');
  if (!source.includes('/static/image/sticker/')) return null;
  if (COMPLEX_MARKDOWN_REGEX.test(source)) return null;

  const lines: StickerInlineLine[] = [];
  let stickerCount = 0;

  for (const lineText of linkifyMentions(source).split('\n')) {
    const tokens: StickerInlineToken[] = [];
    let lastIndex = 0;
    INLINE_TOKEN_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = INLINE_TOKEN_REGEX.exec(lineText)) !== null) {
      const [full, imgAlt, imgUrl, linkText, linkUrl, bareUrl] = match;
      if (match.index > lastIndex) {
        tokens.push({ type: 'text', value: lineText.slice(lastIndex, match.index) });
      }

      if (imgUrl !== undefined) {
        const url = resolveUrl(imgUrl);
        // 含普通图片 → 交给 EnrichedMarkdown + BlockImage
        if (!isNodeSeekStickerUrl(url)) return null;
        tokens.push({ type: 'sticker', url, alt: imgAlt ?? '' });
        stickerCount += 1;
      } else if (linkUrl !== undefined) {
        // 链接文字里嵌图片等复杂情况直接放弃
        if (linkText.includes('![')) return null;
        tokens.push({ type: 'link', text: linkText, url: resolveUrl(linkUrl) });
      } else if (bareUrl) {
        const trimmed = bareUrl.replace(/[.,;:!?]+$/, '');
        tokens.push({ type: 'link', text: trimmed, url: trimmed });
        const rest = bareUrl.slice(trimmed.length);
        if (rest) tokens.push({ type: 'text', value: rest });
      }

      lastIndex = match.index + full.length;
    }

    if (lastIndex < lineText.length) {
      tokens.push({ type: 'text', value: lineText.slice(lastIndex) });
    }

    const stickerOnly =
      tokens.length > 0 &&
      tokens.some((t) => t.type === 'sticker') &&
      tokens.every((t) => t.type === 'sticker' || (t.type === 'text' && !t.value.trim()));

    lines.push({ tokens, stickerOnly });
  }

  if (stickerCount === 0) return null;

  // 去掉首尾空行
  while (lines.length > 0 && lines[0].tokens.every((t) => t.type === 'text' && !t.value.trim())) {
    lines.shift();
  }
  while (
    lines.length > 0 &&
    lines[lines.length - 1].tokens.every((t) => t.type === 'text' && !t.value.trim())
  ) {
    lines.pop();
  }

  return lines.length > 0 ? lines : null;
}
