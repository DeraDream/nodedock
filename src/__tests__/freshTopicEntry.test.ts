import { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/api/queryKeys';
import { prepareFreshTopicEntry } from '@/components/topic-detail/freshTopicEntry';

describe('fresh topic entry', () => {
  const clients: QueryClient[] = [];
  const createClient = () => {
    const client = new QueryClient();
    clients.push(client);
    return client;
  };
  afterEach(() => {
    for (const client of clients.splice(0)) client.clear();
  });
  it('cancels and clears the selected topic and all its cached reply pages before opening', async () => {
    const client = createClient();
    const detail = queryKeys.topic(42);
    const replies = queryKeys.topicReplies(42, true);
    const laterReplies = queryKeys.topicReplies(42, true, 3);
    const action = queryKeys.topicActionState(42);
    const other = queryKeys.topic(43);
    client.setQueryData(detail, { title: 'old' });
    client.setQueryData(replies, { pages: ['old'], pageParams: [1] });
    client.setQueryData(laterReplies, { pages: ['old'], pageParams: [3] });
    client.setQueryData(action, { liked: true });
    client.setQueryData(other, { title: 'unrelated' });
    let aborted = false;
    const pending = client
      .fetchQuery({
        queryKey: detail,
        staleTime: 0,
        queryFn: ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('aborted'));
            });
          }),
      })
      .catch(() => undefined);
    const invalidate = jest.fn(() => expect(aborted).toBe(true));
    expect(await prepareFreshTopicEntry(client, 42, invalidate)).toBe(true);
    await pending;
    expect(invalidate).toHaveBeenCalledWith(42);
    expect(client.getQueryData(detail)).toBeUndefined();
    expect(client.getQueryData(replies)).toBeUndefined();
    expect(client.getQueryData(laterReplies)).toBeUndefined();
    expect(client.getQueryData(action)).toBeUndefined();
    expect(client.getQueryData(other)).toEqual({ title: 'unrelated' });
  });

  it('refetches even when the same topic was just opened and remains fresh in React Query', async () => {
    const client = createClient();
    const invalidate = jest.fn();
    const fetchTopic = jest.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('updated');
    const options = { queryKey: queryKeys.topic(42), queryFn: fetchTopic, staleTime: 300_000 };
    await prepareFreshTopicEntry(client, 42, invalidate);
    expect(await client.fetchQuery(options)).toBe('first');
    await prepareFreshTopicEntry(client, 42, invalidate);
    expect(await client.fetchQuery(options)).toBe('updated');
    expect(fetchTopic).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('does not clear caches or start an entry after the screen closes', async () => {
    const client = createClient();
    client.setQueryData(queryKeys.topic(42), 'old');
    const invalidate = jest.fn();
    expect(await prepareFreshTopicEntry(client, 42, invalidate, () => false)).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.topic(42))).toBe('old');
  });
});
