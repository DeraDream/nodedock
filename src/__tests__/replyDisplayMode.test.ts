import type { Reply } from '@/api/types';
import { REPLY_MODE_OPTIONS, resolveReplyDisplayMode } from '@/utils/replyDisplayMode';
import { projectThreadQuotes } from '@/utils/replyQuotes';
import { buildReplyThreadRows } from '@/utils/replyThreading';

function reply(id: number, content: string): Reply {
  return { id, floor: id, created: id, content, member: { username: `user${id}` } };
}

function previews(replies: Reply[], collapsed = new Set<number>()) {
  const { rows, quotesMap } = buildReplyThreadRows(replies, 'User1', collapsed);
  return projectThreadQuotes(
    rows.map((threadRow) => ({ reply: threadRow.reply, floor: threadRow.floor, threadRow })),
    quotesMap,
    'User1',
  );
}

describe('回复样式', () => {
  it('仅提供平铺和树状，兼容旧引用偏好', () => {
    expect(REPLY_MODE_OPTIONS.map((option) => option.key)).toEqual(['flat', 'thread']);
    for (const saved of ['quote', '1', 'thread']) {
      expect(resolveReplyDisplayMode(saved)).toBe('thread');
    }
    for (const saved of ['flat', '0', null, 'unknown']) {
      expect(resolveReplyDisplayMode(saved)).toBe('flat');
    }
  });

  it('相邻父楼不重复引用，隔着其他分支时显示父楼', () => {
    const quotes = previews([
      reply(1, '第一楼'),
      reply(2, '@user1 #1 第一条分支'),
      reply(3, '@user2 #2 追问'),
      reply(4, '@user1 #1 第二条分支'),
    ]);
    expect([...quotes.keys()]).toEqual([4]);
    expect(quotes.get(4)).toMatchObject([{ floor: 1, listIndex: 0, isOp: true }]);
  });

  it('多用户引用按树状位置跳转，折叠后更新索引且不跳到隐藏楼层', () => {
    const replies = [
      reply(1, '第一楼'),
      reply(2, '第二楼'),
      reply(3, '@user1 #1 第一楼的回复'),
      reply(4, '@user2 #2 顺便问 @user3 #3 和 @user1 #1'),
      reply(5, '也请 @user2 #2 看看'),
    ];
    // 顺序为 1, 3, 2, 4, 5，不能用接口返回的原始下标。
    const quotes = previews(replies);
    expect(quotes.get(4)).toMatchObject([
      { floor: 3, listIndex: 1 },
      { floor: 1, listIndex: 0 },
    ]);
    expect(quotes.get(5)).toMatchObject([{ floor: 2, listIndex: 2 }]);
    const collapsed = previews(replies, new Set([1]));
    expect(collapsed.get(4)).toMatchObject([{ floor: 1, listIndex: 0 }]);
    expect(collapsed.get(5)).toMatchObject([{ floor: 2, listIndex: 1 }]);
  });

  it('引用主帖时不误引楼主上一次回复', () => {
    expect(previews([reply(1, '楼主补充'), reply(2, '@user1 #0 感谢分享')]).size).toBe(0);
  });
});
