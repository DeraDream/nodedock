import { NodeSeekApiError } from '@/api/client';

/** Do not automatically retry errors requiring user action or server backoff. */
export function canRecoverFailedQuery(error: unknown): boolean {
  if (error instanceof NodeSeekApiError) {
    if (
      error.code === 'UNAUTHORIZED' ||
      error.code === 'RATE_LIMITED' ||
      error.code === 'CHALLENGE_REQUIRED' ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 429
    ) {
      return false;
    }
  }
  return true;
}
