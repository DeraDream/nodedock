import { useEffect } from 'react';

import {
  shouldFetchNextForEmptyFilteredList,
  type FilteredListPagingState,
} from '@/utils/topicListFilter';

/**
 * 列表被过滤成空、但还有下一页时自动加载下一页（例如第一页全是置顶帖）。
 * 每次加载完成后若仍为空且还有下一页，会再触发一次，直到出现内容或没有更多页。
 */
export function useFillEmptyFilteredList(
  state: FilteredListPagingState,
  fetchNextPage: () => unknown,
): void {
  const shouldFetch = shouldFetchNextForEmptyFilteredList(state);
  useEffect(() => {
    if (shouldFetch) {
      void fetchNextPage();
    }
    // fetchNextPage 的引用变化不应重复触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldFetch]);
}
