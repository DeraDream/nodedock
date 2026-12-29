import { shouldLoadNewReplyTail } from '@/components/topic-detail/useNewReplyTail';

describe('new reply tail', () => {
  const previous = { topicId: 42, anchorPage: 1, page: 3 };
  const current = {
    topicId: 42,
    anchorPage: 1,
    last: { page: 3, hasMore: true },
    hasNextPage: true,
    error: null,
  };

  it('loads a newly added page after the previously loaded tail', () => {
    expect(shouldLoadNewReplyTail(previous, current)).toBe(true);
  });

  it('does not fetch after an error, page change, account navigation, or unchanged tail', () => {
    expect(shouldLoadNewReplyTail(previous, { ...current, error: new Error('offline') })).toBe(
      false,
    );
    expect(shouldLoadNewReplyTail(previous, { ...current, topicId: 43 })).toBe(false);
    expect(shouldLoadNewReplyTail(previous, { ...current, anchorPage: 2 })).toBe(false);
    expect(shouldLoadNewReplyTail(previous, { ...current, last: { page: 4, hasMore: true } })).toBe(
      false,
    );
    expect(
      shouldLoadNewReplyTail(previous, { ...current, last: { page: 3, hasMore: false } }),
    ).toBe(false);
    expect(shouldLoadNewReplyTail(previous, { ...current, hasNextPage: false })).toBe(false);
  });
});
