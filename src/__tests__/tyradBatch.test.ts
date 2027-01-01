import {
  normalizeMemberQuery,
  parseMemberList,
  parseMemberProfileDetail,
  parseStardustPage,
} from '@/utils/accountParsers';
import {
  aggregateCheckinByDay,
  aggregateCheckinByMonth,
  creditRowsCover,
  isCheckinRow,
  parseCreditRows,
  shanghaiDateKey,
  shanghaiMonthStart,
} from '@/utils/creditStats';
import { buildDynamicSignPayload, computeDynamicSign } from '@/utils/dynamicSign';
import {
  computeLevelProgress,
  displayLevel,
  formatLevelProgress,
  levelFromCoin,
  levelThreshold,
} from '@/utils/levelProgress';
import { createRateGate } from '@/utils/rateGate';
import { extractVoteIds, normalizeVoteInfo, stripVoteMarkers } from '@/utils/voteMarker';

jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual('crypto');
  return {
    CryptoDigestAlgorithm: { SHA1: 'SHA-1' },
    CryptoEncoding: { HEX: 'hex' },
    digestStringAsync: jest.fn(async (algorithm: string, data: string) => {
      if (algorithm !== 'SHA-1') throw new Error('unexpected algorithm');
      return nodeCrypto.createHash('sha1').update(data, 'utf8').digest('hex').toUpperCase();
    }),
  };
});

describe('等级进度', () => {
  it('门槛 N² × 100', () => {
    expect([1, 2, 3, 4, 5, 6].map(levelThreshold)).toEqual([100, 400, 900, 1600, 2500, 3600]);
    expect(levelFromCoin(0)).toBe(0);
    expect(levelFromCoin(99)).toBe(0);
    expect(levelFromCoin(100)).toBe(1);
    expect(levelFromCoin(1758)).toBe(4);
    expect(levelFromCoin(99999)).toBe(6);
  });

  it('鸡腿优先，缺失时回退 rank', () => {
    expect(displayLevel(6, 0, true)).toBe(0);
    expect(displayLevel(1, 4900, true)).toBe(7);
    expect(displayLevel(1, 4900, false)).toBe(6);
    expect(displayLevel(4, undefined, true)).toBe(4);
    expect(displayLevel(9, undefined, true)).toBe(6);
    expect(displayLevel(undefined, undefined, true)).toBeUndefined();
  });

  it('Lv4、1758 鸡腿还差 742', () => {
    const p = computeLevelProgress(4, 1758);
    expect(p).toMatchObject({ level: 4, nextLevel: 5, start: 1600, target: 2500, remaining: 742 });
    expect(p.fraction).toBeCloseTo(0.1756, 3);
    expect(formatLevelProgress(p)).toBe('Lv4 → Lv5，还差 742 🍗');
  });

  it('满级、越界和缺等级', () => {
    const max = computeLevelProgress(6, 5000);
    expect(max.isMax).toBe(true);
    expect(max.fraction).toBe(1);
    expect(formatLevelProgress(max)).toBe('Lv6 已满级');
    expect(computeLevelProgress(9, 10).level).toBe(0);
    const stale = computeLevelProgress(3, 1700);
    expect(stale.level).toBe(4);
    expect(stale.fraction).toBeCloseTo(100 / 900);
    expect(computeLevelProgress(2, 100).level).toBe(1);
    expect([3599, 3600, 4899, 4900, 6400, 8100].map((c) => levelFromCoin(c, true))).toEqual([
      5, 6, 6, 7, 8, 9,
    ]);
    const extended = computeLevelProgress(6, 4900, true);
    expect(extended).toMatchObject({ level: 7, nextLevel: 8, fraction: 0 });
    expect(formatLevelProgress(extended)).toBe('Lv7 → Lv8，还差 1500 🍗');
    expect(computeLevelProgress(undefined, 450)).toMatchObject({ level: 2, remaining: 450 });
  });
});

describe('投票标记', () => {
  const html =
    '<p>选一个</p><a href="javascript://void(0)" data-href="nsapp://vote?id=3108">投票</a><p>完</p>';

  it('提取投票 ID（去重）', () => {
    expect(extractVoteIds(html, '[投票](nsapp://vote?id=3108) nsapp://vote?id=42')).toEqual([
      3108, 42,
    ]);
    expect(extractVoteIds(null, '普通内容')).toEqual([]);
  });

  it('从正文去掉标记', () => {
    expect(stripVoteMarkers(html)).toBe('<p>选一个</p><p>完</p>');
    expect(stripVoteMarkers('前\n\n[参与投票](nsapp://vote?id=1)\n\n\n后')).toBe('前\n\n后');
    expect(stripVoteMarkers(null)).toBeNull();
  });

  it('解析投票数据，没有票数时不填 0', () => {
    const info = normalizeVoteInfo({
      success: true,
      vote: {
        id: 3108,
        title: ' 你用哪家? ',
        multiple: 0,
        isPublic: 1,
        locked: false,
        items: [
          { vote_item_id: 1, vote_id: 3108, text: '甲', voted: false },
          { vote_item_id: 2, vote_id: 3108, text: '乙', voted: true, count: 5 },
          { vote_item_id: 0, text: '无效' },
        ],
      },
    });
    expect(info).toMatchObject({
      id: 3108,
      title: '你用哪家?',
      multiple: false,
      isPublic: true,
      locked: false,
      hasVoted: true,
    });
    expect(info?.items).toEqual([
      { id: 1, text: '甲', voted: false, count: undefined },
      { id: 2, text: '乙', voted: true, count: 5 },
    ]);
    expect(normalizeVoteInfo({ success: false })).toBeNull();
    expect(normalizeVoteInfo({ vote: { id: 1, items: [] } })).toBeNull();
  });
});

describe('x-dynamic-sign', () => {
  const ua = 'Mozilla/5.0 Test';

  it('拼接顺序和 GET 空请求体', () => {
    expect(
      buildDynamicSignPayload({
        method: 'get',
        url: 'https://www.nodeseek.com/api/vote/info/1',
        userAgent: ua,
        body: '',
      }),
    ).toBe('GET\n\nhttps://www.nodeseek.com/api/vote/info/1\n\nMozilla/5.0 Test\n\n');
  });

  it('SHA-1 十六进制小写，与标准实现一致', async () => {
    const input = {
      method: 'POST',
      url: 'https://www.nodeseek.com/api/vote/voteforitem',
      userAgent: ua,
      body: '{"ids":[1,2]}',
    };
    // 期望值用 coreutils sha1sum 对同一拼接串独立算出
    await expect(computeDynamicSign(input)).resolves.toBe(
      '8561e8e83f4df5897a0926ca85b423e204a02c3b',
    );
    // 任意输入都得到 40 位十六进制
    await expect(
      computeDynamicSign({ method: 'a', url: '', userAgent: '', body: '' }),
    ).resolves.toHaveLength(40);
  });
});

describe('鸡腿流水与签到统计', () => {
  const raw = {
    success: true,
    data: [
      [5, 1758, '签到收益5鸡腿', '2026-12-13T16:30:00.000Z'], // 北京时间 12-14 00:30
      [-3, 1753, '打赏', '2026-12-13T10:00:00.000Z'],
      [7, 1756, '签到收益7鸡腿', '2026-12-12T15:59:00.000Z'], // 北京时间 12-12 23:59
      [4, 1749, '签到收益4鸡腿', '2026-11-30T17:00:00.000Z'], // 北京时间 12-01 01:00
      [9, 1745, '签到收益9鸡腿', '2025-12-31T15:00:00.000Z'], // 北京时间 2025-12-31 23:00
      'garbage',
    ],
  };
  const rows = parseCreditRows(raw);

  it('解析行', () => {
    expect(rows).toHaveLength(5);
    expect(rows[1]).toMatchObject({ diff: -3, balance: 1753, reason: '打赏' });
    expect(isCheckinRow(rows[0])).toBe(true);
    expect(isCheckinRow(rows[1])).toBe(false);
    expect(parseCreditRows({ success: false })).toEqual([]);
  });

  it('按北京时间分日', () => {
    expect(shanghaiDateKey(rows[0].time)).toBe('2026-12-14');
    expect(shanghaiDateKey(rows[2].time)).toBe('2026-12-12');
    expect(shanghaiDateKey(rows[3].time)).toBe('2026-12-01');
    expect(shanghaiMonthStart(2026, 12)).toBe(Date.parse('2026-11-30T16:00:00.000Z'));
  });

  it('月视图', () => {
    const { points, summary } = aggregateCheckinByDay(rows, 2026, 12);
    expect(points).toHaveLength(31);
    expect(points[0]).toEqual({ x: '1', y: 4 });
    expect(points[11].y).toBe(7);
    expect(points[13].y).toBe(5);
    expect(summary).toEqual({ total: 16, days: 3, average: 5.3, best: 7 });
  });

  it('年视图', () => {
    const { points, summary } = aggregateCheckinByMonth(rows, 2026);
    expect(points).toHaveLength(12);
    expect(points[11]).toEqual({ x: '12月', y: 16 });
    expect(points[10].y).toBe(0);
    expect(summary.days).toBe(3);
    expect(aggregateCheckinByMonth(rows, 2025).summary.total).toBe(9);
  });

  it('是否已覆盖统计范围', () => {
    expect(creditRowsCover(rows, shanghaiMonthStart(2026, 12), true)).toBe(true);
    expect(creditRowsCover(rows, shanghaiMonthStart(2025, 1), true)).toBe(false);
    expect(creditRowsCover([], 0, false)).toBe(true);
  });
});

describe('账号接口解析', () => {
  it('用户列表', () => {
    expect(
      parseMemberList({
        success: true,
        memberList: [
          { member_id: 7, member_name: 'alice', rank: 3, nPost: 2, followed: 1, bio: ' hi ' },
          { member_id: 7, member_name: 'dup' },
          { member_id: 0, member_name: 'bad' },
        ],
      }),
    ).toEqual([
      {
        uid: 7,
        username: 'alice',
        rank: 3,
        coin: undefined,
        stardust: undefined,
        bio: 'hi',
        posts: 2,
        comments: undefined,
        fans: undefined,
        followed: true,
      },
    ]);
    expect(parseMemberList(null)).toEqual([]);
  });

  it('星辰分页', () => {
    const page = parseStardustPage({
      success: true,
      records: [
        { id: 9, member_id: 1, peer_id: 2, type: 'upvote', diff: 1, result: 10, created_at: 'x' },
        { id: 8, type: 'mystery', diff: -2 },
      ],
      exist_more: true,
      cursor: 8,
    });
    expect(page.records.map((r) => r.typeLabel)).toEqual(['点赞', 'mystery']);
    expect(page.hasMore).toBe(true);
    expect(page.cursor).toBe(8);
    expect(parseStardustPage({ records: [], exist_more: true, cursor: 1 }).hasMore).toBe(false);
  });

  it('资料详情和搜索关键词', () => {
    expect(
      parseMemberProfileDetail({
        detail: { member_id: 5, member_name: 'me', bio: 'b', signatureMarkdown: 's', readme: 'r' },
      }),
    ).toMatchObject({ uid: 5, username: 'me', bio: 'b', signature: 's', readme: 'r' });
    expect(parseMemberProfileDetail({ detail: {} })).toBeNull();
    expect(normalizeMemberQuery('  @@bob ')).toBe('bob');
    expect(normalizeMemberQuery('x'.repeat(50))).toHaveLength(32);
  });
});

describe('请求间隔闸门', () => {
  it('两次请求至少间隔 2 秒', () => {
    const gate = createRateGate(2000);
    expect(gate.reserve(1000)).toBe(0);
    expect(gate.reserve(1500)).toBe(1500);
    expect(gate.reserve(1600)).toBe(3400);
    expect(gate.reserve(10_000)).toBe(0);
    gate.reset();
    expect(gate.reserve(10_001)).toBe(0);
  });
});
