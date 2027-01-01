import { stripHtml } from '@/api/parsers';
import type { Reply } from '@/api/types';

const MD_LEADING_QUOTE_MENTION =
  /^\s*>\s*@([^\s@[\]()<>#，。：；！？]{1,32})(?:[ \t]*(?:\[#(\d{1,5})\]\([^)]*\)|#(\d{1,5})))?/;
const MD_LEADING_MENTION =
  /^\s*@([^\s@[\]()<>#，。：；！？]{1,32})(?:[ \t]*(?:\[#(\d{1,5})\]\([^)]*\)|#(\d{1,5})|(\d{1,5})\s*楼))?/;
const HTML_LEADING_MENTION =
  /^\s*(?:<blockquote\b[^>]*>\s*)?(?:<p\b[^>]*>\s*)?@?(?:[ \t]|&nbsp;)*<a\b[^>]+href=["'][^"']*\/(?:space|member)\/[^"'#?]+["'][^>]*>@?([\s\S]*?)<\/a>(?:(?:[ \t]|&nbsp;)*(?:<a\b[^>]*href=["'][^"']*#(\d{1,5})["'][^>]*>[\s\S]*?<\/a>|#(\d{1,5})))?/i;

interface LeadingMention {
  username: string;
  floor?: number;
}

function toFloor(...vals: (string | undefined)[]): number | undefined {
  for (const v of vals) {
    if (!v) continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0) return n;
  }
  return undefined;
}

/**
 * Reddit / v2ex rule: only a mention at the very START of a reply (or a leading quote block)
 * means "this replies to that floor". Mentions in the middle of a sentence never create nesting.
 */
export function extractLeadingMention(
  reply: Pick<Reply, 'content' | 'contentRendered' | 'rawMarkdown'>,
): LeadingMention | null {
  const md = (reply.rawMarkdown ?? reply.content ?? '').replace(/\r\n/g, '\n');
  if (md.trim()) {
    const q = md.match(MD_LEADING_QUOTE_MENTION);
    if (q) return { username: q[1].trim(), floor: toFloor(q[2], q[3]) };
    const m = md.match(MD_LEADING_MENTION);
    if (m) return { username: m[1].trim(), floor: toFloor(m[2], m[3], m[4]) };
    return null;
  }
  const html = reply.contentRendered ?? '';
  const h = html.match(HTML_LEADING_MENTION);
  if (h) {
    const name = stripHtml(h[1]).trim();
    if (name) return { username: name, floor: toFloor(h[2], h[3]) };
  }
  return null;
}

/**
 * Reddit 风格对话树行元数据（1:1 移植自 `/Users/dododook/Downloads/v2ex/V2EX/Core/ReplyThreading.swift`）
 */
export interface ReplyThreadRow {
  reply: Reply;
  replyIndex: number;
  floor: number;
  depth: number;
  parentReplyId: number | null;
  parentFloor: number | null;
  /** Explicitly referenced floor when the matching parent is not in the loaded tree. */
  unresolvedParentFloor?: number;
  /**
   * 长度为 `depth` 的布尔数组（索引 `k` 对应 `depth = k` 祖先的竖向脊线）：
   * `true` 表示该祖先在后续行仍有未结束的兄弟子树，脊线需贯穿整行高度。
   */
  ancestorContinues: boolean[];
  /** 连到同一显示层级父楼的线路编号；封顶后仍保留真实父子关系。 */
  cappedIncomingLane?: number;
  /** 从当前折叠按钮出发的封顶线路。 */
  cappedOutgoingLane?: number;
  /** 贯穿当前行的封顶线路。 */
  cappedThroughLanes?: number[];
  /** 当前回复下方紧跟可见子回复，需从当前头像底部向下延伸自身脊线 */
  extendsOwnLine: boolean;
  /** 是否拥有至少一条子回复（含已折叠状态） */
  hasChildren: boolean;
  /** 子树内所有后代回复总数 */
  descendantCount: number;
  /** 当前子树是否已被用户手动折叠 */
  isCollapsed: boolean;
  /** 是否为一棵顶层对话树的末尾行（Reddit 风格使用留白区分不同对话树） */
  isTreeEnd: boolean;
}

export const THREAD_GEOMETRY = {
  MAX_DEPTH: 4,
  INDENT_STEP: 24,
  BASE_LEADING: 16,
  TEXT_GAP: 8,
  ELBOW_RADIUS: 8,
  avatarSize(depth: number): number {
    return depth > 0 ? 24 : 32;
  },
  avatarLeadingX(depth: number): number {
    return this.BASE_LEADING + depth * this.INDENT_STEP;
  },
  avatarCenterX(depth: number): number {
    return this.avatarLeadingX(depth) + this.avatarSize(depth) / 2;
  },
} as const;

/**
 * 将平铺回复列表编排为 Reddit 风格父子嵌套对话树（兼容 NodeSeek 置顶热评楼层与分页列表）。
 */
export function buildReplyThreadRows(
  replies: readonly Reply[],
  opUsername?: string,
  collapsedReplyIds: ReadonlySet<number> = new Set(),
  serverOrder?: ReadonlyMap<number, number>,
): {
  rows: ReplyThreadRow[];
  parentByReplyId: Map<number, number>;
} {
  const count = replies.length;
  const parentByReplyId = new Map<number, number>();

  if (count === 0) {
    return { rows: [], parentByReplyId };
  }

  const parentIdx = new Array<number>(count).fill(-1);
  const unresolvedParentFloors: (number | undefined)[] = new Array(count);
  const childrenIdx: number[][] = Array.from({ length: count }, () => []);
  const latestIdxByUser = new Map<string, number>();
  const idxByFloor = new Map<number, number>();

  for (let i = 0; i < count; i += 1) {
    const reply = replies[i];
    const floor = reply.floor ?? i + 1;
    const lead = extractLeadingMention(reply);
    if (lead) {
      const targetLower = lead.username.toLowerCase();
      let target: number | undefined;
      if (lead.floor !== undefined && lead.floor > 0) {
        const byFloor = idxByFloor.get(lead.floor);
        if (
          byFloor !== undefined &&
          replies[byFloor].member.username.toLowerCase() === targetLower
        ) {
          target = byFloor;
        }
      }
      // An explicit floor is authoritative. Never substitute a different reply if it is missing.
      // An unqualified mention of the topic author addresses the main post.
      if (lead.floor === undefined && targetLower !== opUsername?.toLowerCase()) {
        target = latestIdxByUser.get(targetLower);
      }
      if (target !== undefined && target < i) {
        parentIdx[i] = target;
        childrenIdx[target].push(i);
        parentByReplyId.set(reply.id, replies[target].id);
      } else if (lead.floor !== undefined && lead.floor > 0) {
        unresolvedParentFloors[i] = lead.floor;
      }
    }
    latestIdxByUser.set(reply.member.username.toLowerCase(), i);
    idxByFloor.set(floor, i);
  }

  // Parent links are built in floor order. A subtree's display priority is the
  // earliest server position of any member, even if that member is collapsed.
  const priority = replies.map((reply) => serverOrder?.get(reply.id) ?? Infinity);
  const descendants = new Array<number>(count).fill(0);
  for (let i = count - 1; i >= 0; i -= 1) {
    const p = parentIdx[i];
    if (p >= 0) {
      descendants[p] += descendants[i] + 1;
      priority[p] = Math.min(priority[p], priority[i]);
    }
  }
  const comparePriority = (a: number, b: number) =>
    priority[a] === priority[b] ? a - b : priority[a] - priority[b];
  for (const children of childrenIdx) {
    if (serverOrder) children.sort(comparePriority);
    else {
      children.sort(
        (a, b) =>
          Number(Boolean(replies[b].isHot)) - Number(Boolean(replies[a].isHot)) ||
          (replies[a].floor ?? a + 1) - (replies[b].floor ?? b + 1),
      );
    }
  }

  const maxDepth = THREAD_GEOMETRY.MAX_DEPTH;
  const depthOf = (idx: number): number => {
    let d = 0;
    let cur = idx;
    let hops = 0;
    while (parentIdx[cur] >= 0 && hops < 12) {
      d += 1;
      cur = parentIdx[cur];
      hops += 1;
    }
    return Math.min(d, maxDepth);
  };

  const order: { index: number; depth: number }[] = [];
  const seen = new Set<number>();

  const walk = (idx: number, hidden: boolean) => {
    if (seen.has(idx)) return;
    seen.add(idx);
    if (!hidden) {
      order.push({ index: idx, depth: depthOf(idx) });
    }
    const isSelfCollapsed = collapsedReplyIds.has(replies[idx].id);
    const hideChildren = hidden || isSelfCollapsed;
    for (const child of childrenIdx[idx]) {
      walk(child, hideChildren);
    }
  };

  const roots = Array.from({ length: count }, (_, i) => i).filter((i) => parentIdx[i] < 0);
  if (serverOrder) roots.sort(comparePriority);
  for (const root of roots) walk(root, false);
  for (let i = 0; i < count; i += 1) {
    walk(i, false);
  }

  // Backward scan computes Reddit ancestor spine continuation flags
  const continuesByOffset: boolean[][] = Array.from({ length: order.length }, () => []);
  const pending = new Array<boolean>(maxDepth + 2).fill(false);

  for (let offset = order.length - 1; offset >= 0; offset -= 1) {
    const d = order[offset].depth;
    if (d > 0) {
      const flags: boolean[] = [];
      for (let level = 1; level <= d; level += 1) {
        flags.push(pending[level]);
      }
      continuesByOffset[offset] = flags;
    }
    pending[d] = true;
    for (let level = d + 1; level < pending.length; level += 1) {
      pending[level] = false;
    }
  }

  // At the indentation cap, route each parent's children back to that parent's
  // toggle instead of treating all visually aligned replies as siblings.
  const visibleOffset = new Map(order.map((item, offset) => [item.index, offset]));
  const cappedRoutes: { start: number; end: number; lane: number; children: number[] }[] = [];
  for (let offset = 0; offset < order.length; offset += 1) {
    const item = order[offset];
    if (item.depth !== maxDepth) continue;
    const children = childrenIdx[item.index]
      .map((idx) => visibleOffset.get(idx))
      .filter((child): child is number => child !== undefined);
    if (!children.length) continue;
    const end = Math.max(...children);
    const used = new Set(cappedRoutes.filter((route) => route.end > offset).map((r) => r.lane));
    let lane = 0;
    while (used.has(lane)) lane += 1;
    cappedRoutes.push({ start: offset, end, lane, children });
  }

  const rows: ReplyThreadRow[] = order.map((item, offset) => {
    const reply = replies[item.index];
    const floor = reply.floor ?? item.index + 1;
    const pIdx = parentIdx[item.index];
    const parentReply = pIdx >= 0 ? replies[pIdx] : null;
    const parentFloor = parentReply ? (parentReply.floor ?? pIdx + 1) : null;
    const extendsOwnLine = offset + 1 < order.length && order[offset + 1].depth > item.depth;
    const hasChildren = childrenIdx[item.index].length > 0;
    const isCollapsed = hasChildren && collapsedReplyIds.has(reply.id);
    const isTreeEnd = offset + 1 >= order.length || order[offset + 1].depth === 0;

    return {
      reply,
      replyIndex: item.index,
      floor,
      depth: item.depth,
      parentReplyId: parentReply ? parentReply.id : null,
      parentFloor,
      unresolvedParentFloor: unresolvedParentFloors[item.index],
      ancestorContinues: continuesByOffset[offset],
      cappedIncomingLane: cappedRoutes.find((route) => route.children.includes(offset))?.lane,
      cappedOutgoingLane: cappedRoutes.find((route) => route.start === offset)?.lane,
      cappedThroughLanes: cappedRoutes
        .filter((route) => route.start < offset && offset < route.end)
        .map((route) => route.lane),
      extendsOwnLine,
      hasChildren,
      descendantCount: descendants[item.index],
      isCollapsed,
      isTreeEnd,
    };
  });

  return { rows, parentByReplyId };
}
