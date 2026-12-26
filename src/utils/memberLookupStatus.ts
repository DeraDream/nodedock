import { NodeSeekApiError } from '@/api/client';

export type MemberLookupErrorStatus = 'login' | 'rateLimit' | 'network' | 'error';

export function memberLookupErrorStatus(error: unknown): MemberLookupErrorStatus {
  if (error instanceof NodeSeekApiError) {
    if (error.code === 'CHALLENGE_REQUIRED') return 'error';
    if (error.code === 'UNAUTHORIZED' || error.status === 401) return 'login';
    if (error.code === 'RATE_LIMITED' || error.status === 429) return 'rateLimit';
    if (error.code === 'NETWORK_ERROR') return 'network';
  }
  return 'error';
}
