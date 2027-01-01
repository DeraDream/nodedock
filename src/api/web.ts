import {
  clearNativeCookies,
  clearWebGetMicroCache,
  getCsrfToken,
  getWebSession,
  // hasWebSession, // RSS 详情兜底暂时停用。
  isAbortError,
  requestNodeSeekJson,
  // requestNodeSeekRss, // RSS 兜底暂时停用，保留以便恢复。
  requestWeb,
  setCsrfToken,
  NodeSeekApiError,
} from '@/api/client';
import {
  buildNodeSeekListPath,
  DEFAULT_API_HOST,
  getNodeSeekCategory,
  getNodeSeekNodesList,
} from '@/api/config';
import {
  buildLocalFallbackHotList,
  fetchRemoteHotList,
  type HotListKind,
  type HotListSnapshot,
} from '@/api/hotList';
import {
  cleanNodeSeekMarkdown,
  parseBalanceFromHtml,
  parseIsoOrDateToUnixSeconds,
  parseNodeSeekMemberFromSpaceHtml,
  parseNodeSeekPostListHtml,
  parseNodeSeekPostPageHtml,
  // parseNodeSeekRssXml, // RSS 兜底暂时停用。
  parseWebUserFromHtml,
  stripHtml,
  type BalanceInfo,
  type DailyCheckinResult,
  type DailyCheckinStatus,
  type ParsedNodeSeekPostPage,
} from '@/api/parsers';
import { parseMemberProfileDetail } from '@/utils/accountParsers';
import { findMembers } from '@/api/memberLookup';
import { mergeMemberProfileDetail } from '@/utils/memberProfileDetail';
import { summarizeMessageImages } from '@/utils/messageImages';
import { recordCachedMemberMeta } from '@/store/memberMetaCache';
import type {
  EditReplyParams,
  EditTopicParams,
  Member,
  MemberRepliesResult,
  MemberReplyItem,
  NodeSummary,
  NotificationItem,
  NotificationPage,
  NotificationTabCategory,
  NotificationUnreadCounts,
  PaginatedResult,
  PrivateMessage,
  PrivateMessageThread,
  Reply,
  TopicDetail,
  TopicSummary,
} from '@/api/types';
import { getPrefItem, STORAGE_KEYS } from '@/store/storage';
import {
  editNodeSeekContentViaWebView,
  fetchNodeSeekJsonViaWebView,
  isNodeSeekWebActionHostMounted,
  submitCommentViaWebView,
  submitNewDiscussionViaWebView,
} from '@/services/nodeseekWebActionBridge';
import { normalizeAvatarUrl } from '@/utils/format';

export interface SigninInfo {
  isRateLimited: boolean;
  formUnavailable: boolean;
  captchaDataUri?: string;
  once?: string;
  next: string;
  usernameField?: string;
  passwordField?: string;
  codeField?: string;
  problem?: string;
  signinHost?: string;
}

export interface SigninParams {
  username: string;
  password: string;
  code: string;
  once: string;
  next?: string;
  usernameField: string;
  passwordField: string;
  codeField: string;
  signinHost?: string;
}

export interface WebSessionIdentity {
  uid?: number;
  username: string;
  avatar?: string;
  once?: string;
  csrfToken?: string;
  rank?: number;
  coin?: number;
  stardust?: number;
}

export type SigninResult =
  | { requires2fa: true; once: string; signinHost?: string }
  | { requires2fa: false; session: WebSessionIdentity };

export interface TwoStepSigninParams {
  code: string;
  once: string;
  signinHost?: string;
}

export type TwoStepSigninResult =
  { ok: true; session: WebSessionIdentity } | { ok: false; message: string; nextOnce?: string };

export interface TopicActionState {
  once?: string;
  mainCommentId?: number;
  isCollected: boolean;
  isThanked: boolean;
  isUpvoted?: boolean;
  isChickenLegged?: boolean;
  thankedReplyIds: number[];
  upvotedReplyIds?: number[];
  chickenLeggedReplyIds?: number[];
  replyThanksMap: Record<number, number>;
}

export interface MemberActionState {
  memberId?: number;
  once?: string;
  isFollowing: boolean;
}

export interface CreateTopicParams {
  title: string;
  content: string;
  nodeName: string;
  syntax?: 'default' | 'markdown';
}

export type SearchSortMode = 'sumup' | 'created';

/** 内存缓存：username(小写) -> NodeSeek UID */
const uidByUsernameCache = new Map<string, number>();

export function rememberMemberUid(username?: string | null, uid?: number | null) {
  if (!username || !uid || uid <= 0) return;
  uidByUsernameCache.set(username.trim().toLowerCase(), uid);
}

function rememberMembersFromTopics(topics: TopicSummary[]) {
  for (const t of topics) {
    if (t.member?.username && t.member?.id) {
      rememberMemberUid(t.member.username, t.member.id);
    }
  }
}

function rememberMembersFromReplies(replies: Reply[]) {
  for (const r of replies) {
    if (r.member?.username && r.member?.id) {
      rememberMemberUid(r.member.username, r.member.id);
    }
  }
}

/** 帖子页短时合并缓存：避免详情/评论第1页/操作状态并发触发 3 次相同 HTML 请求 */
interface CachedPostPageEntry {
  expiresAt: number;
  promise: Promise<ParsedNodeSeekPostPage>;
  controller: AbortController;
  waiters: number;
  settled: boolean;
}

const POST_PAGE_CACHE_TTL_MS = 45_000;
const POST_PAGE_REQUEST_TIMEOUT_MS = 18_000;
const postPageCache = new Map<string, CachedPostPageEntry>();
const postPageNoCacheUntil = new Map<number, number>();

/** A caller cancelling must not abort a page still needed by another caller. */
function awaitPostPage(entry: CachedPostPageEntry, key: string, signal?: AbortSignal) {
  if (signal?.aborted) {
    const error = new Error('The operation was aborted.');
    error.name = 'AbortError';
    return Promise.reject(error);
  }
  entry.waiters += 1;
  return new Promise<ParsedNodeSeekPostPage>((resolve, reject) => {
    let done = false;
    const finish = (callback: () => void) => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', onAbort);
      entry.waiters -= 1;
      if (!entry.settled && entry.waiters === 0) {
        if (postPageCache.get(key) === entry) postPageCache.delete(key);
        entry.controller.abort();
      }
      callback();
    };
    const onAbort = () =>
      finish(() => {
        const error = new Error('The operation was aborted.');
        error.name = 'AbortError';
        reject(error);
      });
    signal?.addEventListener('abort', onAbort, { once: true });
    entry.promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

export function invalidatePostPageCache(topicId?: number) {
  clearWebGetMicroCache();
  if (topicId === undefined) {
    postPageCache.clear();
    postPageNoCacheUntil.clear();
    return;
  }
  postPageNoCacheUntil.set(topicId, Date.now() + 10_000);
  const prefix = `${topicId}:`;
  for (const key of postPageCache.keys()) {
    if (key.startsWith(prefix)) {
      postPageCache.delete(key);
    }
  }
}

/* RSS 兜底暂时停用，保留缓存实现以便恢复。
// RSS 短时缓存（避免游客模式下多个 Tab 同时拉取 RSS）
let cachedRssEntry: { expiresAt: number; promise: Promise<TopicSummary[]> } | null = null;

async function fetchRssTopicsCached(signal?: AbortSignal): Promise<TopicSummary[]> {
  if (signal?.aborted) {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    throw err;
  }
  const now = Date.now();
  if (cachedRssEntry && cachedRssEntry.expiresAt > now) {
    return cachedRssEntry.promise;
  }
  const promise = requestNodeSeekRss(undefined, signal)
    .then((xml) => parseNodeSeekRssXml(xml))
    .catch((err) => {
      cachedRssEntry = null;
      throw err;
    });
  cachedRssEntry = {
    expiresAt: now + 60_000,
    promise,
  };
  return promise;
}
*/

async function fetchParsedPostPage(
  topicId: number,
  page = 1,
  callerSignal?: AbortSignal,
): Promise<ParsedNodeSeekPostPage> {
  if (callerSignal?.aborted) {
    const error = new Error('The operation was aborted.');
    error.name = 'AbortError';
    throw error;
  }
  const normalizedPage = Math.max(1, Math.floor(page));
  // 私有帖对作者和其他账号的可见性不同，切换账号后不能复用同一页。
  const cacheKey = `${topicId}:${normalizedPage}:${getWebSession()?.username ?? ''}`;
  const now = Date.now();
  const hit = postPageCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return awaitPostPage(hit, cacheKey, callerSignal);
  }

  const noCache = (postPageNoCacheUntil.get(topicId) ?? 0) > now;
  const controller = new AbortController();
  const signal = controller.signal;
  let promise!: Promise<ParsedNodeSeekPostPage>;
  promise = (async (): Promise<ParsedNodeSeekPostPage> => {
    try {
      let html: string;
      try {
        html = await requestWeb(`/post-${topicId}-${normalizedPage}`, {
          refererPath: '/',
          signal,
          noCache,
          timeoutMs: POST_PAGE_REQUEST_TIMEOUT_MS,
        });
      } catch (firstErr) {
        // 打开帖子/翻页偶遇瞬时突发限流（HTTP 429）或移动网络瞬时抖动超时（NETWORK_ERROR）时自动退避重试一次，避免 4G/5G 下直接掉进失败提示
        const retryDelayMs =
          !isAbortError(firstErr) && firstErr instanceof NodeSeekApiError
            ? firstErr.code === 'RATE_LIMITED'
              ? 1800
              : firstErr.code === 'NETWORK_ERROR'
                ? 900
                : 0
            : !isAbortError(firstErr) && firstErr instanceof TypeError
              ? 900
              : 0;
        if (retryDelayMs > 0) {
          await new Promise<void>((resolve, reject) => {
            if (signal?.aborted) {
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
              return;
            }
            const timer = setTimeout(() => {
              signal?.removeEventListener('abort', onAbort);
              resolve();
            }, retryDelayMs);
            const onAbort = () => {
              clearTimeout(timer);
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
            };
            signal?.addEventListener('abort', onAbort, { once: true });
          });
          html = await requestWeb(`/post-${topicId}-${normalizedPage}`, {
            refererPath: '/',
            signal,
            noCache: true,
            timeoutMs: POST_PAGE_REQUEST_TIMEOUT_MS,
          });
        } else {
          throw firstErr;
        }
      }
      let parsed = parseNodeSeekPostPageHtml(html, topicId, normalizedPage);
      // 若目标页超出实际总页数（例如末尾若干楼被删除后旧通知仍指向原页码）且该页为空，自动回退到实际最后一页
      if (
        normalizedPage > 1 &&
        parsed.repliesPage.items.length === 0 &&
        parsed.detail.totalPages &&
        parsed.detail.totalPages >= 1 &&
        normalizedPage > parsed.detail.totalPages
      ) {
        const clampedPage = parsed.detail.totalPages;
        const fallbackHtml = await requestWeb(`/post-${topicId}-${clampedPage}`, {
          refererPath: '/',
          signal,
          noCache,
          timeoutMs: POST_PAGE_REQUEST_TIMEOUT_MS,
        });
        parsed = parseNodeSeekPostPageHtml(fallbackHtml, topicId, clampedPage);
      }
      if (parsed.detail.member?.username && parsed.detail.member?.id) {
        rememberMemberUid(parsed.detail.member.username, parsed.detail.member.id);
      }
      rememberMembersFromReplies(parsed.repliesPage.items);
      return parsed;
    } catch (err) {
      if (postPageCache.get(cacheKey)?.promise === promise) postPageCache.delete(cacheKey);
      if (isAbortError(err)) {
        throw err;
      }
      /* RSS 兜底暂时停用，保留以便恢复。
      // 游客未过盾时尝试从官方 RSS 缓存中提取摘要兜底
      if (
        normalizedPage === 1 &&
        !noCache &&
        !hasWebSession() &&
        err instanceof NodeSeekApiError &&
        (err.code === 'CHALLENGE_REQUIRED' || err.status === 403)
      ) {
        try {
          const rssItems = await fetchRssTopicsCached(signal);
          const matched = rssItems.find((item) => item.id === topicId);
          if (matched) {
            return {
              detail: {
                ...matched,
                totalPages: 1,
              },
              repliesPage: {
                items: [],
                page: 1,
                hasMore: false,
                source: 'rss',
              },
              actionState: {
                isCollected: false,
                isThanked: false,
                thankedReplyIds: [],
                replyThanksMap: {},
              },
            };
          }
        } catch {
          // ignore RSS fallback failure and rethrow original error
        }
      }
      */
      throw err;
    }
  })();

  const entry: CachedPostPageEntry = {
    expiresAt: now + POST_PAGE_CACHE_TTL_MS,
    promise,
    controller,
    waiters: 0,
    settled: false,
  };
  postPageCache.set(cacheKey, entry);
  void promise.then(
    () => {
      entry.settled = true;
    },
    () => {
      entry.settled = true;
    },
  );

  return awaitPostPage(entry, cacheKey, callerSignal);
}

export async function ensureCsrfToken(refererPath = '/'): Promise<string | undefined> {
  const existing = getCsrfToken();
  if (existing) return existing;
  try {
    const html = await requestWeb(refererPath, { refererPath: '/' });
    const user = parseWebUserFromHtml(html);
    if (user?.once) {
      setCsrfToken(user.once);
      return user.once;
    }
  } catch {
    // ignore warmup failure; requestNodeSeekJson will proceed with session cookies
  }
  return getCsrfToken() ?? undefined;
}

async function resolveMemberUid(usernameOrUid: string): Promise<number | null> {
  const trimmed = usernameOrUid.trim();
  if (!trimmed) return null;
  const session = getWebSession();
  if (
    session?.uid &&
    session.username &&
    session.username.toLowerCase() === trimmed.toLowerCase()
  ) {
    rememberMemberUid(session.username, session.uid);
    return session.uid;
  }

  const cached = uidByUsernameCache.get(trimmed.toLowerCase());
  if (cached) {
    return cached;
  }

  // Try searching posts by username to extract /space/{uid}
  try {
    const html = await requestWeb(`/search?q=${encodeURIComponent(trimmed)}`, {
      refererPath: '/',
    });
    const parsed = parseNodeSeekPostListHtml(html, 1);
    rememberMembersFromTopics(parsed.items);
    const hit = uidByUsernameCache.get(trimmed.toLowerCase());
    if (hit) return hit;
  } catch {
    // ignore search fallback error
  }

  // Numeric names are usernames too; never guess that they are UIDs.
  try {
    const members = await findMembers(trimmed);
    const match = members.find((member) => member.username.toLowerCase() === trimmed.toLowerCase());
    if (match) {
      rememberMemberUid(match.username, match.uid);
      return match.uid;
    }
  } catch {
    // Keep an unresolved username unresolved rather than opening another user.
  }
  return null;
}

/**
 * 「今日热议」排除抽奖 / 送福利帖：这类帖子靠「回复参与」刷高回复数，会霸占热议榜。
 * 匹配：抽奖、开奖、抽 N 个/位/名、评论抽、回复抽、送鸡腿、福利抽、lucky draw / giveaway 等。
 */
const LOTTERY_TITLE_REGEX =
  /抽奖|开奖|中奖|抽\s*[0-9一二两三四五六七八九十百千]+\s*[个位名份枚台只人楼]|[评回]论?\s*抽|回复\s*抽|楼层?\s*抽|抽\s*(?:鸡腿|红包|码|key|会员|兑换|激活)|送\s*[0-9一二两三四五六七八九十百千]*\s*(?:个|份)?\s*(?:鸡腿|红包)|鸡腿\s*抽|福利\s*抽|抽\s*福利|lucky\s*draw|giveaway/i;

export function isLotteryTopicTitle(title?: string | null): boolean {
  if (!title) return false;
  return LOTTERY_TITLE_REGEX.test(title);
}

interface NodeSeekUnreadCountJson {
  success?: boolean;
  unreadCount?: {
    message?: number;
    messages?: number;
    atMe?: number;
    reply?: number;
    all?: number;
  };
}

interface NodeSeekNotificationListItem {
  id: number;
  viewed: number;
  comment_id?: number;
  floor_id?: number;
  created_at?: string;
  commenter_id?: number;
  title?: string;
  post_id?: number;
  first_comment_id?: number;
  commenter_name?: string;
}

interface NodeSeekPrivateMessageRow {
  id: number;
  sender_id: number;
  receiver_id: number;
  sender_name?: string;
  receiver_name?: string;
  content?: string;
  created_at?: string;
  viewed?: number | boolean | string;
}

interface NodeSeekMessageListItem {
  receiver_id: number;
  sender_id: number;
  max_id: number;
  content: string;
  created_at?: string;
  viewed: number;
  sender_name: string;
  receiver_name: string;
}

export const web = {
  auth: {
    async sessionStatus(): Promise<WebSessionIdentity> {
      const html = await requestWeb('/', { refererPath: '/' });
      const user = parseWebUserFromHtml(html);
      if (!user?.username) {
        return { username: '' };
      }
      if (user.uid) {
        rememberMemberUid(user.username, user.uid);
      }
      return {
        uid: user.uid,
        username: user.username,
        avatar: user.avatar,
        once: user.once,
        csrfToken: user.once,
        rank: user.rank,
        coin: user.coin,
        stardust: user.stardust,
      };
    },

    async signinInfo(): Promise<SigninInfo> {
      return {
        isRateLimited: false,
        formUnavailable: true,
        next: '/',
      };
    },

    async signin(_params: SigninParams): Promise<SigninResult> {
      throw new NodeSeekApiError('NodeSeek 请使用网页登录完成人机验证与账号登录', 400, 'API_ERROR');
    },

    async twoStepSignin(_params: TwoStepSigninParams): Promise<TwoStepSigninResult> {
      return {
        ok: false,
        message: 'NodeSeek 请在网页登录窗口中完成两步验证',
      };
    },

    async signout(_onceFallback?: string): Promise<void> {
      invalidatePostPageCache();
      await clearNativeCookies();
    },
  },

  topics: {
    async list(
      categoryName: string | null,
      page = 1,
      sortBy: 'replyTime' | 'postTime' = 'replyTime',
      signal?: AbortSignal,
    ): Promise<PaginatedResult<TopicSummary>> {
      const catMeta = categoryName ? getNodeSeekCategory(categoryName) : undefined;
      const fallbackNode = catMeta ? { name: catMeta.name, title: catMeta.title } : undefined;
      const path = buildNodeSeekListPath(categoryName, page, sortBy);

      const html = await requestWeb(path, { refererPath: '/', signal });
      const result = parseNodeSeekPostListHtml(html, page, fallbackNode);
      rememberMembersFromTopics(result.items);
      if (result.items.length === 0 && page === 1) {
        throw new NodeSeekApiError('无法获取帖子列表，请稍后重试', 0, 'API_ERROR');
      }
      return result;

      /* RSS 兜底暂时停用，保留以便恢复。
      try {
        const html = await requestWeb(path, { refererPath: '/', signal });
        const result = parseNodeSeekPostListHtml(html, page, fallbackNode);
        rememberMembersFromTopics(result.items);
        if (result.items.length > 0 || page > 1) {
          return result;
        }
      } catch (err) {
        if (isAbortError(err) || page > 1) {
          throw err;
        }
        // Page 1 fallback to official open RSS feed when main site hits Cloudflare challenge
        const canFallbackToRss =
          err instanceof NodeSeekApiError &&
          (err.code === 'CHALLENGE_REQUIRED' || err.code === 'NETWORK_ERROR' || err.status === 403);
        if (!canFallbackToRss) {
          throw err;
        }
      }

      const rssItems = await fetchRssTopicsCached(signal);
      const filtered = catMeta
        ? rssItems.filter(
            (t) =>
              t.node?.name?.toLowerCase() === catMeta.name.toLowerCase() ||
              t.node?.title === catMeta.title,
          )
        : rssItems;

      return {
        items: filtered.length > 0 || !catMeta ? filtered : rssItems,
        page: 1,
        hasMore: false,
        source: 'rss',
      };
      */
    },

    recent(page = 1, signal?: AbortSignal): Promise<PaginatedResult<TopicSummary>> {
      return web.topics.list(null, page, 'replyTime', signal);
    },

    hot(page = 1, signal?: AbortSignal): Promise<PaginatedResult<TopicSummary>> {
      return web.topics.list(null, page, 'postTime', signal);
    },

    /**
     * 本地近 48 小时活跃热度回退算法：当远程社区热榜 CDN 不可达时自动无缝兜底。
     */
    async localTrendingSnapshot(kind: HotListKind = 'daily'): Promise<HotListSnapshot> {
      const pages = await Promise.allSettled(
        [1, 2].map((p) => web.topics.list(null, p, 'replyTime')),
      );
      const pool: TopicSummary[] = [];
      for (const res of pages) {
        if (res.status !== 'fulfilled') continue;
        pool.push(...res.value.items);
      }
      if (pool.length === 0) {
        const firstError = pages.find((r) => r.status === 'rejected');
        if (firstError && firstError.status === 'rejected') throw firstError.reason;
      }
      return buildLocalFallbackHotList(pool, kind);
    },

    /**
     * 社区三档真实热榜（实时榜 2h / 日榜 24h / 周榜 7d）+ 本地活跃打分双保险自动兜底。
     * 远程接口走纯匿名 CDN JSON（无 Cookie、不占主站 429 配额），并自动过滤抽奖水帖。
     */
    async hotList(
      kind: HotListKind = 'daily',
      options?: { userInitiated?: boolean; signal?: AbortSignal },
    ): Promise<HotListSnapshot> {
      try {
        return await fetchRemoteHotList(kind, {
          userInitiated: options?.userInitiated,
          excludeLottery: true,
          signal: options?.signal,
        });
      } catch (err) {
        if (isAbortError(err) || options?.signal?.aborted) {
          throw err;
        }
        return web.topics.localTrendingSnapshot(kind);
      }
    },

    /**
     * 「今日热议」：优先使用 24 小时社区真实日榜，不可达时自动回退本地近 48h 热度算法。
     */
    async trending(limit = 10): Promise<TopicSummary[]> {
      const snapshot = await web.topics.hotList('daily');
      return snapshot.items.slice(0, limit);
    },

    byNode(
      nodeName: string,
      page = 1,
      signal?: AbortSignal,
      sortBy: 'replyTime' | 'postTime' = 'replyTime',
    ): Promise<PaginatedResult<TopicSummary>> {
      return web.topics.list(nodeName, page, sortBy, signal);
    },

    async detail(topicId: number, signal?: AbortSignal): Promise<TopicDetail> {
      const parsed = await fetchParsedPostPage(topicId, 1, signal);
      return parsed.detail;
    },

    async replies(
      topicId: number,
      page = 1,
      signal?: AbortSignal,
    ): Promise<PaginatedResult<Reply>> {
      const parsed = await fetchParsedPostPage(topicId, page, signal);
      return parsed.repliesPage;
    },

    async reply(topicId: number, content: string): Promise<Reply> {
      const refererPath = `/post-${topicId}-1`;
      let newCommentId: number | undefined;
      let newFloor: number | undefined;

      if (isNodeSeekWebActionHostMounted()) {
        const submitted = await submitCommentViaWebView({
          topicId: Number(topicId),
          content,
        });
        newCommentId = submitted.commentId;
        newFloor = submitted.floor;
      } else {
        const csrf = await ensureCsrfToken(refererPath);
        const res = await requestNodeSeekJson<{
          success?: boolean;
          message?: string;
          msg?: string;
          error?: string;
          commentId?: number;
          floor?: number;
          floor_id?: number;
        }>('/api/content/new-comment', {
          method: 'POST',
          refererPath,
          csrfTokenOverride: csrf,
          body: {
            content,
            postId: Number(topicId),
            mode: 'new-comment',
          },
        });

        if (res && res.success === false) {
          throw new NodeSeekApiError(
            res.message || res.msg || res.error || '发表回复失败',
            400,
            'API_ERROR',
          );
        }
        newCommentId = res?.commentId ? Number(res.commentId) : undefined;
        const rawFloor = res?.floor ?? res?.floor_id;
        if (typeof rawFloor === 'number' && Number.isFinite(rawFloor) && rawFloor > 0) {
          newFloor = Math.floor(rawFloor);
        }
      }

      invalidatePostPageCache(topicId);
      const session = getWebSession();
      const nowSec = Math.floor(Date.now() / 1000);

      return {
        id: Number(newCommentId || Date.now()),
        floor: newFloor,
        content: cleanNodeSeekMarkdown(content),
        rawMarkdown: content,
        isMe: true,
        created: nowSec,
        thanks: 0,
        thanked: false,
        member: {
          id: session?.uid,
          username: session?.username || '我',
          avatar: session?.avatar,
        },
      };
    },

    async editReply(params: EditReplyParams): Promise<void> {
      if (!isNodeSeekWebActionHostMounted()) {
        throw new NodeSeekApiError('页面环境尚未就绪，请稍后重试', 503, 'API_ERROR');
      }
      await editNodeSeekContentViaWebView({
        topicId: params.topicId,
        commentId: params.commentId,
        floor: params.floor,
        page: params.page,
        content: params.content,
      });
      invalidatePostPageCache(params.topicId);
    },

    async editTopic(params: EditTopicParams): Promise<void> {
      if (!isNodeSeekWebActionHostMounted()) {
        throw new NodeSeekApiError('页面环境尚未就绪，请稍后重试', 503, 'API_ERROR');
      }
      await editNodeSeekContentViaWebView({
        topicId: params.topicId,
        commentId: params.mainCommentId,
        floor: 0,
        page: 1,
        title: params.title,
        content: params.content,
      });
      invalidatePostPageCache(params.topicId);
    },

    async create(params: CreateTopicParams): Promise<{ topicId?: number }> {
      const category = getNodeSeekCategory(params.nodeName)?.name ?? (params.nodeName || 'daily');

      if (isNodeSeekWebActionHostMounted()) {
        return submitNewDiscussionViaWebView({
          title: params.title.trim(),
          content: params.content,
          category,
        });
      }

      const csrf = await ensureCsrfToken('/new-discussion');
      const res = await requestNodeSeekJson<{
        success?: boolean;
        message?: string;
        msg?: string;
        error?: string;
        postId?: number | string;
        post_id?: number | string;
        id?: number | string;
        url?: string;
        data?: {
          postId?: number | string;
          post_id?: number | string;
          id?: number | string;
          url?: string;
        };
      }>('/api/content/new-discussion', {
        method: 'POST',
        refererPath: '/new-discussion',
        csrfTokenOverride: csrf,
        body: {
          title: params.title.trim(),
          content: params.content,
          category,
          rank: 0,
          mode: 'new-discussion',
        },
      });

      if (res && res.success === false) {
        throw new NodeSeekApiError(
          res.message || res.msg || res.error || '发布主题失败',
          400,
          'API_ERROR',
        );
      }

      const rawId =
        res?.postId ??
        res?.post_id ??
        res?.id ??
        res?.data?.postId ??
        res?.data?.post_id ??
        res?.data?.id;
      if (rawId && Number(rawId) > 0) {
        return { topicId: Number(rawId) };
      }

      const urlStr = res?.url ?? res?.data?.url ?? '';
      const urlMatch = urlStr.match(/post[-/](\d+)/i);
      if (urlMatch) {
        return { topicId: Number(urlMatch[1]) };
      }

      return {};
    },

    async actionState(topicId: number): Promise<TopicActionState> {
      const parsed = await fetchParsedPostPage(topicId, 1);
      return {
        once: getCsrfToken() ?? undefined,
        mainCommentId: parsed.actionState.mainCommentId,
        isCollected: parsed.actionState.isCollected,
        isThanked: parsed.actionState.isThanked,
        isUpvoted: parsed.actionState.isUpvoted,
        isChickenLegged: parsed.actionState.isChickenLegged,
        thankedReplyIds: parsed.actionState.thankedReplyIds,
        upvotedReplyIds: parsed.actionState.upvotedReplyIds,
        chickenLeggedReplyIds: parsed.actionState.chickenLeggedReplyIds,
        replyThanksMap: parsed.actionState.replyThanksMap,
      };
    },

    async toggleFavorite(
      topicId: number,
      currentlyCollected: boolean,
      onceOverride?: string,
    ): Promise<boolean> {
      const refererPath = `/post-${topicId}-1`;
      const action = currentlyCollected ? 'remove' : 'add';
      const bodyPayload = {
        postId: Number(topicId),
        action,
      };

      const res = isNodeSeekWebActionHostMounted()
        ? await fetchNodeSeekJsonViaWebView<{
            success?: boolean;
            message?: string;
            msg?: string;
          }>({
            pagePath: refererPath,
            apiPath: '/api/statistics/collection',
            method: 'POST',
            body: bodyPayload,
            reuseAnyNodeSeekPage: true,
          })
        : await (async () => {
            const csrf = onceOverride ?? (await ensureCsrfToken(refererPath));
            return requestNodeSeekJson<{
              success?: boolean;
              message?: string;
              msg?: string;
            }>('/api/statistics/collection', {
              method: 'POST',
              refererPath,
              csrfTokenOverride: csrf,
              body: bodyPayload,
            });
          })();

      if (res && res.success === false) {
        throw new NodeSeekApiError(res.message || res.msg || '收藏操作失败', 400, 'API_ERROR');
      }

      invalidatePostPageCache(topicId);
      return !currentlyCollected;
    },

    async dislike(
      topicId: number,
      onceOverride?: string,
    ): Promise<{ current?: number; coin?: number }> {
      const refererPath = `/post-${topicId}-1`;
      const parsed = await fetchParsedPostPage(topicId, 1);
      const commentId = parsed.actionState.mainCommentId ?? parsed.detail.mainCommentId;
      if (!commentId) {
        throw new NodeSeekApiError('未能定位主题主楼 ID，请刷新后重试', 404, 'API_ERROR');
      }
      const bodyPayload = { commentId, action: 'add' };
      type DislikeResponse = {
        success?: boolean;
        message?: string;
        msg?: string;
        current?: number;
        coin?: number;
      };
      const res = isNodeSeekWebActionHostMounted()
        ? await fetchNodeSeekJsonViaWebView<DislikeResponse>({
            pagePath: refererPath,
            apiPath: '/api/statistics/dislike',
            method: 'POST',
            body: bodyPayload,
            reuseAnyNodeSeekPage: true,
          })
        : await (async () => {
            const csrf = onceOverride ?? (await ensureCsrfToken(refererPath));
            return requestNodeSeekJson<DislikeResponse>('/api/statistics/dislike', {
              method: 'POST',
              refererPath,
              csrfTokenOverride: csrf,
              body: bodyPayload,
            });
          })();
      if (res?.success !== true) {
        throw new NodeSeekApiError(res?.message || res?.msg || '反对操作失败', 400, 'API_ERROR');
      }
      invalidatePostPageCache(topicId);
      return {
        current:
          typeof res.current === 'number' && Number.isFinite(res.current) && res.current >= 0
            ? res.current
            : undefined,
        coin: typeof res.coin === 'number' && Number.isFinite(res.coin) ? res.coin : undefined,
      };
    },

    async thank(
      topicId: number,
      onceOverride?: string,
      reaction: 'upvote' | 'chickenLeg' = 'chickenLeg',
    ): Promise<void> {
      const refererPath = `/post-${topicId}-1`;
      const parsed = await fetchParsedPostPage(topicId, 1);
      const commentId = parsed.actionState.mainCommentId ?? parsed.detail.mainCommentId;
      if (!commentId) {
        throw new NodeSeekApiError('未能定位主题主楼 ID，请刷新后重试', 404, 'API_ERROR');
      }

      const endpoint = reaction === 'upvote' ? '/api/statistics/upvote' : '/api/statistics/like';
      const bodyPayload = {
        commentId,
        action: 'add',
      };

      const res = isNodeSeekWebActionHostMounted()
        ? await fetchNodeSeekJsonViaWebView<{
            success?: boolean;
            message?: string;
            msg?: string;
          }>({
            pagePath: refererPath,
            apiPath: endpoint,
            method: 'POST',
            body: bodyPayload,
            reuseAnyNodeSeekPage: true,
          })
        : await (async () => {
            const csrf = onceOverride ?? (await ensureCsrfToken(refererPath));
            return requestNodeSeekJson<{
              success?: boolean;
              message?: string;
              msg?: string;
            }>(endpoint, {
              method: 'POST',
              refererPath,
              csrfTokenOverride: csrf,
              body: bodyPayload,
            });
          })();

      if (res?.success !== true) {
        throw new NodeSeekApiError(
          res?.message ||
            res?.msg ||
            (reaction === 'upvote'
              ? '点赞失败，未收到服务器成功确认'
              : '投喂鸡腿失败，未收到服务器成功确认'),
          400,
          'API_ERROR',
        );
      }

      invalidatePostPageCache(topicId);
    },

    async thankReply(
      topicId: number,
      replyId: number,
      onceOverride?: string,
      reaction: 'upvote' | 'chickenLeg' = 'chickenLeg',
    ): Promise<void> {
      const refererPath = `/post-${topicId}-1`;
      const endpoint = reaction === 'upvote' ? '/api/statistics/upvote' : '/api/statistics/like';
      const bodyPayload = {
        commentId: Number(replyId),
        action: 'add',
      };

      const res = isNodeSeekWebActionHostMounted()
        ? await fetchNodeSeekJsonViaWebView<{
            success?: boolean;
            message?: string;
            msg?: string;
          }>({
            pagePath: refererPath,
            apiPath: endpoint,
            method: 'POST',
            body: bodyPayload,
            reuseAnyNodeSeekPage: true,
          })
        : await (async () => {
            const csrf = onceOverride ?? (await ensureCsrfToken(refererPath));
            return requestNodeSeekJson<{
              success?: boolean;
              message?: string;
              msg?: string;
            }>(endpoint, {
              method: 'POST',
              refererPath,
              csrfTokenOverride: csrf,
              body: bodyPayload,
            });
          })();

      if (res?.success !== true) {
        throw new NodeSeekApiError(
          res?.message ||
            res?.msg ||
            (reaction === 'upvote'
              ? '点赞失败，未收到服务器成功确认'
              : '投喂鸡腿失败，未收到服务器成功确认'),
          400,
          'API_ERROR',
        );
      }

      invalidatePostPageCache(topicId);
    },

    async byUsername(username: string, page = 1): Promise<PaginatedResult<TopicSummary>> {
      const uid = await resolveMemberUid(username);
      if (!uid) {
        return { items: [], page, hasMore: false, source: 'web' };
      }

      const res = await requestNodeSeekJson<{
        success?: boolean;
        message?: string;
        discussions?: {
          post_id: number;
          title: string;
          rank?: number;
          category?: string;
          created_at?: string;
          comments?: number;
        }[];
      }>(`/api/content/list-discussions?uid=${uid}&page=${Math.max(1, page)}`, {
        refererPath: `/space/${uid}`,
      });

      if (res?.success === false) {
        throw new NodeSeekApiError(res.message || '加载用户主题失败', 400, 'API_ERROR');
      }
      if (!Array.isArray(res?.discussions)) {
        throw new NodeSeekApiError('用户主题数据格式异常，请稍后重试', 502, 'API_ERROR');
      }
      const list = res.discussions;
      const items: TopicSummary[] = list.map((d) => {
        const cat = d.category ? getNodeSeekCategory(d.category) : undefined;
        return {
          id: Number(d.post_id),
          title: d.title,
          url: `${DEFAULT_API_HOST}/post-${d.post_id}-1`,
          // 这个接口目前只返回 post_id、title、rank，没有回复数和时间；
          // 没有回复数时标记为未知，界面不显示「0 回复」
          replies: typeof d.comments === 'number' ? d.comments : 0,
          repliesUnknown: typeof d.comments !== 'number',
          created: d.created_at ? parseIsoOrDateToUnixSeconds(d.created_at) : 0,
          requiredReadingLevel: d.rank ? Number(d.rank) : undefined,
          member: {
            id: uid,
            username,
            avatar: `${DEFAULT_API_HOST}/avatar/${uid}.png`,
          },
          node: cat ? { name: cat.name, title: cat.title } : undefined,
        };
      });

      return {
        items,
        page,
        // This endpoint does not expose a reliable page size or total. A short
        // non-empty page can still have a successor; only an empty page proves the end.
        hasMore: items.length > 0,
        source: 'web',
      };
    },
  },

  members: {
    async get(
      usernameOrUid: string,
      options?: { includeProfileDetail?: boolean; identifierType?: 'username' | 'uid' },
    ): Promise<Member> {
      const session = getWebSession();
      const isSelf =
        session &&
        (options?.identifierType === 'uid'
          ? session.uid && String(session.uid) === usernameOrUid
          : session.username.toLowerCase() === usernameOrUid.toLowerCase());

      const numericUid = options?.identifierType === 'uid' ? Number(usernameOrUid) : 0;
      const uid =
        options?.identifierType === 'uid'
          ? Number.isSafeInteger(numericUid) && numericUid > 0
            ? numericUid
            : null
          : await resolveMemberUid(usernameOrUid);

      const enrichMemberFromAccountInfo = async (
        base: Member,
        fallbackUid?: number,
      ): Promise<Member> => {
        const targetUid = base.id || fallbackUid || 0;
        let merged = base;
        if (
          targetUid > 0 &&
          (options?.includeProfileDetail ||
            merged.rank === undefined ||
            merged.created === undefined)
        ) {
          try {
            const rawInfo = await requestNodeSeekJson<unknown>(
              options?.includeProfileDetail
                ? `/api/account/getInfo/${targetUid}?readme=1`
                : `/api/account/getInfo/${targetUid}?readme=0&signature=0`,
              { refererPath: `/space/${targetUid}` },
            );
            const detail = parseMemberProfileDetail(rawInfo);
            if (detail) {
              rememberMemberUid(detail.username, detail.uid);
              merged = mergeMemberProfileDetail(merged, detail, {
                includeReadme: Boolean(options?.includeProfileDetail),
                avatarBaseUrl: DEFAULT_API_HOST,
              });
            }
          } catch {
            // ignore account/getInfo enrichment errors
          }
        }
        recordCachedMemberMeta({
          username: merged.username,
          uid: merged.id || targetUid || undefined,
          rank: merged.rank,
          created: merged.created,
          coin: merged.coin,
          nPost: merged.nPost,
          nComment: merged.nComment,
          bio: merged.bio,
        });
        return merged;
      };

      if (isSelf) {
        try {
          const html = await requestWeb('/', { refererPath: '/' });
          const parsed = parseNodeSeekMemberFromSpaceHtml(
            html,
            session.username,
            session.uid ?? undefined,
          );
          if (parsed) {
            if (parsed.id) rememberMemberUid(parsed.username, parsed.id);
            return await enrichMemberFromAccountInfo(parsed, session.uid ?? uid ?? undefined);
          }
        } catch {
          // fall back to session info
        }
        return await enrichMemberFromAccountInfo(
          {
            id: session.uid ?? uid ?? 0,
            username: session.username,
            avatar:
              session.avatar ??
              (session.uid ? `${DEFAULT_API_HOST}/avatar/${session.uid}.png` : undefined),
            tagline:
              session.rank !== undefined
                ? `Lv.${session.rank}${session.coin !== undefined ? ` · 鸡腿 ${session.coin}` : ''}`
                : undefined,
            rank: session.rank,
            coin: session.coin,
            stardust: session.stardust,
          },
          session.uid ?? uid ?? undefined,
        );
      }

      if (uid) {
        try {
          const html = await requestWeb(`/space/${uid}`, { refererPath: '/' });
          const parsed = parseNodeSeekMemberFromSpaceHtml(html, usernameOrUid, uid);
          if (parsed && (!parsed.id || parsed.id === uid)) {
            rememberMemberUid(parsed.username, uid);
            return await enrichMemberFromAccountInfo(
              {
                ...parsed,
                id: parsed.id || uid,
                avatar: parsed.avatar ?? `${DEFAULT_API_HOST}/avatar/${uid}.png`,
              },
              uid,
            );
          }
        } catch {
          // fall back to synthesized Member from known uid
        }

        return await enrichMemberFromAccountInfo(
          {
            id: uid,
            username: usernameOrUid,
            avatar: `${DEFAULT_API_HOST}/avatar/${uid}.png`,
            url: `${DEFAULT_API_HOST}/space/${uid}`,
          },
          uid,
        );
      }

      return {
        id: 0,
        username: usernameOrUid,
      };
    },

    async replies(username: string, page = 1): Promise<MemberRepliesResult> {
      const uid = await resolveMemberUid(username);
      if (!uid) {
        return { items: [], isPrivate: false, page, hasMore: false };
      }

      const res = await requestNodeSeekJson<{
        success?: boolean;
        message?: string;
        comments?: {
          post_id: number;
          title: string;
          rank?: number;
          floor_id: number;
          text: string;
          created_at?: string;
        }[];
      }>(`/api/content/list-comments?uid=${uid}&page=${Math.max(1, page)}`, {
        refererPath: `/space/${uid}`,
      });

      if (res?.success === false) {
        throw new NodeSeekApiError(res.message || '加载用户回复失败', 400, 'API_ERROR');
      }
      if (!Array.isArray(res?.comments)) {
        throw new NodeSeekApiError('用户回复数据格式异常，请稍后重试', 502, 'API_ERROR');
      }
      const list = res.comments;
      const items: MemberReplyItem[] = list.map((c) => ({
        id: `${c.post_id}_${c.floor_id}`,
        topicId: Number(c.post_id),
        topicTitle: c.title,
        floor: Number(c.floor_id),
        content: c.text,
        timeText: `#${c.floor_id}`,
      }));

      return {
        items,
        isPrivate: false,
        page,
        hasMore: items.length > 0,
      };
    },

    async favoriteTopics(page = 1): Promise<PaginatedResult<TopicSummary>> {
      const session = getWebSession();
      const refererPath = session?.uid ? `/space/${session.uid}` : '/';
      const res = await requestNodeSeekJson<{
        success?: boolean;
        message?: string;
        collections?: {
          post_id: number;
          title: string;
          rank?: number;
        }[];
      }>(`/api/statistics/list-collection?page=${Math.max(1, page)}`, {
        refererPath,
      });

      if (res?.success === false) {
        throw new NodeSeekApiError(res.message || '加载收藏主题失败', 400, 'API_ERROR');
      }
      if (!Array.isArray(res?.collections)) {
        throw new NodeSeekApiError('收藏数据格式异常，请稍后重试', 502, 'API_ERROR');
      }
      const list = res.collections;
      const items: TopicSummary[] = list.map((item) => ({
        id: Number(item.post_id),
        title: item.title,
        url: `${DEFAULT_API_HOST}/post-${item.post_id}-1`,
        replies: 0,
        repliesUnknown: true,
        created: 0,
        requiredReadingLevel: item.rank ? Number(item.rank) : undefined,
      }));

      return {
        items,
        page,
        hasMore: items.length > 0,
        source: 'web',
      };
    },

    async favoriteNodes(): Promise<NodeSummary[]> {
      return getNodeSeekNodesList().slice(0, 8);
    },

    async actionState(_username: string): Promise<MemberActionState> {
      return { isFollowing: false };
    },

    async toggleFollow(
      _username: string,
      currentlyFollowing: boolean,
      _memberIdOverride?: number,
    ): Promise<boolean> {
      return currentlyFollowing;
    },

    async balance(): Promise<BalanceInfo | null> {
      let unreadNotifications: number | undefined;
      try {
        const unreadRes = await requestNodeSeekJson<NodeSeekUnreadCountJson>(
          '/api/notification/unread-count',
          { refererPath: '/notification' },
        );
        if (unreadRes?.success && unreadRes.unreadCount) {
          const u = unreadRes.unreadCount;
          const msg = u.message ?? u.messages ?? 0;
          const sum = msg + (u.atMe ?? 0) + (u.reply ?? 0);
          unreadNotifications = Math.max(u.all ?? 0, sum);
        }
      } catch {
        // ignore unread count error and fall back to HTML parse
      }

      const session = getWebSession();
      try {
        const html = await requestWeb('/', { refererPath: '/' });
        const parsed = parseBalanceFromHtml(html);
        if (parsed) {
          return {
            ...parsed,
            unreadNotifications: unreadNotifications ?? parsed.unreadNotifications,
          };
        }
      } catch {
        // fall back to cached session metrics
      }

      if (session?.username) {
        const rank = session.rank ?? 0;
        const coin = session.coin ?? 0;
        const stardust = session.stardust ?? 0;
        return {
          gold: stardust,
          silver: rank,
          bronze: coin,
          rank,
          coin,
          stardust,
          unreadNotifications,
        };
      }

      return null;
    },

    async checkinStatus(): Promise<DailyCheckinStatus | null> {
      const res = await requestNodeSeekJson<{
        record?: unknown;
        memberList?: Record<string, unknown>[];
      }>('/api/attendance/board?page=1', {
        refererPath: '/board',
      });

      if (!res || typeof res !== 'object') {
        return null;
      }

      const hasCurrentMarker = (item: unknown): boolean => {
        if (!item || typeof item !== 'object') return false;
        const obj = item as Record<string, unknown>;
        return Boolean(obj.current || obj.isCurrent || obj.self || obj.isSelf || obj.mine);
      };

      const record = res.record;
      const hasOwnRecordObj =
        Boolean(record) &&
        typeof record === 'object' &&
        !Array.isArray(record) &&
        Object.keys(record as Record<string, unknown>).length > 0;
      const recordArr = Array.isArray(record) ? record : [];
      const memberList = Array.isArray(res.memberList) ? res.memberList : [];

      const checkedIn =
        hasOwnRecordObj || recordArr.some(hasCurrentMarker) || memberList.some(hasCurrentMarker);

      return {
        checkedIn,
      };
    },

    async checkin(randomOverride?: boolean): Promise<DailyCheckinResult> {
      let useRandom = randomOverride;
      if (useRandom === undefined) {
        const savedPref = await getPrefItem(STORAGE_KEYS.AUTO_CHECKIN_RANDOM);
        // 默认开启「随机试试手气」（仅当显式保存为 '0' 时走保底 5 鸡腿）
        useRandom = savedPref !== '0';
      }

      const attendanceApiPath = `/api/attendance?random=${useRandom ? 'true' : 'false'}`;
      const res = isNodeSeekWebActionHostMounted()
        ? await fetchNodeSeekJsonViaWebView<{
            success?: boolean;
            message?: string;
            msg?: string;
            error?: string;
            gain?: number;
            current?: number;
          }>({
            pagePath: '/board',
            apiPath: attendanceApiPath,
            method: 'POST',
            reuseAnyNodeSeekPage: true,
          })
        : await (async () => {
            const csrf = await ensureCsrfToken('/board');
            return requestNodeSeekJson<{
              success?: boolean;
              message?: string;
              msg?: string;
              error?: string;
              gain?: number;
              current?: number;
            }>(attendanceApiPath, {
              method: 'POST',
              refererPath: '/board',
              csrfTokenOverride: csrf,
              body: {},
            });
          })();

      const msg = res?.message || res?.msg || res?.error || '';
      const alreadyCheckedIn =
        res?.success === false && /今天已完成签到|今日已签到|请勿重复|already/i.test(msg);

      if (res?.success === false && !alreadyCheckedIn) {
        throw new NodeSeekApiError(msg || '签到失败，请稍后重试', 400, 'API_ERROR');
      }

      const gainMatch = msg.match(/(\d+)\s*个?鸡腿/);
      const amount =
        typeof res?.gain === 'number'
          ? res.gain
          : gainMatch
            ? Number(gainMatch[1])
            : alreadyCheckedIn
              ? 0
              : useRandom
                ? 0
                : 5;

      const session = getWebSession();
      const nextCoin =
        typeof res?.current === 'number'
          ? res.current
          : session?.coin !== undefined
            ? session.coin + amount
            : undefined;

      const balance: BalanceInfo | null =
        nextCoin !== undefined
          ? {
              gold: session?.stardust ?? 0,
              silver: session?.rank ?? 0,
              bronze: nextCoin,
              rank: session?.rank ?? 0,
              coin: nextCoin,
              stardust: session?.stardust ?? 0,
            }
          : await web.members.balance().catch(() => null);

      return {
        checkedIn: true,
        alreadyCheckedIn,
        amount,
        message: msg || undefined,
        balance,
      };
    },
  },

  /**
   * 站内私信（接口参考开源脚本 nodeseek-personal / NodeSeek-Bot）：
   * - 会话详情：GET  /api/notification/message/with/{uid} → { success, msgArray, talkTo }
   * - 发送：    POST /api/notification/message/send      { receiverUid, content, markdown: true }
   * - 已读：    POST /api/notification/message/markViewed { messages: number[] }
   */
  messages: {
    async thread(peerUid: number): Promise<PrivateMessageThread> {
      const res = await requestNodeSeekJson<{
        success?: boolean;
        message?: string;
        msgArray?: NodeSeekPrivateMessageRow[];
        talkTo?: { member_id?: number; member_name?: string };
      }>(`/api/notification/message/with/${peerUid}`, {
        refererPath: '/notification',
      });

      if (res?.success === false) {
        throw new NodeSeekApiError(res.message || '读取私信失败', 400, 'API_ERROR');
      }

      const session = getWebSession();
      const selfUid = session?.uid;
      const rows = Array.isArray(res?.msgArray) ? res.msgArray : [];
      const messages: PrivateMessage[] = rows
        .filter(
          (row) =>
            (row.sender_id === peerUid && (!selfUid || row.receiver_id === selfUid)) ||
            (row.receiver_id === peerUid && (!selfUid || row.sender_id === selfUid)),
        )
        .map((row) => ({
          id: Number(row.id),
          senderId: Number(row.sender_id),
          receiverId: Number(row.receiver_id),
          senderName: row.sender_name ?? '',
          receiverName: row.receiver_name ?? '',
          content: row.content ?? '',
          created: parseIsoOrDateToUnixSeconds(row.created_at),
          viewed: row.viewed === true || Number(row.viewed) === 1,
          isMine: Number(row.sender_id) !== peerUid,
        }))
        .sort((a, b) => a.created - b.created || a.id - b.id);

      const peerName =
        res?.talkTo?.member_name?.trim() ||
        messages.find((m) => m.senderId === peerUid)?.senderName ||
        messages.find((m) => m.receiverId === peerUid)?.receiverName ||
        `用户 ${peerUid}`;
      rememberMemberUid(peerName, peerUid);

      // 异步标记对方发来的未读消息为已读
      const unreadIds = messages.filter((m) => !m.isMine && !m.viewed).map((m) => m.id);
      if (unreadIds.length > 0) {
        void web.messages.markViewed(unreadIds).catch(() => {});
      }

      return {
        peer: {
          uid: peerUid,
          username: peerName,
          avatar: normalizeAvatarUrl(`/avatar/${peerUid}.png`),
        },
        messages,
      };
    },

    async send(peerUid: number, content: string): Promise<void> {
      const body = { receiverUid: peerUid, content, markdown: true };
      let res: { success?: boolean; message?: string; msg?: string } | undefined;
      if (isNodeSeekWebActionHostMounted()) {
        res = await fetchNodeSeekJsonViaWebView({
          pagePath: '/notification',
          apiPath: '/api/notification/message/send',
          method: 'POST',
          body,
          reuseAnyNodeSeekPage: true,
        });
      } else {
        const csrf = await ensureCsrfToken('/notification');
        res = await requestNodeSeekJson('/api/notification/message/send', {
          method: 'POST',
          refererPath: '/notification',
          csrfTokenOverride: csrf,
          body,
        });
      }
      if (!res || res.success !== true) {
        throw new NodeSeekApiError(res?.message || res?.msg || '私信发送失败', 400, 'API_ERROR');
      }
    },

    async markViewed(messageIds: number[]): Promise<void> {
      if (messageIds.length === 0) return;
      if (isNodeSeekWebActionHostMounted()) {
        await fetchNodeSeekJsonViaWebView({
          pagePath: '/notification',
          apiPath: '/api/notification/message/markViewed',
          method: 'POST',
          body: { messages: messageIds },
          reuseAnyNodeSeekPage: true,
        });
        return;
      }
      const csrf = await ensureCsrfToken('/notification');
      await requestNodeSeekJson('/api/notification/message/markViewed', {
        method: 'POST',
        refererPath: '/notification',
        csrfTokenOverride: csrf,
        body: { messages: messageIds },
      });
    },
  },

  notifications: {
    async unreadCount(): Promise<NotificationUnreadCounts> {
      const unreadRes = await requestNodeSeekJson<NodeSeekUnreadCountJson>(
        '/api/notification/unread-count',
        { refererPath: '/notification' },
      );
      if (!unreadRes?.success || !unreadRes.unreadCount) {
        return { reply: 0, atMe: 0, message: 0, total: 0 };
      }
      const u = unreadRes.unreadCount;
      const reply = Math.max(0, Number(u.reply ?? 0));
      const atMe = Math.max(0, Number(u.atMe ?? 0));
      const message = Math.max(0, Number(u.message ?? u.messages ?? 0));
      const total = Math.max(Number(u.all ?? 0), reply + atMe + message);
      return { reply, atMe, message, total };
    },

    async list(_page = 1, signal?: AbortSignal): Promise<NotificationPage> {
      const session = getWebSession();
      const currentUid = session?.uid;

      const [repliesRes, atMeRes, msgRes] = await Promise.all([
        requestNodeSeekJson<{ success?: boolean; data?: NodeSeekNotificationListItem[] }>(
          '/api/notification/reply-to-me/list',
          { refererPath: '/notification', signal },
        ).catch((err) => {
          if (isAbortError(err)) throw err;
          return { success: false, data: [] };
        }),
        requestNodeSeekJson<{ success?: boolean; data?: NodeSeekNotificationListItem[] }>(
          '/api/notification/at-me/list',
          { refererPath: '/notification', signal },
        ).catch((err) => {
          if (isAbortError(err)) throw err;
          return { success: false, data: [] };
        }),
        requestNodeSeekJson<{ success?: boolean; msgArray?: NodeSeekMessageListItem[] }>(
          '/api/notification/message/list',
          { refererPath: '/notification', signal },
        ).catch((err) => {
          if (isAbortError(err)) throw err;
          return { success: false, msgArray: [] };
        }),
      ]);

      const failedTabs: NotificationTabCategory[] = [];
      if (repliesRes.success === false || !Array.isArray(repliesRes.data)) failedTabs.push('reply');
      if (atMeRes.success === false || !Array.isArray(atMeRes.data)) failedTabs.push('atMe');
      if (msgRes.success === false || !Array.isArray(msgRes.msgArray)) failedTabs.push('message');
      if (failedTabs.length === 3) {
        throw new NodeSeekApiError('消息加载失败，请检查网络或登录状态', 503, 'API_ERROR');
      }
      const items: NotificationItem[] = [];
      const replyList = failedTabs.includes('reply') ? [] : (repliesRes.data ?? []);
      const atMeList = failedTabs.includes('atMe') ? [] : (atMeRes.data ?? []);
      const msgList = failedTabs.includes('message') ? [] : (msgRes.msgArray ?? []);

      for (const r of replyList) {
        const uid = Number(r.commenter_id || 0);
        const username = r.commenter_name || `uid_${uid}`;
        if (uid) rememberMemberUid(username, uid);
        const created = parseIsoOrDateToUnixSeconds(r.created_at);
        const isUnread = Number(r.viewed) === 0;

        items.push({
          id: Number(r.id),
          kind: 'reply',
          tab: 'reply',
          isUnread,
          actorUsername: username,
          actorUid: uid || undefined,
          actorAvatar: uid ? normalizeAvatarUrl(`/avatar/${uid}.png`) : undefined,
          topicId: r.post_id ? Number(r.post_id) : undefined,
          topicTitle: r.title,
          floor:
            r.floor_id != null &&
            Number.isSafeInteger(Number(r.floor_id)) &&
            Number(r.floor_id) >= 0
              ? Number(r.floor_id)
              : undefined,
          summary: `${username} 在 #${r.floor_id ?? 1} 回复了主题`,
          payload: r.title || undefined,
          created,
          rawText: r.title ?? '',
          once: `reply:${r.id}`,
        });
      }

      for (const a of atMeList) {
        const uid = Number(a.commenter_id || 0);
        const username = a.commenter_name || `uid_${uid}`;
        if (uid) rememberMemberUid(username, uid);
        const created = parseIsoOrDateToUnixSeconds(a.created_at);
        const isUnread = Number(a.viewed) === 0;

        items.push({
          id: Number(a.id) + 100_000_000,
          kind: 'mention',
          tab: 'atMe',
          isUnread,
          actorUsername: username,
          actorUid: uid || undefined,
          actorAvatar: uid ? normalizeAvatarUrl(`/avatar/${uid}.png`) : undefined,
          topicId: a.post_id ? Number(a.post_id) : undefined,
          topicTitle: a.title,
          floor:
            a.floor_id != null &&
            Number.isSafeInteger(Number(a.floor_id)) &&
            Number(a.floor_id) >= 0
              ? Number(a.floor_id)
              : undefined,
          summary: `${username} 在 #${a.floor_id ?? 1} 提到了你`,
          payload: a.title || undefined,
          created,
          rawText: a.title ?? '',
          once: `atMe:${a.id}`,
        });
      }

      for (const m of msgList) {
        const isSentByMe = currentUid
          ? Number(m.sender_id) === currentUid
          : Boolean(
              session?.username && m.sender_name?.toLowerCase() === session.username.toLowerCase(),
            );
        const peerUid = isSentByMe ? m.receiver_id : m.sender_id;
        const peerName = isSentByMe ? m.receiver_name : m.sender_name;
        if (peerUid) rememberMemberUid(peerName, peerUid);
        const created = parseIsoOrDateToUnixSeconds(m.created_at);
        // 自己发出的最后一条私信在对方未读时 viewed 也是 0，只有对方发给我的才算我的未读私信
        const isUnread = !isSentByMe && Number(m.viewed) === 0;
        const cleanPreview = stripHtml(summarizeMessageImages(m.content ?? ''))
          .replace(/\s+/g, ' ')
          .trim();

        items.push({
          id: Number(m.max_id) + 200_000_000,
          kind: 'other',
          tab: 'message',
          isUnread,
          isSentByMe,
          actorUsername: peerName,
          actorUid: peerUid || undefined,
          actorAvatar: peerUid ? normalizeAvatarUrl(`/avatar/${peerUid}.png`) : undefined,
          summary: isSentByMe ? `发给 ${peerName} 的私信` : `${peerName} 发来私信`,
          payload: cleanPreview || undefined,
          created,
          rawText: cleanPreview,
          once: `message:${m.max_id}`,
        });
      }

      items.sort((a, b) => b.created - a.created);

      return {
        items,
        page: 1,
        hasMore: false,
        source: 'web',
        ...(session?.username ? { accountKey: `user:${session.username.toLowerCase()}` } : {}),
        ...(failedTabs.length > 0 ? { failedTabs } : {}),
      };
    },

    async markViewed(notificationId: number, onceOverride?: string): Promise<void> {
      let apiPath = '';
      let body: Record<string, number[]> | null = null;

      if (onceOverride?.startsWith('atMe:')) {
        const realId = Number(onceOverride.slice(5));
        if (realId > 0) {
          apiPath = '/api/notification/at-me/markViewed';
          body = { atMe: [realId] };
        }
      } else if (onceOverride?.startsWith('message:')) {
        const realId = Number(onceOverride.slice(8));
        if (realId > 0) {
          apiPath = '/api/notification/message/markViewed';
          body = { messages: [realId] };
        }
      } else if (onceOverride?.startsWith('reply:')) {
        const realId = Number(onceOverride.slice(6));
        if (realId > 0) {
          apiPath = '/api/notification/reply-to-me/markViewed';
          body = { replys: [realId] };
        }
      } else if (notificationId > 0 && notificationId < 100_000_000) {
        apiPath = '/api/notification/reply-to-me/markViewed';
        body = { replys: [notificationId] };
      } else if (notificationId >= 100_000_000 && notificationId < 200_000_000) {
        apiPath = '/api/notification/at-me/markViewed';
        body = { atMe: [notificationId - 100_000_000] };
      } else if (notificationId >= 200_000_000) {
        apiPath = '/api/notification/message/markViewed';
        body = { messages: [notificationId - 200_000_000] };
      }

      if (!apiPath || !body) return;

      if (isNodeSeekWebActionHostMounted()) {
        await fetchNodeSeekJsonViaWebView({
          pagePath: '/notification',
          apiPath,
          method: 'POST',
          body,
          reuseAnyNodeSeekPage: true,
        });
        return;
      }

      const csrf = await ensureCsrfToken('/notification');
      await requestNodeSeekJson(apiPath, {
        method: 'POST',
        refererPath: '/notification',
        csrfTokenOverride: csrf,
        body,
      });
    },

    async markAllViewed(scope: NotificationTabCategory | 'all' = 'all'): Promise<void> {
      const targets: NotificationTabCategory[] =
        scope === 'all' ? ['reply', 'atMe', 'message'] : [scope];
      const pathMap: Record<NotificationTabCategory, string> = {
        reply: '/api/notification/reply-to-me/markViewed?all=true',
        atMe: '/api/notification/at-me/markViewed?all=true',
        message: '/api/notification/message/markViewed?all=true',
      };

      if (isNodeSeekWebActionHostMounted()) {
        for (const tab of targets) {
          await fetchNodeSeekJsonViaWebView({
            pagePath: '/notification',
            apiPath: pathMap[tab],
            method: 'POST',
            reuseAnyNodeSeekPage: true,
          });
        }
        return;
      }

      const csrf = await ensureCsrfToken('/notification');
      await Promise.all(
        targets.map((tab) =>
          requestNodeSeekJson(pathMap[tab], {
            method: 'POST',
            refererPath: '/notification',
            csrfTokenOverride: csrf,
          }),
        ),
      );
    },

    async remove(notificationId: number, onceOverride?: string): Promise<void> {
      await web.notifications.markViewed(notificationId, onceOverride);
    },
  },

  search: {
    async topics(
      query: string,
      page = 1,
      _sort: SearchSortMode = 'sumup',
      signal?: AbortSignal,
      category = '',
    ): Promise<PaginatedResult<TopicSummary>> {
      const trimmed = query.trim();
      if (!trimmed) {
        return { items: [], page: 1, hasMore: false, source: 'web' };
      }

      const normalizedPage = Math.max(1, Math.floor(page));
      const searchPath = `/search?q=${encodeURIComponent(trimmed)}${category ? `&category=${encodeURIComponent(category)}` : ''}${normalizedPage > 1 ? `&page=${normalizedPage}` : ''}`;

      try {
        const html = await requestWeb(searchPath, { refererPath: '/', signal });
        if (html.includes('搜索词太短')) {
          throw new NodeSeekApiError('搜索词太短', 404, 'API_ERROR');
        }
        const parsed = parseNodeSeekPostListHtml(html, normalizedPage);
        rememberMembersFromTopics(parsed.items);
        return parsed;
      } catch (err) {
        /* RSS 兜底暂时停用，保留以便恢复。
        // Guest RSS local search fallback if main site search requires Cloudflare verification
        if (
          normalizedPage === 1 &&
          err instanceof NodeSeekApiError &&
          (err.code === 'CHALLENGE_REQUIRED' || err.status === 403)
        ) {
          const rssItems = await fetchRssTopicsCached();
          const lower = trimmed.toLowerCase();
          const matched = rssItems.filter(
            (item) =>
              item.title.toLowerCase().includes(lower) ||
              (item.content && item.content.toLowerCase().includes(lower)) ||
              (item.member?.username && item.member.username.toLowerCase().includes(lower)),
          );
          return {
            items: matched,
            page: 1,
            hasMore: false,
            source: 'rss',
          };
        }
        */
        throw err;
      }
    },
  },
} as const;
