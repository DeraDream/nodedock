import { DEFAULT_API_HOST } from '@/api/config';
import { requestNodeSeekJson } from '@/api/client';
import { ensureCsrfToken } from '@/api/web';
import {
  fetchNodeSeekJsonViaWebView,
  isNodeSeekWebActionHostMounted,
} from '@/services/nodeseekWebActionBridge';

interface TransferResponse {
  success?: boolean;
  receiver_name?: string;
  message?: string;
  msg?: string;
}

async function postTransfer(
  path: string,
  body: object,
  uid: number,
  topicId?: number,
): Promise<TransferResponse> {
  const pagePath =
    topicId && Number.isSafeInteger(topicId) && topicId > 0
      ? `/post-${topicId}-1`
      : `/space/${uid}`;
  if (isNodeSeekWebActionHostMounted()) {
    return fetchNodeSeekJsonViaWebView<TransferResponse>({
      pagePath,
      apiPath: path,
      method: 'POST',
      body,
      reuseAnyNodeSeekPage: true,
    });
  }
  const csrf = await ensureCsrfToken(pagePath);
  return requestNodeSeekJson<TransferResponse>(path, {
    method: 'POST',
    refererPath: pagePath,
    csrfTokenOverride: csrf,
    body,
  });
}

export async function prepareStardustTransfer(uid: number, topicId?: number): Promise<string> {
  if (!Number.isSafeInteger(uid) || uid <= 0) throw new Error('收款人 UID 无效');
  const result = await postTransfer(
    '/api/stardust/payment-prepare',
    { receiver_id: uid, origin: DEFAULT_API_HOST },
    uid,
    topicId,
  );
  const name = typeof result?.receiver_name === 'string' ? result.receiver_name.trim() : '';
  if (result?.success !== true || !name)
    throw new Error(result?.message || result?.msg || '核验失败，请稍后重试');
  return name;
}

/** Only an explicit success or failure response is conclusive; exceptions and other responses are unknown. */
export async function sendStardustTransfer(
  uid: number,
  amount: number,
  topicId?: number,
): Promise<
  { status: 'success' } | { status: 'rejected'; message: string } | { status: 'unknown' }
> {
  if (!Number.isSafeInteger(uid) || uid <= 0 || !Number.isSafeInteger(amount) || amount <= 0)
    throw new Error('收款人或转账数量无效');
  const result = await postTransfer(
    '/api/stardust/send',
    { member_id: uid, diff: amount },
    uid,
    topicId,
  );
  if (result?.success === true) return { status: 'success' };
  if (result?.success === false)
    return { status: 'rejected', message: result.message || result.msg || '转账被拒绝' };
  return { status: 'unknown' };
}
