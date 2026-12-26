import type { Reply } from '@/api/types';

export type ReplyReaction = 'upvote' | 'chickenLeg';

/** Serialize reactions on one reply so rapid taps cannot submit a paid action twice. */
export async function runExclusiveReplyReaction(
  pending: Set<number>,
  replyId: number,
  action: () => Promise<void>,
): Promise<boolean> {
  if (pending.has(replyId)) return false;
  pending.add(replyId);
  try {
    await action();
    return true;
  } finally {
    pending.delete(replyId);
  }
}

/** Keep free likes and chicken legs separate, while preserving the legacy combined count. */
export function applyReplyReaction(
  reply: Reply,
  reaction: ReplyReaction,
  alreadyApplied: boolean,
  total: number,
): Reply {
  return {
    ...reply,
    thanked: true,
    isLiked: reaction === 'upvote' ? true : reply.isLiked,
    isChickenLegged: reaction === 'chickenLeg' ? true : reply.isChickenLegged,
    likeCount:
      reaction === 'upvote' && !alreadyApplied && reply.likeCount !== undefined
        ? reply.likeCount + 1
        : reply.likeCount,
    chickenLegCount:
      reaction === 'chickenLeg' && !alreadyApplied && reply.chickenLegCount !== undefined
        ? reply.chickenLegCount + 1
        : reply.chickenLegCount,
    thanks: total,
  };
}

/** Roll back reaction fields only; keep edits or other unrelated changes made meanwhile. */
export function restoreReplyReaction(current: Reply, previous: Reply): Reply {
  return {
    ...current,
    thanked: previous.thanked,
    isLiked: previous.isLiked,
    isChickenLegged: previous.isChickenLegged,
    likeCount: previous.likeCount,
    chickenLegCount: previous.chickenLegCount,
    thanks: previous.thanks,
  };
}
