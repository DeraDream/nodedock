import { filterTopicList, shouldFetchNextForEmptyFilteredList } from '@/utils/topicListFilter';

const none = {
  isTopicHidden: () => false,
  isUserBlocked: () => false,
  isTitleBlocked: () => false,
};

const items = [
  { id: 1, title: '置顶公告', isPinned: true, member: { username: 'admin' } },
  { id: 2, title: '普通帖', isPinned: false, member: { username: 'alice' } },
  { id: 3, title: '没有 isPinned 字段', member: { username: 'bob' } },
  { id: 2, title: '普通帖（重复）', isPinned: false, member: { username: 'alice' } },
  { id: 4, title: '另一个置顶', isPinned: true, member: { username: 'carol' } },
];

describe('filterTopicList 对置顶帖的处理', () => {
  it('默认（未传）和开启时保留置顶帖', () => {
    expect(filterTopicList(items, none).map((t) => t.id)).toEqual([1, 2, 3, 4]);
    expect(filterTopicList(items, { ...none, showPinnedTopics: true }).map((t) => t.id)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('关闭时去掉 isPinned 为 true 的主题，保留其他', () => {
    expect(filterTopicList(items, { ...none, showPinnedTopics: false }).map((t) => t.id)).toEqual([
      2, 3,
    ]);
  });

  it('关闭时仍执行去重、隐藏主题、屏蔽用户和标题屏蔽', () => {
    const result = filterTopicList(items, {
      showPinnedTopics: false,
      isTopicHidden: (id) => id === 3,
      isUserBlocked: () => false,
      isTitleBlocked: () => false,
    });
    expect(result.map((t) => t.id)).toEqual([2]);

    const blocked = filterTopicList(items, {
      showPinnedTopics: false,
      isTopicHidden: () => false,
      isUserBlocked: (name) => name === 'alice',
      isTitleBlocked: () => false,
    });
    expect(blocked.map((t) => t.id)).toEqual([3]);
  });

  it('开启时置顶帖也可以被标题屏蔽规则过滤', () => {
    const result = filterTopicList(items, {
      ...none,
      showPinnedTopics: true,
      isTitleBlocked: (title) => Boolean(title?.includes('公告')),
    });
    expect(result.map((t) => t.id)).toEqual([2, 3, 4]);
  });
});

describe('shouldFetchNextForEmptyFilteredList', () => {
  const base = {
    visibleCount: 0,
    loadedCount: 30,
    hasNextPage: true,
    isFetching: false,
    hasError: false,
  };

  it('过滤后为空且还有下一页时继续加载', () => {
    expect(shouldFetchNextForEmptyFilteredList(base)).toBe(true);
  });

  it('有可见内容、没有下一页、正在请求、出错或尚未加载时不触发', () => {
    expect(shouldFetchNextForEmptyFilteredList({ ...base, visibleCount: 1 })).toBe(false);
    expect(shouldFetchNextForEmptyFilteredList({ ...base, hasNextPage: false })).toBe(false);
    expect(shouldFetchNextForEmptyFilteredList({ ...base, isFetching: true })).toBe(false);
    expect(shouldFetchNextForEmptyFilteredList({ ...base, hasError: true })).toBe(false);
    expect(shouldFetchNextForEmptyFilteredList({ ...base, loadedCount: 0 })).toBe(false);
  });
});
