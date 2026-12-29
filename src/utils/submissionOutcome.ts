import { NodeSeekApiError } from '@/api/client';

/** A lost response cannot prove that a write was rejected by the server. */
export function isUnconfirmedSubmission(error: unknown): boolean {
  return error instanceof NodeSeekApiError && error.code === 'NETWORK_ERROR';
}
