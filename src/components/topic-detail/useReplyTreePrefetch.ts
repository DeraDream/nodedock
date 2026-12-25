import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import {
  getReplyTreePrefetchProgress,
  REPLY_TREE_PREFETCH_DELAY_MS,
} from '@/utils/replyTreePrefetch';

interface ReplyTreePrefetchOptions {
  topicId: number;
  enabled: boolean;
  anchorPage: number;
  lastLoadedPage?: number;
  totalPages?: number;
  hasNextPage: boolean;
  isFetching: boolean;
  hasError: boolean;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
}

/** Use the existing infinite query/cache, with at most one sequential request at a time. */
export function useReplyTreePrefetch({
  topicId,
  enabled,
  anchorPage,
  lastLoadedPage,
  totalPages,
  hasNextPage,
  isFetching,
  hasError,
  fetchNextPage,
}: ReplyTreePrefetchOptions) {
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const progress =
    enabled && appActive && !hasError
      ? getReplyTreePrefetchProgress({ anchorPage, lastLoadedPage, totalPages, hasNextPage })
      : null;
  const pending = progress !== null;

  useEffect(() => {
    if (!pending || isFetching) return;
    // Leave a gap between requests. Changes of topic, mode, focus or query state cancel the timer.
    const timer = setTimeout(() => {
      // Sharing the query and cancelRefetch:false also deduplicates scroll/jump-triggered loads.
      void fetchNextPage({ cancelRefetch: false }).catch(() => {
        // The query exposes the error; stop prefetching until the user successfully retries.
      });
    }, REPLY_TREE_PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pending, isFetching, topicId, anchorPage, lastLoadedPage, totalPages, fetchNextPage]);

  return progress;
}
