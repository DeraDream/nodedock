import { decodeRulingPage, describeRuling, fetchRulingPage } from '@/api/rulings';
import { requestNodeSeekJson } from '@/api/client';

jest.mock('@/api/client', () => ({
  NodeSeekApiError: class NodeSeekApiError extends Error {},
  requestNodeSeekJson: jest.fn(),
}));

const record = {
  id: 35545,
  request: '{"pinComment":{"status":true}}',
  admin_member_id: 5883,
  admin_member_name: 'dajie000',
  target_member_id: 5883,
  target_member_name: 'dajie000',
  post_id: 1154088,
  comment_id: 15414219,
  floor_index: 4469,
  created_at: '2026-12-27T15:04:08.000Z',
};

describe('management records', () => {
  it('maps moderation actions and retains zero-delta reasons', () => {
    expect(
      describeRuling(
        JSON.stringify({
          target: { uid: 1 },
          coin: { coin_diff: 0, reason: '原因' },
          suspend: { status: true, value: 1000 },
          hideComment: { status: true },
        }),
      ),
    ).toEqual({
      actions: [
        { text: '禁言 1000 天', kind: 'negative' },
        { text: '隐藏全部内容', kind: 'neutral' },
      ],
      reason: '原因',
      extra: null,
    });
  });
  it('maps posts, comments, rewards and unknown fields without guessing', () => {
    const result = describeRuling(
      JSON.stringify({
        coin: { coin_diff: 50, reason: '鼓励' },
        stardust: { stardust_diff: 200 },
        pinComment: { status: true },
        postSummary: { category: 'inside', rank: 255, locked: true },
        new_action: { x: 1 },
      }),
    );
    expect(result.actions.map((a) => a.text)).toEqual([
      '增加 50 鸡腿',
      '增加 200 星尘',
      '置顶评论',
      '移动至 内版 板块',
      '锁定帖子',
      '帖子等级值 255',
    ]);
    expect(result.reason).toBe('鼓励');
    expect(result.extra).toContain('new_action');
    expect(describeRuling('{bad').extra).toBe('{bad');
  });
  it('caps pagination at 100 even when the total is larger', () => {
    expect(decodeRulingPage({ success: true, total: 35586, data: [record] }, 99).hasMore).toBe(
      true,
    );
    expect(decodeRulingPage({ success: true, total: 35586, data: [record] }, 100).hasMore).toBe(
      false,
    );
    expect(() => decodeRulingPage({ success: false, message: 'max page is 100' }, 101)).toThrow(
      'max page is 100',
    );
  });
  it('requests a validated page with the ruling referer', async () => {
    jest.mocked(requestNodeSeekJson).mockResolvedValue({ success: true, total: 1, data: [record] });
    expect((await fetchRulingPage(2)).items[0]).toEqual(record);
    expect(requestNodeSeekJson).toHaveBeenCalledWith('/api/admin/ruling/page-2', {
      refererPath: '/ruling',
    });
    await expect(fetchRulingPage(101)).rejects.toThrow('1 到 100');
  });
});
