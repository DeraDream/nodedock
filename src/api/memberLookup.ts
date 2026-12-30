import { NodeSeekApiError, requestNodeSeekJson } from '@/api/client';
import { normalizeMemberQuery, parseMemberList, type MemberListItem } from '@/utils/accountParsers';
import { createRateGate, sleep } from '@/utils/rateGate';

// NodeSeek limits member search to approximately once every two seconds.
const memberFindGate = createRateGate(2_100);

export async function findMembers(query: string, signal?: AbortSignal): Promise<MemberListItem[]> {
  const keyword = normalizeMemberQuery(query);
  if (!keyword) return [];
  await sleep(memberFindGate.reserve(Date.now()), signal);
  const raw = await requestNodeSeekJson<unknown>(
    `/api/account/find/${encodeURIComponent(keyword)}`,
    { refererPath: `/member?q=${encodeURIComponent(keyword)}`, signal },
  );
  if (raw && typeof raw === 'object' && (raw as { success?: boolean }).success === false) {
    const message = (raw as { message?: string }).message;
    throw new NodeSeekApiError(message || '搜索用户失败', 400, 'API_ERROR');
  }
  return parseMemberList(raw);
}
