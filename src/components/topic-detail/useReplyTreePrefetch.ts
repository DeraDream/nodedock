import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { topics } from '@/api/api';
import { queryKeys } from '@/api/queryKeys';
import { withReadRequestTimeout } from '@/api/readRequestTimeout';
import {
  getReplyTreePrefetchProgress,
  REPLY_TREE_PREFETCH_DELAY_MS,
  REPLY_TREE_PREFETCH_PAGES,
} from '@/utils/replyTreePrefetch';
import {
  appendPrefetchedReplyPages,
  fetchReplyPageBatch,
  type ReplyPages,
} from '@/utils/replyTreePrefetchBatch';

interface ReplyTreePrefetchOptions {
  topicId: number;
  accountKey: string;
  isAuthenticated: boolean;
  enabled: boolean;
  anchorPage: number;
  lastLoadedPage?: number;
  totalPages?: number;
  hasNextPage: boolean;
  isFetching: boolean;
  hasError: boolean;
}

/** Fetch up to two pages concurrently, but commit only to the unchanged active infinite query. */
export function useReplyTreePrefetch({
  topicId,
  accountKey,
  isAuthenticated,
  enabled,
  anchorPage,
  lastLoadedPage,
  totalPages,
  hasNextPage,
  isFetching,
  hasError,
}: ReplyTreePrefetchOptions) {
  const client = useQueryClient();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [failure, setFailure] = useState<{ scope: string; error: unknown } | null>(null);
  const [revision, setRevision] = useState(0);
  const scope = `${accountKey}:${isAuthenticated}:${topicId}:${anchorPage}`;
  const error = failure?.scope === scope ? failure.error : null;
  const retry = useCallback(() => {
    setFailure(null);
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const progress =
    enabled && appActive && !hasError && !error
      ? getReplyTreePrefetchProgress({ anchorPage, lastLoadedPage, totalPages, hasNextPage })
      : null;
  const pending = progress !== null;

  useEffect(() => {
    if (!pending || isFetching || lastLoadedPage === undefined) return;
    const controller = new AbortController();
    let active = true;
    const key = queryKeys.topicReplies(topicId, isAuthenticated, anchorPage);
    const timer = setTimeout(() => {
      const state = client.getQueryState<ReplyPages>(key);
      const baseline = state?.data;
      if (
        !baseline ||
        state.fetchStatus !== 'idle' ||
        state.isInvalidated ||
        state.status === 'error'
      )
        return;
      const last = baseline.pages[baseline.pages.length - 1];
      if (!last || !last.hasMore || last.page !== lastLoadedPage) return;
      const end = Math.min(
        anchorPage + REPLY_TREE_PREFETCH_PAGES - 1,
        totalPages && totalPages > 0 ? Math.floor(totalPages) : Infinity,
      );
      const pageNumbers = [last.page + 1];
      // Without a trustworthy total, do not speculate beyond a potentially final page.
      if (totalPages && totalPages > last.page + 1 && last.page + 2 <= end)
        pageNumbers.push(last.page + 2);
      void fetchReplyPageBatch(pageNumbers, controller, (page, signal) =>
        withReadRequestTimeout((s) => topics.replies(topicId, page, s), signal),
      )
        .then((pages) => {
          if (!active) return;
          const currentState = client.getQueryState<ReplyPages>(key);
          if (
            !currentState ||
            currentState.fetchStatus !== 'idle' ||
            currentState.isInvalidated ||
            currentState.status === 'error' ||
            currentState.data !== baseline ||
            currentState.dataUpdateCount !== state.dataUpdateCount
          ) {
            setRevision((value) => value + 1);
            return;
          }
          const merged = appendPrefetchedReplyPages(baseline, baseline, pages);
          if (!merged) {
            setFailure({ scope, error: new Error('评论分页已变化，请重试') });
            return;
          }
          client.setQueryData(key, merged);
        })
        .catch((err: unknown) => {
          if (active) setFailure({ scope, error: err });
        });
    }, REPLY_TREE_PREFETCH_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    client,
    pending,
    isFetching,
    topicId,
    accountKey,
    isAuthenticated,
    scope,
    anchorPage,
    lastLoadedPage,
    totalPages,
    revision,
  ]);

  return { progress, error: enabled ? error : null, retry };
}
