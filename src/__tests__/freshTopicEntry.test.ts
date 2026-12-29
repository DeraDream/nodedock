import { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/api/queryKeys';
import {
  canShowCachedTopic,
  getTopicEntryRefreshBaseline,
  hasFreshTopicEntry,
  prepareFreshTopicEntry,
} from '@/components/topic-detail/freshTopicEntry';

const scope = 'user:alice:true';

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

  it('preserves same-account cached topic, pages and action state while marking them stale', async () => {
    const client = createClient();
    const invalidate = jest.fn();
    await prepareFreshTopicEntry(client, 42, scope, invalidate);
    const detail = queryKeys.topic(42);
    const replies = queryKeys.topicReplies(42, true);
    const laterReplies = queryKeys.topicReplies(42, true, 3);
    const action = queryKeys.topicActionState(42);
    const other = queryKeys.topic(43);
    const oldTopic = { title: 'old' };
    const oldReplies = { pages: ['old'], pageParams: [1] };
    client.setQueryData(detail, oldTopic);
    client.setQueryData(replies, oldReplies);
    client.setQueryData(laterReplies, { pages: ['page 3'], pageParams: [3] });
    client.setQueryData(action, { liked: true });
    client.setQueryData(other, { title: 'unrelated' });

    expect(await prepareFreshTopicEntry(client, 42, scope, invalidate)).toBe(true);
    expect(canShowCachedTopic(client, 42, scope)).toBe(true);
    expect(client.getQueryData(detail)).toBe(oldTopic);
    expect(client.getQueryData(replies)).toBe(oldReplies);
    expect(client.getQueryData(laterReplies)).toEqual({ pages: ['page 3'], pageParams: [3] });
    expect(client.getQueryData(action)).toEqual({ liked: true });
    expect(client.getQueryState(detail)?.isInvalidated).toBe(true);
    expect(client.getQueryState(replies)?.isInvalidated).toBe(true);
    expect(client.getQueryState(laterReplies)?.isInvalidated).toBe(true);
    expect(client.getQueryState(action)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('forces a fresh request and structurally shares unchanged reply data', async () => {
    const client = createClient();
    const invalidate = jest.fn();
    const key = queryKeys.topic(42);
    const old = { title: 'old', author: { id: 1 }, stats: { likes: 1 } };
    const fetchTopic = jest
      .fn()
      .mockResolvedValueOnce(old)
      .mockResolvedValueOnce({
        title: 'edited',
        author: { id: 1 },
        stats: { likes: 2 },
      });
    const options = { queryKey: key, queryFn: fetchTopic, staleTime: 300_000 };
    await prepareFreshTopicEntry(client, 42, scope, invalidate);
    await client.fetchQuery(options);
    const cached = client.getQueryData<typeof old>(key)!;
    await prepareFreshTopicEntry(client, 42, scope, invalidate);
    expect(client.getQueryData(key)).toBe(cached);
    await client.fetchQuery(options);
    const fresh = client.getQueryData<typeof old>(key)!;
    expect(fresh.title).toBe('edited');
    expect(fresh.stats.likes).toBe(2);
    expect(fresh.author).toBe(cached.author);
    expect(fetchTopic).toHaveBeenCalledTimes(2);
  });

  it('refreshes cached reply pages without losing unchanged floors or new replies', async () => {
    const client = createClient();
    const key = queryKeys.topicReplies(42, true);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    const pages = [
      { page: 1, hasMore: true, items: [{ id: 1, content: 'unchanged', likes: 1 }] },
      { page: 2, hasMore: false, items: [{ id: 2, content: 'old', likes: 1 }] },
    ];
    const fetchPage = jest.fn(async ({ pageParam }: { pageParam: number }) => pages[pageParam - 1]);
    const options = {
      queryKey: key,
      queryFn: fetchPage,
      initialPageParam: 1,
      getNextPageParam: (last: (typeof pages)[number]) =>
        last.hasMore ? last.page + 1 : undefined,
      staleTime: 300_000,
    };
    await client.fetchInfiniteQuery(options);
    await client.fetchInfiniteQuery({ ...options, pages: 2, staleTime: 0 });
    const before = client.getQueryData<{ pages: typeof pages }>(key)!;
    pages[1] = {
      page: 2,
      hasMore: false,
      items: [
        { id: 2, content: 'edited', likes: 2 },
        { id: 3, content: 'new', likes: 0 },
      ],
    };
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    expect(client.getQueryData(key)).toBe(before);
    await client.fetchInfiniteQuery(options);
    const fresh = client.getQueryData<{ pages: typeof pages }>(key)!;
    expect(fresh.pages[0].items[0]).toBe(before.pages[0].items[0]);
    expect(fresh.pages[1].items).toEqual([
      { id: 2, content: 'edited', likes: 2 },
      { id: 3, content: 'new', likes: 0 },
    ]);
  });

  it('waits for fresh topic and target-page replies before allowing a message floor jump', async () => {
    const client = createClient();
    const topicKey = queryKeys.topic(42);
    const targetKey = queryKeys.topicReplies(42, true, 3);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(topicKey, { totalPages: 2 });
    client.setQueryData(targetKey, { pages: [{ page: 3, items: [] }], pageParams: [3] });
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    const baseline = getTopicEntryRefreshBaseline(client, 42, 3, scope, true);
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    client.setQueryData(topicKey, { totalPages: 3 });
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    client.setQueryData(queryKeys.topicReplies(42, true, 1), { pages: [], pageParams: [] });
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    client.setQueryData(targetKey, {
      pages: [{ page: 3, items: [{ id: 123, floor: 30 }] }],
      pageParams: [3],
    });
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(true);
    expect(hasFreshTopicEntry(client, baseline, 42, 'user:bob:true', true)).toBe(false);
  });

  it('keeps the cached floor visible while delayed fresh requests complete', async () => {
    const client = createClient();
    const topicKey = queryKeys.topic(42);
    const replyKey = queryKeys.topicReplies(42, true, 3);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(topicKey, { title: 'old' });
    client.setQueryData(replyKey, { pages: [{ page: 3, items: [] }], pageParams: [3] });
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    const baseline = getTopicEntryRefreshBaseline(client, 42, 3, scope, true);
    let finishTopic!: (value: { title: string }) => void;
    let finishReplies!: (value: {
      pages: { page: number; items: { floor: number }[] }[];
      pageParams: number[];
    }) => void;
    const topicRequest = client.fetchQuery({
      queryKey: topicKey,
      queryFn: () =>
        new Promise<{ title: string }>((resolve) => {
          finishTopic = resolve;
        }),
    });
    const repliesRequest = client.fetchQuery({
      queryKey: replyKey,
      queryFn: () =>
        new Promise<{
          pages: { page: number; items: { floor: number }[] }[];
          pageParams: number[];
        }>((resolve) => {
          finishReplies = resolve;
        }),
    });
    expect(client.getQueryData(topicKey)).toEqual({ title: 'old' });
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    finishTopic({ title: 'new' });
    await topicRequest;
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    finishReplies({ pages: [{ page: 3, items: [{ floor: 30 }] }], pageParams: [3] });
    await repliesRequest;
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(true);
  });

  it('does not allow a cached target page to masquerade as fresh after a failed request', async () => {
    const client = createClient();
    const key = queryKeys.topicReplies(42, true);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(queryKeys.topic(42), { title: 'old' });
    client.setQueryData(key, { pages: [], pageParams: [] });
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    const baseline = getTopicEntryRefreshBaseline(client, 42, 1, scope, true);
    client.setQueryData(queryKeys.topic(42), { title: 'new' });
    await expect(
      client.fetchQuery({
        queryKey: key,
        queryFn: async () => {
          throw new Error('offline');
        },
        retry: false,
      }),
    ).rejects.toThrow('offline');
    expect(hasFreshTopicEntry(client, baseline, 42, scope, true)).toBe(false);
    expect(client.getQueryData(key)).toEqual({ pages: [], pageParams: [] });
  });

  it('keeps cached content when a forced request fails', async () => {
    const client = createClient();
    const key = queryKeys.topic(42);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(key, { title: 'cached' });
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    await expect(
      client.fetchQuery({
        queryKey: key,
        queryFn: async () => {
          throw new Error('offline');
        },
        retry: false,
      }),
    ).rejects.toThrow('offline');
    expect(client.getQueryData(key)).toEqual({ title: 'cached' });
  });

  it('cancels an old in-flight request before starting the new entry', async () => {
    const client = createClient();
    const key = queryKeys.topic(42);
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(key, { title: 'cached' });
    let aborted = false;
    const oldRequest = client
      .fetchQuery({
        queryKey: key,
        staleTime: 0,
        queryFn: ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('cancelled'));
            });
          }),
      })
      .catch(() => undefined);
    const invalidate = jest.fn(() => expect(aborted).toBe(true));
    await prepareFreshTopicEntry(client, 42, scope, invalidate);
    await oldRequest;
    expect(client.getQueryData(key)).toEqual({ title: 'cached' });
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('does not expose the previous account cached topic, replies or action state', async () => {
    const client = createClient();
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(queryKeys.topic(42), { title: 'private' });
    client.setQueryData(queryKeys.topicReplies(42, true), { pages: ['private'], pageParams: [1] });
    client.setQueryData(queryKeys.topicActionState(42), { isCollected: true });
    const otherScope = 'user:bob:true';
    expect(canShowCachedTopic(client, 42, otherScope)).toBe(false);
    await prepareFreshTopicEntry(client, 42, otherScope, jest.fn());
    expect(client.getQueryData(queryKeys.topic(42))).toBeUndefined();
    expect(client.getQueryData(queryKeys.topicReplies(42, true))).toBeUndefined();
    expect(client.getQueryData(queryKeys.topicActionState(42))).toBeUndefined();
    expect(canShowCachedTopic(client, 42, otherScope)).toBe(true);
  });

  it('does not clear caches or start an entry after the screen closes', async () => {
    const client = createClient();
    await prepareFreshTopicEntry(client, 42, scope, jest.fn());
    client.setQueryData(queryKeys.topic(42), 'old');
    const invalidate = jest.fn();
    expect(await prepareFreshTopicEntry(client, 42, scope, invalidate, () => false)).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.topic(42))).toBe('old');
  });
});
