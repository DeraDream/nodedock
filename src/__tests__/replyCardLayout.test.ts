import { getReplyCardEdges } from '@/utils/replyCardLayout';

describe('reply card boundaries', () => {
  it('keeps classic floors and trees unwrapped', () => {
    expect(getReplyCardEdges('classic')).toBeNull();
    expect(getReplyCardEdges('classic', { depth: 0, isTreeEnd: true })).toBeNull();
    expect(getReplyCardEdges('classic', { depth: 2, isTreeEnd: false })).toBeNull();
  });

  it('gives each flat or quoted floor a complete card', () => {
    expect(getReplyCardEdges('card')).toEqual({ top: true, bottom: true });
  });

  it('joins all descendants into their root card without internal gaps or corners', () => {
    const tree = [
      { depth: 0, isTreeEnd: false },
      { depth: 1, isTreeEnd: false },
      { depth: 2, isTreeEnd: false },
      { depth: 1, isTreeEnd: true },
      { depth: 0, isTreeEnd: true },
    ];
    expect(tree.map((row) => getReplyCardEdges('card', row))).toEqual([
      { top: true, bottom: false },
      { top: false, bottom: false },
      { top: false, bottom: false },
      { top: false, bottom: true },
      { top: true, bottom: true },
    ]);
  });

  it('closes a collapsed root and a collapsed last child correctly', () => {
    expect(getReplyCardEdges('card', { depth: 0, isTreeEnd: true })).toEqual({
      top: true,
      bottom: true,
    });
    expect(getReplyCardEdges('card', { depth: 1, isTreeEnd: true })).toEqual({
      top: false,
      bottom: true,
    });
  });
});
