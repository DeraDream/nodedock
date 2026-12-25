import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';

import { topics } from '@/api/api';
import { feedOptions } from '@/api/readingQueries';
import { getFeedSortMode, type NodeSortPrefsMap } from '@/store/nodeSortPrefs';
import { getHomeListAction, performHomeListAction } from '@/utils/homeListAction';

jest.mock('@/api/api', () => ({
  nodes: {},
  topics: {
    feed: jest.fn(async () => ({ items: [], page: 1, hasMore: false, source: 'web' })),
  },
}));

describe('home floating list action', () => {
  it('shows refresh at the top, including overscroll and small offset noise', () => {
    for (const offset of [-100, 0, 1, 12]) {
      expect(getHomeListAction(offset)).toBe('refresh');
    }
  });

  it('shows back-to-top after scrolling down', () => {
    expect(getHomeListAction(13)).toBe('scrollToTop');
    expect(getHomeListAction(2000)).toBe('scrollToTop');
  });

  it('scrolls to the top without refreshing when the list is down', () => {
    const scrollToTop = jest.fn();
    const refresh = jest.fn();
    expect(performHomeListAction(500, { scrollToTop, refresh })).toBe('scrollToTop');
    expect(scrollToTop).toHaveBeenCalledWith(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('normalizes the top offset and refreshes only on the second tap', () => {
    const scrollToTop = jest.fn();
    const refresh = jest.fn();
    performHomeListAction(500, { scrollToTop, refresh });
    performHomeListAction(0, { scrollToTop, refresh });
    expect(scrollToTop.mock.calls).toEqual([[true], [false]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['latest', {}, 'replyTime'],
    ['hot', {}, 'postTime'],
    ['node:trade', { trade: 'postTime' }, 'postTime'],
    ['node:review', { trade: 'postTime' }, 'replyTime'],
    ['node:dev', { dev: 'postTime' }, 'postTime'],
  ] as const)(
    'refreshes %s with its own existing sort preset',
    async (feedKey, prefs, expectedSort) => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
      const options = feedOptions(
        feedKey,
        { isAuthenticated: true, accountKey: 'test' },
        getFeedSortMode(feedKey, prefs as NodeSortPrefsMap),
      );
      const observer = new InfiniteQueryObserver(client, { ...options, enabled: false });
      await observer.refetch();
      jest.mocked(topics.feed).mockClear();
      let pending: Promise<unknown> | undefined;
      performHomeListAction(0, {
        scrollToTop: jest.fn(),
        // Same as FeedTabPanel: refresh the current observer, never construct a default-feed query.
        refresh: () => {
          pending = observer.refetch();
        },
      });
      await pending;
      expect(topics.feed).toHaveBeenCalledTimes(1);
      expect(topics.feed).toHaveBeenCalledWith(feedKey, 1, expect.any(AbortSignal), expectedSort);
      observer.destroy();
      client.clear();
    },
  );
});
