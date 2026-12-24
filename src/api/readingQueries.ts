import {
  infiniteQueryOptions,
  noop,
  onlineManager,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';

import { nodes, topics } from '@/api/api';
import { QUERY_STALE_TIME } from '@/api/config';
import { queryKeys } from '@/api/queryKeys';
import type { NodeSummary, TopicDetail, TopicSummary } from '@/api/types';
import { getFeedSortMode, type NodeSortMode } from '@/store/nodeSortPrefs';

export interface ReadScope {
  isAuthenticated: boolean;
  accountKey: string;
}

export function topicOptions(
  client: QueryClient,
  topicId: number,
  { accountKey }: ReadScope,
) {
  return queryOptions({
    queryKey: queryKeys.topic(topicId),
    queryFn: ({ signal }): Promise<TopicDetail> => topics.get(topicId, signal),
    placeholderData: (_previousData) =>
      client.getQueryData<TopicDetail>(queryKeys.topicPreview(topicId, accountKey)),
    staleTime: QUERY_STALE_TIME.TOPIC_DETAIL,
  });
}

export function replyOptions(
  topicId: number,
  { isAuthenticated }: ReadScope,
  anchorPage = 1,
) {
  const safeAnchorPage = Math.max(1, Math.floor(anchorPage));
  return infiniteQueryOptions({
    queryKey: queryKeys.topicReplies(topicId, isAuthenticated, safeAnchorPage),
    queryFn: ({ pageParam, signal }) => topics.replies(topicId, pageParam, signal),
    initialPageParam: safeAnchorPage,
    getPreviousPageParam: (firstPage) =>
      firstPage.page > 1 ? firstPage.page - 1 : undefined,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: QUERY_STALE_TIME.REPLIES,
  });
}

// 只在确认打开主题时调用。摘要单独存放，不能让详情查询误判正文和附言已经加载。
export function prefetchTopic(
  client: QueryClient,
  topic: TopicSummary | number,
  scope: ReadScope,
) {
  const id = typeof topic === 'number' ? topic : topic.id;
  if (!Number.isSafeInteger(id) || id <= 0) return;

  const detail = topicOptions(client, id, scope);
  if (typeof topic !== 'number' && !client.getQueryData(detail.queryKey)) {
    client.setQueryData(queryKeys.topicPreview(id, scope.accountKey), topic);
  }
  if (!onlineManager.isOnline()) return;
  void client.query(detail).catch(noop);

  // 已有多页时交给详情页处理刷新，避免预取重拉所有页或截断已有回复。
  const replies = replyOptions(id, scope);
  if (!client.getQueryData(replies.queryKey)) {
    void client.infiniteQuery({ ...replies, pages: 1 }).catch(noop);
  }
}

export function feedOptions(
  feedKey: string,
  { isAuthenticated }: ReadScope,
  sortBy: NodeSortMode = getFeedSortMode(feedKey),
) {
  return infiniteQueryOptions({
    queryKey: queryKeys.feed(feedKey, isAuthenticated, sortBy),
    queryFn: ({ pageParam, signal }) => topics.feed(feedKey, pageParam, signal, sortBy),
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
