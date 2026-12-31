import type { PaginatedResult, Reply } from '@/api/types';
import {
  appendPrefetchedReplyPages,
  fetchReplyPageBatch,
  type ReplyPages,
} from '@/utils/replyTreePrefetchBatch';

const page = (number: number, hasMore = true): PaginatedResult<Reply> => ({
  page: number,
  hasMore,
  items: [],
  source: 'web',
});
const initial = (): ReplyPages => ({ pages: [page(1)], pageParams: [1] });

describe('reply tree concurrent batches', () => {
  it('starts both pages concurrently and preserves page order when they finish out of order', async () => {
    const pending = new Map<number, (value: PaginatedResult<Reply>) => void>();
    const controller = new AbortController();
    const request = fetchReplyPageBatch(
      [2, 3],
      controller,
      (number) => new Promise<PaginatedResult<Reply>>((resolve) => pending.set(number, resolve)),
    );
    expect([...pending.keys()]).toEqual([2, 3]);
    pending.get(3)!(page(3));
    pending.get(2)!(page(2));
    const baseline = initial();
    const merged = appendPrefetchedReplyPages(baseline, baseline, await request);
    expect(merged?.pages.map((item) => item.page)).toEqual([1, 2, 3]);
    expect(merged?.pageParams).toEqual([1, 2, 3]);
  });

  it('aborts the other page when one fails and preserves the original error', async () => {
    const controller = new AbortController();
    const rateLimit = new Error('429');
    let siblingAborted = false;
    const request = fetchReplyPageBatch([2, 3], controller, (number, signal) => {
      if (number === 2) return Promise.reject(rateLimit);
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          siblingAborted = true;
          reject(new Error('aborted'));
        });
      });
    });
    await expect(request).rejects.toBe(rateLimit);
    expect(siblingAborted).toBe(true);
  });

  it('does not append to data changed by refresh or pagination', () => {
    const baseline = initial();
    const refreshed = initial();
    expect(appendPrefetchedReplyPages(refreshed, baseline, [page(2)])).toBeUndefined();
    expect(refreshed.pages).toHaveLength(1);
  });

  it('never appends a clamped, missing, or post-terminal page', () => {
    const baseline = initial();
    expect(appendPrefetchedReplyPages(baseline, baseline, [page(3)])).toBeUndefined();
    const merged = appendPrefetchedReplyPages(baseline, baseline, [page(2, false), page(3)]);
    expect(merged?.pages.map((item) => item.page)).toEqual([1, 2]);
  });
});
