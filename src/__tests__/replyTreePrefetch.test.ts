import { getReplyTreePrefetchProgress, REPLY_TREE_PREFETCH_PAGES } from '@/utils/replyTreePrefetch';

describe('reply tree prefetch budget', () => {
  it('waits for the first page instead of issuing its own initial request', () => {
    expect(getReplyTreePrefetchProgress({ anchorPage: 1, hasNextPage: true })).toBeNull();
  });

  it('counts the first page toward a 20-page budget', () => {
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 1,
        lastLoadedPage: 1,
        totalPages: 86,
        hasNextPage: true,
      }),
    ).toEqual({ loadedPages: 1, targetPages: 20 });
  });

  it('requests only 19 additional pages, even when the topic has many more', () => {
    let page = 1;
    let requests = 0;
    while (
      getReplyTreePrefetchProgress({
        anchorPage: 1,
        lastLoadedPage: page,
        totalPages: 1000,
        hasNextPage: true,
      })
    ) {
      page += 1;
      requests += 1;
    }
    expect(page).toBe(REPLY_TREE_PREFETCH_PAGES);
    expect(requests).toBe(19);
  });

  it('uses existing cached pages and never reopens a completed budget', () => {
    expect(
      getReplyTreePrefetchProgress({ anchorPage: 1, lastLoadedPage: 12, hasNextPage: true }),
    ).toEqual({ loadedPages: 12, targetPages: 20 });
    for (const lastLoadedPage of [20, 21, 100]) {
      expect(
        getReplyTreePrefetchProgress({ anchorPage: 1, lastLoadedPage, hasNextPage: true }),
      ).toBeNull();
    }
  });

  it('targets the end of a short topic and removes progress at completion', () => {
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 1,
        lastLoadedPage: 3,
        totalPages: 5,
        hasNextPage: true,
      }),
    ).toEqual({ loadedPages: 3, targetPages: 5 });
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 1,
        lastLoadedPage: 5,
        totalPages: 5,
        hasNextPage: false,
      }),
    ).toBeNull();
  });

  it('stops at the API end even if the total is unknown or stale', () => {
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 1,
        lastLoadedPage: 3,
        totalPages: 100,
        hasNextPage: false,
      }),
    ).toBeNull();
    expect(
      getReplyTreePrefetchProgress({ anchorPage: 1, lastLoadedPage: 1, hasNextPage: false }),
    ).toBeNull();
  });

  it('prefetches from a deep-linked page rather than fetching from page one', () => {
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 50,
        lastLoadedPage: 50,
        totalPages: 100,
        hasNextPage: true,
      }),
    ).toEqual({ loadedPages: 1, targetPages: 20 });
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 50,
        lastLoadedPage: 69,
        totalPages: 100,
        hasNextPage: true,
      }),
    ).toBeNull();
    expect(
      getReplyTreePrefetchProgress({
        anchorPage: 98,
        lastLoadedPage: 98,
        totalPages: 100,
        hasNextPage: true,
      }),
    ).toEqual({ loadedPages: 1, targetPages: 3 });
  });
});
