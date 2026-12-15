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

/** 过滤成空时最多自动连续加载的页数，超过后由用户手动继续。 */
export const EMPTY_FILL_MAX_AUTO_FETCHES = 5;
/** 两次自动加载之间的最小间隔。 */
export const EMPTY_FILL_FETCH_SPACING_MS = 700;

export type EmptyFillStep = 'idle' | 'fetch' | 'capped';

/**
 * 过滤成空时的下一步：不需要加载（idle）、继续加载（fetch）、
 * 或已达自动加载上限（capped，等用户点「继续加载」）。
 * 列表为空说明已加载的每一页都被过滤光了，所以「自动加载过的页数」= 已加载页数 − 1。
 * extraAllowance 是用户每次点「继续加载」后额外放行的页数。
 * 防止过滤规则过宽（每页都被过滤空）时一页接一页地请求。
 */
export function planEmptyFill(
  state: FilteredListPagingState & {
    pageCount: number;
    extraAllowance?: number;
    maxAutoFetches?: number;
  },
): EmptyFillStep {
  if (!shouldFetchNextForEmptyFilteredList(state)) return 'idle';
  const max = (state.maxAutoFetches ?? EMPTY_FILL_MAX_AUTO_FETCHES) + (state.extraAllowance ?? 0);
  const autoFetched = Math.max(0, state.pageCount - 1);
  return autoFetched >= max ? 'capped' : 'fetch';
}
