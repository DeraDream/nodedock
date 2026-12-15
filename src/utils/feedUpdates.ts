import type { TopicSummary } from '@/api/types';

export interface FeedUpdateCount {
  newTopics: number;
  newReplies: number;
  total: number;
}

/**
 * 对比当前列表第一页和最新拉到的第一页：
 * - 新出现的主题计为「新帖」
 * - 回复数变多的主题计为「新回复」
 * 置顶帖不参与计数，避免置顶帖的回复变化反复触发提示。
 */
export function countFeedUpdates(
  current: readonly Pick<TopicSummary, 'id' | 'replies' | 'isPinned'>[],
  fresh: readonly Pick<TopicSummary, 'id' | 'replies' | 'isPinned'>[],
): FeedUpdateCount {
  const known = new Map<number, number>();
  for (const item of current) {
    known.set(item.id, item.replies ?? 0);
  }
  let newTopics = 0;
  let newReplies = 0;
  const seen = new Set<number>();
  for (const item of fresh) {
    if (item.isPinned || seen.has(item.id)) continue;
    seen.add(item.id);
    const prev = known.get(item.id);
    if (prev === undefined) {
      newTopics += 1;
    } else if ((item.replies ?? 0) > prev) {
      newReplies += 1;
    }
  }
  return { newTopics, newReplies, total: newTopics + newReplies };
}

export function formatFeedUpdateLabel(count: FeedUpdateCount): string {
  if (count.newTopics > 0 && count.newReplies > 0) {
    return `${count.newTopics} 个新帖 · ${count.newReplies} 个帖子有新回复`;
  }
  if (count.newTopics > 0) return `${count.newTopics} 个新帖`;
  return `${count.newReplies} 个帖子有新回复`;
}
