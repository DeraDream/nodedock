import type { InfiniteData } from '@tanstack/react-query';

import type { PaginatedResult, Reply } from '@/api/types';

export type ReplyPages = InfiniteData<PaginatedResult<Reply>, number>;

/** Append only consecutive pages; a clamped or last page ends the batch. */
export function appendPrefetchedReplyPages(
  current: ReplyPages,
  expected: ReplyPages,
  pages: readonly PaginatedResult<Reply>[],
): ReplyPages | undefined {
  if (current !== expected || current.pages.length === 0) return undefined;
  const result = [...current.pages];
  const pageParams = [...current.pageParams];
  for (const page of pages) {
    const last = result[result.length - 1];
    if (!last.hasMore || page.page !== last.page + 1) break;
    result.push(page);
    pageParams.push(page.page);
  }
  return result.length === current.pages.length
    ? undefined
    : { ...current, pages: result, pageParams };
}

/** Abort the sibling as soon as either page fails. */
export async function fetchReplyPageBatch<T>(
  pages: readonly number[],
  controller: AbortController,
  fetchPage: (page: number, signal: AbortSignal) => Promise<T>,
): Promise<T[]> {
  try {
    return await Promise.all(pages.map((page) => fetchPage(page, controller.signal)));
  } catch (error) {
    controller.abort();
    throw error;
  }
}
