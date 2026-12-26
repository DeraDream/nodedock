import type { Reply } from '@/api';

/** Reverse real floors only; pinned copies are presentation duplicates, not new floors. */
export function orderReplyRows<T extends { reply: Reply; floor?: number }>(
  rows: readonly T[],
  reverse: boolean,
): T[] {
  if (!reverse) return [...rows];
  return rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !row.reply.isPinnedCopy)
    .sort(
      (a, b) =>
        (b.row.floor ?? b.row.reply.floor ?? b.index + 1) -
          (a.row.floor ?? a.row.reply.floor ?? a.index + 1) || a.index - b.index,
    )
    .map(({ row }) => row);
}
