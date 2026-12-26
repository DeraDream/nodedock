import { stripHtml } from '@/api/parsers';
import type { Reply } from '@/api/types';

export interface ReplyMention {
  username: string;
  floorHint?: number;
}

export interface QuotedReply {
  reply: Reply;
  floor: number;
  listIndex: number;
  isOp: boolean;
}

const HTML_MENTION_REGEX =
  /@?(?:[ \t]|&nbsp;)*<a\b[^>]+href=["'](?:https?:\/\/(?:www\.)?(?:nodeseek|v2ex)\.com)?\/(?:space|member)\/[^"'#?]+["'][^>]*>@?([\s\S]*?)<\/a>(?:(?:[ \t]|&nbsp;)*(?:<a\b[^>]*href=["'][^"']*#(\d{1,5})["'][^>]*>[\s\S]*?<\/a>|#(\d{1,5})|(\d{1,5})(?:[ \t]|&nbsp;)*楼))?/gi;

const CODE_SEGMENT_REGEX = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`/g;

const PLAIN_MENTION_REGEX =
  /(?:^|[^\w.@/-])@([^\s@[\]()<>#，。：；！？]{1,32})(?:[ \t]*(?:\[#(\d{1,5})\]\([^)]*\)|#(\d{1,5})|(\d{1,5})\s*楼))?/g;

const MD_IMAGE_REGEX = /!\[[^\]]*\]\((?:<[^<>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\)/g;
const HTML_IMG_REGEX = /<img\b[^>]*>/gi;
const QUOTE_STARDUST_REGEX =
  /\[([^\]]*)\]\(\s*<?nsapp:\/\/stardust-receive\?[^)\s>]+>?\s*\)|<?nsapp:\/\/stardust-receive\?[^\s"'<>)\]`]+>?/gi;
const QUOTE_VOTE_REGEX =
  /\[([^\]]*)\]\(\s*<?nsapp:\/\/vote\?id=\d{1,10}>?\s*\)|<?nsapp:\/\/vote\?id=\d{1,10}>?/gi;

function safeDecodeUsername(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

function parseFloorHint(a?: string, b?: string, c?: string): number | undefined {
  const raw = a || b || c;
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

/**
 * 提取回复中的 @ 提及列表（支持 `@username`、`@username #12`、`@username 12楼`），
 * 优先解析服务端返回的 `contentRendered` HTML 链接，缺失时兜底解析纯文本。
 */
export function extractReplyMentions(
  reply: Pick<Reply, 'content' | 'contentRendered'>,
): ReplyMention[] {
  const mentions: ReplyMention[] = [];

  if (reply.contentRendered) {
    HTML_MENTION_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = HTML_MENTION_REGEX.exec(reply.contentRendered)) !== null) {
      const username = safeDecodeUsername(stripHtml(match[1]));
      if (!username) continue;
      mentions.push({
        username,
        floorHint: parseFloorHint(match[2], match[3], match[4]),
      });
    }
    if (mentions.length > 0) {
      return mentions;
    }
  }

  const plainSource = reply.content?.trim() || stripHtml(reply.contentRendered);
  if (!plainSource || !plainSource.includes('@')) {
    return mentions;
  }

  const withoutCode = plainSource.replace(CODE_SEGMENT_REGEX, ' ');
  PLAIN_MENTION_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLAIN_MENTION_REGEX.exec(withoutCode)) !== null) {
    const username = match[1]?.trim();
    if (!username) continue;
    mentions.push({
      username,
      floorHint: parseFloorHint(match[2], match[3], match[4]),
    });
  }

  return mentions;
}

/**
 * 为回复列表构建楼中楼引用映射：`replyId -> 该条回复所 @ 的前序回复列表`（单次 O(N) 线性扫描）。
 * - 若提及带楼层号（如 `@B #12`）且该楼层属于 B，优先引用该楼层；
 * - 否则引用 B 在当前回复之前的最近一条回复；
 * - 同一条前序回复自动去重，按提及顺序保留。
 */
export function buildReplyQuotesMap(
  replies: readonly Reply[],
  opUsername?: string,
): Map<number, QuotedReply[]> {
  const quotesByReplyId = new Map<number, QuotedReply[]>();
  if (replies.length < 2) {
    return quotesByReplyId;
  }

  const opLower = opUsername?.toLowerCase();
  const latestByUsername = new Map<string, QuotedReply>();
  const byFloor = new Map<number, QuotedReply>();

  for (let listIndex = 0; listIndex < replies.length; listIndex += 1) {
    const reply = replies[listIndex];
    const floor = reply.floor ?? listIndex + 1;
    const authorLower = reply.member.username.toLowerCase();
    const isOp = Boolean(reply.isPoster || (opLower && authorLower === opLower));

    const mentions = extractReplyMentions(reply);
    if (mentions.length > 0) {
      const resolvedList: QuotedReply[] = [];
      const seenIds = new Set<number>();

      for (const mention of mentions) {
        if (mention.floorHint === 0) continue; // 主帖不是楼主之前的某条回复。
        const targetLower = mention.username.toLowerCase();
        if (mention.floorHint === undefined && targetLower === opLower) continue;
        let target: QuotedReply | undefined;

        if (mention.floorHint !== undefined) {
          const floorMatch = byFloor.get(mention.floorHint);
          if (floorMatch && floorMatch.reply.member.username.toLowerCase() === targetLower) {
            target = floorMatch;
          }
        }

        if (!target && mention.floorHint === undefined) {
          target = latestByUsername.get(targetLower);
        }

        if (target && !seenIds.has(target.reply.id)) {
          seenIds.add(target.reply.id);
          resolvedList.push(target);
        }
      }

      if (resolvedList.length > 0) {
        quotesByReplyId.set(reply.id, resolvedList);
      }
    }

    const entry: QuotedReply = {
      reply,
      floor,
      listIndex,
      isOp,
    };
    latestByUsername.set(authorLower, entry);
    byFloor.set(floor, entry);
  }

  return quotesByReplyId;
}

/** 引用按原楼层解析，跳转则必须使用树状排序、折叠和延迟插入后的实际列表位置。 */
export function projectThreadQuotes(
  rows: readonly { reply: Reply; floor: number; threadRow?: { parentReplyId: number | null } }[],
  source: ReadonlyMap<number, readonly QuotedReply[]>,
  opUsername?: string,
  pinnedRowCount = 0,
): Map<number, QuotedReply[]> {
  const visible = new Map<number, QuotedReply>();
  const op = opUsername?.toLowerCase();
  rows.forEach(({ reply, floor }, listIndex) => {
    visible.set(reply.id, {
      reply,
      floor,
      listIndex: listIndex + pinnedRowCount,
      isOp: Boolean(reply.isPoster || (op && reply.member.username.toLowerCase() === op)),
    });
  });

  const result = new Map<number, QuotedReply[]>();
  rows.forEach(({ reply, threadRow }, index) => {
    const parentId = threadRow?.parentReplyId;
    const previews: QuotedReply[] = [];
    // 紧挨父楼时直接阅读原文；中间隔着其他分支时补回父楼上下文。
    if (parentId != null && parentId !== rows[index - 1]?.reply.id) {
      const parent = visible.get(parentId);
      if (parent) previews.push(parent);
    }
    for (const quote of source.get(reply.id) ?? []) {
      if (quote.reply.id === parentId || quote.reply.id === reply.id) continue;
      const target = visible.get(quote.reply.id);
      if (target) previews.push(target);
    }
    if (previews.length) result.set(reply.id, previews);
  });
  return result;
}

/**
 * 将被引用的回复内容格式化为适合紧凑预览的纯文本。
 */
export function getQuotedPreviewText(reply: Pick<Reply, 'content' | 'contentRendered'>): string {
  const raw = reply.content?.trim() || stripHtml(reply.contentRendered);
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(MD_IMAGE_REGEX, '[图片]')
    .replace(HTML_IMG_REGEX, '[图片]')
    .replace(QUOTE_STARDUST_REGEX, '[星辰收款]')
    .replace(QUOTE_VOTE_REGEX, '[投票]')
    .replace(/\n{2,}/g, '\n')
    .trim();

  if (cleaned) {
    return cleaned;
  }

  if (reply.contentRendered && /<img\b[^>]*>/i.test(reply.contentRendered)) {
    return '[图片]';
  }

  return '';
}
