/**
 * 账号相关接口的宽松解析（关注 / 粉丝 / 用户搜索 / 星辰 / 资料）。
 * 字段名来自公开资料的调研，接口随时可能调整，解析失败时返回空而不是抛错。
 */

export interface MemberListItem {
  uid: number;
  username: string;
  rank?: number;
  coin?: number;
  stardust?: number;
  bio?: string;
  posts?: number;
  comments?: number;
  fans?: number;
  /** 当前账号是否已关注 TA */
  followed?: boolean;
}

export interface StardustRecord {
  id: number;
  peerId?: number;
  type: string;
  typeLabel: string;
  diff: number;
  result?: number;
  createdAt: string;
}

export interface StardustPage {
  records: StardustRecord[];
  hasMore: boolean;
  cursor?: string | number;
}

export interface MemberProfileDetail {
  badges?: string[];
  uid: number;
  username: string;
  bio: string;
  signature: string;
  readme: string;
  createdAt?: string;
  created?: number;
  rank?: number;
  coin?: number;
  stardust?: number;
  nPost?: number;
  nComment?: number;
  collectionCount?: number;
  follows?: number;
  fans?: number;
}

function optNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function parseMemberList(raw: unknown): MemberListItem[] {
  if (!raw || typeof raw !== 'object') return [];
  const root = raw as Record<string, unknown>;
  const list = Array.isArray(root.memberList)
    ? root.memberList
    : Array.isArray(root.data)
      ? root.data
      : [];
  const out: MemberListItem[] = [];
  const seen = new Set<number>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const uid = optNumber(item.member_id ?? item.uid ?? item.id);
    const username = str(item.member_name ?? item.username ?? item.name).trim();
    if (!uid || !username || seen.has(uid)) continue;
    seen.add(uid);
    out.push({
      uid,
      username,
      rank: optNumber(item.rank),
      coin: optNumber(item.coin),
      stardust: optNumber(item.stardust),
      bio: str(item.bio).trim() || undefined,
      posts: optNumber(item.nPost),
      comments: optNumber(item.nComment),
      fans: optNumber(item.fans),
      followed: item.followed === undefined ? undefined : Boolean(item.followed),
    });
  }
  return out;
}

export const STARDUST_TYPE_LABELS: Record<string, string> = {
  system: '系统',
  admin: '管理',
  transfer: '转账',
  upvote: '点赞',
  buyCode: '购买邀请码',
};

export function parseStardustPage(raw: unknown): StardustPage {
  if (!raw || typeof raw !== 'object') return { records: [], hasMore: false };
  const root = raw as Record<string, unknown>;
  const list = Array.isArray(root.records) ? root.records : [];
  const records: StardustRecord[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const id = optNumber(item.id);
    if (!id) continue;
    const type = str(item.type);
    records.push({
      id,
      peerId: optNumber(item.peer_id),
      type,
      typeLabel: STARDUST_TYPE_LABELS[type] ?? (type || '其他'),
      diff: optNumber(item.diff) ?? 0,
      result: optNumber(item.result),
      createdAt: str(item.created_at),
    });
  }
  const cursor = root.cursor;
  const validCursor =
    typeof cursor === 'number' || (typeof cursor === 'string' && cursor !== '')
      ? cursor
      : undefined;
  return {
    records,
    hasMore: Boolean(root.exist_more) && validCursor !== undefined && records.length > 0,
    cursor: validCursor,
  };
}

export function parseMemberProfileDetail(raw: unknown): MemberProfileDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const detail = (root.detail ?? root.data) as Record<string, unknown> | undefined;
  if (!detail || typeof detail !== 'object') return null;
  const uid = optNumber(detail.member_id ?? detail.uid);
  const username = str(detail.member_name ?? detail.username);
  if (!uid || !username) return null;
  const createdAtRaw = str(detail.created_at ?? detail.createdAt ?? detail.created_at_str).trim();
  const parsedCreatedMs = createdAtRaw ? Date.parse(createdAtRaw) : Number.NaN;
  const created =
    Number.isFinite(parsedCreatedMs) && parsedCreatedMs > 0
      ? Math.floor(parsedCreatedMs / 1000)
      : optNumber(detail.created);
  const badges = Array.isArray(detail.roles)
    ? detail.roles.flatMap((role: unknown) => {
        if (typeof role === 'string') return role.trim() ? [role.trim()] : [];
        if (!role || typeof role !== 'object') return [];
        const item = role as Record<string, unknown>;
        const label = str(item.display_text || item.title || item.name).trim();
        return label ? [label] : [];
      })
    : [];
  if (detail.isAdmin === 1 || detail.isAdmin === true) badges.unshift('管理');
  return {
    badges: [...new Set(badges)],
    uid,
    username,
    bio: str(detail.bio),
    signature: str(detail.signatureMarkdown ?? detail.signature),
    readme: str(detail.readme),
    createdAt: createdAtRaw || undefined,
    created,
    rank: optNumber(detail.rank),
    coin: optNumber(detail.coin),
    stardust: optNumber(detail.stardust),
    nPost: optNumber(detail.nPost ?? detail.topics ?? detail.postCount),
    nComment: optNumber(detail.nComment ?? detail.comments ?? detail.commentCount),
    collectionCount: optNumber(detail.collectionCount),
    follows: optNumber(detail.follows),
    fans: optNumber(detail.fans),
  };
}

/** 用户搜索关键词：去掉首尾空白和前导 @，限制长度 */
export function normalizeMemberQuery(query: string): string {
  return query.trim().replace(/^@+/, '').slice(0, 32);
}
