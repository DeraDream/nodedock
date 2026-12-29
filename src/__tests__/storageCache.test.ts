import { QueryClient } from '@tanstack/react-query';

import { estimateQueryCache, inspectAppStorage } from '@/utils/storageCache';
import { inspectNativeCacheDirectory } from '../../modules/cookie-bridge';

jest.mock('../../modules/cookie-bridge', () => ({ inspectNativeCacheDirectory: jest.fn() }));
jest.mock('@/utils/homeSnapshotCache', () => ({ clearHomeSnapshot: jest.fn() }));
jest.mock('@/utils/userListsSnapshotCache', () => ({ clearUserListsSnapshot: jest.fn() }));

describe('storage statistics', () => {
  const clients: QueryClient[] = [];
  const createClient = () => {
    const client = new QueryClient();
    clients.push(client);
    return client;
  };
  afterEach(() => {
    for (const client of clients.splice(0)) client.clear();
  });
  it('uses asynchronous native disk statistics and estimates the query cache', async () => {
    jest
      .mocked(inspectNativeCacheDirectory)
      .mockResolvedValue({ imageCacheBytes: 100, otherCacheBytes: 50 });
    const client = createClient();
    client.setQueryData(['topic'], { title: 'hello', replies: [1, 2] });
    const result = await inspectAppStorage(client);
    expect(result?.imageCacheBytes).toBe(100);
    expect(result?.otherCacheBytes).toBe(50);
    expect(result?.queryCacheCount).toBe(1);
    expect(result!.queryCacheBytes).toBeGreaterThan(0);
    expect(result?.clearableBytes).toBe(150 + result!.queryCacheBytes);
  });

  it('reports unavailable disk stats instead of incorrectly showing zero', async () => {
    jest.mocked(inspectNativeCacheDirectory).mockResolvedValue(null);
    expect(await inspectAppStorage(createClient())).toBeNull();
  });

  it('yields during large query estimates and handles cycles', async () => {
    const client = createClient();
    const cyclic: Record<string, unknown> = { rows: Array.from({ length: 2000 }, (_, i) => i) };
    cyclic.self = cyclic;
    client.setQueryData(['large'], cyclic);
    let finished = false;
    const resultPromise = estimateQueryCache(client).then((result) => {
      finished = true;
      return result;
    });
    expect(finished).toBe(false);
    const result = await resultPromise;
    expect(result.count).toBe(1);
    expect(result.bytes).toBeGreaterThan(0);
  });
});
