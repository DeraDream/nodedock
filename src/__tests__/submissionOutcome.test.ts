import { NodeSeekApiError } from '@/api/client';
import {
  registerNodeSeekWebActionDriver,
  submitCommentViaWebView,
  submitNewDiscussionViaWebView,
  type WebActionBridgeResult,
} from '@/services/nodeseekWebActionBridge';
import { isUnconfirmedSubmission } from '@/utils/submissionOutcome';

jest.mock('@/utils/cookieBridge', () => ({
  ensureCookieHeaderInWebView: jest.fn(),
  getCachedNodeSeekCookieHeader: jest.fn(() => ''),
  syncWebViewCookies: jest.fn(async () => {}),
}));

afterEach(() => registerNodeSeekWebActionDriver(null));

describe('submission outcomes', () => {
  it.each(['submit_timeout', 'network_error'])(
    'treats %s as an unconfirmed reply',
    async (reason) => {
      const execute = jest.fn(async (): Promise<WebActionBridgeResult> => ({ ok: false, reason }));
      registerNodeSeekWebActionDriver({ isReady: () => true, prewarm: jest.fn(), execute });
      await expect(submitCommentViaWebView({ topicId: 42, content: 'test' })).rejects.toMatchObject(
        {
          code: 'NETWORK_ERROR',
        },
      );
      expect(execute).toHaveBeenCalledTimes(1);
    },
  );

  it('does not retry an unconfirmed new topic submission', async () => {
    const execute = jest.fn(async (): Promise<WebActionBridgeResult> => ({
      ok: false,
      reason: 'submit_timeout',
    }));
    registerNodeSeekWebActionDriver({ isReady: () => true, prewarm: jest.fn(), execute });
    await expect(
      submitNewDiscussionViaWebView({ title: 'test', content: 'test', category: 'daily' }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('does not retry a human verification challenge', async () => {
    const execute = jest.fn(async (): Promise<WebActionBridgeResult> => ({
      ok: false,
      reason: 'challenge_required',
    }));
    registerNodeSeekWebActionDriver({ isReady: () => true, prewarm: jest.fn(), execute });
    await expect(submitCommentViaWebView({ topicId: 42, content: 'test' })).rejects.toMatchObject({
      code: 'CHALLENGE_REQUIRED',
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('surfaces rate limiting without retrying the reply', async () => {
    const execute = jest.fn(async (): Promise<WebActionBridgeResult> => ({
      ok: false,
      statusCode: 429,
    }));
    registerNodeSeekWebActionDriver({ isReady: () => true, prewarm: jest.fn(), execute });
    await expect(submitCommentViaWebView({ topicId: 42, content: 'test' })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('does not mistake authentication or server rejection for a network ambiguity', () => {
    expect(isUnconfirmedSubmission(new NodeSeekApiError('offline', 0, 'NETWORK_ERROR'))).toBe(true);
    expect(isUnconfirmedSubmission(new NodeSeekApiError('login', 401, 'UNAUTHORIZED'))).toBe(false);
    expect(isUnconfirmedSubmission(new NodeSeekApiError('rejected', 400, 'API_ERROR'))).toBe(false);
  });
});
