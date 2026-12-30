import { NodeSeekApiError, requestNodeSeekJson } from '@/api/client';
import { getNodeSeekCategory } from '@/api/config';

export const RULING_PAGE_SIZE = 20;
export const RULING_MAX_PAGE = 100;

export interface RulingRecord {
  id: number;
  request: string;
  admin_member_id: number;
  admin_member_name: string;
  target_member_id: number;
  target_member_name: string;
  post_id: number;
  comment_id: number;
  floor_index: number;
  created_at: string;
}

export interface RulingPage {
  page: number;
  total: number;
  items: RulingRecord[];
  hasMore: boolean;
}

export interface RulingAction {
  text: string;
  kind: 'positive' | 'negative' | 'neutral';
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Decode a record without guessing the meaning of unknown server fields. */
export function describeRuling(raw: string): {
  actions: RulingAction[];
  reason: string;
  extra: string | null;
} {
  let parsed: Record<string, unknown> | null;
  try {
    parsed = object(JSON.parse(raw));
  } catch {
    return { actions: [], reason: '', extra: raw || null };
  }
  if (!parsed) return { actions: [], reason: '', extra: raw || null };
  const actions: RulingAction[] = [];
  const extras: Record<string, unknown> = {};
  const add = (text: string, kind: RulingAction['kind'] = 'neutral') =>
    actions.push({ text, kind });
  const unknownFields = (key: string, value: Record<string, unknown>, known: string[]) => {
    const rest = Object.fromEntries(
      Object.entries(value).filter(([field]) => !known.includes(field)),
    );
    if (Object.keys(rest).length) extras[key] = { ...(object(extras[key]) ?? {}), ...rest };
  };
  const coin = object(parsed.coin);
  let reason = '';
  if (coin) {
    if (typeof coin.reason === 'string') reason = coin.reason;
    if (typeof coin.coin_diff === 'number' && coin.coin_diff !== 0) {
      add(
        `${coin.coin_diff > 0 ? '增加' : '扣除'} ${Math.abs(coin.coin_diff)} 鸡腿`,
        coin.coin_diff > 0 ? 'positive' : 'negative',
      );
    }
    unknownFields('coin', coin, [
      ...(typeof coin.reason === 'string' ? ['reason'] : []),
      ...(typeof coin.coin_diff === 'number' && Number.isFinite(coin.coin_diff)
        ? ['coin_diff']
        : []),
    ]);
  } else if (parsed.coin != null) extras.coin = parsed.coin;
  const stardust = object(parsed.stardust);
  if (stardust) {
    if (typeof stardust.stardust_diff === 'number' && stardust.stardust_diff !== 0) {
      add(
        `${stardust.stardust_diff > 0 ? '增加' : '扣除'} ${Math.abs(stardust.stardust_diff)} 星尘`,
        stardust.stardust_diff > 0 ? 'positive' : 'negative',
      );
    }
    unknownFields(
      'stardust',
      stardust,
      typeof stardust.stardust_diff === 'number' && Number.isFinite(stardust.stardust_diff)
        ? ['stardust_diff']
        : [],
    );
  } else if (parsed.stardust != null) extras.stardust = parsed.stardust;
  const suspend = object(parsed.suspend);
  if (suspend) {
    if (suspend.status === true && typeof suspend.value === 'number')
      add(`禁言 ${suspend.value} 天`, 'negative');
    else if (suspend.status === false) add('解除禁言');
    else extras.suspend = suspend;
    unknownFields('suspend', suspend, ['status', 'value']);
  } else if (parsed.suspend != null) extras.suspend = parsed.suspend;
  for (const [key, labelOn, labelOff] of [
    ['hideComment', '隐藏全部内容', '取消隐藏内容'],
    ['pinComment', '置顶评论', '取消置顶评论'],
  ] as const) {
    const item = object(parsed[key]);
    if (item) {
      if (typeof item.status === 'boolean') add(item.status ? labelOn : labelOff);
      else extras[key] = item;
      unknownFields(key, item, ['status']);
    } else if (parsed[key] != null) extras[key] = parsed[key];
  }
  const post = object(parsed.postSummary);
  if (post) {
    if (typeof post.category === 'string')
      add(`移动至 ${getNodeSeekCategory(post.category)?.title ?? post.category} 板块`);
    if (typeof post.locked === 'boolean') add(post.locked ? '锁定帖子' : '解除帖子锁定');
    if (post.award === true) add('推荐帖子', 'positive');
    else if (post.award === false) add('取消推荐');
    if (typeof post.rank === 'number') add(`帖子等级值 ${post.rank}`);
    unknownFields('postSummary', post, [
      ...(typeof post.category === 'string' ? ['category'] : []),
      ...(typeof post.locked === 'boolean' ? ['locked'] : []),
      ...(typeof post.award === 'boolean' ? ['award'] : []),
      ...(typeof post.rank === 'number' && Number.isFinite(post.rank) ? ['rank'] : []),
    ]);
  } else if (parsed.postSummary != null) extras.postSummary = parsed.postSummary;
  for (const [key, value] of Object.entries(parsed)) {
    if (
      ![
        'target',
        'coin',
        'stardust',
        'suspend',
        'hideComment',
        'pinComment',
        'postSummary',
      ].includes(key)
    )
      extras[key] = value;
  }
  return { actions, reason, extra: Object.keys(extras).length ? JSON.stringify(extras) : null };
}

export function decodeRulingPage(raw: unknown, page: number): RulingPage {
  const envelope = object(raw);
  if (envelope?.success === false)
    throw new NodeSeekApiError(
      typeof envelope.message === 'string' ? envelope.message : '加载管理记录失败',
      400,
      'API_ERROR',
    );
  if (
    !envelope ||
    !Array.isArray(envelope.data) ||
    typeof envelope.total !== 'number' ||
    !Number.isFinite(envelope.total)
  )
    throw new NodeSeekApiError('管理记录数据格式异常', 502, 'API_ERROR');
  const items = envelope.data.map((entry: unknown) => {
    const row = object(entry);
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      typeof row.request !== 'string' ||
      typeof row.target_member_name !== 'string' ||
      typeof row.admin_member_name !== 'string' ||
      typeof row.created_at !== 'string'
    )
      throw new NodeSeekApiError('管理记录数据格式异常', 502, 'API_ERROR');
    return row as unknown as RulingRecord;
  });
  return {
    page,
    total: envelope.total,
    items,
    hasMore: page < RULING_MAX_PAGE && items.length > 0 && page * RULING_PAGE_SIZE < envelope.total,
  };
}

export async function fetchRulingPage(page: number): Promise<RulingPage> {
  if (!Number.isInteger(page) || page < 1 || page > RULING_MAX_PAGE)
    throw new NodeSeekApiError('页码须在 1 到 100 之间', 400, 'API_ERROR');
  const raw = await requestNodeSeekJson<unknown>(`/api/admin/ruling/page-${page}`, {
    refererPath: '/ruling',
  });
  return decodeRulingPage(raw, page);
}
