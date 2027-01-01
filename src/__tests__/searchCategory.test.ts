import { queryKeys } from '@/api/queryKeys';
import {
  normalizeSearchCategory,
  parseSearchHistory,
  SEARCH_CATEGORIES,
} from '@/utils/searchCategory';

it('支持官网频道并验证无效频道', () => {
  expect(SEARCH_CATEGORIES.find((item) => item.key === 'info')?.label).toBe('情报');
  expect(normalizeSearchCategory('photo-share')).toBe('photo-share');
  expect(normalizeSearchCategory('unknown')).toBe('');
  expect(queryKeys.searchTopics('jps', 'sumup', 'info')).not.toEqual(
    queryKeys.searchTopics('jps', 'sumup', 'tech'),
  );
});

it('兼容旧历史并按关键词和频道区分', () => {
  expect(
    parseSearchHistory([
      'jps',
      { term: 'jps', category: 'info' },
      { term: 'jps', category: 'info' },
      { term: 'foo', category: 'unknown' },
      null,
    ]),
  ).toEqual([
    { term: 'jps', category: '' },
    { term: 'jps', category: 'info' },
    { term: 'foo', category: '' },
  ]);
});
