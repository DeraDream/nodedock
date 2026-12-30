import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';

import { fetchMemberProfileDetail } from '@/api/account';
import { DEFAULT_API_HOST } from '@/api/config';
import { openMemberQuickCard } from '@/components/MemberQuickCardModal';
import type { TopicLinkContextValue } from '@/components/rich-content/TopicLinkContext';
import { openExternalUrl } from '@/utils/externalLink';
import { parseStardustReceiptUrl } from '@/utils/stardustMarker';
import { openStardustPaymentFlow } from '@/utils/stardustPayment';
import { toastError } from '@/utils/toast';
import { isDirectPlayableVideoUrl, openNativeOrFallbackVideo } from '@/utils/videoPlayer';

function safeDecodeURIComponent(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function parseHashFloor(hash = ''): string | undefined {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!/^\d{1,6}$/.test(cleaned)) return undefined;
  const floor = Number(cleaned);
  return String(floor);
}

function tryOpenNodeSeekPath(
  pathname: string,
  search = '',
  hash = '',
  topicContext?: TopicLinkContextValue | null,
): boolean {
  // 网页私信使用 hash 路由，参数位于 # 之后而不是 URL 的 search 中。
  if (/^\/notification\/?$/i.test(pathname)) {
    const match = /^#\/message\?(.*)$/i.exec(hash);
    if (match) {
      const params = new URLSearchParams(match[1]);
      const uid = params.get('to');
      if (params.get('mode') === 'talk' && uid && /^\d+$/.test(uid)) {
        const id = Number(uid);
        if (Number.isSafeInteger(id) && id > 0) {
          router.push({ pathname: '/message/[uid]', params: { uid: String(id) } });
          return true;
        }
      }
    }
  }

  // NodeSeek external jump redirect: /jump?to=https%3A%2F%2F...
  if (pathname === '/jump' && search) {
    const params = new URLSearchParams(search);
    const to = params.get('to');
    if (to) {
      void openExternalUrl(to);
      return true;
    }
  }

  // NodeSeek post route: /post-705039-1 or /post/705039 (plus legacy /t/123)
  const topicMatch =
    pathname.match(/^\/post-(\d+)(?:-(\d+))?(?:\/|$)/i) ??
    pathname.match(/^\/(?:post|t)\/(\d+)(?:\/|$)/i);
  if (topicMatch) {
    const hashFloor = parseHashFloor(hash);
    if (hashFloor && topicContext && Number(topicMatch[1]) === topicContext.topicId) {
      topicContext.jumpToFloor(Number(hashFloor));
      return true;
    }
    const pageNum = topicMatch[2] ? Number(topicMatch[2]) : undefined;
    const pageStartFloor =
      !hashFloor && pageNum && pageNum > 1 ? String((pageNum - 1) * 10 + 1) : undefined;
    const floor = hashFloor ?? pageStartFloor;
    const params: { id: string; floor?: string } = { id: topicMatch[1] };
    if (floor) params.floor = floor;
    router.push({ pathname: '/topic/[id]', params });
    return true;
  }

  // Management records use a hash-based page number, e.g. /ruling#/p-2.
  if (/^\/ruling\/?$/i.test(pathname)) {
    const match = /^#\/p-(\d+)\/?$/i.exec(hash);
    const page = match ? Number(match[1]) : 1;
    if (!Number.isSafeInteger(page) || page < 1 || page > 100) {
      toastError('管理记录仅支持第 1 至 100 页');
      return true;
    }
    router.push({ pathname: '/rulings', params: { page: String(page) } });
    return true;
  }

  // NodeSeek category route: /categories/tech (plus legacy /go/tech)
  const nodeMatch = pathname.match(/^\/(?:categories|go)\/([^/?#]+)(?:\/|$)/i);
  if (nodeMatch) {
    const nodeName = safeDecodeURIComponent(nodeMatch[1]);
    if (!nodeName) return false;
    router.push({ pathname: '/node/[name]', params: { name: nodeName } });
    return true;
  }

  if (pathname === '/award' || pathname.startsWith('/award/')) {
    router.push({ pathname: '/node/[name]', params: { name: 'award' } });
    return true;
  }

  // NodeSeek member lookup links use the username in the t query parameter.
  if (/^\/member\/?$/i.test(pathname)) {
    const username = new URLSearchParams(search).get('t')?.trim();
    if (username) {
      openMemberQuickCard({ username, verifyExists: true });
      return true;
    }
  }

  // NodeSeek user space route: /space/31037 or /user/... or /member/...
  const memberMatch = pathname.match(/^\/(?:space|user|member|u)\/([^/?#]+)(?:\/|$)/i);
  if (memberMatch) {
    const username = safeDecodeURIComponent(memberMatch[1]);
    if (!username) return false;
    if (/^\d+$/.test(username)) {
      const uid = Number(username);
      if (!Number.isSafeInteger(uid) || uid <= 0) return false;
      void fetchMemberProfileDetail(uid, { summaryOnly: true })
        .then((member) => openMemberQuickCard({ username: member.username, uid: member.uid }))
        .catch(() => toastError('读取用户资料失败，请稍后重试'));
    } else {
      openMemberQuickCard({ username, verifyExists: true });
    }
    return true;
  }

  return false;
}

function tryOpenNodeSeekInternalUrl(
  url: string,
  topicContext?: TopicLinkContextValue | null,
): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    const hashIdx = trimmed.indexOf('#');
    const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
    const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
    const qIdx = withoutHash.indexOf('?');
    const pathname = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
    const search = qIdx >= 0 ? withoutHash.slice(qIdx) : '';
    return tryOpenNodeSeekPath(pathname, search, hash, topicContext);
  }

  try {
    const parsed = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'nodeseek.com' && !host.endsWith('.nodeseek.com')) {
      return false;
    }

    return tryOpenNodeSeekPath(parsed.pathname, parsed.search, parsed.hash, topicContext);
  } catch {
    return false;
  }
}

export function openRichContentLink(url: string, topicContext?: TopicLinkContextValue | null) {
  void Haptics.selectionAsync();
  const trimmed = url.trim();
  if (!trimmed) return;

  if (/^nsapp:\/\/stardust-receive\b/i.test(trimmed)) {
    const receipt = parseStardustReceiptUrl(trimmed);
    if (receipt) {
      void openStardustPaymentFlow(receipt);
    }
    return;
  }

  if (tryOpenNodeSeekInternalUrl(trimmed, topicContext)) {
    return;
  }

  const resolvedUrl =
    trimmed.startsWith('/') && !trimmed.startsWith('//')
      ? `${DEFAULT_API_HOST}${trimmed}`
      : trimmed;

  if (isDirectPlayableVideoUrl(resolvedUrl)) {
    void openNativeOrFallbackVideo(resolvedUrl);
    return;
  }

  void openExternalUrl(resolvedUrl);
}
