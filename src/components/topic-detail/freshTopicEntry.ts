import type { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/api/queryKeys';

/** Cancel old requests before dropping caches, so an old response cannot repopulate them. */
export async function prepareFreshTopicEntry(
  client: QueryClient,
  topicId: number,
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
  invalidatePostPageCache(topicId);
  for (const query of client.getQueryCache().findAll({ queryKey: detailKey, exact: true }))
    query.reset();
  for (const query of client.getQueryCache().findAll({ queryKey: repliesKey })) query.reset();
  for (const query of client.getQueryCache().findAll({ queryKey: actionKey, exact: true }))
    query.reset();
  return true;
}
