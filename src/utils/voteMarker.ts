/**
 * 投票帖：正文里的投票是一个标记链接
 *   <a href="javascript://void(0)" data-href="nsapp://vote?id=3108">…</a>
 * 这里识别投票 ID，并把标记从正文里去掉（改为单独渲染投票卡片）。
 */

const VOTE_ID_REGEX = /nsapp:\/\/vote\?id=(\d{1,10})/gi;
const HTML_VOTE_ANCHOR_REGEX =
  /<a\b[^>]*\bdata-href\s*=\s*["']nsapp:\/\/vote\?id=\d{1,10}["'][^>]*>[\s\S]*?<\/a>/gi;
const MD_VOTE_LINK_REGEX = /\[([^\]]*)\]\(\s*<?nsapp:\/\/vote\?id=\d{1,10}>?\s*\)/gi;
const BARE_VOTE_REGEX = /nsapp:\/\/vote\?id=\d{1,10}/gi;

export function extractVoteIds(...sources: (string | null | undefined)[]): number[] {
  const ids: number[] = [];
  for (const source of sources) {
    if (!source) continue;
    for (const match of source.matchAll(VOTE_ID_REGEX)) {
      const id = Number(match[1]);
      if (id > 0 && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

export function stripVoteMarkers<T extends string | null | undefined>(source: T): T {
  if (!source) return source;
  return source
    .replace(HTML_VOTE_ANCHOR_REGEX, '')
    .replace(MD_VOTE_LINK_REGEX, '')
    .replace(BARE_VOTE_REGEX, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim() as T;
}

export interface VoteItem {
  id: number;
  text: string;
  /** 自己是否投了这一项 */
  voted: boolean;
  /** 票数：接口不一定返回，没有时为 undefined（不要显示成 0） */
  count?: number;
}

export interface VoteInfo {
  id: number;
  title: string;
  multiple: boolean;
  isPublic: boolean;
  locked: boolean;
  items: VoteItem[];
  /** 自己是否已投票 */
  hasVoted: boolean;
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return undefined;
}

function toBool(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

/** 宽松解析 GET /api/vote/info/<id> 的返回 */
export function normalizeVoteInfo(raw: unknown): VoteInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  if (root.success === false) return null;
  const vote = (root.vote ?? root.data ?? root) as Record<string, unknown>;
  if (!vote || typeof vote !== 'object') return null;
  const id = toNumber(vote.id ?? vote.vote_id);
  const rawItems = Array.isArray(vote.items)
    ? vote.items
    : Array.isArray(root.items)
      ? root.items
      : [];
  if (!id || rawItems.length === 0) return null;

  const items: VoteItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const itemId = toNumber(item.vote_item_id ?? item.id);
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    if (!itemId || !text) continue;
    items.push({
      id: itemId,
      text,
      voted: toBool(item.voted),
      count: toNumber(item.count ?? item.votes ?? item.num),
    });
  }
  if (items.length === 0) return null;

  return {
    id,
    title: typeof vote.title === 'string' ? vote.title.trim() : '',
    multiple: toBool(vote.multiple),
    isPublic: toBool(vote.isPublic ?? vote.is_public),
    locked: toBool(vote.locked),
    items,
    hasVoted: items.some((item) => item.voted),
  };
}
