import {
  infiniteQueryOptions,
  noop,
  onlineManager,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';

import { topics } from '@/api/api';
import { QUERY_STALE_TIME } from '@/api/config';
import { queryKeys } from '@/api/queryKeys';
import type { TopicDetail, TopicSummary } from '@/api/types';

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

export function replyOptions(topicId: number, { isAuthenticated }: ReadScope) {
  return infiniteQueryOptions({
    queryKey: queryKeys.topicReplies(topicId, isAuthenticated),
    queryFn: ({ pageParam, signal }) => topics.replies(topicId, pageParam, signal),
    initialPageParam: 1,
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

export function feedOptions(feedKey: string, { isAuthenticated }: ReadScope) {
  return infiniteQueryOptions({
    queryKey: queryKeys.feed(feedKey, isAuthenticated),
    queryFn: ({ pageParam, signal }) => topics.feed(feedKey, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: QUERY_STALE_TIME.FEED,
  });
}
