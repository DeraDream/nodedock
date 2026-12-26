import type { Reply } from '@/api';

/** Reverse real floors only; pinned copies are presentation duplicates, not new floors. */
export function orderReplyRows<T extends { reply: Reply }>(
  rows: readonly T[],
  reverse: boolean,
): T[] {
  if (!reverse) return [...rows];
  return rows.filter((row) => !row.reply.isPinnedCopy).reverse();
}
