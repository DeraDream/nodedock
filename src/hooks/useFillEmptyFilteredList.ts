import { useCallback, useEffect, useRef, useState } from 'react';

import {
  EMPTY_FILL_FETCH_SPACING_MS,
  EMPTY_FILL_MAX_AUTO_FETCHES,
  planEmptyFill,
  type FilteredListPagingState,
} from '@/utils/topicListFilter';

export interface FillEmptyFilteredListResult {
  /** 已自动加载到上限仍然为空，等待用户点「继续加载」。 */
  capped: boolean;
  /** 用户手动继续：再放行一轮自动加载（同样有上限和间隔）。 */
  resume: () => void;
}

/**
 * 列表被过滤成空、但还有下一页时自动加载下一页（例如第一页全是置顶帖）。
 * 最多连续自动加载 EMPTY_FILL_MAX_AUTO_FETCHES 页，两次请求至少间隔 EMPTY_FILL_FETCH_SPACING_MS；
 * 到上限后返回 capped，由界面显示「继续加载」。
 */
export function useFillEmptyFilteredList(
  state: FilteredListPagingState & { pageCount: number },
  fetchNextPage: () => unknown,
): FillEmptyFilteredListResult {
  const [extraAllowance, setExtraAllowance] = useState(0);
  const lastFetchAtRef = useRef(0);
  const fetchRef = useRef(fetchNextPage);
  useEffect(() => {
    fetchRef.current = fetchNextPage;
  }, [fetchNextPage]);

  const step = planEmptyFill({ ...state, extraAllowance });

  useEffect(() => {
    if (step !== 'fetch') return;
    const elapsed = Date.now() - lastFetchAtRef.current;
    const delay = Math.max(0, EMPTY_FILL_FETCH_SPACING_MS - elapsed);
    const timer = setTimeout(() => {
      lastFetchAtRef.current = Date.now();
      void fetchRef.current();
    }, delay);
    return () => clearTimeout(timer);
    // 每加载完一页 pageCount 会变，借此在仍为空时安排下一次
  }, [step, state.pageCount]);

  const resume = useCallback(() => {
    setExtraAllowance((n) => n + EMPTY_FILL_MAX_AUTO_FETCHES);
  }, []);

  return { capped: step === 'capped', resume };
}
