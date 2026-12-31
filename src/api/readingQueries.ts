import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';

import { nodes, topics } from '@/api/api';
import { QUERY_STALE_TIME } from '@/api/config';
import { queryKeys } from '@/api/queryKeys';
import { withReadRequestTimeout } from '@/api/readRequestTimeout';
import type { NodeSummary, TopicDetail } from '@/api/types';
import { getFeedSortMode, type NodeSortMode } from '@/store/nodeSortPrefs';

export interface ReadScope {
  isAuthenticated: boolean;
  accountKey: string;
}

export function topicOptions(client: QueryClient, topicId: number, { accountKey }: ReadScope) {
  return queryOptions({
    queryKey: queryKeys.topic(topicId),
    queryFn: ({ signal }): Promise<TopicDetail> =>
      withReadRequestTimeout((s) => topics.get(topicId, s), signal),
    networkMode: 'always',
    retry: false,
    refetchOnReconnect: true,
    placeholderData: (_previousData) =>
      client.getQueryData<TopicDetail>(queryKeys.topicPreview(topicId, accountKey)),
    staleTime: QUERY_STALE_TIME.TOPIC_DETAIL,
  });
}

export function replyOptions(topicId: number, { isAuthenticated }: ReadScope, anchorPage = 1) {
  const safeAnchorPage = Math.max(1, Math.floor(anchorPage));
  return infiniteQueryOptions({
    queryKey: queryKeys.topicReplies(topicId, isAuthenticated, safeAnchorPage),
    queryFn: ({ pageParam, signal }) =>
      withReadRequestTimeout((s) => topics.replies(topicId, pageParam, s), signal),
    networkMode: 'always',
    retry: false,
    refetchOnReconnect: true,
    initialPageParam: safeAnchorPage,
    getPreviousPageParam: (firstPage) => (firstPage.page > 1 ? firstPage.page - 1 : undefined),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: QUERY_STALE_TIME.REPLIES,
  });
}

export function feedOptions(
  feedKey: string,
  { isAuthenticated }: ReadScope,
  sortBy: NodeSortMode = getFeedSortMode(feedKey),
) {
  return infiniteQueryOptions({
    queryKey: queryKeys.feed(feedKey, isAuthenticated, sortBy),
    queryFn: ({ pageParam, signal }) =>
      withReadRequestTimeout((s) => topics.feed(feedKey, pageParam, s, sortBy), signal),
    networkMode: 'always',
    retry: false,
    refetchOnReconnect: true,
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: QUERY_STALE_TIME.FEED,
  });
}

export function nodeDetailOptions(
  client: QueryClient,
  node: NodeSummary | string,
  options?: { hasWebSession?: boolean },
) {
  const name = typeof node === 'string' ? node : node.name;
  return queryOptions({
    queryKey: queryKeys.node(name),
    queryFn: () => nodes.get(name),
    initialData: () => {
      if (typeof node !== 'string') return node;
      const lower = name.toLowerCase();
      const matches = (item: NodeSummary) => item.name.toLowerCase() === lower;
      return (
        client.getQueryData<NodeSummary[]>(queryKeys.allNodes())?.find(matches) ??
        (options?.hasWebSession
          ? client.getQueryData<NodeSummary[]>(queryKeys.favoriteNodes())?.find(matches)
          : undefined)
      );
    },
    // 列表摘要可立即展示标题/图标，但不能阻止首次请求完整版块详情。
    initialDataUpdatedAt: 0,
    staleTime: QUERY_STALE_TIME.NODE,
  });
}
