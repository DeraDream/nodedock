import { NodeSeekApiError } from '@/api/client';
import { isLotteryTopicTitle, web } from '@/api/web';

import { loadFixture } from './helpers/loadFixture';

const mockRequestWeb = jest.fn<Promise<string>, [string, unknown?]>();
const mockRequestRss = jest.fn<Promise<string>, unknown[]>();
let mockHasWebSession = false;

jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return {
    ...actual,
    requestWeb: (path: string, options?: unknown) => mockRequestWeb(path, options),
    requestNodeSeekRss: (...args: unknown[]) => mockRequestRss(...args),
    hasWebSession: () => mockHasWebSession,
  };
});

jest.mock('@/services/nodeseekWebActionBridge', () => ({
  editNodeSeekContentViaWebView: jest.fn(),
  fetchNodeSeekJsonViaWebView: jest.fn(),
  isNodeSeekWebActionHostMounted: jest.fn(() => false),
  submitCommentViaWebView: jest.fn(),
  submitNewDiscussionViaWebView: jest.fn(),
}));

const challengeError = () => new NodeSeekApiError('站点触发了安全验证', 403, 'CHALLENGE_REQUIRED');

beforeEach(() => {
  mockRequestWeb.mockReset();
  mockRequestRss.mockReset();
  mockHasWebSession = false;
});

describe('isLotteryTopicTitle', () => {
  it.each(['周末抽奖送鸡腿', '回复抽 3 个', '抽 5 位送会员', 'Giveaway: VPS', '评论抽红包'])(
    '识别抽奖帖：%s',
    (title) => {
      expect(isLotteryTopicTitle(title)).toBe(true);
    },
  );

  it.each(['VPS 推荐', '抽象的问题', '', null])('普通标题不误判：%s', (title) => {
    expect(isLotteryTopicTitle(title)).toBe(false);
  });
});

describe('web.topics.list', () => {
  it('解析网页列表', async () => {
    mockRequestWeb.mockResolvedValueOnce(loadFixture('post-list.html'));
    const result = await web.topics.list(null, 1);
    expect(result.source).toBe('web');
    expect(result.items.map((t) => t.id)).toEqual([500001, 500002]);
  });

  it('第 1 页遇到 Cloudflare 质询时回退到 RSS', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    mockRequestRss.mockResolvedValueOnce(loadFixture('rss.xml'));
    const result = await web.topics.list('trade', 1);
    expect(result.source).toBe('rss');
    expect(result.hasMore).toBe(false);
    expect(result.items.map((t) => t.id)).toEqual([500003]);
  });

  it('第 2 页遇到质询时直接抛错，不回退', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.topics.list(null, 2)).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });
});

describe('web.topics.detail / replies', () => {
  it('同一页的详情与回复共用一次请求', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    const [detail, replies] = await Promise.all([
      web.topics.detail(500001),
      web.topics.replies(500001, 1),
    ]);
    expect(mockRequestWeb).toHaveBeenCalledTimes(1);
    expect(mockRequestWeb.mock.calls[0][0]).toBe('/post-500001-1');
    expect(detail.title).toBe('VPS 推荐 & 测评');
    expect(replies.items).toHaveLength(2);
  });

  it('游客遇到质询时从 RSS 兜底主题摘要', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    mockRequestRss.mockResolvedValue(loadFixture('rss.xml'));
    const detail = await web.topics.detail(500004);
    expect(detail.title).toBe('没有分类的帖子');
    expect(detail.totalPages).toBe(1);
  });
});

describe('web.search.topics', () => {
  it('空关键词不发请求', async () => {
    const result = await web.search.topics('   ');
    expect(result.items).toEqual([]);
    expect(mockRequestWeb).not.toHaveBeenCalled();
  });

  it('质询时在 RSS 中本地搜索', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    mockRequestRss.mockResolvedValue(loadFixture('rss.xml'));
    const result = await web.search.topics('vps');
    expect(result.source).toBe('rss');
    expect(result.items.map((t) => t.id)).toEqual([500003]);
  });
});
