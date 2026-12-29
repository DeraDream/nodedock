import { NodeSeekApiError } from '@/api/client';
import { canRecoverFailedQuery } from '@/utils/networkRecoveryPolicy';

describe('network recovery policy', () => {
  it.each([
    new NodeSeekApiError('login', 401, 'UNAUTHORIZED'),
    new NodeSeekApiError('challenge', 403, 'CHALLENGE_REQUIRED'),
    new NodeSeekApiError('rate limit', 429, 'RATE_LIMITED'),
    new NodeSeekApiError('forbidden', 403, 'API_ERROR'),
  ])('does not retry errors that require action or backoff: %s', (error) => {
    expect(canRecoverFailedQuery(error)).toBe(false);
  });

  it('allows transient network and server failures to recover', () => {
    expect(canRecoverFailedQuery(new NodeSeekApiError('offline', 0, 'NETWORK_ERROR'))).toBe(true);
    expect(canRecoverFailedQuery(new NodeSeekApiError('server', 503, 'API_ERROR'))).toBe(true);
    expect(canRecoverFailedQuery(new Error('temporary'))).toBe(true);
  });
});
