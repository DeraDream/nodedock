import { router } from 'expo-router';

import { clearWebGetMicroCache, WEB_USER_AGENT } from '@/api/client';
import {
  canPresentNativeStardustPayment,
  presentNativeStardustPayment,
  syncWebViewCookies,
} from '@/utils/cookieBridge';
import { buildStardustTopicPostUrl, type StardustReceipt } from '@/utils/stardustMarker';

export interface OpenStardustPaymentOptions {
  topicId?: number;
  floor?: number;
  commentsPerPage?: number;
  cookieHeader?: string | null;
}

/**
 * 打开星辰收款 / 互动确认台：
 * - iOS 优先弹出原生父子窗口 WKWebView（保留官网要求的原帖 opener 关系，确认转账后自动关闭并回调刷新）；
 * - 其他平台或原生弹窗不可用时回退至内置浏览器。
 */
export async function openStardustPaymentFlow(
  receipt: StardustReceipt,
  options: OpenStardustPaymentOptions = {},
): Promise<boolean> {
  const postUrl = buildStardustTopicPostUrl(
    options.topicId,
    options.floor,
    options.commentsPerPage,
  );

  if (canPresentNativeStardustPayment()) {
    try {
      const completed = await presentNativeStardustPayment({
        postUrl: postUrl ?? '',
        paymentUrl: receipt.paymentUrl,
        memberId: receipt.memberId,
        refId: receipt.refId,
        userAgent: WEB_USER_AGENT,
        cookieHeader: options.cookieHeader ?? null,
      });
      await syncWebViewCookies('nodeseek.com');
      clearWebGetMicroCache();
      return completed;
    } catch {
      // 原生弹窗异常时退回内置网页
    }
  }

  router.push({
    pathname: '/in-app-browser',
    params: { url: postUrl ?? receipt.paymentUrl },
  });
  return false;
}
