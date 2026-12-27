import type { TopicDetail } from '@/api/types';

/** Apply the server count when provided; otherwise increment only on the first successful action. */
export function applyTopicDislike(topic: TopicDetail, current?: number): TopicDetail {
  return {
    ...topic,
    isDisliked: true,
    dislikeCount:
      current ?? (topic.isDisliked ? topic.dislikeCount : (topic.dislikeCount ?? 0) + 1),
  };
}
