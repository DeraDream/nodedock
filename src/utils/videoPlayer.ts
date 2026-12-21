import { WEB_USER_AGENT } from '@/api/client';
import {
  canPresentNativeVideoPlayer,
  getCachedNodeSeekCookieHeader,
  presentNativeVideoPlayer,
} from '@/utils/cookieBridge';
import { openExternalUrl } from '@/utils/externalLink';

const DIRECT_VIDEO_EXT_REGEX = /\.(?:mp4|mov|m4v|m3u8)(?:$|[?#])/i;

/**
 * 判断 URL 是否为可直接通过系统 AVPlayer 流式播放的视频直链。
 */
export function isDirectPlayableVideoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return DIRECT_VIDEO_EXT_REGEX.test(parsed.pathname);
  } catch {
    return DIRECT_VIDEO_EXT_REGEX.test(trimmed);
  }
}

/**
 * 打开视频直链：iOS 优先调起系统原生 `AVPlayerViewController`（支持进度条、全屏、倍速与画中画），
 * 其他平台或原生播放失败时回退至浏览器打开。
 */
export async function openNativeOrFallbackVideo(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!trimmed) return;

  if (canPresentNativeVideoPlayer()) {
    try {
      const opened = await presentNativeVideoPlayer({
        url: trimmed,
        userAgent: WEB_USER_AGENT,
        cookieHeader: getCachedNodeSeekCookieHeader() || null,
      });
      if (opened) return;
    } catch {
      // 原生播放器异常时回退至浏览器
    }
  }

  await openExternalUrl(trimmed);
}
