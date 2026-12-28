import type {
  MemberRepliesResult,
  MemberReplyItem,
  PaginatedResult,
  TopicSummary,
} from '@/api/types';

export const MEMBER_TOPICS_PER_PAGE = 15;

export function shouldAutoLoadMemberTopics(input: {
  hasMore: boolean;
  isLoading: boolean;
  isRefetching: boolean;
  isFetchingNextPage: boolean;
  isResolvingCount: boolean;
  hasNextPageError: boolean;
}): boolean {
  return (
    input.hasMore &&
    !input.isLoading &&
    !input.isRefetching &&
    !input.isFetchingNextPage &&
    !input.isResolvingCount &&
    !input.hasNextPageError
  );
}

/** Follow NodeSeek's nPost / 15 paging; missing counts fall back to empty-page detection. */
export function nextMemberTopicsPage(
  lastPage: PaginatedResult<TopicSummary>,
  allPages: PaginatedResult<TopicSummary>[],
  totalTopics?: number,
): number | undefined {
  return nextMemberListPage(lastPage, allPages, totalTopics, (item) => item.id);
}

export function nextMemberRepliesPage(
  lastPage: MemberRepliesResult,
  allPages: MemberRepliesResult[],
  totalReplies?: number,
): number | undefined {
  return nextMemberListPage(lastPage, allPages, totalReplies, memberReplyIdentity);
}

export function memberReplyIdentity(item: MemberReplyItem): string {
  return typeof item.floor === 'number' && Number.isFinite(item.floor)
    ? `${item.topicId}:${item.floor}`
    : item.id;
}

function nextMemberListPage<T>(
  lastPage: { items: T[]; page: number },
  allPages: { items: T[]; page: number }[],
  total: number | undefined,
  getId: (item: T) => string | number,
): number | undefined {
  if (lastPage.items.length === 0) return undefined;
  const seen = new Set(allPages.slice(0, -1).flatMap((page) => page.items.map(getId)));
  if (allPages.length > 1 && lastPage.items.every((item) => seen.has(getId(item))))
    return undefined;
  for (const item of lastPage.items) seen.add(getId(item));
  if (typeof total === 'number' && Number.isSafeInteger(total) && total >= seen.size) {
    const totalPages = Math.ceil(total / MEMBER_TOPICS_PER_PAGE);
    if (lastPage.page >= totalPages) return undefined;
  }
  return lastPage.page + 1;
}
