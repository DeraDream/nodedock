import {
  buildLocalFallbackHotList,
  decodeHotListResponse,
  fetchRemoteHotList,
  resetHotListCacheForTests,
} from '@/api/hotList';
import type { TopicSummary } from '@/api/types';

describe('hotList', () => {
  beforeEach(() => {
    resetHotListCacheForTests();
  });

  it('decodes remote hot list entries, maps categories/avatars, skips malformed items, and filters lottery posts', () => {
    const raw = {
      updated_at: 1797494742,
      posts: [
        {
          post: {
            id: 1136212,
            title: 'vmiss换三网优化线路了',
            author: 'hardy777',
            author_id: 47551,
            post_timestamp: 1797491722,
            views: 1742,
            comments: 44,
            summary: '我就知道你可以的啊小V！！！',
            category: 'review',
          },
          score: 341.05,
        },
        // Malformed entry without id -> skipped without failing whole list
        {
          post: {
            title: '缺ID异常条目',
          },
          score: 200,
        },
        // Lottery post -> filtered out by default
        {
          post: {
            id: 1136999,
            title: '【抽奖】回复抽 10 个鸡腿福利',
            author: 'lucky',
            author_id: 100,
            comments: 500,
            views: 3000,
            category: 'daily',
          },
          score: 9999,
        },
      ],
    };

    const snapshot = decodeHotListResponse(raw, 'realtime');
    expect(snapshot.source).toBe('remote');
    expect(snapshot.updatedAt).toBe(1797494742);
    expect(snapshot.items).toHaveLength(1);
    expect(snapshot.items[0]).toMatchObject({
      id: 1136212,
      title: 'vmiss换三网优化线路了',
      replies: 44,
      views: 1742,
      hotScore: 341.05,
      summaryText: '我就知道你可以的啊小V！！！',
      node: { name: 'review', title: '测评' },
      member: {
        id: 47551,
        username: 'hardy777',
        avatar: 'https://www.nodeseek.com/avatar/47551.png',
      },
    });
  });

  it('fetches remote hot list strictly with credentials: omit (no cookies) and caches within TTL', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fakeFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          updated_at: 1797494800,
          posts: [
            {
              post: {
                id: 1001,
                title: 'DMIT Pro 晚高峰实测',
                author: 'tester',
                author_id: 88,
                post_timestamp: 1797494000,
                views: 900,
                comments: 32,
                category: 'daily',
              },
              score: 520,
            },
          ],
        }),
      } as Response;
    }) as typeof fetch;

    const first = await fetchRemoteHotList('daily', { customFetch: fakeFetch });
    expect(first.items).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.bimg.eu.org/daily.json');
    expect(calls[0]?.init?.credentials).toBe('omit');
    expect(calls[0]?.init?.headers).toEqual({ Accept: 'application/json' });

    // Second call within TTL hits memory cache without another network request
    const second = await fetchRemoteHotList('daily', { customFetch: fakeFetch });
    expect(second.items[0]?.id).toBe(1001);
    expect(calls).toHaveLength(1);
  });

  it('penalizes >48h old bumped posts and filters pinned/lottery topics in local fallback', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const candidates: TopicSummary[] = [
      {
        id: 1,
        title: '全站版规公告',
        replies: 999,
        views: 99999,
        created: nowSec - 3600,
        isPinned: true,
      },
      {
        id: 2,
        title: '半年前被顶起来的老水帖',
        replies: 80,
        views: 2000,
        created: nowSec - 90 * 24 * 3600,
      },
      {
        id: 3,
        title: '今天真正爆火的技术热帖',
        replies: 45,
        views: 1800,
        created: nowSec - 3 * 3600,
      },
    ];

    const fallback = buildLocalFallbackHotList(candidates, 'daily');
    expect(fallback.source).toBe('fallback');
    expect(fallback.items.map((x) => x.id)).toEqual([3, 2]);
  });
});
