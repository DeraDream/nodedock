import { DEFAULT_API_HOST } from '@/api/config';
import {
  getCsrfToken,
  NodeSeekApiError,
  requestNodeSeekJson,
  requestNodeSeekMultipart,
  WEB_USER_AGENT,
} from '@/api/client';
import { ensureCsrfToken } from '@/api/web';
import {
  fetchNodeSeekJsonViaWebView,
  isNodeSeekWebActionHostMounted,
  uploadNodeSeekAvatarViaWebView,
} from '@/services/nodeseekWebActionBridge';
import {
  canNativePrepareAvatar,
  getNativeCookieHeader,
  nativePrepareAvatarPngBase64,
  nativeUploadNodeSeekAvatar,
  syncWebViewCookies,
} from '@/utils/cookieBridge';
import {
  normalizeMemberQuery,
  parseMemberList,
  parseMemberProfileDetail,
  parseStardustPage,
  type MemberListItem,
  type MemberProfileDetail,
  type StardustPage,
} from '@/utils/accountParsers';
import {
  CREDIT_MAX_PAGE,
  CREDIT_PAGE_SIZE,
  parseCreditRows,
  type CreditRow,
} from '@/utils/creditStats';
import { dynamicSignHeaders } from '@/utils/dynamicSign';
import { createRateGate, sleep } from '@/utils/rateGate';
import { normalizeVoteInfo, type VoteInfo } from '@/utils/voteMarker';
import { recordCachedMemberMeta } from '@/store/memberMetaCache';

/**
 * 账号相关的网页接口：投票、鸡腿流水、星辰、关注 / 粉丝、用户搜索、资料编辑。
 * 只借鉴了公开资料里的接口说明（tyrad/nodeseek，MIT），代码为独立实现。
 * 写操作优先走已登录的网页组件（与网页端同源请求），没有挂载时再直接请求。
 */

type SuccessJson = { success?: boolean; message?: string; msg?: string };

async function postAction<T extends SuccessJson>(
  apiPath: string,
  pagePath: string,
  body: unknown,
): Promise<T> {
  const res = isNodeSeekWebActionHostMounted()
    ? await fetchNodeSeekJsonViaWebView<T>({
        pagePath,
        apiPath,
        method: 'POST',
        body,
        reuseAnyNodeSeekPage: true,
      })
    : await requestNodeSeekJson<T>(apiPath, {
        method: 'POST',
        refererPath: pagePath,
        csrfTokenOverride: await ensureCsrfToken(pagePath),
        body,
      });
  if (!res || res.success === false) {
    throw new NodeSeekApiError(res?.message || res?.msg || '操作失败', 400, 'API_ERROR');
  }
  return res;
}

export function memberAvatarUrl(uid: number): string {
  return `${DEFAULT_API_HOST}/avatar/${uid}.png`;
}

export interface ServerBlockedMember {
  block_member_id: number;
  block_member_name: string;
}

/** 获取当前登录账号在 NodeSeek 上的屏蔽名单。 */
export async function fetchServerBlockList(signal?: AbortSignal): Promise<ServerBlockedMember[]> {
  const raw = await requestNodeSeekJson<{
    success?: boolean;
    message?: string;
    data?: unknown;
  }>('/api/block-list/list', { refererPath: '/setting', signal });
  if (!raw || raw.success !== true || !Array.isArray(raw.data)) {
    throw new NodeSeekApiError(raw?.message || '读取屏蔽名单失败', 200, 'API_ERROR');
  }
  return raw.data.filter(
    (item): item is ServerBlockedMember =>
      item != null &&
      typeof item.block_member_id === 'number' &&
      typeof item.block_member_name === 'string',
  );
}

export async function addServerBlockedMember(username: string): Promise<void> {
  const result = await postAction<SuccessJson>('/api/block-list/add', '/setting', {
    block_member_name: username,
  });
  if (result.success !== true) {
    throw new NodeSeekApiError(
      result.message || result.msg || '添加屏蔽用户失败',
      200,
      'API_ERROR',
    );
  }
}

export async function removeServerBlockedMember(memberId: number): Promise<void> {
  const result = await postAction<SuccessJson>('/api/block-list/del', '/setting', {
    block_member_id: memberId,
  });
  if (result.success !== true) {
    throw new NodeSeekApiError(result.message || result.msg || '解除屏蔽失败', 200, 'API_ERROR');
  }
}

export interface SignInHistoryEntry {
  ip: string;
  time: string;
}

export async function fetchSignInHistory(signal?: AbortSignal): Promise<SignInHistoryEntry[]> {
  const raw = await requestNodeSeekJson<{
    success?: boolean;
    message?: string;
    historyIp?: unknown;
  }>('/api/account/signIn-history', { refererPath: '/setting', signal });
  if (!raw || raw.success !== true || !Array.isArray(raw.historyIp)) {
    throw new NodeSeekApiError(raw?.message || '读取登录记录失败', 200, 'API_ERROR');
  }
  if (
    !raw.historyIp.every(
      (item) => item && typeof item.ip === 'string' && typeof item.time === 'string',
    )
  ) {
    throw new NodeSeekApiError('登录记录格式无法识别', 200, 'API_ERROR');
  }
  return [...raw.historyIp].sort((a, b) => {
    const aTime = Date.parse(a.time);
    const bTime = Date.parse(b.time);
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });
}

export async function fetchTwoFactorStatus(signal?: AbortSignal): Promise<boolean> {
  const raw = await requestNodeSeekJson<{ success?: boolean; enabled?: unknown; message?: string }>(
    '/api/account/otp-status',
    { refererPath: '/setting', signal },
  );
  if (!raw || raw.success !== true || typeof raw.enabled !== 'boolean') {
    throw new NodeSeekApiError(raw?.message || '读取双因素认证状态失败', 200, 'API_ERROR');
  }
  return raw.enabled;
}

/** 不自动重试：请求超时也可能已经改变服务端状态。 */
export async function changeTwoFactor(
  action: 'create' | 'remove',
  password: string,
): Promise<{ secret?: string; uri?: string }> {
  const raw = await requestNodeSeekJson<{
    success?: boolean;
    message?: string;
    secret?: string;
    uri?: string;
  }>('/api/account/otp', {
    method: 'POST',
    refererPath: '/setting',
    body: { action, password },
    timeoutMs: 15_000,
  });
  if (!raw || raw.success !== true) {
    throw new NodeSeekApiError(raw?.message || '操作失败', 400, 'API_ERROR');
  }
  return { secret: raw.secret, uri: raw.uri };
}

// MARK: 投票

export async function fetchVoteInfo(voteId: number, refererPath = '/'): Promise<VoteInfo> {
  const raw = await requestNodeSeekJson<unknown>(`/api/vote/info/${voteId}`, {
    refererPath,
    signRequest: dynamicSignHeaders,
    timeoutMs: 12_000,
  });
  const info = normalizeVoteInfo(raw);
  if (!info) {
    throw new NodeSeekApiError('投票数据格式无法识别', 200, 'API_ERROR');
  }
  return info;
}

export async function submitVote(itemIds: number[], refererPath = '/'): Promise<void> {
  if (itemIds.length === 0) return;
  const res = await requestNodeSeekJson<SuccessJson>('/api/vote/voteforitem', {
    method: 'POST',
    refererPath,
    csrfTokenOverride: await ensureCsrfToken(refererPath),
    body: { ids: itemIds },
    signRequest: dynamicSignHeaders,
  });
  if (!res || res.success === false) {
    throw new NodeSeekApiError(res?.message || res?.msg || '投票失败', 400, 'API_ERROR');
  }
}

// MARK: 鸡腿流水

export interface CreditPage {
  page: number;
  rows: CreditRow[];
  hasMore: boolean;
}

export async function fetchCreditPage(page: number, signal?: AbortSignal): Promise<CreditPage> {
  const safePage = Math.min(CREDIT_MAX_PAGE, Math.max(1, Math.floor(page)));
  const raw = await requestNodeSeekJson<unknown>(`/api/account/credit/page-${safePage}`, {
    refererPath: '/credit',
    signal,
  });
  if (raw && typeof raw === 'object' && (raw as SuccessJson).success === false) {
    throw new NodeSeekApiError(
      (raw as SuccessJson).message || '读取鸡腿明细失败',
      400,
      'API_ERROR',
    );
  }
  const rows = parseCreditRows(raw);
  return {
    page: safePage,
    rows,
    hasMore: rows.length >= CREDIT_PAGE_SIZE && safePage < CREDIT_MAX_PAGE,
  };
}

// MARK: 星辰

export async function fetchStardustPage(
  uid: number,
  cursor?: string | number,
  signal?: AbortSignal,
): Promise<StardustPage> {
  const params = new URLSearchParams({ count: '20', member_id: String(uid) });
  if (cursor !== undefined) params.set('before_id', String(cursor));
  const raw = await requestNodeSeekJson<unknown>(`/api/stardust/list?${params.toString()}`, {
    refererPath: '/stardust',
    signal,
  });
  return parseStardustPage(raw);
}

export interface StardustReceiptStatus {
  /** 当前登录用户是否已参与过该笔星辰互动 */
  paid: boolean;
  /** 参与总笔数 */
  count: number;
  /** 累计正数星辰总额 */
  total: number;
  /** 是否超出最大统计分页（超过时前端展示 `+`） */
  hasMore: boolean;
}

const MAX_STARDUST_RECEIPT_PAGES = 6;

export async function fetchStardustReceiptStatus(
  memberId: number,
  refId: number,
  viewerUid?: number,
  signal?: AbortSignal,
): Promise<StardustReceiptStatus> {
  const readPage = async (extra: Record<string, string>): Promise<StardustPage> => {
    const params = new URLSearchParams({
      member_id: String(memberId),
      ref_id: String(refId),
      ...extra,
    });
    const raw = await requestNodeSeekJson<unknown>(`/api/stardust/list?${params.toString()}`, {
      refererPath: `/stardust/list?member_id=${memberId}&ref_id=${refId}`,
      signal,
    });
    if (raw && typeof raw === 'object' && (raw as SuccessJson).success === false) {
      throw new NodeSeekApiError(
        (raw as SuccessJson).message || '读取星辰流水失败',
        400,
        'API_ERROR',
      );
    }
    return parseStardustPage(raw);
  };

  const hasValidViewer =
    typeof viewerUid === 'number' && Number.isSafeInteger(viewerUid) && viewerUid > 0;
  const [personalPage, firstPage] = await Promise.all([
    hasValidViewer ? readPage({ peer_id: String(viewerUid) }) : Promise.resolve(null),
    readPage({}),
  ]);

  let paid = Boolean(personalPage && personalPage.records.length > 0);
  let count = 0;
  let total = 0;

  const accumulate = (page: StardustPage) => {
    count += page.records.length;
    for (const rec of page.records) {
      if (hasValidViewer && rec.peerId === viewerUid) {
        paid = true;
      }
      if (rec.diff > 0) {
        total += rec.diff;
      }
    }
  };

  accumulate(firstPage);

  let currentPage = firstPage;
  let pageCount = 1;
  let prevCursorNum = Number.POSITIVE_INFINITY;

  while (
    currentPage.hasMore &&
    currentPage.cursor !== undefined &&
    pageCount < MAX_STARDUST_RECEIPT_PAGES
  ) {
    const nextCursorNum = Number(currentPage.cursor);
    if (!Number.isFinite(nextCursorNum) || nextCursorNum <= 0 || nextCursorNum >= prevCursorNum) {
      break;
    }
    prevCursorNum = nextCursorNum;
    currentPage = await readPage({ before_id: String(currentPage.cursor) });
    pageCount += 1;
    accumulate(currentPage);
  }

  return {
    paid,
    count,
    total,
    hasMore: Boolean(currentPage.hasMore),
  };
}

// MARK: 关注 / 粉丝

export type ConnectionKind = 'follow' | 'fans';

export async function fetchConnections(
  kind: ConnectionKind,
  signal?: AbortSignal,
): Promise<MemberListItem[]> {
  const raw = await requestNodeSeekJson<unknown>(`/api/fans/${kind}`, {
    refererPath: '/space',
    signal,
  });
  if (raw && typeof raw === 'object' && (raw as SuccessJson).success === false) {
    throw new NodeSeekApiError((raw as SuccessJson).message || '读取列表失败', 400, 'API_ERROR');
  }
  return parseMemberList(raw);
}

export async function setFollowing(uid: number, follow: boolean): Promise<void> {
  await postAction(follow ? '/api/fans/add' : '/api/fans/del', `/space/${uid}`, {
    followed_member_id: uid,
  });
}

// MARK: 用户搜索（站点限制约 2 秒一次）

const memberFindGate = createRateGate(2_100);

export async function findMembers(query: string, signal?: AbortSignal): Promise<MemberListItem[]> {
  const keyword = normalizeMemberQuery(query);
  if (!keyword) return [];
  await sleep(memberFindGate.reserve(Date.now()), signal);
  const raw = await requestNodeSeekJson<unknown>(
    `/api/account/find/${encodeURIComponent(keyword)}`,
    { refererPath: `/member?q=${encodeURIComponent(keyword)}`, signal },
  );
  if (raw && typeof raw === 'object' && (raw as SuccessJson).success === false) {
    const message = (raw as SuccessJson).message;
    throw new NodeSeekApiError(message || '搜索用户失败', 400, 'API_ERROR');
  }
  return parseMemberList(raw);
}

// MARK: 资料编辑

export async function fetchMemberProfileDetail(
  uid: number,
  options?: { summaryOnly?: boolean },
): Promise<MemberProfileDetail> {
  const includeText = options?.summaryOnly ? 0 : 1;
  const raw = await requestNodeSeekJson<unknown>(
    `/api/account/getInfo/${uid}?readme=${includeText}&signature=${includeText}`,
    { refererPath: `/space/${uid}` },
  );
  const detail = parseMemberProfileDetail(raw);
  if (!detail) throw new NodeSeekApiError('读取资料失败', 400, 'API_ERROR');
  recordCachedMemberMeta({
    username: detail.username,
    uid: detail.uid,
    rank: detail.rank,
    created: detail.created,
    coin: detail.coin,
    nPost: detail.nPost,
    nComment: detail.nComment,
    bio: detail.bio,
  });
  return detail;
}

export async function saveIntroduction(input: {
  bio: string;
  signature: string;
  readme: string;
}): Promise<void> {
  await postAction('/api/account/introduction', '/setting', input);
}

export async function uploadAvatar(fileUri: string, mimeType = 'image/png'): Promise<void> {
  if (canNativePrepareAvatar()) {
    if (isNodeSeekWebActionHostMounted()) {
      try {
        const base64Png = await nativePrepareAvatarPngBase64(fileUri);
        const webRes = await uploadNodeSeekAvatarViaWebView<SuccessJson>(base64Png);
        if (!webRes || webRes.success !== true) {
          throw new NodeSeekApiError(
            webRes?.message || webRes?.msg || '头像上传失败',
            400,
            'API_ERROR',
          );
        }
        return;
      } catch (err) {
        if (err instanceof NodeSeekApiError && err.code !== 'NETWORK_ERROR') {
          throw err;
        }
        // WebView 未就绪或超时则退回原生 URLSession multipart 上传
      }
    }

    await syncWebViewCookies('nodeseek.com');
    const cookieHeader = await getNativeCookieHeader('nodeseek.com');
    const csrfToken = (await ensureCsrfToken('/setting')) ?? getCsrfToken() ?? '';
    const nativeRes = await nativeUploadNodeSeekAvatar({
      fileUri,
      cookieHeader,
      csrfToken,
      userAgent: WEB_USER_AGENT,
      endpoint: `${DEFAULT_API_HOST}/api/avatar/upload`,
    });
    let parsed: SuccessJson | null = null;
    try {
      parsed = nativeRes.body.trim() ? (JSON.parse(nativeRes.body) as SuccessJson) : null;
    } catch {
      parsed = null;
    }
    if (nativeRes.status < 200 || nativeRes.status >= 300 || parsed?.success !== true) {
      throw new NodeSeekApiError(
        parsed?.message || parsed?.msg || `头像上传失败 (${nativeRes.status})`,
        nativeRes.status || 400,
        nativeRes.status === 403 ? 'CHALLENGE_REQUIRED' : 'API_ERROR',
      );
    }
    return;
  }

  const form = new FormData();
  form.append('token', '123456798');
  form.append('name', 'avatar');
  form.append('img', { uri: fileUri, name: 'avatar.png', type: mimeType } as unknown as Blob);
  const res = await requestNodeSeekMultipart<SuccessJson>('/api/avatar/upload', form, {
    refererPath: '/setting',
    extraHeaders: { 'x-csrf-challenge': 'simple-token' },
  });
  if (!res || res.success !== true) {
    throw new NodeSeekApiError(res?.message || res?.msg || '头像上传失败', 400, 'API_ERROR');
  }
}
