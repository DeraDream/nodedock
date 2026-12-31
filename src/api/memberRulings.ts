import type { RulingAction, RulingRecord } from '@/api/rulings';

const BASE = 'https://ns-ruling.z1rconium.com';

export interface MemberRulingItem {
  item: RulingRecord;
  details: { actions: RulingAction[]; reason: string; extra: string | null };
}

export class MemberRulingError extends Error {
  constructor(
    message: string,
    public status?: number,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function integer(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0;
}

export function decodeMemberRulings(raw: unknown, username: string): MemberRulingItem[] {
  const response = object(raw);
  if (
    !response ||
    !Array.isArray(response.records) ||
    typeof response.count !== 'number' ||
    response.count !== response.records.length ||
    typeof response.username !== 'string' ||
    response.username.toLocaleLowerCase() !== username.toLocaleLowerCase() ||
    response.exact !== true
  ) {
    throw new MemberRulingError('第三方服务返回的数据格式异常');
  }
  return response.records.map((value) => {
    const row = object(value);
    if (
      !row ||
      integer(row.id) <= 0 ||
      typeof row.created_at !== 'string' ||
      typeof row.admin_name !== 'string' ||
      typeof row.target_name !== 'string' ||
      typeof row.event !== 'string'
    ) {
      throw new MemberRulingError('第三方服务返回的数据格式异常');
    }
    const reason = typeof row.reason === 'string' ? row.reason : '';
    const event = reason
      ? row.event.replace(`（理由：${reason}）`, '').replace(`(理由：${reason})`, '')
      : row.event;
    const actions: RulingAction[] = event
      .split('、')
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({
        text,
        kind: /^(扣除|禁言)/.test(text)
          ? 'negative'
          : /^(增加|奖励)/.test(text)
            ? 'positive'
            : 'neutral',
      }));
    return {
      item: {
        id: integer(row.id),
        request: '{}',
        admin_member_id: integer(row.admin_id),
        admin_member_name: row.admin_name,
        target_member_id: integer(row.target_id),
        target_member_name: row.target_name,
        post_id: integer(row.post_id),
        comment_id: integer(row.comment_id),
        floor_index: integer(row.floor_index),
        created_at: row.created_at,
      },
      details: { actions, reason, extra: null },
    };
  });
}

async function request(path: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  try {
    return await fetch(`${BASE}${path}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function fetchMemberRulings(
  username: string,
  signal?: AbortSignal,
): Promise<MemberRulingItem[]> {
  const response = await request(
    `/api/search?${new URLSearchParams({ username, format: 'json' })}`,
    signal,
  );
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    raw = null;
  }
  if (response.ok || response.status === 404) {
    const items = decodeMemberRulings(raw, username);
    if (response.status === 404 && items.length !== 0)
      throw new MemberRulingError('第三方服务返回的数据格式异常', 404);
    return items;
  }
  const data = object(raw);
  const retryAfter = integer(data?.retry_after);
  if (response.status === 429)
    throw new MemberRulingError('查询过于频繁，请稍后再试', 429, retryAfter);
  if (response.status === 403)
    throw new MemberRulingError('第三方服务拒绝了请求，请稍后再试', 403, retryAfter);
  if (response.status === 503)
    throw new MemberRulingError('第三方服务暂时不可用，请稍后再试', 503, retryAfter);
  throw new MemberRulingError('查询失败，请稍后再试', response.status);
}

export async function fetchMemberRulingsUpdatedAt(signal?: AbortSignal): Promise<string | null> {
  const response = await request('/healthz', signal);
  if (!response.ok) throw new MemberRulingError('更新时间暂不可用', response.status);
  const data = object(await response.json());
  return typeof data?.last_updated === 'string' && Number.isFinite(Date.parse(data.last_updated))
    ? data.last_updated
    : null;
}
