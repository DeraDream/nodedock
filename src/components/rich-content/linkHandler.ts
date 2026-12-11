import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';

import { DEFAULT_API_HOST } from '@/api/config';
import { openExternalUrl } from '@/utils/externalLink';

function safeDecodeURIComponent(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function tryOpenNodeSeekPath(pathname: string, search = ''): boolean {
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
    pathname.match(/^\/post-(\d+)(?:-\d+)?(?:\/|$)/i) ??
    pathname.match(/^\/(?:post|t)\/(\d+)(?:\/|$)/i);
  if (topicMatch) {
    router.push({ pathname: '/topic/[id]', params: { id: topicMatch[1] } });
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

  // NodeSeek user space route: /space/31037 or /user/... or /member/...
  const memberMatch = pathname.match(/^\/(?:space|user|member|u)\/([^/?#]+)(?:\/|$)/i);
  if (memberMatch) {
    const username = safeDecodeURIComponent(memberMatch[1]);
    if (!username) return false;
    router.push({
      pathname: '/member/[username]',
      params: { username },
    });
    return true;
  }

  return false;
}

function tryOpenNodeSeekInternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    const qIdx = trimmed.indexOf('?');
    const pathname = qIdx >= 0 ? trimmed.slice(0, qIdx) : trimmed;
    const search = qIdx >= 0 ? trimmed.slice(qIdx) : '';
    return tryOpenNodeSeekPath(pathname.split('#')[0], search);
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

    return tryOpenNodeSeekPath(parsed.pathname, parsed.search);
  } catch {
    return false;
  }
}

export function openRichContentLink(url: string) {
  void Haptics.selectionAsync();
  const trimmed = url.trim();
  if (!trimmed) return;

  if (tryOpenNodeSeekInternalUrl(trimmed)) {
    return;
  }

  const resolvedUrl =
    trimmed.startsWith('/') && !trimmed.startsWith('//')
      ? `${DEFAULT_API_HOST}${trimmed}`
      : trimmed;
  void openExternalUrl(resolvedUrl);
}
