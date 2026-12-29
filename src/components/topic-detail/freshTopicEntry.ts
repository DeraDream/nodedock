import type { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/api/queryKeys';

// Topic and action query keys are shared across accounts. Never display cached
// content until this client has associated it with the current account scope.
const cacheOwners = new WeakMap<QueryClient, Map<number, string>>();

export function canShowCachedTopic(client: QueryClient, topicId: number, scope: string): boolean {
  return cacheOwners.get(client)?.get(topicId) === scope;
}

export interface TopicEntryRefreshBaseline {
  topicId: number;
  anchorPage: number;
  scope: string;
  detailUpdates: number;
  replyUpdates: number;
}

export function getTopicEntryRefreshBaseline(
  client: QueryClient,
  topicId: number,
  anchorPage: number,
  scope: string,
  isAuthenticated: boolean,
): TopicEntryRefreshBaseline {
  return {
    topicId,
    anchorPage,
    scope,
    detailUpdates: client.getQueryState(queryKeys.topic(topicId))?.dataUpdateCount ?? 0,
    replyUpdates:
      client.getQueryState(queryKeys.topicReplies(topicId, isAuthenticated, anchorPage))
        ?.dataUpdateCount ?? 0,
  };
}

/** A cached page must never settle an incoming floor link before both requests succeed. */
export function hasFreshTopicEntry(
  client: QueryClient,
  baseline: TopicEntryRefreshBaseline | null,
  topicId: number,
  scope: string,
  isAuthenticated: boolean,
): boolean {
  if (!baseline || baseline.topicId !== topicId || baseline.scope !== scope) return false;
  const detail = client.getQueryState(queryKeys.topic(topicId));
  const replies = client.getQueryState(
    queryKeys.topicReplies(topicId, isAuthenticated, baseline.anchorPage),
  );
  return Boolean(
    detail &&
    replies &&
    detail.status === 'success' &&
    replies.status === 'success' &&
    detail.dataUpdateCount > baseline.detailUpdates &&
    replies.dataUpdateCount > baseline.replyUpdates,
  );
}

/** Force a fresh request while retaining same-account data for immediate display. */
export async function prepareFreshTopicEntry(
  client: QueryClient,
  topicId: number,
  scope: string,
  invalidatePostPageCache: (topicId: number) => void,
  isCurrent: () => boolean = () => true,
): Promise<boolean> {
  const detailKey = queryKeys.topic(topicId);
  const repliesKey = [...queryKeys.topics(), topicId, 'replies'];
  const actionKey = queryKeys.topicActionState(topicId);
  await Promise.all([
    client.cancelQueries({ queryKey: detailKey, exact: true }),
    client.cancelQueries({ queryKey: repliesKey }),
    client.cancelQueries({ queryKey: actionKey, exact: true }),
  ]);
  if (!isCurrent()) return false;

  if (!canShowCachedTopic(client, topicId, scope)) {
    for (const query of client.getQueryCache().findAll({ queryKey: detailKey, exact: true }))
      query.reset();
    for (const query of client.getQueryCache().findAll({ queryKey: repliesKey })) query.reset();
    for (const query of client.getQueryCache().findAll({ queryKey: actionKey, exact: true }))
      query.reset();
  }

  invalidatePostPageCache(topicId);
  await Promise.all([
    client.invalidateQueries({ queryKey: detailKey, exact: true, refetchType: 'none' }),
    client.invalidateQueries({ queryKey: repliesKey, refetchType: 'none' }),
    client.invalidateQueries({ queryKey: actionKey, exact: true, refetchType: 'none' }),
  ]);
  if (!isCurrent()) return false;
  let owners = cacheOwners.get(client);
  if (!owners) {
    owners = new Map();
    cacheOwners.set(client, owners);
  }
  owners.delete(topicId);
  owners.set(topicId, scope);
  if (owners.size > 600) {
    const oldest = owners.keys().next().value;
    if (oldest !== undefined) owners.delete(oldest);
  }
  return true;
}
