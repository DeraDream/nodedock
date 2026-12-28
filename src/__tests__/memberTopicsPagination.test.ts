import type { MemberRepliesResult, PaginatedResult, TopicSummary } from '@/api/types';
import {
  memberReplyIdentity,
  nextMemberRepliesPage,
  nextMemberTopicsPage,
  shouldAutoLoadMemberTopics,
} from '@/utils/memberTopicsPagination';

function page(number: number, ids: number[], hasMore = true): PaginatedResult<TopicSummary> {
  return {
    page: number,
    hasMore,
    source: 'web',
    items: ids.map((id) => ({ id }) as TopicSummary),
  };
}

describe('member topics pagination', () => {
  it('automatically requests the next page at the list end, including after page 1', () => {
    const ready = {
      hasMore: true,
      isLoading: false,
      isRefetching: false,
      isFetchingNextPage: false,
      isResolvingCount: false,
      hasNextPageError: false,
    };
    expect(shouldAutoLoadMemberTopics(ready)).toBe(true);
    expect(shouldAutoLoadMemberTopics({ ...ready, isFetchingNextPage: true })).toBe(false);
    expect(shouldAutoLoadMemberTopics({ ...ready, isResolvingCount: true })).toBe(false);
    expect(shouldAutoLoadMemberTopics({ ...ready, hasNextPageError: true })).toBe(false);
    expect(shouldAutoLoadMemberTopics({ ...ready, hasMore: false })).toBe(false);
  });

  it('loads beyond a short first page and stops at an empty page', () => {
    const first = page(1, [1, 2, 3]);
    const second = page(2, [4]);
    const last = page(3, [], false);
    expect(nextMemberTopicsPage(first, [first])).toBe(2);
    expect(nextMemberTopicsPage(second, [first, second])).toBe(3);
    expect(nextMemberTopicsPage(last, [first, second, last])).toBeUndefined();
  });

  it('uses the website page count: 179 topics at 15 per page gives 12 pages', () => {
    const page11 = page(11, [1]);
    const page12 = page(12, [2]);
    expect(nextMemberTopicsPage(page11, [page11], 179)).toBe(12);
    expect(nextMemberTopicsPage(page12, [page11, page12], 179)).toBeUndefined();
  });

  it('uses nPost even for an older cached page whose hasMore flag is wrong', () => {
    const cached = page(
      1,
      Array.from({ length: 15 }, (_, i) => i + 1),
      false,
    );
    expect(nextMemberTopicsPage(cached, [cached], 179)).toBe(2);
    expect(nextMemberTopicsPage(cached, [cached], 15)).toBeUndefined();
    expect(nextMemberTopicsPage(cached, [cached], undefined)).toBe(2);
  });

  it('falls back to another page if the metadata is smaller than the returned item count', () => {
    const first = page(1, [1, 2, 3]);
    expect(nextMemberTopicsPage(first, [first], 0)).toBe(2);
    expect(nextMemberTopicsPage(first, [first], 1)).toBe(2);
  });

  it('uses collectionCount=22 to stop on page 2, even with fewer than 15 items', () => {
    const first = page(
      1,
      Array.from({ length: 15 }, (_, i) => i + 1),
      false,
    );
    const second = page(
      2,
      Array.from({ length: 7 }, (_, i) => i + 16),
      true,
    );
    expect(nextMemberTopicsPage(first, [first], 22)).toBe(2);
    expect(nextMemberTopicsPage(second, [first, second], 22)).toBeUndefined();
  });

  it('uses nComment for reply pages and detects duplicates independent of page-local IDs', () => {
    const reply = (topicId: number, floor: number, id: string) => ({
      id,
      topicId,
      floor,
      topicTitle: 'topic',
      content: '',
      timeText: '',
    });
    const first: MemberRepliesResult = {
      page: 1,
      hasMore: false,
      isPrivate: false,
      items: [reply(1, 0, 'old_1'), reply(1, 2, 'old_2')],
    };
    const repeated: MemberRepliesResult = {
      page: 2,
      hasMore: true,
      isPrivate: false,
      items: [reply(1, 0, 'new_1'), reply(1, 2, 'new_2')],
    };
    expect(memberReplyIdentity(first.items[0])).toBe('1:0');
    expect(nextMemberRepliesPage(first, [first], 2442)).toBe(2);
    expect(nextMemberRepliesPage(repeated, [first, repeated], 2442)).toBeUndefined();
    const last: MemberRepliesResult = {
      page: 163,
      hasMore: true,
      isPrivate: false,
      items: [reply(2, 3, 'last')],
    };
    expect(nextMemberRepliesPage(last, [first, last], 2442)).toBeUndefined();
  });

  it('stops if the server repeats only previously returned topics', () => {
    const first = page(1, [1, 2]);
    const repeated = page(2, [1, 2]);
    expect(nextMemberTopicsPage(repeated, [first, repeated])).toBeUndefined();
    const overlap = page(2, [2, 3]);
    expect(nextMemberTopicsPage(overlap, [first, overlap])).toBe(3);
  });
});
