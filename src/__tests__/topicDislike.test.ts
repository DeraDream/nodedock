import type { TopicDetail } from '@/api/types';
import { applyTopicDislike } from '@/utils/topicDislike';

const topic = { id: 1, dislikeCount: 3, isDisliked: false } as TopicDetail;

it('uses the server count when present and otherwise increments once', () => {
  expect(applyTopicDislike(topic, 9)).toMatchObject({ isDisliked: true, dislikeCount: 9 });
  expect(applyTopicDislike(topic, 0)).toMatchObject({ isDisliked: true, dislikeCount: 0 });
  const updated = applyTopicDislike(topic);
  expect(updated).toMatchObject({ isDisliked: true, dislikeCount: 4 });
  expect(applyTopicDislike(updated)).toMatchObject({ isDisliked: true, dislikeCount: 4 });
});
