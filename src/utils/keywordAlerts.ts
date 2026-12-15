/**
 * 关键词提醒的纯逻辑（便于测试）：关键词校验、标题匹配、基线、去重、过滤、通知文案。
 * 匹配规则：不区分大小写，按普通文字「包含」匹配，不使用正则。
 */

export const MAX_KEYWORDS = 30;
export const MAX_KEYWORD_LENGTH = 30;
/** 两次关键词检查之间的最小间隔（前台和后台共用同一个时间记录）。 */
export const KEYWORD_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000;
/** 记住最近通知过的主题数，用来去重。 */
export const MAX_REMEMBERED_NOTIFIED = 200;
/** 多条命中时，通知正文最多列出的标题数。 */
export const MAX_NOTIFICATION_TITLES = 3;

/** 去掉首尾空白。 */
export function normalizeKeyword(raw: string): string {
  return raw.trim();
}

/** 校验要添加的关键词；返回错误信息，合法时返回 null。 */
export function validateKeyword(raw: string, existing: readonly string[]): string | null {
  const keyword = normalizeKeyword(raw);
  if (!keyword) return '关键词不能为空';
  if (keyword.length > MAX_KEYWORD_LENGTH) return `关键词不能超过 ${MAX_KEYWORD_LENGTH} 个字符`;
  if (existing.length >= MAX_KEYWORDS) return `最多添加 ${MAX_KEYWORDS} 个关键词`;
  const lower = keyword.toLowerCase();
  if (existing.some((item) => item.toLowerCase() === lower)) return '这个关键词已经添加过了';
  return null;
}

/** 清洗存储里读出的关键词列表：去空、去重（不区分大小写）、限长、限数量。 */
export function sanitizeKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const keyword = normalizeKeyword(item);
    if (!keyword || keyword.length > MAX_KEYWORD_LENGTH) continue;
    const lower = keyword.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(keyword);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

/** 清洗版块范围（版块英文名列表）：去空、去重、统一小写。 */
export function sanitizeNodeScope(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const name = item.trim().toLowerCase();
    if (name) out.add(name);
  }
  return [...out];
}

/** 标题命中的第一个关键词（返回关键词原文）；没有命中返回 null。空关键词会被忽略。 */
export function findMatchedKeyword(
  title: string | null | undefined,
  keywords: readonly string[],
): string | null {
  if (!title) return null;
  const lowerTitle = title.toLowerCase();
  for (const keyword of keywords) {
    const lower = normalizeKeyword(keyword).toLowerCase();
    if (lower && lowerTitle.includes(lower)) return keyword;
  }
  return null;
}

/** 版块范围过滤：范围为空表示全部版块；有范围时，没有版块信息的帖子不提醒。 */
export function isNodeInScope(
  nodeName: string | null | undefined,
  scope: readonly string[],
): boolean {
  if (scope.length === 0) return true;
  if (!nodeName) return false;
  return scope.includes(nodeName.trim().toLowerCase());
}

export interface KeywordTopic {
  id: number;
  title: string;
  isPinned?: boolean;
  member?: { username?: string | null } | null;
  node?: { name?: string | null } | null;
}

export interface ExclusionRules {
  /** 屏蔽的用户名（小写）。 */
  blockedUsers: ReadonlySet<string>;
  hiddenTopicIds: ReadonlySet<number>;
  isTitleBlocked: (title: string) => boolean;
}

/** 屏蔽的用户、隐藏的帖子、标题屏蔽规则命中的帖子，都不提醒。 */
export function isTopicExcluded(topic: KeywordTopic, rules: ExclusionRules): boolean {
  if (rules.hiddenTopicIds.has(topic.id)) return true;
  const author = topic.member?.username?.trim().toLowerCase();
  if (author && rules.blockedUsers.has(author)) return true;
  return rules.isTitleBlocked(topic.title);
}

export interface KeywordMatch<T extends KeywordTopic = KeywordTopic> {
  topic: T;
  keyword: string;
}

export interface SelectMatchesInput<T extends KeywordTopic> {
  /** 「新帖子」列表第一页。 */
  topics: readonly T[];
  keywords: readonly string[];
  /** 版块范围（小写英文名），空表示全部。 */
  nodeScope: readonly string[];
  /** 上次检查到的最大主题 ID；null 表示第一次运行。 */
  lastMaxId: number | null;
  /** 最近已经通知过的主题 ID。 */
  notifiedIds: readonly number[];
  rules: ExclusionRules;
}

export interface SelectMatchesResult<T extends KeywordTopic> {
  /** 第一次运行：只记录基线，不通知。 */
  isBaseline: boolean;
  /** 本次之后应该记住的最大主题 ID（只增不减；没有数据时为 0）。 */
  newMaxId: number;
  matches: KeywordMatch<T>[];
}

/**
 * 从新帖列表里挑出要提醒的帖子：
 * - 第一次运行（lastMaxId 为 null）只记录基线，不提醒；
 * - 只看 ID 大于 lastMaxId 的帖子，置顶帖不看；
 * - 排除屏蔽用户、隐藏帖子、标题屏蔽命中的帖子；
 * - 版块范围、关键词匹配；已经通知过的不重复。
 * 结果按主题 ID 从大到小（最新的在前）。
 */
export function selectKeywordMatches<T extends KeywordTopic>(
  input: SelectMatchesInput<T>,
): SelectMatchesResult<T> {
  let maxId = input.lastMaxId ?? 0;
  for (const topic of input.topics) {
    if (topic.id > maxId) maxId = topic.id;
  }
  if (input.lastMaxId === null) {
    return { isBaseline: true, newMaxId: maxId, matches: [] };
  }
  const notified = new Set(input.notifiedIds);
  const seen = new Set<number>();
  const matches: KeywordMatch<T>[] = [];
  for (const topic of input.topics) {
    if (topic.id <= input.lastMaxId || topic.isPinned) continue;
    if (seen.has(topic.id) || notified.has(topic.id)) continue;
    seen.add(topic.id);
    if (!isNodeInScope(topic.node?.name, input.nodeScope)) continue;
    if (isTopicExcluded(topic, input.rules)) continue;
    const keyword = findMatchedKeyword(topic.title, input.keywords);
    if (keyword) matches.push({ topic, keyword });
  }
  matches.sort((a, b) => b.topic.id - a.topic.id);
  return { isBaseline: false, newMaxId: maxId, matches };
}

/** 一次检查最多额外补拉的页数（发现和上次之间有空档时）。 */
export const KEYWORD_GAP_FILL_MAX_EXTRA_PAGES = 2;
/** 补拉相邻两页之间的最小间隔。 */
export const KEYWORD_GAP_FILL_SPACING_MS = 700;

/**
 * 已拉到的新帖里是否还没接上上次检查的位置（例如免打扰时段较长，新帖超过一页）。
 * 第一次运行、列表为空、或已经出现 ID 不大于 lastMaxId 的帖子（接上了）时返回 false。
 * 置顶帖不算：置顶帖可能很旧也可能很新，不能用来判断是否接上。
 */
export function needsKeywordGapFill(
  topics: readonly KeywordTopic[],
  lastMaxId: number | null,
): boolean {
  if (lastMaxId === null) return false;
  const regular = topics.filter((t) => !t.isPinned);
  if (regular.length === 0) return false;
  return regular.every((t) => t.id > lastMaxId);
}

export interface KeywordNotificationContent {
  title: string;
  body: string;
  /** 点开通知要进入的帖子（命中多条时是第一条）。 */
  topicId: number;
  route: string;
}

/** 通知文案：1 条时「关键词提醒：<关键词>」+ 标题；多条时「N 条新帖命中关键词」+ 前 3 个标题。 */
export function buildKeywordNotification(
  matches: readonly KeywordMatch[],
): KeywordNotificationContent | null {
  if (matches.length === 0) return null;
  const first = matches[0];
  const route = `/topic/${first.topic.id}`;
  if (matches.length === 1) {
    return {
      title: `关键词提醒：${first.keyword}`,
      body: first.topic.title,
      topicId: first.topic.id,
      route,
    };
  }
  return {
    title: `${matches.length} 条新帖命中关键词`,
    body: matches
      .slice(0, MAX_NOTIFICATION_TITLES)
      .map((m) => m.topic.title)
      .join('\n'),
    topicId: first.topic.id,
    route,
  };
}

/** 距离上次检查是否已经过了最小间隔。lastCheckAt 为 0 / 无效表示从没检查过。 */
export function shouldRunKeywordCheck(
  now: number,
  lastCheckAt: number | null | undefined,
  minIntervalMs = KEYWORD_CHECK_MIN_INTERVAL_MS,
): boolean {
  if (!lastCheckAt || !Number.isFinite(lastCheckAt) || lastCheckAt <= 0) return true;
  // 系统时间被往回调时也允许检查，避免一直卡住
  if (lastCheckAt > now) return true;
  return now - lastCheckAt >= minIntervalMs;
}

/** 把新通知的主题 ID 记到去重列表里，只保留最近 max 个。 */
export function mergeNotifiedIds(
  previous: readonly number[],
  added: readonly number[],
  max = MAX_REMEMBERED_NOTIFIED,
): number[] {
  const merged = [...previous.filter((id) => !added.includes(id)), ...added];
  return merged.slice(Math.max(0, merged.length - max));
}

export function sanitizeIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
  );
}

export interface TitleSegment {
  text: string;
  hit: boolean;
}

/**
 * 把标题按关键词切成片段，命中的片段 hit 为 true（用于列表里高亮）。
 * 重叠或相邻的命中会合并；没有命中时返回一个整段。
 */
export function splitTitleByKeywords(title: string, keywords: readonly string[]): TitleSegment[] {
  if (!title || keywords.length === 0) return [{ text: title, hit: false }];
  const lowerTitle = title.toLowerCase();
  // 个别字符转小写后长度会变，位置对不上就不高亮
  if (lowerTitle.length !== title.length) return [{ text: title, hit: false }];
  const ranges: [number, number][] = [];
  for (const keyword of keywords) {
    const lower = normalizeKeyword(keyword).toLowerCase();
    if (!lower) continue;
    let from = 0;
    while (from <= lowerTitle.length - lower.length) {
      const at = lowerTitle.indexOf(lower, from);
      if (at < 0) break;
      ranges.push([at, at + lower.length]);
      from = at + lower.length;
    }
  }
  if (ranges.length === 0) return [{ text: title, hit: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  const segments: TitleSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: title.slice(cursor, start), hit: false });
    segments.push({ text: title.slice(start, end), hit: true });
    cursor = end;
  }
  if (cursor < title.length) segments.push({ text: title.slice(cursor), hit: false });
  return segments;
}
