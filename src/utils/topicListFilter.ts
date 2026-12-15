import type { TopicSummary } from '@/api/types';

/** 列表过滤需要的判断函数，来自 ModerationProvider 和设备偏好。 */
export interface TopicListFilterRules {
  isTopicHidden: (id: number) => boolean;
  isUserBlocked: (username?: string | null) => boolean;
  isTitleBlocked: (title?: string | null) => boolean;
  /** 是否显示置顶帖；不传或为 true 时不过滤置顶帖。 */
  showPinnedTopics?: boolean;
}

type FilterableTopic = Pick<TopicSummary, 'id' | 'title' | 'isPinned'> & {
  member?: { username?: string } | null;
};

/**
 * 首页标签、节点列表共用的列表数据处理：按主题 ID 去重，再去掉隐藏的主题、屏蔽用户、
 * 标题屏蔽规则命中的主题；showPinnedTopics 为 false 时再去掉置顶帖。
 */
export function filterTopicList<T extends FilterableTopic>(
  items: readonly T[],
  rules: TopicListFilterRules,
): T[] {
  const hidePinned = rules.showPinnedTopics === false;
  const seen = new Set<number>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    if (item.isPinned && hidePinned) return false;
    if (rules.isTopicHidden(item.id)) return false;
    if (rules.isUserBlocked(item.member?.username)) return false;
    if (rules.isTitleBlocked(item.title)) return false;
    seen.add(item.id);
    return true;
  });
}

export interface FilteredListPagingState {
  /** 过滤后当前可见的条数。 */
  visibleCount: number;
  /** 已加载的原始条数（未过滤、未去重）。 */
  loadedCount: number;
  hasNextPage: boolean;
  isFetching: boolean;
  hasError: boolean;
}

/**
 * 过滤后列表为空（比如第一页全是置顶帖），但后面还有页时，应继续加载下一页，
 * 而不是显示「暂无主题」。正在请求或出错时不触发。
 */
export function shouldFetchNextForEmptyFilteredList(state: FilteredListPagingState): boolean {
  return (
    state.visibleCount === 0 &&
    state.loadedCount > 0 &&
    state.hasNextPage &&
    !state.isFetching &&
    !state.hasError
  );
}
