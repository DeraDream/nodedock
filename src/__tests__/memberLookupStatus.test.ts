import { NodeSeekApiError } from '@/api/client';
import { memberLookupErrorStatus } from '@/utils/memberLookupStatus';

describe('member lookup errors', () => {
  it('distinguishes authentication, rate limiting and network failures', () => {
    expect(memberLookupErrorStatus(new NodeSeekApiError('login', 401, 'UNAUTHORIZED'))).toBe(
      'login',
    );
    expect(memberLookupErrorStatus(new NodeSeekApiError('limit', 429, 'RATE_LIMITED'))).toBe(
      'rateLimit',
    );
    expect(memberLookupErrorStatus(new NodeSeekApiError('network', 0, 'NETWORK_ERROR'))).toBe(
      'network',
    );
    expect(
      memberLookupErrorStatus(new NodeSeekApiError('challenge', 403, 'CHALLENGE_REQUIRED')),
    ).toBe('error');
    expect(memberLookupErrorStatus(new Error('unknown'))).toBe('error');
  });
});
