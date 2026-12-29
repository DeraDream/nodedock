import { useEffect, useRef } from 'react';

interface ReplyPage {
  page: number;
  hasMore: boolean;
}

export function shouldLoadNewReplyTail(
  previous: { topicId: number; anchorPage: number; page: number },
  current: {
    topicId: number;
    anchorPage: number;
    last?: ReplyPage;
    hasNextPage: boolean;
    error: unknown;
  },
): boolean {
  return (
    previous.topicId === current.topicId &&
    previous.anchorPage === current.anchorPage &&
    !current.error &&
    current.last?.page === previous.page &&
    current.last.hasMore &&
    current.hasNextPage
  );
}

/** If new replies create a page after a previously loaded tail, load that page too. */
export function useNewReplyTail({
  topicId,
  anchorPage,
  pages,
  isRefetching,
  isFetching,
  hasNextPage,
  error,
  fetchNextPage,
}: {
  topicId: number;
  anchorPage: number;
  pages: readonly ReplyPage[] | undefined;
  isRefetching: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  error: unknown;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
}): void {
  const tail = useRef<{ topicId: number; anchorPage: number; page: number } | null>(null);

  useEffect(() => {
    const last = pages?.[pages.length - 1];
    if (
      tail.current &&
      (tail.current.topicId !== topicId || tail.current.anchorPage !== anchorPage)
    ) {
      tail.current = null;
    }
    if (isRefetching) {
      if (!tail.current && last && !last.hasMore) {
        tail.current = { topicId, anchorPage, page: last.page };
      }
      return;
    }
    const previous = tail.current;
    if (!previous || isFetching) return;
    tail.current = null;
    if (shouldLoadNewReplyTail(previous, { topicId, anchorPage, last, hasNextPage, error })) {
      void fetchNextPage({ cancelRefetch: false }).catch(() => {});
    }
  }, [topicId, anchorPage, pages, isRefetching, isFetching, hasNextPage, error, fetchNextPage]);
}
