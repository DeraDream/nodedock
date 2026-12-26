import type { Reply } from '@/api/types';
import { mergeReplyPages } from '@/utils/mergeReplyPages';

const hot = {
  id: 22,
  floor: 22,
  content: 'hot',
  created: 1,
  isHot: true,
  chickenLegCount: 1,
  isChickenLegged: false,
  member: { username: 'op' },
} as Reply;
const regular = {
  ...hot,
  content: 'regular',
  isHot: false,
  chickenLegCount: 2,
  isChickenLegged: true,
};

test('merge duplicates by comment id while retaining hot state and ordinary reply details', () => {
  expect(mergeReplyPages([hot, regular])).toEqual([{ ...regular, isHot: true }]);
  expect(mergeReplyPages([regular, hot])).toEqual([{ ...regular, isHot: true }]);
  expect(mergeReplyPages([hot])).toEqual([hot]);
});

test('genuine pinned copies remain separate from their actual floor', () => {
  const pinned = { ...hot, isPinnedCopy: true };
  expect(mergeReplyPages([pinned, pinned, regular])).toEqual([pinned, regular]);
});
