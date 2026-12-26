import type { Reply } from '@/api/types';

/** Keep actual pinned copies separate but merge server-promoted hot duplicates by comment ID. */
export function mergeReplyPages(replies: readonly Reply[]): Reply[] {
  const result: Reply[] = [];
  const positions = new Map<string, number>();
  for (const reply of replies) {
    const key = `${reply.isPinnedCopy ? 'pin' : 'reply'}:${reply.id}`;
    const existingIndex = positions.get(key);
    if (existingIndex === undefined) {
      positions.set(key, result.length);
      result.push(reply);
      continue;
    }
    if (reply.isPinnedCopy) continue;
    const previous = result[existingIndex];
    // Prefer the ordinary copy's details once it exists, retaining the hot badge.
    if (previous.isHot && !reply.isHot) result[existingIndex] = { ...reply, isHot: true };
    else if (!previous.isHot && reply.isHot) result[existingIndex] = { ...previous, isHot: true };
  }
  return result;
}
