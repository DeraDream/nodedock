import { decodeMemberRulings, fetchMemberRulings } from '@/api/memberRulings';

const record = {
  id: 35601,
  created_at: '2026-12-30T11:25:58.000Z',
  admin_id: 9,
  admin_name: '酒神',
  target_id: 82143,
  target_name: 'Pallab',
  post_id: -1,
  comment_id: -1,
  floor_index: -1,
  reason: '大量违规推广',
  event: '记录警示（0 鸡腿变动）、（理由：大量违规推广）、禁言 1000 天、隐藏评论',
};

describe('third-party member rulings', () => {
  afterEach(() => jest.restoreAllMocks());
  it('maps a user-level record and preserves actions and reason', () => {
    const [result] = decodeMemberRulings(
      { username: 'Pallab', exact: true, count: 1, records: [record] },
      'Pallab',
    );
    expect(result.item.post_id).toBe(-1);
    expect(result.details.reason).toBe('大量违规推广');
    expect(result.details.actions.map((action) => action.text)).toEqual([
      '记录警示（0 鸡腿变动）',
      '禁言 1000 天',
      '隐藏评论',
    ]);
  });
  it('does not mistake a generic 404 response for an empty user result', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      status: 404,
      ok: false,
      json: async () => ({ error: 'not found' }),
    } as Response);
    await expect(fetchMemberRulings('Pallab')).rejects.toThrow('格式异常');
  });
  it('accepts a verified empty result and omits credentials', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      status: 404,
      ok: false,
      json: async () => ({ username: '君临', exact: true, count: 0, records: [] }),
    } as Response);
    await expect(fetchMemberRulings('君临')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('username='),
      expect.objectContaining({ credentials: 'omit' }),
    );
  });
  it('preserves retry information on rate limiting', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      status: 429,
      ok: false,
      json: async () => ({ retry_after: 5 }),
    } as Response);
    await expect(fetchMemberRulings('Pallab')).rejects.toMatchObject({
      status: 429,
      retryAfter: 5,
    });
  });
});
