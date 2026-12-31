import type { TopicSummary } from '@/api/types';
import { addReadLater, sanitizeReadLater } from '@/store/readLater';
import { fillSavedTopicMember } from '@/utils/savedTopicMember';

jest.mock('@/store/AuthProvider', () => ({ useAuth: () => ({ accountKey: 'test' }) }));

const topic = (id?: number, username = 'Blinker'): TopicSummary => ({
  id: 123,
  title: '帖子',
  replies: 0,
  created: 0,
  member: { username, id },
});

test('稍后阅读保存并恢复作者 UID，重新保存时不会丢失', () => {
  const saved = addReadLater([], topic(44153), 100);
  expect(sanitizeReadLater(JSON.parse(JSON.stringify(saved)))[0].member?.id).toBe(44153);
  expect(addReadLater(saved, topic(), 200)[0].member?.id).toBe(44153);
});

test('已有帖子详情补全缺失 UID，但不覆盖已有 UID 或不同作者', () => {
  const saved = { ...topic(), viewedAt: 100 };
  expect(fillSavedTopicMember(saved, topic(44153, 'blinker'))).toMatchObject({
    member: { id: 44153 },
    viewedAt: 100,
  });
  expect(fillSavedTopicMember(saved, topic(7, 'other'))).toBe(saved);
  const withId = { ...topic(8), viewedAt: 100 };
  expect(fillSavedTopicMember(withId, topic(44153))).toBe(withId);
  expect(fillSavedTopicMember(saved, { ...topic(44153), id: 456 })).toBe(saved);
});
